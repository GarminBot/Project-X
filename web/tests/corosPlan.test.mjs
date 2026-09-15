// COROS' Workout-JSON (lib/uhr/corosPlan.ts) — gegen die Feldnamen und
// Beispiele aus Abschnitt 6.1 der Referenz V2.1.1.
import test from "node:test";
import assert from "node:assert/strict";
import { COROS, baueCorosWorkout, corosWorkoutId, corosWorkoutType, mps } from "../lib/uhr/corosPlan.ts";

const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 3,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, description: "800 zuegig", target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 5 },
  ],
};
const O = { plannedWorkoutId: "0b2f1a4e-1111-4222-8333-944455556666", title: "Intervalle", datum: "2026-09-20", schwellen: null };

test("Faehigkeiten: COROS nimmt Puls, Watt und Pace, Wiederholungen, offene Schritte, Termin und Uhrzeit", () => {
  assert.equal(COROS.kennung, "coros");
  assert.deepEqual([...COROS.ziele].sort(), ["heart_rate", "pace", "power"]);
  assert.equal(COROS.wiederholungen, true);
  assert.equal(COROS.offeneSchritte, true);
  assert.equal(COROS.terminieren, true);
  assert.equal(COROS.uhrzeit, true);
  assert.equal(COROS.aendernLoeschen, true);
  assert.equal(COROS.blockname, false);
});

test("ein Lauf mit Wiederholungsblock: Struktur, Laengen, Ziele, TotalTime — in COROS' Feldnamen", () => {
  const r = baueCorosWorkout(LAUF, { ...O, startTime: "06:30", jetzt: new Date("2026-09-15T21:05:00Z") });
  assert.ok(r.ok, r.ok ? "" : r.error);
  const w = r.workout;
  assert.equal(w.WorkoutType, "run");
  assert.equal(w.WorkoutDay, "2026-09-20");
  assert.equal(w.StartTime, "2026-09-20T06:30:00");
  assert.equal(w.LastModifiedDate, "2026-09-15T21:05:00", "ohne Zone, wie die Beispiele");
  assert.equal(w.Title, "Intervalle");
  assert.equal(typeof w.Id, "string");
  assert.match(w.Id, /^\d+$/);
  // 600 + 3 * 120 + 300 — die Distanz-Schritte tragen keine Zeit bei.
  assert.equal(w.TotalTime, "1260");
  assert.equal(r.sekunden, 1260);
  assert.equal(w.Structure.length, 3);

  const [warm, block, cool] = w.Structure;
  assert.equal(warm.Type, "Step");
  assert.equal(warm.IntensityClass, "WarmUp");
  assert.equal(warm.Name, "Aufwärmen");
  assert.deepEqual(warm.Length, { Unit: "Second", Value: 600 });
  assert.deepEqual(warm.IntensityTarget, { Unit: "RangeOfThresholdHr", MinValue: 120, MaxValue: 140 });
  assert.equal(warm.Ftp, 0);
  assert.equal(warm.ThresholdHr, 0);

  assert.equal(block.Type, "Repetition");
  assert.deepEqual(block.Length, { Unit: "Repetition", Value: 3 });
  assert.equal(block.Steps.length, 2);
  const [inter, erhol] = block.Steps;
  assert.equal(inter.IntensityClass, "Active");
  assert.equal(inter.Name, "800 zuegig");
  assert.deepEqual(inter.Length, { Unit: "Meter", Value: 800 });
  // Pace 4:00-4:30 min/km -> m/s; die SCHNELLERE Pace ist der HOEHERE Wert.
  assert.deepEqual(inter.IntensityTarget, { Unit: "RangeOfThresholdSpeed", MinValue: mps(4.5), MaxValue: mps(4) });
  assert.equal(mps(4), 4.17);
  assert.equal(mps(4.5), 3.7);
  assert.equal(erhol.IntensityClass, "Rest");
  assert.deepEqual(erhol.IntensityTarget, [], "ohne Ziel ein leeres Array, wie das Beispiel");

  assert.equal(cool.IntensityClass, "CoolDown");
  assert.equal(cool.Name, "Auslaufen");
  assert.equal(r.verluste.length, 0);
});

test("ohne Uhrzeit kein StartTime; Schwellen gehen mit, wenn bekannt", () => {
  const r = baueCorosWorkout(LAUF, { ...O, schwellen: { strydCpWatts: 300, lthrRun: 170, lthrRide: 160, thresholdPaceMinPerKm: 4.5 } });
  assert.ok(r.ok);
  assert.equal("StartTime" in r.workout, false);
  const s = r.workout.Structure[0];
  assert.equal(s.Ftp, 300, "beim Laufen die Stryd-CP");
  assert.equal(s.ThresholdHr, 170, "beim Laufen die Lauf-Schwelle");
  assert.equal(s.ThresholdSpeed, mps(4.5));
});

test("Rad: WorkoutType bike, Watt-Ziel als RangeOfFtp, FTP und Rad-Schwelle", () => {
  const r = baueCorosWorkout(
    { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, target: { type: "power", min: 200, max: 220 } }] },
    { ...O, schwellen: { ftpWatts: 250, lthrRide: 165, lthrRun: 175 } },
  );
  assert.ok(r.ok);
  assert.equal(r.workout.WorkoutType, "bike");
  const s = r.workout.Structure[0];
  assert.deepEqual(s.IntensityTarget, { Unit: "RangeOfFtp", MinValue: 200, MaxValue: 220 });
  assert.equal(s.Ftp, 250);
  assert.equal(s.ThresholdHr, 165);
  assert.equal(s.ThresholdSpeed, 0);
});

test("Kraft und Schwimmen: der Typ geht, ein Puls-/Watt-/Pace-Ziel faellt SICHTBAR weg", () => {
  const kraft = baueCorosWorkout(
    { sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description: "Plank", target: { type: "heart_rate", min: 100, max: 120 } }] },
    O,
  );
  assert.ok(kraft.ok);
  assert.equal(kraft.workout.WorkoutType, "strength");
  assert.deepEqual(kraft.workout.Structure[0].IntensityTarget, []);
  assert.equal(kraft.verluste.length, 1);
  assert.equal(kraft.verluste[0].art, "ziel-entfaellt");
  assert.match(kraft.verluste[0].text, /Kraft/);

  const swim = baueCorosWorkout({ sport: "swimming", steps: [{ kind: "single", stepType: "interval", distanceMeters: 400 }] }, O);
  assert.ok(swim.ok);
  assert.equal(swim.workout.WorkoutType, "swim");
  assert.equal(corosWorkoutType("hiit"), "strength");
  assert.equal(corosWorkoutType("walking"), "run");
});

test("was COROS nicht kennt, wird nicht geraten: Yoga ergibt einen Fehler statt eines falschen Typs", () => {
  const r = baueCorosWorkout({ sport: "yoga", steps: [{ kind: "single", stepType: "interval", durationMinutes: 30 }] }, O);
  assert.equal(r.ok, false);
  assert.match(r.error, /yoga/);
  assert.equal(corosWorkoutType("elliptical"), null);
});

test("offener Schritt -> EndManually; leerer Block und Anzahl 0 sind Fehler; Namen werden gekappt", () => {
  const offen = baueCorosWorkout({ sport: "running", steps: [{ kind: "single", stepType: "interval", description: "x".repeat(60) }] }, O);
  assert.ok(offen.ok);
  assert.deepEqual(offen.workout.Structure[0].Length, { Unit: "EndManually" });
  assert.equal(offen.workout.Structure[0].Name.length, 40);
  assert.equal(offen.workout.TotalTime, "0");

  const nullmal = baueCorosWorkout({ sport: "running", steps: [{ kind: "repeat", iterations: 0, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1 }] }] }, O);
  assert.equal(nullmal.ok, false);
  const leer = baueCorosWorkout({ sport: "running", steps: [{ kind: "repeat", iterations: 2, steps: [] }] }, O);
  assert.equal(leer.ok, false);
  const nichts = baueCorosWorkout({ sport: "running", steps: [] }, O);
  assert.equal(nichts.ok, false);
});

test("corosWorkoutId ist stabil, positiv, 31 Bit und je Planzeile verschieden", () => {
  const a = corosWorkoutId("0b2f1a4e-1111-4222-8333-944455556666");
  assert.equal(a, corosWorkoutId("0b2f1a4e-1111-4222-8333-944455556666"));
  assert.match(a, /^\d+$/);
  const n = Number(a);
  assert.ok(n >= 1 && n <= 2147483646);
  assert.notEqual(a, corosWorkoutId("0b2f1a4e-1111-4222-8333-944455556667"));
  // Dieselbe Id landet im Workout — ein zweiter Push trifft denselben Eintrag.
  const r = baueCorosWorkout(LAUF, O);
  assert.equal(r.workout.Id, a);
});
