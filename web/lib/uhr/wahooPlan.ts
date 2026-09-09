// Wahoo plan.json — das Format, in dem die Wahoo Cloud API strukturierte
// Einheiten annimmt (POST /v1/plans, danach POST /v1/workouts mit plan_id).
//
// QUELLE: "Public plan.json File Format", Wahoo, current version 1.0.0
// (https://cloud-api.wahooligan.com/docs/plan-json-format.pdf, abgerufen am
// 07.09.2026). Jeder Feldname hier steht dort woertlich; die beiden Beispiele
// des Dokuments sind in tests/uhrWahooPlan.test.mjs nachgebaut.
//
// WAS DIESE DATEI IST UND WAS NICHT: der reine Formatbauer. Er macht aus
// unserem WatchPlan das JSON, das Wahoo erwartet, ohne Netz. Die Anbindung
// selbst (OAuth-Scopes plans_write/workouts_write, Anlegen, Terminieren,
// Aendern, Loeschen, Kennungen je Zeile) ist NICHT gebaut — sie braucht eine
// Wahoo-App mit Schreibrechten und Wahoos Produktions-Review (Phase D), eine
// Tabelle fuer Kennungen je Ziel, und einen Athleten mit Wahoo, an dem sich
// das pruefen laesst. Heute hat keiner eins verbunden.
//
// DREI EIGENHEITEN, die das Dokument nennt und die hier abgebildet sind:
//   1. "repeat": exit_trigger_value ist die Zahl der Wiederholungen NACH der
//      ersten — 3x heisst Wert 2, einmal heisst Wert 0.
//   2. Es gibt nur zwei Familien: 0 = Biking, 1 = Running. Kraft, Yoga,
//      Schwimmen, Rudern lassen sich NICHT ausdruecken — dann `unmoeglich`,
//      kein geratenes Laufen.
//   3. Relative PULS- und TEMPOziele (threshold_hr, max_hr, threshold_speed)
//      gelten laut Fussnote nur fuer Laufband-Einheiten in der Wahoo-App,
//      NICHT auf ELEMNT oder RIVAL. Relative LEISTUNGSziele (ftp, map, ac, nm)
//      traegt Wahoo dagegen ohne Einschraenkung — ihr eigenes Rad-Beispiel
//      besteht ausschliesslich daraus.
//      Wir schreiben trotzdem absolut (hr in bpm, watts, speed in m/s): eine
//      absolute Zahl gilt auf jedem Geraet, waehrend `ftp` nur wirkt, wenn im
//      Header eine FTP steht ("only valid if athlete's FTP value is supplied")
//      — und die kennt nicht jeder Athlet. Wer absolut schreibt, hat einen
//      Fall weniger, in dem das Ziel still verschwindet.
//   4. "Plans played on Wahoo Bike Computers will only use the first target
//      type set in an interval." Wir setzen ohnehin genau eines je Intervall;
//      wer hier je ein zweites ergaenzt, sollte wissen, dass es auf dem
//      Radcomputer nicht ankommt.

import type { WatchPlan, WatchSingleStep, WatchStep, WatchStepTarget } from "@/db/schema";
import { offenerSchrittText, type Verlust } from "./abbildung";
import type { Faehigkeiten, ZielTyp } from "./faehigkeiten";

export const WAHOO: Faehigkeiten = {
  kennung: "wahoo",
  label: "Wahoo",
  // TARGET_TYPE absolut: hr (bpm), watts, speed (m/s). Pace wird zu speed.
  ziele: new Set<ZielTyp>(["heart_rate", "power", "pace"]),
  struktur: true,
  // exit_trigger_type "repeat" mit verschachtelten intervals.
  wiederholungen: true,
  // Das Repeat-Intervall traegt selbst einen name.
  blockname: true,
  // Keine dokumentierte Laengengrenze fuer name; die description des Plans
  // ist auf 5000 Zeichen begrenzt.
  schrittname: { maxZeichen: 80 },
  // Jedes Intervall braucht einen exit trigger (time/distance/kj) — ohne
  // Dauer oder Distanz gibt es keinen.
  offeneSchritte: false,
  // POST /v1/workouts mit starts (Zeitstempel) — Tag UND Uhrzeit.
  terminieren: true,
  uhrzeit: true,
  // PUT/DELETE /v1/plans/:id und /v1/workouts/:id; der Plan traegt external_id.
  aendernLoeschen: true,
};

export type WahooTarget = { type: "hr" | "watts" | "speed"; low: number; high: number };
export type WahooInterval = {
  name?: string;
  exit_trigger_type: "time" | "distance" | "repeat";
  exit_trigger_value: number;
  intensity_type?: "active" | "wu" | "cd" | "recover" | "rest";
  targets?: WahooTarget[];
  intervals?: WahooInterval[];
};
export type WahooPlan = {
  header: {
    name: string;
    version: "1.0.0";
    description?: string;
    duration_s?: number;
    distance_m?: number;
    workout_type_family: 0 | 1;
    workout_type_location: 0 | 1;
    ftp?: number;
  };
  intervals: WahooInterval[];
};

/** Unsere Schritt-Typen auf INTENSITY_TYPE. "interval" ist Wahoos Vorgabe "active". */
const INTENSITAET: Record<WatchSingleStep["stepType"], WahooInterval["intensity_type"]> = {
  warmup: "wu",
  interval: "active",
  recovery: "recover",
  cooldown: "cd",
  rest: "rest",
};

function familie(sport: WatchPlan["sport"]): 0 | 1 | null {
  if (sport === "cycling") return 0;
  if (sport === "running" || sport === "walking" || sport === "hiking") return 1;
  return null;
}

/** min/km -> m/s. Die SCHNELLERE Pace (kleinere Zahl) ist die HOEHERE Geschwindigkeit. */
function mps(minProKm: number): number {
  return Math.round((1000 / (minProKm * 60)) * 100) / 100;
}

function ziel(t: WatchStepTarget | undefined): WahooTarget[] | undefined {
  if (!t) return undefined;
  if (t.type === "heart_rate") return [{ type: "hr", low: Math.round(t.min), high: Math.round(t.max) }];
  if (t.type === "power") return [{ type: "watts", low: Math.round(t.min), high: Math.round(t.max) }];
  // "High must be greater than or equal to low": die langsamere Pace ist low.
  return [{ type: "speed", low: mps(Math.max(t.min, t.max)), high: mps(Math.min(t.min, t.max)) }];
}

function einzeln(step: WatchSingleStep, position: string): { ok: true; interval: WahooInterval; sekunden: number; meter: number } | { ok: false; error: string } {
  const zeit = step.durationMinutes != null && step.durationMinutes > 0;
  const dist = step.distanceMeters != null && step.distanceMeters > 0;
  if (!zeit && !dist) return { ok: false, error: offenerSchrittText(step, position) };
  const sekunden = zeit ? Math.max(1, Math.round(step.durationMinutes! * 60)) : 0;
  const meter = !zeit && dist ? Math.round(step.distanceMeters!) : 0;
  const targets = ziel(step.target);
  return {
    ok: true,
    sekunden,
    meter,
    interval: {
      ...(step.description?.trim() ? { name: step.description.trim() } : {}),
      // Dauer gewinnt, falls wider Erwarten beides gesetzt ist — dieselbe
      // Regel wie beim Garmin-Payload (lib/garminWorkouts.ts).
      exit_trigger_type: zeit ? "time" : "distance",
      exit_trigger_value: zeit ? sekunden : meter,
      intensity_type: INTENSITAET[step.stepType],
      ...(targets ? { targets } : {}),
    },
  };
}

export type WahooErgebnis =
  | { ok: true; plan: WahooPlan; verluste: Verlust[] }
  | { ok: false; error: string };

/**
 * Baut das plan.json. Gibt bei einer Sportart ausserhalb Rad/Laufen oder bei
 * einem offenen Schritt einen Fehler zurueck — nie ein halbes Dokument.
 */
export function baueWahooPlan(
  plan: WatchPlan,
  name: string,
  opts: { beschreibung?: string; indoor?: boolean; ftp?: number } = {},
): WahooErgebnis {
  const fam = familie(plan.sport);
  if (fam == null) {
    return {
      ok: false,
      error: `Wahoo kennt nur Rad und Laufen (plan.json workout_type_family 0/1) — die Trainingsart "${plan.sport}" lässt sich dort nicht abbilden.`,
    };
  }

  const verluste: Verlust[] = [];
  const intervals: WahooInterval[] = [];
  let sekunden = 0;
  let meter = 0;

  const schritt = (s: WatchStep, position: string): string | null => {
    if (s.kind === "single") {
      const e = einzeln(s, position);
      if (!e.ok) return e.error;
      intervals.push(e.interval);
      sekunden += e.sekunden;
      meter += e.meter;
      return null;
    }
    if (!Number.isInteger(s.iterations) || s.iterations < 1) return `Wiederholungsblock ${position} hat eine ungültige Anzahl Wiederholungen (${s.iterations}).`;
    if (!Array.isArray(s.steps) || s.steps.length === 0) return `Wiederholungsblock ${position} enthält keine Schritte.`;
    const kinder: WahooInterval[] = [];
    let kSek = 0;
    let kM = 0;
    for (const [i, k] of s.steps.entries()) {
      const e = einzeln(k, `${position}.${i + 1}`);
      if (!e.ok) return e.error;
      kinder.push(e.interval);
      kSek += e.sekunden;
      kM += e.meter;
    }
    intervals.push({
      ...(s.description?.trim() ? { name: s.description.trim() } : {}),
      exit_trigger_type: "repeat",
      // Wahoo zaehlt die Wiederholungen NACH der ersten: 3x -> 2.
      exit_trigger_value: s.iterations - 1,
      intervals: kinder,
    });
    sekunden += kSek * s.iterations;
    meter += kM * s.iterations;
    return null;
  };

  for (const [i, s] of plan.steps.entries()) {
    const fehler = schritt(s, `Schritt ${i + 1}`);
    if (fehler) return { ok: false, error: fehler };
  }
  if (intervals.length === 0) return { ok: false, error: "Diese Einheit hat keine Schritte, aus denen sich ein Wahoo-Plan bauen liesse." };

  return {
    ok: true,
    verluste,
    plan: {
      header: {
        name: name.slice(0, 80),
        version: "1.0.0",
        ...(opts.beschreibung ? { description: opts.beschreibung.slice(0, 5000) } : {}),
        ...(sekunden > 0 ? { duration_s: sekunden } : {}),
        ...(meter > 0 ? { distance_m: meter } : {}),
        workout_type_family: fam,
        workout_type_location: opts.indoor ? 0 : 1,
        ...(opts.ftp ? { ftp: Math.round(opts.ftp) } : {}),
      },
      intervals,
    },
  };
}
