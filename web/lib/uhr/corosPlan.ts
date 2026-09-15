// COROS' Workout-JSON — das Format der Training-Plan-API (6.1/6.3).
//
// QUELLE: COROS API Reference V2.1.1 (September 2026), Abschnitt 6.1
// "Description of the Workout's structure" und "Notes about the Structure's
// format". Jeder Feldname hier steht dort woertlich; die Beispiele der
// Referenz sind in tests/corosPlan.test.mjs nachgebaut.
//
// WAS DIESE DATEI IST: der reine Formatbauer, ohne Netz. Die Anbindung liegt
// in lib/uhr/corosZiel.ts, der Transport in lib/corosSchreiben.ts.
//
// ── VIER ENTSCHEIDUNGEN, JEDE AUS DER REFERENZ ─────────────────────────────
//
// 1. ZIELE ABSOLUT, NICHT IN PROZENT. COROS kennt beides: PercentOfThresholdHr
//    (dann MUSS ThresholdHr am Schritt stehen) und RangeOfThresholdHr in bpm.
//    Wir schreiben die Range-Formen (bpm, Watt, m/s) — die gelten auf der Uhr
//    unabhaengig davon, welche Schwelle dort hinterlegt ist, und unser Plan
//    traegt ohnehin absolute Baender. Die Schwellenfelder gehen trotzdem mit
//    (0, wenn unbekannt), weil jedes Beispiel der Referenz sie fuehrt.
// 2. NUR FUENF TRAININGSARTEN: swim, bike, run, strength, trailRun. Yoga,
//    Rudern, Crosstrainer lassen sich nicht ausdruecken — dann `unmoeglich`,
//    kein geratenes "run".
// 3. ZIELE NUR BEI RAD UND LAUFEN. Die Einheiten-Liste der Referenz nennt fuer
//    jede Puls-/Watt-/Pace-Vorgabe ausdruecklich WorkoutType in ["bike",
//    "run", "trailRun"]; Kraft kennt nur Gewicht, Schwimmen nur den Schlag.
//    Ein Ziel an einem Kraftschritt faellt deshalb sichtbar weg (Verlust),
//    statt einen 5001-Parameterfehler zu erzeugen.
// 4. `RangeOfCandence` — so, mit Tippfehler, steht es in der Referenz. Wir
//    setzen keine Kadenzziele, aber wer es je tut: die Schreibweise ist
//    COROS' Vertrag, nicht unserer.
//
// Die Beispiele schreiben Id und TotalTime als ZEICHENKETTEN ("277248",
// "2660"), obwohl die Tabelle int bzw. float sagt. Wir folgen den Beispielen —
// das sind die einzigen belegt akzeptierten Rumpfe.

import type { WatchPlan, WatchSingleStep, WatchStepTarget } from "@/db/schema";
import type { Schwellen, Verlust } from "./abbildung";
import type { Faehigkeiten, ZielTyp } from "./faehigkeiten";

export const COROS: Faehigkeiten = {
  kennung: "coros",
  label: "COROS",
  ziele: new Set<ZielTyp>(["heart_rate", "power", "pace"]),
  struktur: true,
  // Type "Repetition" mit Steps — eine Ebene, deckungsgleich mit WatchPlan.
  wiederholungen: true,
  // Das Repetition-Beispiel traegt keinen Name; ob einer angezeigt wuerde, ist
  // nicht belegt. Nicht behaupten.
  blockname: false,
  // Keine dokumentierte Grenze; 40 Zeichen sind unsere Vorsicht fuer das
  // Uhrendisplay.
  schrittname: { maxZeichen: 40 },
  // Length Unit "EndManually" — der Schritt laeuft, bis der Athlet weiterdrueckt.
  offeneSchritte: true,
  terminieren: true,
  // StartTime "local timezone" ist ein optionales Feld der Einheit.
  uhrzeit: true,
  aendernLoeschen: true,
};

export type CorosLength = { Unit: "Second" | "Meter" | "Reps" | "EndManually" | "Repetition"; Value?: number };
export type CorosTarget =
  | { Unit: "RangeOfThresholdHr" | "RangeOfFtp" | "RangeOfThresholdSpeed"; MinValue: number; MaxValue: number }
  | Record<string, never>[];
export type CorosStep = {
  IntensityClass: "WarmUp" | "CoolDown" | "Active" | "Rest";
  Name: string;
  Description: string;
  Ftp: number;
  ThresholdHr: number;
  ThresholdSpeed: number;
  Length: CorosLength;
  Type: "Step";
  IntensityTarget: CorosTarget;
};
export type CorosRepetition = { Type: "Repetition"; Length: { Unit: "Repetition"; Value: number }; Steps: CorosStep[] };
export type CorosWorkout = {
  Id: string;
  Title: string;
  Description: string;
  LastModifiedDate: string;
  TotalTime: string;
  WorkoutDay: string;
  WorkoutType: "run" | "bike" | "swim" | "strength" | "trailRun";
  StartTime?: string;
  Structure: (CorosStep | CorosRepetition)[];
};

const KLASSE: Record<WatchSingleStep["stepType"], CorosStep["IntensityClass"]> = {
  warmup: "WarmUp",
  interval: "Active",
  recovery: "Rest",
  cooldown: "CoolDown",
  rest: "Rest",
};

const NAME: Record<WatchSingleStep["stepType"], string> = {
  warmup: "Aufwärmen",
  interval: "Belastung",
  recovery: "Erholung",
  cooldown: "Auslaufen",
  rest: "Pause",
};

/** Unsere Trainingsart -> COROS' WorkoutType, oder null, wenn es keine gibt. */
export function corosWorkoutType(sport: WatchPlan["sport"]): CorosWorkout["WorkoutType"] | null {
  switch (sport) {
    case "running":
    case "walking":
    case "hiking":
      return "run";
    case "cycling":
      return "bike";
    case "swimming":
      return "swim";
    case "strength":
    case "hiit":
      return "strength";
    default:
      return null;
  }
}

/** min/km -> m/s, zwei Stellen. Die SCHNELLERE Pace ist die HOEHERE Geschwindigkeit. */
export function mps(minProKm: number): number {
  return Math.round((1000 / (minProKm * 60)) * 100) / 100;
}

function ziel(t: WatchStepTarget): CorosTarget {
  if (t.type === "heart_rate") return { Unit: "RangeOfThresholdHr", MinValue: Math.round(t.min), MaxValue: Math.round(t.max) };
  if (t.type === "power") return { Unit: "RangeOfFtp", MinValue: Math.round(t.min), MaxValue: Math.round(t.max) };
  return { Unit: "RangeOfThresholdSpeed", MinValue: mps(Math.max(t.min, t.max)), MaxValue: mps(Math.min(t.min, t.max)) };
}

/**
 * Eine stabile, positive 31-Bit-Kennung aus der uuid der geplanten Einheit
 * (FNV-1a). COROS will einen int; unsere Kennung ist eine uuid. Abgeleitet
 * statt gezaehlt, damit derselbe Tag immer dieselbe Id ergibt — ein zweiter
 * Push trifft dann denselben Eintrag (6.3 ist ein Upsert), auch wenn unsere
 * Buchhaltung in watch_ziele verlorenginge.
 */
export function corosWorkoutId(plannedWorkoutId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < plannedWorkoutId.length; i++) {
    h ^= plannedWorkoutId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return String((h % 2147483646) + 1);
}

export type CorosBauErgebnis = { ok: true; workout: CorosWorkout; verluste: Verlust[]; sekunden: number } | { ok: false; error: string };

/** "2026-09-15T21:05:00" — ohne Zone, wie die Beispiele. */
function jetztText(d = new Date()): string {
  return d.toISOString().slice(0, 19);
}

export function baueCorosWorkout(
  plan: WatchPlan,
  o: {
    plannedWorkoutId: string;
    title: string;
    beschreibung?: string;
    datum: string;
    startTime?: string | null;
    schwellen: Schwellen | null;
    jetzt?: Date;
  },
): CorosBauErgebnis {
  const typ = corosWorkoutType(plan.sport);
  if (!typ) {
    return {
      ok: false,
      error: `COROS kennt nur Laufen, Rad, Schwimmen und Kraft (WorkoutType run/bike/swim/strength/trailRun) — die Trainingsart "${plan.sport}" lässt sich dort nicht abbilden.`,
    };
  }
  const zieleErlaubt = typ === "run" || typ === "bike" || typ === "trailRun";
  const laeuft = typ === "run" || typ === "trailRun";
  const s = o.schwellen;
  const ftp = (laeuft ? s?.strydCpWatts : s?.ftpWatts) ?? 0;
  const lthr = (laeuft ? (s?.lthrRun ?? s?.lthrRide) : (s?.lthrRide ?? s?.lthrRun)) ?? 0;
  const thresholdSpeed = laeuft && s?.thresholdPaceMinPerKm ? mps(s.thresholdPaceMinPerKm) : 0;

  const verluste: Verlust[] = [];
  let sekunden = 0;

  const einzeln = (step: WatchSingleStep, position: string): CorosStep => {
    const zeit = step.durationMinutes != null && step.durationMinutes > 0;
    const dist = step.distanceMeters != null && step.distanceMeters > 0;
    let Length: CorosLength;
    if (zeit) {
      const sek = Math.max(1, Math.round(step.durationMinutes! * 60));
      sekunden += sek;
      Length = { Unit: "Second", Value: sek };
    } else if (dist) {
      Length = { Unit: "Meter", Value: Math.round(step.distanceMeters!) };
    } else {
      // Offener Schritt — COROS kann das ("EndManually"). Kein Fehler.
      Length = { Unit: "EndManually" };
    }
    let IntensityTarget: CorosTarget = [];
    if (step.target) {
      if (zieleErlaubt) IntensityTarget = ziel(step.target);
      else {
        verluste.push({
          art: "ziel-entfaellt",
          text: `${position}: das Ziel entfällt — COROS nimmt bei ${typ === "swim" ? "Schwimmen" : "Kraft"} keine Puls-, Watt- oder Pace-Vorgaben an (nur bei run/bike/trailRun).`,
        });
      }
    }
    const name = step.description?.trim() || NAME[step.stepType];
    return {
      IntensityClass: KLASSE[step.stepType],
      Name: name.slice(0, COROS.schrittname!.maxZeichen),
      Description: "",
      Ftp: Math.round(ftp),
      ThresholdHr: Math.round(lthr),
      ThresholdSpeed: thresholdSpeed,
      Length,
      Type: "Step",
      IntensityTarget,
    };
  };

  const Structure: (CorosStep | CorosRepetition)[] = [];
  for (const [i, st] of plan.steps.entries()) {
    const position = `Schritt ${i + 1}`;
    if (st.kind === "single") {
      Structure.push(einzeln(st, position));
      continue;
    }
    if (!Number.isInteger(st.iterations) || st.iterations < 1) {
      return { ok: false, error: `Wiederholungsblock ${position} hat eine ungültige Anzahl Wiederholungen (${st.iterations}).` };
    }
    if (!Array.isArray(st.steps) || st.steps.length === 0) {
      return { ok: false, error: `Wiederholungsblock ${position} enthält keine Schritte.` };
    }
    const vorher = sekunden;
    const Steps = st.steps.map((k, j) => einzeln(k, `${position}.${j + 1}`));
    // Die Kinder wurden einmal gezaehlt; der Block laeuft `iterations` Mal.
    sekunden = vorher + (sekunden - vorher) * st.iterations;
    Structure.push({ Type: "Repetition", Length: { Unit: "Repetition", Value: st.iterations }, Steps });
  }
  if (Structure.length === 0) return { ok: false, error: "Diese Einheit hat keine Schritte, aus denen sich ein COROS-Workout bauen liesse." };

  const startTime =
    o.startTime && /^\d{1,2}:\d{2}$/.test(o.startTime) ? `${o.datum}T${o.startTime.padStart(5, "0")}:00` : undefined;

  return {
    ok: true,
    verluste,
    sekunden,
    workout: {
      Id: corosWorkoutId(o.plannedWorkoutId),
      Title: o.title.slice(0, 100),
      Description: (o.beschreibung ?? "").slice(0, 1000),
      LastModifiedDate: jetztText(o.jetzt),
      TotalTime: String(sekunden),
      WorkoutDay: o.datum,
      WorkoutType: typ,
      ...(startTime ? { StartTime: startTime } : {}),
      Structure,
    },
  };
}
