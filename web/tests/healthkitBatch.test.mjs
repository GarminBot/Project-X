// Der Batch-Parser der Sync-App (lib/healthkit/batch.ts): Form pruefen, ohne
// Datenbank. Die Regel, die hier festgehalten wird: ein kaputtes Sample faellt
// EINZELN mit Grund, ein kaputter Batch als Ganzes.
import { test } from "node:test";
import assert from "node:assert/strict";

const { parseSyncBatch, BATCH_GRENZEN } = await import("../lib/healthkit/batch.ts");

const BASIS = { app: { version: "0.1.0", build: "7", ios: "18.6" }, device: { tzOffsetMin: 120, model: "iPhone15,2" }, trigger: "vordergrund" };
const q = (over = {}) => ({
  uuid: "A1B2C3D4-0000-4000-8000-000000000001",
  type: "HKQuantityTypeIdentifierStepCount",
  start: "2026-09-04T06:00:00Z",
  end: "2026-09-04T06:05:00Z",
  value: 312,
  unit: "count",
  sourceBundle: "com.apple.health.watch",
  ...over,
});

test("ein sauberer Batch kommt vollstaendig durch", () => {
  const r = parseSyncBatch({ ...BASIS, samples: [q()], deleted: ["X-1"], protokoll: [{ at: "2026-09-04T06:06:00Z", trigger: "hintergrund", dauerMs: 1200, samples: 1, ergebnis: "ok" }] });
  assert.equal(r.ok, true);
  assert.equal(r.batch.samples.length, 1);
  assert.equal(r.batch.samples[0].familie, "quantity");
  assert.equal(r.batch.samples[0].value, 312);
  assert.ok(r.batch.samples[0].start instanceof Date);
  assert.deepEqual(r.batch.deleted, ["X-1"]);
  assert.equal(r.batch.protokoll.length, 1);
  assert.equal(r.batch.device.tzOffsetMin, 120);
  assert.equal(r.batch.trigger, "vordergrund");
  assert.equal(r.abgelehnt.length, 0);
});

test("Batch-Fehler: kein Objekt, keine Version, unplausibler Offset, zu viele Samples", () => {
  assert.equal(parseSyncBatch("x").ok, false);
  assert.equal(parseSyncBatch({ ...BASIS, app: {} }).ok, false);
  assert.equal(parseSyncBatch({ ...BASIS, device: { tzOffsetMin: 5000 } }).ok, false);
  assert.equal(parseSyncBatch({ ...BASIS, device: { tzOffsetMin: 90.5 } }).ok, false);
  const zuViele = Array.from({ length: BATCH_GRENZEN.samples + 1 }, (_, i) => q({ uuid: `U-${i}` }));
  const r = parseSyncBatch({ ...BASIS, samples: zuViele });
  assert.equal(r.ok, false);
  assert.match(r.fehler, /teilen/);
});

test("Sample-Fehler fallen einzeln mit Grund, der Rest kommt durch", () => {
  const r = parseSyncBatch({
    ...BASIS,
    samples: [
      q(),
      q({ uuid: "U-2", type: "HKQuantityTypeIdentifierErfunden" }),
      q({ uuid: "U-3", value: "abc" }),
      q({ uuid: "U-4", start: "2026-09-04T07:00:00Z", end: "2026-09-04T06:00:00Z" }),
      q({ uuid: "U-5", start: "2026-08-01T00:00:00Z", end: "2026-09-01T00:00:00Z" }),
      q({ uuid: "böse uuid" }),
      { type: "HKQuantityTypeIdentifierStepCount" },
      q({ uuid: "U-7", type: "HKCategoryTypeIdentifierSleepAnalysis", value: 3.5 }),
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.batch.samples.map((s) => s.uuid), ["A1B2C3D4-0000-4000-8000-000000000001"]);
  const gruende = Object.fromEntries(r.abgelehnt.map((a) => [a.uuid, a.grund]));
  assert.match(gruende["U-2"], /unbekannter Typ/);
  assert.match(gruende["U-3"], /ohne value/);
  assert.match(gruende["U-4"], /end vor start/);
  assert.match(gruende["U-5"], /14 Tage/);
  assert.match(gruende["böse uuid"], /uuid/);
  assert.match(gruende["U-7"], /ganzzahligen categoryValue/);
  assert.equal(r.abgelehnt.length, 7);
});

test("Category, Workout und Charakteristik werden nach ihrer Familie gelesen", () => {
  const r = parseSyncBatch({
    ...BASIS,
    samples: [
      q({ uuid: "S", type: "HKCategoryTypeIdentifierSleepAnalysis", value: undefined, categoryValue: 4, start: "2026-09-03T23:00:00Z", end: "2026-09-04T00:30:00Z" }),
      q({
        uuid: "W",
        type: "HKWorkoutTypeIdentifier",
        value: undefined,
        start: "2026-09-04T06:00:00Z",
        end: "2026-09-04T07:00:00Z",
        workout: { activityType: 37, name: "Morgenlauf", durationSec: 3600, distanceM: 10250, avgHr: 148.4, verlauf: { schrittSek: 5, startAt: "2026-09-04T06:00:00Z", reihen: { heartRate: [120, 130, null, 140] } } },
      }),
      q({ uuid: "C", type: "HKCharacteristicTypeIdentifierBiologicalSex", value: "female", start: "2026-09-04T06:00:00Z", end: "2026-09-04T06:00:00Z" }),
      q({ uuid: "W2", type: "HKWorkoutTypeIdentifier", value: undefined, workout: { activityType: "running" } }),
    ],
  });
  assert.equal(r.ok, true);
  const nach = Object.fromEntries(r.batch.samples.map((s) => [s.uuid, s]));
  assert.equal(nach.S.familie, "category");
  assert.equal(nach.S.categoryValue, 4);
  assert.equal(nach.W.familie, "workout");
  assert.equal(nach.W.workout.durationSec, 3600);
  assert.equal(nach.W.workout.verlauf.reihen.heartRate.length, 4);
  assert.equal(nach.W.workout.verlauf.reihen.heartRate[2], null);
  assert.equal(nach.C.familie, "characteristic");
  assert.deepEqual(nach.C.metadata, { wert: "female" });
  assert.match(r.abgelehnt.find((a) => a.uuid === "W2").grund, /Dauer/);
});

test("Zeitpunkte als Sekunden, Millisekunden oder ISO; Kommazahlen als Text", () => {
  const r = parseSyncBatch({
    ...BASIS,
    samples: [q({ uuid: "T1", start: 1788000000, end: 1788000300 }), q({ uuid: "T2", start: 1788000000000, end: 1788000300000, value: "3,5" })],
  });
  assert.equal(r.ok, true);
  // 1788000000 s = 2026-08-29T10:40:00Z (nachgerechnet, nicht geschaetzt).
  assert.equal(r.batch.samples[0].start.toISOString(), "2026-08-29T10:40:00.000Z");
  assert.equal(r.batch.samples[1].start.toISOString(), "2026-08-29T10:40:00.000Z");
  assert.equal(r.batch.samples[1].value, 3.5);
});

test("dieselbe UUID zweimal im Batch: die spaetere gewinnt, nicht beide", () => {
  const r = parseSyncBatch({ ...BASIS, samples: [q({ value: 1 }), q({ value: 2 })] });
  assert.equal(r.batch.samples.length, 1);
  assert.equal(r.batch.samples[0].value, 2);
});

test("Metadaten werden gedeckelt, Protokoll auf die letzten 50 gekuerzt, deleted entdoppelt", () => {
  const gross = { text: "x".repeat(BATCH_GRENZEN.metadataZeichen + 10) };
  const r = parseSyncBatch({
    ...BASIS,
    samples: [q({ metadata: gross })],
    deleted: ["D", "D", "", 42, "E"],
    protokoll: Array.from({ length: 80 }, (_, i) => ({ at: `2026-09-0${1 + (i % 4)}T00:00:${String(i % 60).padStart(2, "0")}Z`, trigger: "t", ergebnis: "ok" })),
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.batch.samples[0].metadata, { gekuerzt: true });
  assert.deepEqual(r.batch.deleted, ["D", "E"]);
  assert.equal(r.batch.protokoll.length, BATCH_GRENZEN.protokoll);
});
