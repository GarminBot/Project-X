// Die Schrittstruktur als Intervals.icu-Text — das Format, in dem
// Intervals.icu ein Training WIRKLICH versteht.
//
// WARUM TEXT UND NICHT `workout_doc`: das JSON-Feld existiert, hat aber kein
// dokumentiertes Schema, und ein Nutzer hat am 08.09.2026 dasselbe Training
// auf beiden Wegen geschickt und die erzeugte FIT-Datei verglichen — ueber
// `workout_doc` kamen 0 Schritte heraus, ueber `description` alle 8 samt
// Tempovorgaben. Der Moderator dazu: „You should use the description field."
// Intervals baut `workout_doc` selbst aus dem Text.
// forum.intervals.icu/t/…/132326
//
// DREI FALLEN, JEDE EINZELNE ERZEUGT EIN FALSCHES TRAINING STATT EINES FEHLERS:
//
//  1. `m` HEISST MINUTEN, NICHT METER. Ein Schritt „800m" waere ein
//     800-MINUTEN-Schritt — dreizehn Stunden, und niemand sieht es als Fehler.
//     Meter heissen `mtr`. (David, forum.intervals.icu/t/…/9973: „I added some
//     more distance units: miles, mile, mtr, meters, yrd, yards, y".)
//  2. ABSOLUTE PULSWERTE GIBT ES NICHT. Intervals kennt nur Prozent — `% LTHR`
//     vom Schwellenpuls, `% HR` vom Maximalpuls. Wer bpm schreibt, bekommt
//     entweder nichts oder etwas anderes. (David,
//     forum.intervals.icu/t/…/72460: „You need to specify the HR range in % of
//     threshold HR. This is so workouts are portable between athletes.")
//  3. PACE STEHT LANGSAM-SCHNELL. In allen belegten Beispielen ist die erste
//     Zahl die langsamere (`7:15-7:00/km`). Unsere Ziele fuehren min/max in
//     Min/km, wo `min` die SCHNELLERE Vorgabe ist — die Reihenfolge dreht sich
//     also um. Dieselbe Umkehr wie bei Garmin und FIT.
//
// Was hier NICHT geraten wird: ein Schritt ohne Dauer und ohne Distanz. Die
// DSL hat dafuer keine belegte Form; `offeneSchritte: false` laesst die
// Abbildung das melden, statt dass hier etwas erfunden wird.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStepTarget } from "@/db/schema";
import { schwellenFuer, type Schwellen, type Verlust } from "./abbildung";
import type { Faehigkeiten } from "./faehigkeiten";

export const INTERVALS: Faehigkeiten = {
  kennung: "intervals",
  label: "Intervals.icu",
  // Puls steht hier drin, obwohl Intervals keine bpm kennt: wir rechnen sie in
  // Prozent des Schwellenpulses um. Fehlt der Schwellenpuls, meldet der
  // Textbauer den Verlust — er faellt nicht still weg.
  ziele: new Set(["heart_rate", "power", "pace"] as const),
  struktur: true,
  // „Create repeats by including '6x' or whatever in the line before a set of
  // steps." (David, forum.intervals.icu/t/workout-builder/1163)
  wiederholungen: true,
  blockname: true,
  // Der Text vor der Dauer wird der Schritt-Text. Eine Laengengrenze ist
  // NICHT dokumentiert; 60 Zeichen sind unsere eigene Vorsicht, damit eine
  // Zeile lesbar bleibt.
  schrittname: { maxZeichen: 60 },
  offeneSchritte: false,
  terminieren: true,
  // `start_date_local` traegt eine Uhrzeit: "2026-09-12T17:00:00".
  uhrzeit: true,
  // upsert ueber external_id, dazu bulk-delete ueber dieselbe Kennung.
  aendernLoeschen: true,
};

/**
 * Sportart → Intervals-Typ.
 *
 * Das Vokabular stammt aus `SportInfo.type` der OpenAPI-Spezifikation. Was
 * dort nicht steht, landet auf „Workout" statt auf einer geratenen
 * Bezeichnung — dieselbe Vorsicht wie bei den Garmin-Sportart-IDs.
 */
const SPORT_TYP: Record<WatchSport, string> = {
  running: "Run",
  cycling: "Ride",
  swimming: "Swim",
  walking: "Walk",
  hiking: "Hike",
  strength: "WeightTraining",
  cardio: "Workout",
  hiit: "Workout",
  yoga: "Yoga",
  pilates: "Workout",
  rowing: "Rowing",
  elliptical: "Workout",
  other: "Workout",
};

export function intervalsSportTyp(sport: WatchSport): string {
  return SPORT_TYP[sport] ?? "Workout";
}

/** Sekunden als Dauer — ganze Minuten als `10m`, alles andere als Sekunden. */
function dauer(minuten: number): string {
  const sek = Math.max(1, Math.round(minuten * 60));
  return sek % 60 === 0 ? `${sek / 60}m` : `${sek}s`;
}

/** Min/km als `4:05`. */
function pace(minProKm: number): string {
  const sek = Math.round(minProKm * 60);
  const m = Math.floor(sek / 60);
  const s = sek % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Ein Schrittname ist nur dann sicher, wenn der Parser ihn nicht fuer eine
 * Vorgabe halten kann.
 *
 * Der Text vor der Dauer wird zum Schritt-Text — steht darin etwas wie
 * „6x800m" oder „200w", liest Intervals es als Angabe und der Schritt wird ein
 * anderer. Eine Zahl allein ist harmlos („Zone 2 locker"), eine Zahl
 * unmittelbar vor einer Einheit nicht.
 */
export function nameIstSicher(name: string): boolean {
  return !/\d\s*(m|s|h|w|%|km|mi|mtr|rpm|x)\b/i.test(name);
}

type ZielErgebnis = { text: string | null; verlust: Verlust | null };

function zielText(
  t: WatchStepTarget,
  sport: WatchSport,
  schwellen: Schwellen | null | undefined,
  position: string,
): ZielErgebnis {
  if (t.type === "power") {
    const w = t.min === t.max ? `${Math.round(t.min)}w` : `${Math.round(t.min)}-${Math.round(t.max)}w`;
    return { text: w, verlust: null };
  }
  if (t.type === "pace") {
    // Langsam zuerst: die groessere Min/km-Zahl ist die langsamere Vorgabe.
    const langsam = Math.max(t.min, t.max);
    const schnell = Math.min(t.min, t.max);
    return { text: `${pace(langsam)}-${pace(schnell)}/km Pace`, verlust: null };
  }
  // Puls: nur als Prozent des Schwellenpulses ausdrueckbar.
  const lthr = schwellenFuer(sport, schwellen).lthr;
  if (!lthr || lthr <= 0) {
    return {
      text: null,
      verlust: {
        art: "ziel-entfaellt",
        text: `${position}: das Pulsziel ${Math.round(t.min)}-${Math.round(t.max)} bpm kommt nicht mit — Intervals.icu rechnet Puls nur in Prozent des Schwellenpulses, und der ist bei dir nicht hinterlegt.`,
      },
    };
  }
  const von = Math.round((t.min / lthr) * 100);
  const bis = Math.round((t.max / lthr) * 100);
  return { text: von === bis ? `${von}% LTHR` : `${von}-${bis}% LTHR`, verlust: null };
}

function schrittZeile(
  step: WatchSingleStep,
  sport: WatchSport,
  schwellen: Schwellen | null | undefined,
  position: string,
  verluste: Verlust[],
): string | null {
  const teile: string[] = [];

  const name = step.description?.trim();
  if (name) {
    if (nameIstSicher(name)) {
      teile.push(name);
    } else {
      verluste.push({
        art: "schrittname-gekuerzt",
        text: `${position}: der Schrittname „${name}“ kommt nicht mit — Intervals.icu wuerde die Zahl darin als Vorgabe lesen.`,
      });
    }
  }

  if (step.durationMinutes != null && step.durationMinutes > 0) {
    teile.push(dauer(step.durationMinutes));
  } else if (step.distanceMeters != null && step.distanceMeters > 0) {
    // `mtr`, NIEMALS `m` — siehe Falle 1 im Dateikopf.
    teile.push(`${Math.round(step.distanceMeters)}mtr`);
  } else {
    // Ohne Mass gibt es keine belegte Form. Die Abbildung faengt das vorher ab
    // (offeneSchritte: false); hier bleibt der Schritt lieber weg als geraten.
    return null;
  }

  if (step.target) {
    const z = zielText(step.target, sport, schwellen, position);
    if (z.verlust) verluste.push(z.verlust);
    if (z.text) teile.push(z.text);
  }

  return `- ${teile.join(" ")}`;
}

export type IntervalsText = { text: string; verluste: Verlust[] };

/**
 * Der komplette `description`-Text einer Einheit.
 *
 * Die Prosa des Coachs steht als Kopfzeile davor. Intervals liest Zeilen ohne
 * `-` als Text-Hinweis; im schlimmsten Fall haengt sie am ersten Schritt statt
 * ueber dem Ganzen. Sie wegzulassen waere der groessere Verlust — die
 * Schrittzeilen sind durch ihr `-` eindeutig und koennen davon nicht kaputt
 * gehen.
 */
export function baueIntervalsText(
  plan: WatchPlan,
  beschreibung: string | null | undefined,
  schwellen: Schwellen | null | undefined,
): IntervalsText {
  const verluste: Verlust[] = [];
  const zeilen: string[] = [];

  const kopf = (beschreibung ?? "")
    .replace(/\s+/g, " ")
    .trim()
    // Eine Prosa-Zeile, die mit "-" beginnt, waere eine Schrittzeile.
    .replace(/^-+\s*/, "")
    .slice(0, 200);
  if (kopf) {
    zeilen.push(kopf, "");
  }

  plan.steps.forEach((step, i) => {
    const position = `Schritt ${i + 1}`;
    if (step.kind === "single") {
      const z = schrittZeile(step, plan.sport, schwellen, position, verluste);
      if (z) zeilen.push(z);
      return;
    }
    // Wiederholungsblock: Kopfzeile mit "<Name> <n>x", davor und danach leer.
    const blockname = step.description?.trim();
    const sicher = blockname && nameIstSicher(blockname) ? blockname : null;
    if (blockname && !sicher) {
      verluste.push({
        art: "blockname",
        text: `${position}: der Blockname „${blockname}“ kommt nicht mit — Intervals.icu wuerde die Zahl darin als Vorgabe lesen.`,
      });
    }
    if (zeilen.length > 0 && zeilen[zeilen.length - 1] !== "") zeilen.push("");
    zeilen.push(`${sicher ? `${sicher} ` : ""}${step.iterations}x`);
    step.steps.forEach((kind, j) => {
      const z = schrittZeile(kind, plan.sport, schwellen, `${position}.${j + 1}`, verluste);
      if (z) zeilen.push(z);
    });
    zeilen.push("");
  });

  // Kein leerer Abschluss und keine doppelten Leerzeilen.
  const text = zeilen.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, verluste };
}
