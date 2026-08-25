// Die Stellschrauben aller Engines an EINER Stelle — mit den Vorgaben aus dem
// Code als Rückfallebene.
//
// Der Betreiber kann sie unter /admin nachschärfen, ohne ein Deployment. Ist
// nichts gesetzt, gelten exakt die Werte, die vorher als Konstanten in den
// einzelnen Dateien standen — die Umstellung ändert also von sich aus nichts
// am Verhalten.

import { db } from "@/db";
import { engineSettings, type EngineSettings } from "@/db/schema";
import { eq } from "drizzle-orm";

export const ENGINE_SETTINGS_ID = "global";

/** Die im Code hinterlegten Vorgaben. Herleitung siehe jeweilige Datei. */
export const STANDARD_ENGINE_SETTINGS: Required<EngineSettings> = {
  bemerkenswertDauerFaktor: 1.4,
  bemerkenswertDistanzFaktor: 1.4,
  tsbStarkErmuedet: -30,
  langePauseTage: 7,
  // 5.12: ab wann eine Einheit "lang" ist und damit eine Nachricht nach dem
  // Training rechtfertigt. Dieselbe Grenze gilt fuer den Decoupling-Hinweis,
  // den 5.12 ausdruecklich auf lange Einheiten beschraenkt.
  langeEinheitMin: 90,
  rhrHinweisDelta: 5,
  rhrAlarmDelta: 10,
  rhrAbsolutAlarm: 90,
  hrvHinweisSd: 1.5,
  hrvAlarmSd: 2.5,
  schlafHinweisH: 5,
  schlafAlarmH: 4,
  wakeGeduldStunden: 3,
  wakeStabilMinuten: 12,
  memoryBasisAnzahl: 10,
  memoryTrefferAnzahl: 6,
  memoryMaxZeichen: 400,
  memoryBudgetZeichen: 2000,
  ernaehrungKalorienAnteil: 0.75,
  ernaehrungKohlenhydratAnteil: 0.7,
  // 0 = nach JEDER Einheit eine Rueckmeldung, 1 = nur bei Auffaelligkeit.
  //
  // Vorgabe 0 auf ausdruecklichen Wunsch (13.08.): ein unauffaelliger Easy Run
  // blieb still, und das wurde als Ausfall wahrgenommen. Abschnitt 5.12 des
  // Referenzdokuments empfiehlt das Gegenteil (Benachrichtigungsmuedigkeit) —
  // deshalb umschaltbar statt fest verdrahtet. Auf 1 kostet es rund einen
  // Modellaufruf pro Training weniger.
  postWorkoutNurBeiAuffaelligkeit: 0,
  wakeFruehestensStunde: 6,
  // "Seit wann wach"-Schwelle: Minuten seit dem Nachtende laut Geraet.
  wakeWachMinuten: 20,
  // Absolute Untergrenze — davor geht NIE eine Nachricht raus, auch nicht
  // ueber die Fruehstarter-Ausnahme.
  wakeNachtSchutzStunde: 4,
  // Fruehstarter-Ausnahme (vor wakeFruehestensStunde) nur, wenn mindestens
  // so viele Stunden geschlafen wurde — schliesst naechtliches Kurz-Aufwachen aus.
  wakeMinSchlafFruehstart: 5,
  // OBERGRENZE des Morgenfensters, in Stunden ab dem Zeitpunkt, ab dem gesendet
  // werden duerfte (Wunschzeit bzw. Nachtende).
  //
  // Warum das noetig wurde: die Zeitpruefung war bis hierher NUR eine
  // Untergrenze. War die Wunschzeit einmal ueberschritten, galt sie den ganzen
  // Tag — in Produktion belegt durch eine "Morgennachricht" um 22:07 Uhr bei
  // eingestellten 07:00 und eine um 12:54. Eine Morgennachricht am Abend ist
  // schlechter als gar keine: sie ist inhaltlich falsch (sie plant den Tag, der
  // vorbei ist) und untergraebt das Vertrauen in alle anderen Nachrichten.
  wakeFensterStunden: 4,
  wakeMorgenEndeStunde: 12,
  wakeLetzteChanceMinuten: 60,
  // 1 = Werkzeuge erst bei Bedarf laden, 0 = alle Definitionen mitschicken.
  //
  // UMGESTELLT am 18.08.2026 von 1 auf 0. Nachladen spart gemessen rund 4'000
  // Tokens pro Nachricht — auf DeepSeek Flash sind das 0.0003 $. Dagegen steht
  // ein struktureller Nachteil: ein Werkzeug, das die Suche nicht findet,
  // existiert fuer das Modell nicht, und ob es sucht, ist nicht garantiert.
  // Fuer einen Drittelrappen ist das der falsche Handel.
  //
  // Betrifft ohnehin nur Anthropic-Modelle: bei OpenRouter ist Nachladen hart
  // aus, weil das Such-Werkzeug ein SERVER-Werkzeug von Anthropic ist.
  werkzeugeNachladen: 0,

  // 0 = aus der Datenbankverbindung ableiten (lib/fanout.ts).
  //
  // Bewusst KEINE feste Zahl als Vorgabe: die Obergrenze haengt daran, welcher
  // Pooler produktiv laeuft, und das steht in einer Umgebungsvariable, die
  // niemand hier sieht. Ein eingetragener Wert waere genau dann falsch, wenn
  // er weh tut — naemlich nach einem Wechsel auf den kleineren Pooler.
  //
  // Ein gesetzter Wert darf nur SENKEN. So ist die Einstellung eine Bremse und
  // kann nie zum Ausfallgrund werden.
  fanoutMax: 0,
};

/** Kurzbeschreibung je Stellschraube — wird auf /admin angezeigt. */
export const EINSTELLUNGS_TEXTE: Record<keyof EngineSettings, { label: string; hilfe: string; einheit: string }> = {
  bemerkenswertDauerFaktor: {
    label: "Training gilt als lang ab",
    hilfe: "Vielfaches der eigenen Durchschnittsdauer, ab dem eine Einheit eine Einordnung durch die KI bekommt.",
    einheit: "×",
  },
  bemerkenswertDistanzFaktor: {
    label: "Training gilt als weit ab",
    hilfe: "Vielfaches der eigenen Durchschnittsdistanz.",
    einheit: "×",
  },
  tsbStarkErmuedet: {
    label: "Form gilt als stark ermüdet ab",
    hilfe: "TSB-Wert (Fitness minus Ermüdung). Darunter empfiehlt der Coach keine zusätzliche harte Einheit.",
    einheit: "TSB",
  },
  langePauseTage: {
    label: "Trainingspause gilt als lang ab",
    hilfe: "Die erste Einheit nach so vielen Tagen bekommt eine Einordnung.",
    einheit: "Tage",
  },
  langeEinheitMin: {
    label: "Einheit gilt als lang ab",
    hilfe:
      "Nur lange, harte oder auffällige Einheiten lösen nach dem Training eine Nachricht aus (5.12). Kleiner = mehr Nachrichten.",
    einheit: "Min",
  },
  rhrHinweisDelta: { label: "Ruhepuls — Hinweis ab", hilfe: "bpm über der eigenen Norm.", einheit: "bpm" },
  rhrAlarmDelta: { label: "Ruhepuls — Alarm ab", hilfe: "bpm über der eigenen Norm. Löst eine Nachricht aus.", einheit: "bpm" },
  rhrAbsolutAlarm: { label: "Ruhepuls — Alarm absolut", hilfe: "Unabhängig von der Norm, falls Vergleichswerte fehlen.", einheit: "bpm" },
  hrvHinweisSd: { label: "HRV — Hinweis ab", hilfe: "Standardabweichungen unter der eigenen Norm.", einheit: "SD" },
  hrvAlarmSd: { label: "HRV — Alarm ab", hilfe: "Standardabweichungen unter der Norm. Löst eine Nachricht aus.", einheit: "SD" },
  schlafHinweisH: { label: "Schlaf — Hinweis unter", hilfe: "Stunden.", einheit: "h" },
  schlafAlarmH: { label: "Schlaf — Alarm unter", hilfe: "Stunden. Löst eine Nachricht aus.", einheit: "h" },
  wakeGeduldStunden: {
    label: "Warten auf Schlafdaten",
    hilfe: "Wie lange nach der Wunschzeit auf einen fertigen Schlafwert gewartet wird, bevor ohne ihn gesendet wird.",
    einheit: "h",
  },
  wakeStabilMinuten: {
    label: "Schlafwert gilt als fertig nach",
    hilfe: "So lange muss der Wert unverändert bleiben. Verhindert Nachrichten über einen Zwischenstand.",
    einheit: "Min",
  },
  memoryBasisAnzahl: { label: "Erinnerungen je Nachricht", hilfe: "Grundmenge ohne konkrete Frage. Gilt nur für teure Modelle — ein günstiges bekommt das ganze Gedächtnis (siehe kontextVollFuer in lib/llm/modelle.ts).", einheit: "Einträge" },
  memoryTrefferAnzahl: { label: "Zusätzlich bei Stichworttreffer", hilfe: "Wenn die Frage konkrete Begriffe enthält.", einheit: "Einträge" },
  memoryMaxZeichen: { label: "Länge je Erinnerung", hilfe: "Längere Einträge werden gekürzt. Gilt nur für teure Modelle — ein günstiges bekommt das ganze Gedächtnis (siehe kontextVollFuer in lib/llm/modelle.ts).", einheit: "Zeichen" },
  memoryBudgetZeichen: {
    label: "Gedächtnis-Block insgesamt",
    hilfe: "Harte Obergrenze für alle Erinnerungen zusammen. Gilt nur für teure Modelle — ein günstiges bekommt das ganze Gedächtnis (siehe kontextVollFuer in lib/llm/modelle.ts).",
    einheit: "Zeichen",
  },
  ernaehrungKalorienAnteil: {
    label: "Ernährung — Hinweis unter",
    hilfe: "Anteil des Tagesbedarfs an Kalorien. Darunter meldet sich der Coach am Abend, darüber gar nicht (und kostet nichts). 0.75 = 75 %.",
    einheit: "Anteil",
  },
  ernaehrungKohlenhydratAnteil: {
    label: "Kohlenhydrate — Hinweis unter",
    hilfe: "Anteil des Tagesbedarfs an Kohlenhydraten. Gleiche Wirkung wie die Zeile darüber.",
    einheit: "Anteil",
  },
  wakeFruehestensStunde: {
    label: "Nie vor dieser Uhrzeit",
    hilfe: "Gilt für Athleten ohne eigene Wunschzeit. Darunter greift nur noch die Frühstarter-Ausnahme (Nacht abgeschlossen, genug Schlaf, lange genug wach).",
    einheit: "Uhr",
  },
  postWorkoutNurBeiAuffaelligkeit: {
    label: "Rückmeldung nur bei Auffälligkeit",
    hilfe:
      "0 = nach jeder Einheit schreibt der Coach (Vorgabe). 1 = nur bei harter/langer Einheit, Abweichung vom Plan oder vom eigenen Schnitt, unruhiger Ausführung oder erster Einheit nach einer Pause — spart rund einen Modellaufruf pro Training, ein lockerer Dauerlauf bleibt dann still.",
    einheit: "0/1",
  },
  wakeWachMinuten: {
    label: "Gilt als aufgestanden nach",
    hilfe: "Minuten seit dem Nachtende laut Gerät. Erst danach geht die Morgennachricht raus — wer sich nochmal hinlegt, bekommt vom Gerät ein neues Nachtende.",
    einheit: "Min",
  },
  wakeNachtSchutzStunde: {
    label: "Absolute Nachtgrenze",
    hilfe: "Vor dieser Stunde geht NIE eine Nachricht raus, auch nicht über die Frühstarter-Ausnahme — Schutz gegen nächtliches Kurz-Aufwachen.",
    einheit: "Uhr",
  },
  wakeMinSchlafFruehstart: {
    label: "Frühstart erst ab Schlafdauer",
    hilfe: "Die Frühstarter-Ausnahme (Nachricht vor der normalen Untergrenze) greift nur, wenn mindestens so viele Stunden geschlafen wurde.",
    einheit: "h",
  },
  wakeFensterStunden: {
    label: "Morgenfenster schliesst nach",
    hilfe: "Stunden ab dem frühestmöglichen Sendezeitpunkt (Wunschzeit bzw. Nachtende). Danach kommt heute keine Morgennachricht mehr — eine solche um 22 Uhr ist schlechter als gar keine, weil sie einen Tag plant, der vorbei ist.",
    einheit: "h",
  },
  wakeMorgenEndeStunde: {
    label: "Morgennachricht spätestens um",
    hilfe: "Bis zu dieser Ortszeit ist eine Morgennachricht IMMER noch erlaubt, auch wenn Garmin die Nacht erst spät final geschrieben hat. Ohne diese Grenze kam bei spät finalisierten Nächten gar nichts mehr — am 08.08. bei zwei von drei Athleten. Wer länger schläft, bekommt sein volles Fenster ab dem Aufstehen trotzdem.",
    einheit: "Uhr",
  },
  wakeLetzteChanceMinuten: {
    label: "Notbremse greift vor Fensterende",
    hilfe: "Liegen bis dahin keine vollständigen Schlafdaten vor, geht die Morgennachricht OHNE Schlafzahlen raus — lieber unvollständig als gar nicht. Vorher feuerte sie stur 3 Stunden nach der Untergrenze und nahm dem Gerät damit die Chance, die Nacht noch final zu schreiben.",
    einheit: "Min",
  },
  // ACHTUNG BEIM EINSCHALTEN: der System-Prompt (lib/coach.ts, Abschnitt
  // "## Deine Werkzeuge") sagt dem Coach, dass ALLE Werkzeuge geladen sind.
  // Das stimmt bei 0. Auf 1 muesste dort stattdessen der Hinweis auf das
  // Such-Werkzeug stehen — sonst weiss der Coach nicht, dass er suchen muss.
  //
  // Umgekehrt war es vier Tage lang falsch herum: defer_loading wurde am
  // 18.08. abgeschaltet, der Prompt behauptete aber weiter, nur
  // edit_planned_workouts sei geladen und alles andere muesse gesucht werden
  // — ueber ein Werkzeug, das gar nicht mehr mitgeschickt wurde.
  werkzeugeNachladen: {
    label: "Werkzeuge erst bei Bedarf laden",
    hilfe: "1 = nur die drei täglich gebrauchten Werkzeuge gehen immer mit, den Rest holt sich der Coach über die Suche (spart rund 4'000 Tokens pro Nachricht). 0 = alle Definitionen immer mitschicken, falls der Coach ein Werkzeug nicht findet.",
    einheit: "1/0",
  },
  fanoutMax: {
    label: "Athleten gleichzeitig bearbeiten",
    hilfe:
      "0 = aus der Datenbankverbindung ableiten (empfohlen). 1 = sequenziell wie früher, der Rückweg wenn etwas klemmt. Höhere Werte bremsen nur, sie können die Ableitung nicht überschreiten.",
    einheit: "Bahnen",
  },
};

/**
 * Plausibilitaetsbereich je Schwelle.
 *
 * Stand FRUEHER in lib/adminActions.ts und griff damit nur beim Speichern
 * ueber das Formular. Ein Wert, der auf anderem Weg in die Zeile kommt — per
 * SQL von Hand, aus einem aelteren Deployment mit weiteren Grenzen, oder weil
 * eine Grenze spaeter verengt wurde — galt dauerhaft und ohne Warnung.
 *
 * Die Pruefung sass damit an der falschen Stelle: eine vertippte Null bei
 * "Schlaf-Alarm unter" schaltet den Alarm still ab, und genau das soll sie
 * verhindern. Jetzt wird beim LESEN geprueft — dort, wo der Wert wirkt.
 */
export const GRENZEN: Record<keyof EngineSettings, [number, number]> = {
  bemerkenswertDauerFaktor: [1.05, 5],
  bemerkenswertDistanzFaktor: [1.05, 5],
  tsbStarkErmuedet: [-100, 0],
  langePauseTage: [2, 60],
  // Nur 0 oder 1 — ein Schalter, keine Schwelle.
  postWorkoutNurBeiAuffaelligkeit: [0, 1],
  langeEinheitMin: [30, 300],
  rhrHinweisDelta: [1, 30],
  rhrAlarmDelta: [2, 40],
  rhrAbsolutAlarm: [60, 160],
  hrvHinweisSd: [0.5, 5],
  hrvAlarmSd: [0.5, 6],
  schlafHinweisH: [1, 10],
  schlafAlarmH: [0.5, 9],
  wakeGeduldStunden: [0, 12],
  wakeStabilMinuten: [0, 240],
  memoryBasisAnzahl: [1, 100],
  memoryTrefferAnzahl: [0, 100],
  memoryMaxZeichen: [100, 5000],
  memoryBudgetZeichen: [200, 40000],
  ernaehrungKalorienAnteil: [0.1, 1],
  ernaehrungKohlenhydratAnteil: [0.1, 1],
  wakeFruehestensStunde: [0, 12],
  wakeWachMinuten: [0, 180],
  wakeNachtSchutzStunde: [0, 8],
  wakeMinSchlafFruehstart: [0, 10],
  // Unter 1 h waere das Fenster praktisch immer zu (der Cron laeuft nicht
  // sekundengenau), ueber 12 h waere es keine Morgennachricht mehr.
  wakeFensterStunden: [1, 12],
  wakeMorgenEndeStunde: [8, 18],
  wakeLetzteChanceMinuten: [15, 240],
  werkzeugeNachladen: [0, 1],
  fanoutMax: [0, 16],
};

// Kurzer Zwischenspeicher im Prozess — bewusst, und mit zwei Sicherungen.
//
// Die Engines fragen diese Werte mehrfach pro Lauf ab; ohne Cache waere das
// eine Datenbankrunde je Frage. Auf Vercel hat jede Invocation ihren eigenen
// Speicher, ein veralteter Stand lebt also hoechstens 60 Sekunden und nur in
// einer Instanz. Und wer auf /admin schreibt, ruft leereEngineSettings() —
// fuer die eigene Instanz wirkt eine Aenderung damit sofort.
//
// Faellt die Abfrage aus, gelten die Code-Vorgaben statt eines Absturzes: die
// Engines duerfen nie daran scheitern, dass eine Einstellung nicht lesbar war.
let cache: { at: number; werte: Required<EngineSettings> } | null = null;
const CACHE_MS = 60_000;

/** Aktuelle Werte, mit den Code-Vorgaben aufgefüllt. Kurz zwischengespeichert. */
export async function ladeEngineSettings(): Promise<Required<EngineSettings>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.werte;
  let gespeichert: EngineSettings = {};
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, ENGINE_SETTINGS_ID)).limit(1);
    gespeichert = row?.settings ?? {};
  } catch {
    // Tabelle noch nicht migriert oder DB kurz weg: Vorgaben verwenden. Die
    // Engines dürfen daran nie scheitern.
  }
  const werte = { ...STANDARD_ENGINE_SETTINGS };
  for (const [key, value] of Object.entries(gespeichert)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    // Ein Schluessel, den der Code nicht mehr kennt, wurde bisher uebernommen
    // UND beim naechsten Speichern zurueckgeschrieben — eine abgeschaffte
    // Stellschraube ueberlebte damit jede Aenderung und sah bei der naechsten
    // Ursachensuche aus, als waere sie noch aktiv. Dasselbe Muster wie
    // saeubere() in lib/llm/modellWahl.ts.
    if (!(key in STANDARD_ENGINE_SETTINGS)) continue;
    const [min, max] = GRENZEN[key as keyof EngineSettings];
    if (value < min || value > max) {
      console.warn(
        `engineSettings: ${key} = ${value} liegt ausserhalb von ${min}-${max} — Code-Vorgabe ${
          (STANDARD_ENGINE_SETTINGS as Record<string, number>)[key]
        } wird verwendet.`,
      );
      continue;
    }
    (werte as Record<string, number>)[key] = value;
  }
  cache = { at: Date.now(), werte };
  return werte;
}

/**
 * Speichert NUR die Abweichungen von den Code-Vorgaben.
 *
 * WARUM NICHT EINFACH ALLES: das Formular auf /admin fuellt jedes Feld mit
 * dem aktuellen Wert vor, ein Speichern schickt also IMMER alle Schluessel
 * zurueck. Wurde das Ergebnis unveraendert abgelegt, war ab diesem Moment
 * jede Code-Vorgabe von der gespeicherten Zeile ueberstimmt — dauerhaft und
 * unsichtbar. In Produktion ist genau das passiert: die Zeile vom 08.08.
 * trug 27 Schluessel, und vier spaeter im Code angehobene Werte
 * (memoryBudgetZeichen 600 statt 2000, memoryBasisAnzahl 6 statt 10,
 * memoryMaxZeichen 200 statt 400, werkzeugeNachladen 1 statt 0) wirkten nie.
 *
 * Jetzt bleibt in der Zeile nur, was der Betreiber tatsaechlich anders will.
 * Alles andere folgt weiterhin dem Code — so, wie es die Oberflaeche mit
 * ihrem "· Vorgabe: X" ohnehin behauptet.
 */
export async function speichereEngineSettings(patch: EngineSettings, updatedBy: string): Promise<void> {
  const aktuell = await ladeEngineSettings();
  const zusammen: EngineSettings = { ...aktuell, ...patch };
  const neu: EngineSettings = {};
  for (const [key, wert] of Object.entries(zusammen)) {
    if (typeof wert !== "number" || !Number.isFinite(wert)) continue;
    if (wert === (STANDARD_ENGINE_SETTINGS as Record<string, number>)[key]) continue;
    (neu as Record<string, number>)[key] = wert;
  }
  await db
    .insert(engineSettings)
    .values({ id: ENGINE_SETTINGS_ID, settings: neu, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: neu, updatedBy, updatedAt: new Date() },
    });
  cache = null;
}

/**
 * Setzt alle Schwellen auf die Code-Vorgaben zurueck, indem die gespeicherte
 * Zeile GELEERT wird.
 *
 * Frueher schrieb dieser Weg STANDARD_ENGINE_SETTINGS in die Zeile — der
 * Knopf mit der Aufschrift "zurueck auf die Vorgaben aus dem Code" erzeugte
 * damit genau den Zustand, in dem der Code nichts mehr zu sagen hat: 29
 * eingefrorene Zahlen, die jede kuenftige Aenderung ueberstimmen.
 */
export async function leereEngineSettings(updatedBy: string): Promise<void> {
  await db
    .insert(engineSettings)
    .values({ id: ENGINE_SETTINGS_ID, settings: {}, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: {}, updatedBy, updatedAt: new Date() },
    });
  cache = null;
}

export async function engineSettingsMeta(): Promise<{ updatedAt: Date | null; updatedBy: string | null }> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, ENGINE_SETTINGS_ID)).limit(1);
    return { updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
  } catch {
    return { updatedAt: null, updatedBy: null };
  }
}
