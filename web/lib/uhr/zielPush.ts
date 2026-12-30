// Der Ablauf, der fuer JEDES Ziel gleich ist: reservieren, Struktur
// beschaffen, auf das Ziel abbilden, schreiben, Ergebnis festhalten.
//
// Was hier steht, ist die Summe der Fehler, die der Garmin-Pfad zwischen Juli
// und September 2026 gemacht hat — jede Regel hat einen Vorfall hinter sich:
//
//  - RESERVIEREN VOR ALLEM ANDEREN. Vier Ausloeser stossen den Push an (Cron,
//    App-Besuch, Chat-Aenderung, Aufhol-Netz). Ohne Reservierung sehen zwei
//    Laeufe dieselbe Einheit als offen und legen je einen Eintrag an.
//  - DIE KENNUNGEN KOMMEN AUS DER RESERVIERUNG, nicht vom Aufrufer: dessen
//    Liste ist beim Abarbeiten bis zu vierzig Sekunden alt.
//  - EINE KENNUNG WIRD NIE WEGGEWORFEN, solange der Anbieter die Loeschung
//    nicht bestaetigt hat. Sonst bleibt beim Anbieter eine Leiche stehen, die
//    niemand mehr findet.
//  - EINE OBERGRENZE FUER VERSUCHE. Ohne sie faehrt eine kaputte Verbindung
//    alle zehn Minuten einen neuen Anlauf gegen den Anbieter.
//  - KEIN NETZAUFRUF, wenn die Abbildung sagt, dass das Ziel den Plan gar
//    nicht ausfuehren kann.
//
// Garmin laeuft NICHT hierueber (lib/garminWorkouts.ts, eigene Spalten,
// 22 Charakterisierungstests). Umziehen laesst es sich spaeter; heute waere
// jede Aenderung dort ein Risiko ohne Gegenwert.

import type { UhrZielKennungen, WatchPlan } from "@/db/schema";
import { bildeAb, type Schwellen, type Verlust } from "./abbildung";
import type { Faehigkeiten, ZielKennung } from "./faehigkeiten";
import { offeneZieleZeilen } from "../repo";
import { beschaffeStruktur, schwellenFuerAthlet, type StrukturZeile } from "./struktur";
import {
  beanspruchZiel,
  leseZiel,
  loescheZielZeile,
  merkeZielErfolg,
  merkeZielFehler,
  vergisseErschoepfteWaisen,
  verwaiseZiele,
  ZIEL_MAX_VERSUCHE,
  zielWaisen,
} from "./zielSpeicher";

export type PushZeile = StrukturZeile & {
  /** "YYYY-MM-DD" */
  date: string;
  startTime?: string | null;
};

export type ZielAuftrag = {
  zeile: PushZeile;
  /** Die auf das Ziel ABGEBILDETE Struktur — nie der Rohplan. */
  plan: WatchPlan;
  /** Was auf dem Weg dorthin schon verloren gegangen ist. */
  verluste: Verlust[];
  /**
   * Die Leistungsschwellen des Athleten.
   *
   * Manche Ziele brauchen sie noch beim Schreiben, nicht nur beim Abbilden:
   * Intervals.icu kennt keine absoluten Pulswerte und will Prozent des
   * Schwellenpulses. Ohne die Schwellen kann der Adapter das melden, statt
   * eine Zahl zu erfinden.
   */
  schwellen: Schwellen | null;
};

export type SchreibErgebnis =
  /** `verluste` sind die, die ERST beim Schreiben entstehen — der Laeufer haengt sie an. */
  | { ok: true; kennungen: UhrZielKennungen; verluste?: Verlust[] }
  /**
   * `kennungen` bei einem Fehlschlag heisst: beim Anbieter ist etwas
   * entstanden, das der naechste Lauf abraeumen muss. Wer das weglaesst,
   * erzeugt genau die unauffindbaren Doppel.
   */
  | { ok: false; error: string; kennungen?: UhrZielKennungen; gedrosselt?: boolean };

export type ZielAdapter<Z = unknown> = {
  kennung: ZielKennung;
  faehigkeiten: Faehigkeiten;
  /**
   * Wie weit in die Zukunft dieses Ziel gefuellt wird — nie ueber den genau
   * geplanten Teil hinaus (zielFensterBis).
   */
  fensterTage: number;
  /** Ist das Ziel fuer diesen Athleten verbunden und schreibbar? */
  zugang(userId: string): Promise<{ ok: true; zugang: Z } | { ok: false; grund: string }>;
  /** Legt an oder ersetzt. `alt` sind die Kennungen eines frueheren Laufs, falls vorhanden. */
  schreibe(zugang: Z, auftrag: ZielAuftrag, alt: UhrZielKennungen | null): Promise<SchreibErgebnis>;
  /** Entfernt. Ein „gibt es nicht mehr" des Anbieters gilt als Erfolg. */
  entferne(zugang: Z, kennungen: UhrZielKennungen): Promise<{ ok: true } | { ok: false; error: string }>;
};

export type ZielErgebnis =
  | { ok: true; verluste: Verlust[] }
  | { ok: false; error: string; gedrosselt?: boolean; nichtsFuerDieUhr?: true };

/**
 * Eine Einheit auf ein Ziel bringen. Der Zugang ist schon geholt — bei einem
 * Bulk-Lauf wird er einmal aufgebaut und nicht je Einheit.
 */
export async function pushZeileAufZiel<Z>(
  adapter: ZielAdapter<Z>,
  zugang: Z,
  userId: string,
  zeile: PushZeile,
  schwellen: Schwellen | null,
): Promise<ZielErgebnis> {
  const anspruch = await beanspruchZiel(userId, zeile.id, adapter.kennung, zeile.date);
  if (!anspruch.ok) {
    // Ein anderer Lauf ist gerade dran. Das ist kein Fehler — genau dafuer
    // gibt es die Reservierung.
    return { ok: false, error: "Wird gerade von einem anderen Lauf bearbeitet." };
  }
  const alt = anspruch.zeile.kennungen;
  const zeilenId = anspruch.zeile.id;

  const struktur = await beschaffeStruktur(userId, zeile);
  if (!struktur.ok && struktur.nichtsFuerDieUhr) {
    // Kein Fehlschlag: an diesem Renntag gehoert nichts dorthin. Was von frueher liegt, raeumt der naechste Lauf ab.
    await (alt ? verwaiseZiele(zeile.id) : loescheZielZeile(zeilenId));
    return { ok: false, error: struktur.error, nichtsFuerDieUhr: true };
  }
  if (!struktur.ok) {
    await merkeZielFehler(zeilenId, struktur.error, alt ?? undefined);
    return { ok: false, error: struktur.error };
  }

  const ab = bildeAb(struktur.watchPlan, adapter.faehigkeiten, schwellen ?? struktur.schwellen, {
    startTime: zeile.startTime,
  });
  if (ab.unmoeglich) {
    // Kein Netzaufruf: das Ziel kann diesen Plan strukturell nicht ausfuehren.
    await merkeZielFehler(zeilenId, ab.unmoeglich, alt ?? undefined);
    return { ok: false, error: ab.unmoeglich };
  }

  const wirksameSchwellen = schwellen ?? struktur.schwellen;
  const res = await adapter.schreibe(
    zugang,
    // Am Renntag heisst es dort, was es ist: «Einlaufen: …» (lib/renntag.ts).
    { zeile: { ...zeile, title: ab.plan.titel ?? zeile.title }, plan: ab.plan, verluste: ab.verluste, schwellen: wirksameSchwellen },
    alt,
  );
  if (!res.ok) {
    await merkeZielFehler(zeilenId, res.error, res.kennungen ?? alt ?? undefined);
    return { ok: false, error: res.error, gedrosselt: res.gedrosselt };
  }
  await merkeZielErfolg(zeilenId, res.kennungen);
  return { ok: true, verluste: [...ab.verluste, ...(res.verluste ?? [])] };
}

/** Eine Einheit auf ein Ziel bringen, Zugang inklusive. Fuer den Einzelfall. */
export async function pushEinheit<Z>(
  adapter: ZielAdapter<Z>,
  userId: string,
  zeile: PushZeile,
): Promise<ZielErgebnis> {
  const z = await adapter.zugang(userId);
  if (!z.ok) return { ok: false, error: z.grund };
  const schwellen = await schwellenFuerAthlet(userId);
  return pushZeileAufZiel(adapter, z.zugang, userId, zeile, schwellen);
}

export type BulkErgebnis = {
  angesehen: number;
  gesetzt: number;
  fehler: number;
  /** Der Anbieter hat gebremst — dann wird der Lauf abgebrochen, nicht durchgezogen. */
  gedrosselt: boolean;
  grund?: string;
};

/**
 * Alle offenen Einheiten im Fenster auf das Ziel bringen.
 *
 * `ladeZeilen` kommt von aussen, damit dieses Modul nicht selbst wissen muss,
 * wie eine Planzeile geladen wird — und damit ein Test es ohne Datenbank
 * durchspielen kann.
 */
export async function pushOffeneEinheiten<Z>(
  adapter: ZielAdapter<Z>,
  userId: string,
  heute: string,
  ladeZeilen: (ids: string[]) => Promise<PushZeile[]>,
  /** Bis hierhin ist genau geplant (lib/planFenster.ts genauBisAm), siehe zielFensterBis. */
  genauBis: string,
): Promise<BulkErgebnis> {
  const leer: BulkErgebnis = { angesehen: 0, gesetzt: 0, fehler: 0, gedrosselt: false };

  const z = await adapter.zugang(userId);
  if (!z.ok) return { ...leer, grund: z.grund };

  const bis = zielFensterBis(heute, adapter.fensterTage, genauBis);
  const offen = await offeneZieleZeilen(userId, adapter.kennung, heute, bis, ZIEL_MAX_VERSUCHE);
  if (offen.length === 0) return leer;

  const zeilen = await ladeZeilen(offen.map((o) => o.plannedWorkoutId));
  const schwellen = await schwellenFuerAthlet(userId);

  const erg = { ...leer };
  for (const zeile of zeilen) {
    erg.angesehen += 1;
    const r = await pushZeileAufZiel(adapter, z.zugang, userId, zeile, schwellen);
    if (r.ok) {
      erg.gesetzt += 1;
      continue;
    }
    if (r.nichtsFuerDieUhr) continue;
    erg.fehler += 1;
    if (r.gedrosselt) {
      // Weitermachen hiesse, gegen eine laufende Sperre zu haemmern.
      erg.gedrosselt = true;
      erg.grund = r.error;
      break;
    }
  }
  return erg;
}

/**
 * Eine Einheit von einem Ziel nehmen.
 *
 * Die Zeile wird NUR geloescht, wenn der Anbieter die Entfernung bestaetigt
 * hat. Scheitert sie, bleibt sie mit ihrer Kennung stehen und wird beim
 * naechsten Lauf erneut versucht — im Zweifel als Waise, wenn die geplante
 * Einheit inzwischen weg ist.
 */
export async function entferneVonZiel<Z>(
  adapter: ZielAdapter<Z>,
  userId: string,
  plannedWorkoutId: string,
): Promise<{ ok: true; entfernt: boolean } | { ok: false; error: string }> {
  const zeile = await leseZiel(userId, plannedWorkoutId, adapter.kennung);
  if (!zeile) return { ok: true, entfernt: false };
  if (!zeile.kennungen) {
    // Nie beim Anbieter angekommen — die Zeile ist nur Buchhaltung.
    await loescheZielZeile(zeile.id);
    return { ok: true, entfernt: false };
  }
  const z = await adapter.zugang(userId);
  if (!z.ok) return { ok: false, error: z.grund };

  const res = await adapter.entferne(z.zugang, zeile.kennungen);
  if (!res.ok) {
    await merkeZielFehler(zeile.id, res.error, zeile.kennungen);
    return { ok: false, error: res.error };
  }
  await loescheZielZeile(zeile.id);
  return { ok: true, entfernt: true };
}

/**
 * Was beim Anbieter liegt, aber im Plan nicht mehr vorkommt.
 *
 * Entsteht, wenn eine Neuplanung die Zeile loescht (ON DELETE SET NULL laesst
 * die Kennung stehen) oder wenn eine Entfernung frueher gescheitert ist.
 */
export async function raeumeZielWaisen<Z>(
  adapter: ZielAdapter<Z>,
  userId: string,
  abTag: string,
): Promise<{ abgeraeumt: number; offen: number }> {
  const waisen = await zielWaisen(userId, adapter.kennung, abTag);
  await vergisseErschoepfteWaisen(userId, adapter.kennung);
  if (waisen.length === 0) return { abgeraeumt: 0, offen: 0 };

  const z = await adapter.zugang(userId);
  // Ohne Zugang bleiben sie liegen — sie sind nicht verloren, nur noch nicht
  // abgeraeumt. Wegzuwerfen waere hier der teure Fehler.
  if (!z.ok) return { abgeraeumt: 0, offen: waisen.length };

  let abgeraeumt = 0;
  let offen = 0;
  for (const w of waisen) {
    if (!w.kennungen) {
      await loescheZielZeile(w.id);
      continue;
    }
    const res = await adapter.entferne(z.zugang, w.kennungen);
    if (res.ok) {
      await loescheZielZeile(w.id);
      abgeraeumt += 1;
    } else {
      await merkeZielFehler(w.id, res.error, w.kennungen);
      offen += 1;
    }
  }
  return { abgeraeumt, offen };
}

/** "YYYY-MM-DD" plus n Tage, ueber reine Datums-Arithmetik (kein Zeitzonen-Drift). */
/**
 * Bis wohin ein Ziel gefuellt wird: sein Fenster, aber nie ueber den genau
 * geplanten Teil hinaus. Die Vorschau-Woche ist ein Satz je Tag und wird am
 * Sonntagabend davor neu geplant — auf ein Geraet gehoert sie nicht (dieselbe
 * Regel wie beim Garmin-Push, lib/garminWorkouts.ts). Bis zum 12.11.2026 hielt
 * das jedes Ziel von selbst ein: genau hiess immer sieben Tage, und auf die Uhr
 * kamen hoechstens sieben (Wahoo direkt, Intervals.icu ueber seinen eigenen
 * Abgleich). Seither endet der genaue Teil am Sonntag, am Donnerstag also nach
 * vier Tagen (lib/planFenster.ts).
 */
export function zielFensterBis(heute: string, fensterTage: number, genauBis: string): string {
  const fenster = tagPlus(heute, fensterTage);
  return genauBis < fenster ? genauBis : fenster;
}

function tagPlus(tag: string, tage: number): string {
  const [j, m, t] = tag.split("-").map(Number);
  const d = new Date(Date.UTC(j, m - 1, t));
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}
