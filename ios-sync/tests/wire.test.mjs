// Das Wire-Format der App (src/wire.ts) — die Seite, die der Server in
// web/lib/healthkit/batch.ts parst. Was hier steht, muss dort durchkommen.
import { test } from "node:test";
import assert from "node:assert/strict";

const { familieAus, tzOffsetMin, teileSamples, kuerzeVerlauf, sampleGroesse, BATCH_MAX_SAMPLES } = await import("../src/wire.ts");

test("die Familie steckt im Apple-Praefix — keine Typentabelle noetig", () => {
  assert.equal(familieAus("HKQuantityTypeIdentifierStepCount"), "quantity");
  assert.equal(familieAus("HKCategoryTypeIdentifierSleepAnalysis"), "category");
  assert.equal(familieAus("HKCharacteristicTypeIdentifierDateOfBirth"), "characteristic");
  assert.equal(familieAus("HKCorrelationTypeIdentifierBloodPressure"), "correlation");
  assert.equal(familieAus("HKWorkoutTypeIdentifier"), "workout");
  assert.equal(familieAus("HKWorkoutRouteTypeIdentifier"), null, "Route ist kein Workout");
  assert.equal(familieAus("Erfunden"), null);
});

test("tzOffsetMin dreht das Vorzeichen von getTimezoneOffset — Ortszeit = UTC + offset", () => {
  const d = new Date("2026-07-01T12:00:00Z");
  const erwartet = -d.getTimezoneOffset();
  assert.equal(tzOffsetMin(d), erwartet);
  // In Zuerich (Sommer) ist das 120 — auf einem UTC-Rechner 0. Beides gueltig,
  // nur das Vorzeichen zaehlt: ein Ort oestlich von Greenwich ist positiv.
  assert.equal(Math.sign(tzOffsetMin(d)), Math.sign(-d.getTimezoneOffset()));
});

const s = (i, extra = {}) => ({ uuid: `U${i}`, type: "HKQuantityTypeIdentifierHeartRate", start: "2026-09-04T06:00:00Z", end: "2026-09-04T06:00:00Z", value: 60, unit: "count/min", ...extra });

test("Teilung: nach Stueckzahl und nach Groesse, nie ein leeres Stueck", () => {
  const viele = Array.from({ length: BATCH_MAX_SAMPLES * 2 + 5 }, (_, i) => s(i));
  const stuecke = teileSamples(viele);
  assert.equal(stuecke.length, 3);
  assert.equal(stuecke[0].length, BATCH_MAX_SAMPLES);
  assert.equal(stuecke[2].length, 5);
  assert.equal(stuecke.flat().length, viele.length, "nichts verloren");

  // 500'000 Punkte × 5 Bytes = 2.5 MB — ueber der App-Grenze, unter der des
  // Servers (4 MB). Ein solches Sample steht ALLEIN in seinem Stueck.
  const gross = { uuid: "W", type: "HKWorkoutTypeIdentifier", start: "2026-09-04T06:00:00Z", end: "2026-09-04T07:00:00Z", workout: { activityType: 37, durationSec: 3600, verlauf: { schrittSek: 1, startAt: "2026-09-04T06:00:00Z", reihen: { heartRate: new Array(500_000).fill(120) } } } };
  assert.ok(sampleGroesse(gross) > 2_000_000);
  const st = teileSamples([s(1), gross, s(2)]);
  assert.equal(st.length, 3, "das grosse Sample steht allein: davor, es selbst, danach");
  assert.deepEqual(st[1].map((x) => x.uuid), ["W"]);
  assert.deepEqual(teileSamples([]), []);
});

test("ein zu langer Verlauf wird gerastert, nicht verworfen", () => {
  const w = { uuid: "W", type: "HKWorkoutTypeIdentifier", start: "x", end: "y", workout: { activityType: 37, durationSec: 7200, verlauf: { schrittSek: 1, startAt: "2026-09-04T06:00:00Z", reihen: { heartRate: Array.from({ length: 7200 }, (_, i) => i), distance: new Array(7200).fill(1) } } } };
  const k = kuerzeVerlauf(w, 3000);
  const v = k.workout.verlauf;
  const punkte = Object.values(v.reihen).reduce((a, r) => a + r.length, 0);
  assert.ok(punkte <= 3000, `noch ${punkte} Punkte`);
  assert.equal(v.schrittSek, 5, "Raster wird auf den Faktor gestreckt");
  assert.equal(v.reihen.heartRate[1], 5, "jeder fuenfte Wert bleibt");
  const ohne = s(1);
  assert.equal(kuerzeVerlauf(ohne), ohne, "ohne Verlauf dasselbe Objekt zurueck, keine Kopie");
});
