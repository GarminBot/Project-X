// Phase 3 — der Hintergrund, JS-seitig. Zwei Netze:
//
//   1. HealthKit Background Delivery: `configureBackgroundTypes` schreibt die
//      Typenliste nativ in UserDefaults; beim naechsten Kaltstart registriert
//      unser AppDelegate-Hook (plugins/appDelegateHook.js) daraus Observer,
//      BEVOR JS laeuft. Feuert einer, oeffnet die Bibliothek ein festes
//      25-Sekunden-Fenster und reicht das Ereignis an `subscribeToChanges`
//      weiter — oder legt es in eine Warteschlange, bis JS abonniert hat.
//      Deshalb abonniert diese Datei beim Start alle eingerichteten Typen:
//      das leert die Warteschlange und loest den Lauf aus.
//   2. BGTaskScheduler (expo-background-task) als Netz fuer alles, was das
//      erste verpasst: iOS plant ihn nach eigenem Ermessen (Vorgabe: fruehestens
//      alle 15 Minuten, real oft nur nachts).
//
// Was der native Teil KANN und was nicht (BackgroundDeliveryManager.swift):
//   - `configure()` reisst alle Observer ab und legt sie neu an — und loescht
//     dabei die per-Typ-JS-Callbacks. Nach jeder Listenaenderung muss JS also
//     ALLE Typen neu abonnieren, nicht nur die neuen.
//   - Jeder neu angelegte Observer feuert einmal sofort. Ein Kaltstart oder
//     eine Listenaenderung erzeugt damit ~190 Ereignisse, die nichts Neues
//     bedeuten. Der Entpreller (anstoss.ts) macht daraus einen Lauf, und
//     laeuft die App gerade im Vordergrund, ist es ein Vordergrund-Lauf mit
//     Vordergrund-Budget — kein "Wecker".
//   - `enableBackgroundDelivery` bleibt bei HealthKit gesetzt, bis es explizit
//     zurueckgenommen wird; die Bibliothek tut das nirgends. Deshalb ruft
//     `beendeHintergrund` `disableAllBackgroundDelivery()` selbst.
//   - Das Ereignis traegt keinen Zeitstempel. Wann das 25-Sekunden-Fenster
//     nativ geoeffnet wurde, weiss JS nicht; beim Kaltstart liegt der
//     Hermes-Start davor. Die Budgets in sync.ts sind deshalb knapp.
//
// Was hier NICHT geht und bewusst offen bleibt: `protectedDataDidBecomeAvailable`
// (Entsperren bei lebendem Prozess) braeuchte eine native Bruecke. Den Fall
// deckt der Vordergrund-Lauf beim Oeffnen ab, und die Nacht kommt ohnehin
// erst beim ersten Entsperren (Health-Daten sind gesperrt unlesbar).
//
// Diese Datei importiert die Bibliothek und Expo-Module — nicht mit node:test
// pruefbar. Der Entpreller (anstoss.ts) und der Lauf (lauf.ts) sind es.

import { clearBackgroundTypes, configureBackgroundTypes, disableAllBackgroundDelivery, subscribeToChanges, UpdateFrequency } from "@kingstinct/react-native-healthkit";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { AppState } from "react-native";
import { erzeugeAnstoss } from "./anstoss";
import type { Zustand } from "./lauf";
import { ladeKopplung, ladeZustand } from "./speicher";
import { setzeNachbereiter, sync } from "./sync";
import { familieAus } from "./wire";

export const AUFGABE = "aicoach-sync";
/** Nach dem ersten Ereignis so lange sammeln — ein Uhr-Sync weckt Dutzende Typen. */
const ENTPRELL_MS = 1500;
/**
 * Ein Nachlauf braucht dieselben Budgets wie der erste Lauf (bis ~14 s).
 * Er lohnt nur, wenn der erste sehr schnell war — sonst endet er ausserhalb
 * des Fensters und wird suspendiert (kein Verlust, nur Doppelarbeit).
 */
const NACHLAUF_BIS_MS = 5_000;
/** Ereignisse, die ein Kaltstart in dieser Zeit nach dem Modul-Laden liefert, gehoeren zu diesem Start. */
const KALTSTART_MS = 3_000;
/** Nach einer Neukonfiguration feuert jeder Observer einmal — diese Ereignisse sind kein Anlass. */
const STUMM_NACH_KONFIGURATION_MS = 5_000;

/**
 * Nicht der Prozessstart, sondern der Moment, in dem Hermes dieses Modul
 * ausgewertet hat — den nativen Start davor sieht JS nicht. Die Messung
 * "Wecker nach X s" ist damit eine Untergrenze fuer den echten Abstand.
 */
const MODUL_START = Date.now();
let fensterStart = 0;
let stummBis = 0;
let gestartet = false;

type Id = never;
const abos = new Map<string, { remove: () => boolean }>();

const anstoss = erzeugeAnstoss({
  verzoegerungMs: ENTPRELL_MS,
  darfNachlaufen: () => Date.now() - fensterStart < NACHLAUF_BIS_MS,
  starte: async (typen) => {
    // Laeuft die App gerade sichtbar, sind das die Initial-Ereignisse eines
    // Starts oder einer Neukonfiguration — ein Vordergrund-Lauf mit vollem
    // Budget, und kein Wecker fuer den Zaehler. Die Sperre in sync.ts sorgt
    // dafuer, dass er sich mit dem Lauf aus App.tsx nicht doppelt.
    if (AppState.currentState === "active") {
      await sync("vordergrund", { zusatz: `${typen.length} Typen gemeldet` });
      return;
    }
    const seitStart = ((Date.now() - MODUL_START) / 1000).toFixed(1);
    await sync("hintergrund", {
      wecker: true,
      // Die Messung aus dem Plan (Phase 3 e): wie lange nach dem JS-Start der
      // Lauf begann, und wie viele Typen weckten. Untergrenze, siehe MODUL_START.
      zusatz: `Wecker nach ${seitStart} s JS-Start, ${typen.length} Typen`,
    });
  },
});

/**
 * Typen, die HealthKit beobachten kann — Merkmale haben keinen Observer, und
 * Korrelationen bleiben draussen: ihre Bestandteile (systolisch/diastolisch)
 * stehen selbst in der Liste und wecken die App; eine Registrierung des
 * Korrelationstyps waere dieselbe Fehlerklasse wie bei der Freigabe
 * (NSInvalidArgumentException, die Bibliothek faengt sie nicht — siehe
 * freigabeTypen in lauf.ts).
 */
function beobachtbar(types: string[]): string[] {
  return [...new Set(types.filter((t) => {
    const f = familieAus(t);
    return f === "quantity" || f === "category" || f === "workout";
  }))].sort();
}

function ereignis(typ: string): void {
  const jetzt = Date.now();
  if (jetzt < stummBis) return;
  const s = anstoss.stand();
  // Ein neuer Schub beginnt, wenn nichts wartet und nichts laeuft — oder wenn
  // iOS einen suspendierten Lauf in einem NEUEN Fenster fortsetzt (dann ist
  // das alte Fenster laengst zu, und der Nachlauf muss neu gerechnet werden).
  if (fensterStart === 0 || (!s.laeuft && !s.wartet) || jetzt - fensterStart > 25_000) {
    // Kurz nach dem Kaltstart gehoert das Ereignis zum Fenster, das der
    // native Observer VOR dem JS-Start geoeffnet hat.
    fensterStart = jetzt - MODUL_START < KALTSTART_MS ? MODUL_START : jetzt;
  }
  anstoss.melde(typ);
}

function abonniere(types: string[]): void {
  for (const t of types) {
    if (abos.has(t)) continue;
    try {
      abos.set(t, subscribeToChanges(t as Id, () => ereignis(t)));
    } catch {
      // Ein Typ, den die Bibliothek nicht kennt — kein Abo, kein Fehler.
    }
  }
}

function kuendige(): void {
  for (const abo of abos.values()) {
    try {
      abo.remove();
    } catch {
      // schon weg
    }
  }
  abos.clear();
}

/**
 * Laeuft nach jedem Sync-Lauf innerhalb der Sperre (sync.ts, Nachbereiter):
 * weicht die Typenliste des Servers von der nativ eingerichteten ab, wird
 * neu konfiguriert — und danach ALLES neu abonniert, weil `configure()` die
 * bestehenden Callbacks nativ loescht. Nur bei Aenderung: `configure` reisst
 * sonst bei jedem Lauf alle Observer ab, und jeder neue feuert einmal.
 */
async function gleicheHintergrundAb(z: Zustand): Promise<Zustand> {
  const soll = beobachtbar(z.typesWanted);
  const ist = [...z.hintergrundTypen].sort();
  if (soll.length === 0 || soll.join("|") === ist.join("|")) {
    abonniere(ist);
    return z;
  }
  kuendige();
  const ok = await configureBackgroundTypes(soll, UpdateFrequency.immediate);
  if (!ok) return z;
  stummBis = Date.now() + STUMM_NACH_KONFIGURATION_MS;
  abonniere(soll);
  return { ...z, hintergrundTypen: soll };
}

/**
 * Beim Prozessstart (index.ts), vor React — und erneut nach dem Koppeln:
 * Abos fuer die eingerichteten Typen und die Aufgabe registrieren. Ohne
 * Kopplung passiert nichts, und `gestartet` bleibt dann falsch, damit der
 * Aufruf nach dem Koppeln wirkt.
 */
export async function starteHintergrund(): Promise<void> {
  if (gestartet) return;
  setzeNachbereiter(gleicheHintergrundAb);
  try {
    const [k, z] = await Promise.all([ladeKopplung(), ladeZustand()]);
    if (!k) return;
    gestartet = true;
    // Beide Listen: die nativ eingerichtete (Routing ueber den Manager, leert
    // die Warteschlange) UND die vom Server gewuenschte. Weichen sie ab —
    // Abbruch zwischen Konfiguration und Speichern —, waere der Hintergrund
    // sonst bis zum naechsten Vordergrund-Lauf blind.
    abonniere(beobachtbar([...z.hintergrundTypen, ...z.typesWanted]));
    await BackgroundTask.registerTaskAsync(AUFGABE, { minimumInterval: 15 });
  } catch {
    // Kein Hintergrund — der Vordergrund-Lauf bleibt der garantierte Weg.
  }
}

/**
 * Beim Entkoppeln: nichts mehr beobachten, keine Aufgabe, native Liste leeren
 * — UND die Weck-Erlaubnis bei HealthKit selbst zuruecknehmen. Die haelt der
 * HKHealthStore, nicht die Bibliothek: nur die Liste zu leeren liesse iOS die
 * App weiter fuer jeden neuen Wert starten, wo sie dann nichts taete.
 * Einen bereits laufenden Lauf stoppt das nicht — der meldet ohne Kopplung
 * "nicht gekoppelt" und ist damit harmlos.
 */
export async function beendeHintergrund(): Promise<void> {
  anstoss.abbrechen();
  kuendige();
  gestartet = false;
  try {
    await disableAllBackgroundDelivery();
  } catch {
    // ohne HealthKit nichts zu tun
  }
  try {
    await clearBackgroundTypes();
  } catch {
    // nie konfiguriert
  }
  try {
    await BackgroundTask.unregisterTaskAsync(AUFGABE);
  } catch {
    // war nicht registriert
  }
}

export function hintergrundStand(): { abos: number; gemeldet: number; laeufe: number } {
  const s = anstoss.stand();
  return { abos: abos.size, gemeldet: s.gemeldet, laeufe: s.laeufe };
}

// Die Aufgabe muss beim Laden des Moduls definiert sein — iOS startet die App
// dafuer im Hintergrund, und TaskManager sucht die Definition im globalen
// Scope, nicht in einer Komponente.
TaskManager.defineTask(AUFGABE, async () => {
  try {
    const e = await sync("aufgabe", { zusatz: "Aufgabe" });
    return /fehlgeschlagen|nicht erreichbar|Zeitueberschreitung/.test(e.eintrag.ergebnis)
      ? BackgroundTask.BackgroundTaskResult.Failed
      : BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
