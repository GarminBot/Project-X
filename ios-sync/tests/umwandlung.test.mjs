// Umwandlung HealthKit-Sample -> Wire (src/umwandlung.ts). Reine Funktionen,
// die genau das erzeugen, was web/lib/healthkit/batch.ts parst.
import { test } from "node:test";
import assert from "node:assert/strict";

const { wireAusQuantity, wireAusCategory, wireAusWorkout, verlaufAus, metadatenSicher } = await import("../src/umwandlung.ts");

const WATCH = { name: "Fynns Apple Watch", bundleIdentifier: "com.apple.health.ABC-123" };

test("Quantity: Wert, Einheit, Quelle, Geraet, Zeit als ISO", () => {
  const w = wireAusQuantity({
    uuid: "Q1",
    quantityType: "HKQuantityTypeIdentifierHeartRate",
    startDate: new Date("2026-09-04T06:00:00Z"),
    endDate: new Date("2026-09-04T06:00:00Z"),
    quantity: 61,
    unit: "count/min",
    source: WATCH,
    deviceName: "Apple Watch",
    metadata: { HKMetadataKeyHeartRateMotionContext: 1 },
  });
  assert.deepEqual(w, {
    uuid: "Q1",
    type: "HKQuantityTypeIdentifierHeartRate",
    start: "2026-09-04T06:00:00.000Z",
    end: "2026-09-04T06:00:00.000Z",
    value: 61,
    unit: "count/min",
    sourceBundle: "com.apple.health.ABC-123",
    sourceName: "Fynns Apple Watch",
    device: "Apple Watch",
    metadata: { HKMetadataKeyHeartRateMotionContext: 1 },
  });
  assert.equal(wireAusQuantity({ uuid: "Q2", quantityType: "x", startDate: new Date(), endDate: new Date(), quantity: NaN, unit: "kg", source: null }), null);
});

test("Category: ganzzahliger Wert, Quelle darf fehlen", () => {
  const w = wireAusCategory({ uuid: "C1", categoryType: "HKCategoryTypeIdentifierSleepAnalysis", startDate: new Date("2026-09-03T22:00:00Z"), endDate: new Date("2026-09-04T05:00:00Z"), value: 4, source: null });
  assert.equal(w.categoryValue, 4);
  assert.equal(w.sourceBundle, null);
  assert.equal(w.value, undefined);
  assert.equal(wireAusCategory({ uuid: "C2", categoryType: "x", startDate: new Date(), endDate: new Date(), value: 2.5, source: null }), null);
});

test("Workout: Dauer in Sekunden, Distanz in Metern, Puls gerundet, Name aus dem Brand-Metadatum", () => {
  const w = wireAusWorkout({
    uuid: "W1",
    workoutActivityType: 37,
    startDate: new Date("2026-09-04T06:00:00Z"),
    endDate: new Date("2026-09-04T07:00:00Z"),
    durationSec: 3599.6,
    totalDistanceM: 10250.4,
    totalEnergyKcal: 812.2,
    source: WATCH,
    metadata: { HKWorkoutBrandName: "Morgenlauf", HKIndoorWorkout: false },
    avgHr: 148.4,
    maxHr: 176,
    avgPower: null,
    elevationM: 120.6,
    verlauf: { schrittSek: 5, startAt: "2026-09-04T06:00:00.000Z", reihen: { heartRate: [120, 130] } },
  });
  assert.equal(w.type, "HKWorkoutTypeIdentifier");
  assert.deepEqual(w.workout, {
    activityType: 37,
    name: "Morgenlauf",
    durationSec: 3600,
    distanceM: 10250,
    energyKcal: 812,
    avgHr: 148,
    maxHr: 176,
    avgPower: null,
    normalizedPower: null,
    elevationM: 121,
    verlauf: { schrittSek: 5, startAt: "2026-09-04T06:00:00.000Z", reihen: { heartRate: [120, 130] } },
  });
  assert.equal(wireAusWorkout({ uuid: "W2", workoutActivityType: 37, startDate: new Date(), endDate: new Date(), durationSec: 0, totalDistanceM: null, totalEnergyKcal: null, source: null, avgHr: null, maxHr: null, avgPower: null, elevationM: null, verlauf: null }), null);
});

test("Verlauf: Mittelwert je Zeitscheibe, Summe fuer Distanz, null wo nichts gemessen", () => {
  const start = new Date("2026-09-04T06:00:00Z");
  const end = new Date("2026-09-04T06:00:30Z");
  const at = (s) => new Date(start.getTime() + s * 1000);
  const v = verlaufAus(start, end, {
    heartRate: [
      { at: at(0), wert: 120 },
      { at: at(2), wert: 130 },
      { at: at(12), wert: 150 },
      { at: at(40), wert: 999 }, // ausserhalb
    ],
    distance: [
      { at: at(1), wert: 10, summe: true },
      { at: at(3), wert: 12.5, summe: true },
    ],
  });
  assert.equal(v.schrittSek, 5);
  assert.equal(v.reihen.heartRate.length, 6);
  assert.deepEqual(v.reihen.heartRate, [125, null, 150, null, null, null]);
  assert.deepEqual(v.reihen.distance, [22.5, null, null, null, null, null]);
  assert.equal(verlaufAus(start, start, { heartRate: [{ at: start, wert: 1 }] }), null, "ohne Dauer kein Verlauf");
  assert.equal(verlaufAus(start, end, { heartRate: [] }), null, "ohne Werte kein Verlauf");
});

test("Metadaten: unserialisierbares faellt weg, zu grosse werden markiert", () => {
  assert.equal(metadatenSicher(null), null);
  assert.equal(metadatenSicher({}), null);
  assert.deepEqual(metadatenSicher({ a: 1, b: "x" }), { a: 1, b: "x" });
  const zirkel = {};
  zirkel.selbst = zirkel;
  assert.equal(metadatenSicher(zirkel), null);
  assert.deepEqual(metadatenSicher({ text: "x".repeat(5000) }), { gekuerzt: true });
});
