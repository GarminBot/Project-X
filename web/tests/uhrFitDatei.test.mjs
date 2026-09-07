// Charakterisierung des FIT-Dateipfads (lib/workoutFile.ts) — der zweite
// Vorher-Beleg fuer den Uhr-Umbau, gegen GARMINS EIGENEN Decoder.
//
// CLAUDE.md nennt fuer diesen Pfad "17 + 14 Pruefungen gegen Garmins Decoder";
// im Repo gab es keine einzige davon (kein Test importiert @garmin/fitsdk oder
// workoutFile). Diese Datei holt das nach und haelt fest, was der Decoder
// HEUTE aus unserer Datei liest — Dauern in ms/cm, Puls mit +100, Watt mit
// +1000, Geschwindigkeit in mm/s, Wiederholungen ausgeschrieben.
//
// Geprueft wird nicht, ob die Datei "richtig" ist (das kann nur eine echte
// Uhr), sondern dass der Umbau sie nicht veraendert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Decoder, Stream } from "@garmin/fitsdk";

const { baueWorkoutFit, fitDateiname } = await import("../lib/workoutFile.ts");

const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 2,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 0.5, target: { type: "power", min: 200, max: 250 } },
    { kind: "single", stepType: "interval", description: "offen" },
  ],
};
const KRAFT = {
  sport: "strength",
  steps: [
    {
      kind: "repeat",
      iterations: 3,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 1, description: "Plank" },
        { kind: "single", stepType: "rest", durationMinutes: 1, description: "Pause" },
      ],
    },
  ],
};

function lies(plan, name) {
  const bytes = baueWorkoutFit(plan, name, new Date("2026-09-07T06:00:00Z"));
  const stream = Stream.fromByteArray(bytes);
  const dec = new Decoder(stream);
  assert.equal(Decoder.isFIT(stream), true, "keine FIT-Datei");
  assert.equal(dec.checkIntegrity(), true, "Integritaetspruefung gescheitert");
  const { messages, errors } = dec.read();
  assert.deepEqual(errors, []);
  return { bytes, messages };
}
const kern = (s) => ({
  name: s.wktStepName ?? null,
  intensity: s.intensity,
  durationType: s.durationType,
  durationValue: s.durationValue ?? null,
  targetType: s.targetType,
  low: s.customTargetValueLow,
  high: s.customTargetValueHigh,
});

test("FIT-Datei, Charakterisierung gegen Garmins Decoder", async (t) => {
  await t.test("Laufplan: Kopf, Sportart, Schrittzahl", () => {
    const { messages } = lies(LAUF, "Intervalle");
    assert.deepEqual(messages.fileIdMesgs, [
      { type: "workout", manufacturer: "development", product: 0, serialNumber: 1, timeCreated: new Date("2026-09-07T06:00:00.000Z") },
    ]);
    assert.deepEqual(messages.workoutMesgs, [{ sport: "running", numValidSteps: 7, wktName: "Intervalle" }]);
  });

  await t.test("Laufplan: Schritte mit den Einheiten-Versaetzen, Wiederholung ausgeschrieben", () => {
    const { messages } = lies(LAUF, "Intervalle");
    const schritte = messages.workoutStepMesgs.map(kern);
    assert.deepEqual(schritte, [
      // 10 Min = 600000 ms; Puls 120-140 als 220-240 (+100).
      { name: null, intensity: "warmup", durationType: "time", durationValue: 600000, targetType: "heartRate", low: 220, high: 240 },
      // 800 m = 80000 cm; Pace 4:00-4:30 als Geschwindigkeit in mm/s, die
      // SCHNELLERE Pace ist die HOEHERE Geschwindigkeit (3704 <= 4167).
      { name: "1/2", intensity: "active", durationType: "distance", durationValue: 80000, targetType: "speed", low: 3704, high: 4167 },
      { name: "1/2", intensity: "recovery", durationType: "time", durationValue: 120000, targetType: "open", low: 0, high: 0 },
      { name: "2/2", intensity: "active", durationType: "distance", durationValue: 80000, targetType: "speed", low: 3704, high: 4167 },
      { name: "2/2", intensity: "recovery", durationType: "time", durationValue: 120000, targetType: "open", low: 0, high: 0 },
      // 0.5 Min = 30000 ms; Watt 200-250 als 1200-1250 (+1000).
      { name: null, intensity: "cooldown", durationType: "time", durationValue: 30000, targetType: "power", low: 1200, high: 1250 },
      // Weder Dauer noch Distanz: offener Schritt.
      { name: "offen", intensity: "active", durationType: "open", durationValue: null, targetType: "open", low: 0, high: 0 },
    ]);
    // Der Blockname "Hauptsatz" kommt NICHT in der Datei an — das ist ein
    // heutiger Verlust, kein Wunschzustand. Festgehalten, damit der Umbau ihn
    // sichtbar machen kann, statt ihn still zu belassen.
    assert.equal(JSON.stringify(messages).includes("Hauptsatz"), false);
    // Der Decoder liest daraus die richtigen physikalischen Werte.
    const [w, i] = messages.workoutStepMesgs;
    assert.equal(w.durationTime, 600);
    assert.equal(w.targetHrZone, 0, "0 = eigener Bereich statt Geraete-Zone");
    assert.equal(i.durationDistance, 800);
    assert.equal(i.customTargetSpeedLow, 3.704);
    assert.equal(i.customTargetSpeedHigh, 4.167);
  });

  await t.test("Kraftplan: training/strengthTraining, jede Uebung ein benannter Zeitschritt", () => {
    const { messages } = lies(KRAFT, "Core");
    assert.deepEqual(messages.workoutMesgs, [{ sport: "training", numValidSteps: 6, wktName: "Core", subSport: "strengthTraining" }]);
    assert.deepEqual(
      messages.workoutStepMesgs.map((s) => [s.wktStepName, s.intensity, s.durationTime]),
      [
        ["1/3 Plank", "active", 60],
        ["1/3 Pause", "rest", 60],
        ["2/3 Plank", "active", 60],
        ["2/3 Pause", "rest", 60],
        ["3/3 Plank", "active", 60],
        ["3/3 Pause", "rest", 60],
      ],
    );
  });

  await t.test("Dateiname ohne Sonderzeichen, Titel gekappt", () => {
    assert.equal(fitDateiname("2026-09-07", "Core Ä ü"), "2026-09-07-Core-A-u.fit");
    assert.equal(fitDateiname("2026-09-07", ""), "2026-09-07.fit");
  });

  await t.test("ohne Schritte gibt es keine Datei", () => {
    assert.throws(() => baueWorkoutFit({ sport: "running", steps: [] }, "leer"), /keine Schritte/);
  });
});
