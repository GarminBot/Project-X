// Wahoo plan.json — gegen die beiden Beispiele des offiziellen Dokuments
// ("Public plan.json File Format", Version 1.0.0).
//
// Geprueft wird das FORMAT, nicht die Anbindung: Feldnamen, die
// Repeat-Semantik (Wert = Wiederholungen NACH der ersten), Geschwindigkeit in
// m/s statt Pace, und dass eine fremde Sportart einen Fehler ergibt statt
// eines geratenen Plans.
import { test } from "node:test";
import assert from "node:assert/strict";

const { baueWahooPlan, WAHOO } = await import("../lib/uhr/wahooPlan.ts");
const { bildeAb } = await import("../lib/uhr/abbildung.ts");

// Beispiel 2 des Dokuments, in unserem Modell: 10 Min Warmup mit Pulsziel,
// 3x (400 m Tempo + 200 m locker), 10 Min Cooldown.
const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, description: "Try to stay in zone 1", target: { type: "heart_rate", min: 121, max: 138 } },
    {
      kind: "repeat",
      iterations: 3,
      description: "3 x 400m @ 10k pace",
      steps: [
        // 3:52-3:40 min/km entsprechen 4.30-4.55 m/s wie im Dokument.
        { kind: "single", stepType: "interval", distanceMeters: 400, description: "400m @ 10k pace", target: { type: "pace", min: 3.663, max: 3.876 } },
        { kind: "single", stepType: "recovery", distanceMeters: 200, description: "200m EZ", target: { type: "heart_rate", min: 121, max: 138 } },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Cool Down" },
  ],
};

test("Wahoo plan.json", async (t) => {
  await t.test("Kopf: Version, Familie Running, Summen aus Zeit und Distanz", () => {
    const r = baueWahooPlan(LAUF, "Rinat's Repeats", { beschreibung: "Warmup for 10 minutes, 3x400m, 10 minute cool down" });
    assert.equal(r.ok, true);
    assert.deepEqual(r.plan.header, {
      name: "Rinat's Repeats",
      version: "1.0.0",
      description: "Warmup for 10 minutes, 3x400m, 10 minute cool down",
      duration_s: 1200,
      // 3 x (400 + 200) Meter.
      distance_m: 1800,
      workout_type_family: 1,
      workout_type_location: 1,
    });
  });

  await t.test("Intervalle: Feldnamen wie im Dokument, Repeat mit Wert 2 fuer 3x", () => {
    const r = baueWahooPlan(LAUF, "x");
    const [wu, rep, cd] = r.plan.intervals;
    assert.deepEqual(wu, {
      name: "Try to stay in zone 1",
      exit_trigger_type: "time",
      exit_trigger_value: 600,
      intensity_type: "wu",
      targets: [{ type: "hr", low: 121, high: 138 }],
    });
    assert.equal(rep.exit_trigger_type, "repeat");
    assert.equal(rep.exit_trigger_value, 2, "3x heisst bei Wahoo: 2 Wiederholungen NACH der ersten");
    assert.equal(rep.name, "3 x 400m @ 10k pace");
    assert.equal(rep.targets, undefined, "ein Repeat-Intervall traegt keine Ziele");
    assert.deepEqual(rep.intervals[0], {
      name: "400m @ 10k pace",
      exit_trigger_type: "distance",
      exit_trigger_value: 400,
      intensity_type: "active",
      // Pace 3:52-3:40 min/km -> 4.30-4.55 m/s; low ist die langsamere.
      targets: [{ type: "speed", low: 4.3, high: 4.55 }],
    });
    assert.equal(rep.intervals[1].intensity_type, "recover");
    assert.deepEqual(cd, { name: "Cool Down", exit_trigger_type: "time", exit_trigger_value: 600, intensity_type: "cd" });
  });

  await t.test("Beispiel 1: Rad mit FTP im Kopf, Watt-Ziel absolut", () => {
    const rad = {
      sport: "cycling",
      steps: [{ kind: "single", stepType: "interval", durationMinutes: 6, description: "80% ON", target: { type: "power", min: 213, max: 230 } }],
    };
    const r = baueWahooPlan(rad, "Jacob's FTP Ladder", { ftp: 277, indoor: true });
    assert.equal(r.plan.header.workout_type_family, 0);
    assert.equal(r.plan.header.workout_type_location, 0);
    assert.equal(r.plan.header.ftp, 277);
    assert.deepEqual(r.plan.intervals[0].targets, [{ type: "watts", low: 213, high: 230 }]);
  });

  await t.test("einmal heisst repeat-Wert 0", () => {
    const r = baueWahooPlan({ sport: "running", steps: [{ kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1 }] }] }, "x");
    assert.equal(r.plan.intervals[0].exit_trigger_value, 0);
    assert.equal(r.plan.header.duration_s, 60);
  });

  await t.test("Kraft, Yoga, Schwimmen: Fehler statt geratener Familie", () => {
    for (const sport of ["strength", "yoga", "swimming", "rowing", "other"]) {
      const r = baueWahooPlan({ sport, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1 }] }, "x");
      assert.equal(r.ok, false, sport);
      assert.match(r.error, /nur Rad und Laufen/);
    }
  });

  await t.test("ein offener Schritt ergibt denselben Fehlertext wie bei Garmin", () => {
    const r = baueWahooPlan({ sport: "running", steps: [{ kind: "single", stepType: "interval", description: "offen" }] }, "x");
    assert.equal(r.ok, false);
    assert.match(r.error, /"offen" \(Schritt 1\) hat weder eine Dauer noch eine Distanz/);
  });

  await t.test("Abbildung: Wahoo verliert nichts Strukturelles, kennt sogar die Uhrzeit", () => {
    const ab = bildeAb(LAUF, WAHOO, null, { startTime: "18:30" });
    assert.deepEqual(ab.verluste, []);
    assert.deepEqual(ab.plan, LAUF);
  });
});
