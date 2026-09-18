// Die reinen Projektionen der Sync-App (lib/healthkit/abbildung.ts) — aus
// Tresor-Zeilen werden Tageswerte und Einheiten. Ohne Datenbank.
//
// Die vier Regeln, die hier festgehalten sind:
//   1. Schlaf gehoert zum Tag des AUFWACHENS — auch der Teil vor Mitternacht
//      (seit 18.09.2026, siehe tests/schlafVorMitternacht.test.mjs); ein
//      Nickerchen am Nachmittag zaehlt nicht als Nacht. Bei zwei schreibenden
//      Apps gewinnt die laengere Nacht — nie die Summe.
//   2. Schritte: je Tag die Quelle mit der groessten Summe (iPhone + Watch
//      zaehlen dieselben Schritte), nie die Summe ueber Quellen.
//   3. Ernaehrung: je Tag EINE App (die mit den meisten Kalorien).
//   4. Zeitzone: der Geraete-Offset entscheidet, welcher Tag es ist.
import { test } from "node:test";
import assert from "node:assert/strict";

const { projiziereTage, projiziereWorkout, workoutTyp, flussText, lokalesDatum, lokalerStempel, tagesgrenzen, betroffeneTage } =
  await import("../lib/healthkit/abbildung.ts");

const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";
let n = 0;
const z = (type, start, end, over = {}) => ({
  hkUuid: `u${++n}`,
  type,
  startAt: new Date(start),
  endAt: new Date(end),
  value: null,
  unit: null,
  categoryValue: null,
  sourceBundle: "com.apple.health.watch",
  sourceName: "Apple Watch",
  ...over,
});
const TZ = 120; // Zuerich im Sommer

test("Zeitzone: 23:30 UTC ist lokal der Folgetag, Tagesgrenzen stimmen", () => {
  assert.equal(lokalesDatum(new Date("2026-09-03T23:30:00Z"), TZ), "2026-09-04");
  assert.equal(lokalesDatum(new Date("2026-09-03T23:30:00Z"), 0), "2026-09-03");
  assert.equal(lokalerStempel(new Date("2026-09-04T05:15:30Z"), TZ), "2026-09-04 07:15:30");
  const g = tagesgrenzen("2026-09-04", TZ);
  assert.equal(g.start.toISOString(), "2026-09-03T22:00:00.000Z");
  assert.equal(g.end.toISOString(), "2026-09-04T22:00:00.000Z");
});

test("Schlaf: Phasen, Dauer, Ende — und die Nacht gehoert zum Tag des Aufwachens", () => {
  const zeilen = [
    z(C + "SleepAnalysis", "2026-09-03T21:00:00Z", "2026-09-03T21:20:00Z", { categoryValue: 0 }), // inBed
    z(C + "SleepAnalysis", "2026-09-03T21:20:00Z", "2026-09-03T22:50:00Z", { categoryValue: 3 }), // core 90
    z(C + "SleepAnalysis", "2026-09-03T22:50:00Z", "2026-09-04T00:10:00Z", { categoryValue: 4 }), // deep 80
    z(C + "SleepAnalysis", "2026-09-04T00:10:00Z", "2026-09-04T00:20:00Z", { categoryValue: 2 }), // awake 10
    z(C + "SleepAnalysis", "2026-09-04T00:20:00Z", "2026-09-04T02:00:00Z", { categoryValue: 5 }), // rem 100
    z(C + "SleepAnalysis", "2026-09-04T02:00:00Z", "2026-09-04T05:00:00Z", { categoryValue: 3 }), // core 180
    // Nickerchen am Nachmittag (lokal 15:00-15:40): kein Teil der Nacht.
    z(C + "SleepAnalysis", "2026-09-04T13:00:00Z", "2026-09-04T13:40:00Z", { categoryValue: 1 }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  assert.equal(p.tage.length, 1);
  const t = p.tage[0];
  assert.equal(t.date, "2026-09-04");
  assert.equal(t.sleepHours, 7.5); // 90+80+100+180 = 450 Min
  assert.equal(t.sleepEndAt.toISOString(), "2026-09-04T05:00:00.000Z");
  assert.deepEqual(t.sleepDetail, { tiefMin: 80, remMin: 100, leichtMin: 270, wachMin: 10 });
  assert.equal(t.origin, "Apple Watch");
});

test("zwei Schlaf-Quellen: die laengere Nacht gewinnt, nie die Summe", () => {
  const zeilen = [
    z(C + "SleepAnalysis", "2026-09-03T22:00:00Z", "2026-09-04T05:00:00Z", { categoryValue: 1 }), // Watch 7 h
    z(C + "SleepAnalysis", "2026-09-03T22:30:00Z", "2026-09-04T05:30:00Z", { categoryValue: 3, sourceBundle: "com.ouraring.oura", sourceName: "Oura" }), // Oura 7 h
    z(C + "SleepAnalysis", "2026-09-04T05:30:00Z", "2026-09-04T05:45:00Z", { categoryValue: 4, sourceBundle: "com.ouraring.oura", sourceName: "Oura" }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  assert.equal(p.tage[0].sleepHours, 7.25);
  assert.equal(p.tage[0].origin, "Oura");
  // Die Watch kennt nur "asleep": keine Phasen vortaeuschen.
  const nurWatch = projiziereTage([zeilen[0]], TZ, new Set(["2026-09-04"]));
  assert.equal(nurWatch.tage[0].sleepDetail, null);
});

test("Schritte: je Quelle summiert, die groesste gewinnt — iPhone und Watch addieren sich nicht", () => {
  const zeilen = [
    z(Q + "StepCount", "2026-09-04T06:00:00Z", "2026-09-04T06:10:00Z", { value: 400, sourceBundle: "com.apple.health.watch" }),
    z(Q + "StepCount", "2026-09-04T06:00:00Z", "2026-09-04T06:10:00Z", { value: 380, sourceBundle: "com.apple.health.phone" }),
    z(Q + "StepCount", "2026-09-04T09:00:00Z", "2026-09-04T09:10:00Z", { value: 600, sourceBundle: "com.apple.health.watch" }),
    z(Q + "StepCount", "2026-09-04T09:00:00Z", "2026-09-04T09:10:00Z", { value: 700, sourceBundle: "com.apple.health.phone" }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  assert.equal(p.tage[0].steps, 1080); // phone 380+700, nicht 2080
});

test("Ruhepuls/HRV im Mittel, VO2max und Gewicht der letzte Wert, Pfund wird zu Kilogramm, Atmung/SpO2 ins Detail", () => {
  const zeilen = [
    z(Q + "RestingHeartRate", "2026-09-04T04:00:00Z", "2026-09-04T04:00:00Z", { value: 47 }),
    z(Q + "RestingHeartRate", "2026-09-04T10:00:00Z", "2026-09-04T10:00:00Z", { value: 49 }),
    z(Q + "HeartRateVariabilitySDNN", "2026-09-04T03:00:00Z", "2026-09-04T03:00:00Z", { value: 61.25 }),
    z(Q + "HeartRateVariabilitySDNN", "2026-09-04T04:00:00Z", "2026-09-04T04:00:00Z", { value: 58.75 }),
    z(Q + "VO2Max", "2026-09-04T08:00:00Z", "2026-09-04T08:00:00Z", { value: 51.2 }),
    z(Q + "VO2Max", "2026-09-04T16:00:00Z", "2026-09-04T16:00:00Z", { value: 52.4 }),
    z(Q + "BodyMass", "2026-09-04T06:00:00Z", "2026-09-04T06:00:00Z", { value: 165.3, unit: "lb", sourceBundle: "com.withings.wiScaleNG" }),
    z(Q + "RespiratoryRate", "2026-09-04T02:00:00Z", "2026-09-04T02:00:00Z", { value: 13.2 }),
    z(Q + "OxygenSaturation", "2026-09-04T02:00:00Z", "2026-09-04T02:00:00Z", { value: 0.97 }),
    z(Q + "OxygenSaturation", "2026-09-04T03:00:00Z", "2026-09-04T03:00:00Z", { value: 0.95 }),
    z(Q + "AppleSleepingWristTemperature", "2026-09-04T03:00:00Z", "2026-09-04T03:00:00Z", { value: 35.83 }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  const t = p.tage[0];
  assert.equal(t.restingHr, 48);
  assert.equal(t.hrv, 60);
  assert.equal(t.vo2max, 52.4);
  assert.equal(t.weightKg, 75);
  assert.deepEqual(t.sleepDetail, { atmungProMin: 13.2, spo2Prozent: 96, handgelenkTempC: 35.83 });
  assert.equal(t.sleepHours, null);
});

test("Ernaehrung: je Tag eine App, und sie heisst beim Namen", () => {
  const zeilen = [
    z(Q + "DietaryEnergyConsumed", "2026-09-04T10:00:00Z", "2026-09-04T10:00:00Z", { value: 1800, sourceBundle: "com.cronometer.app" }),
    z(Q + "DietaryProtein", "2026-09-04T10:00:00Z", "2026-09-04T10:00:00Z", { value: 120.4, sourceBundle: "com.cronometer.app" }),
    z(Q + "DietaryCarbohydrates", "2026-09-04T18:00:00Z", "2026-09-04T18:00:00Z", { value: 210, sourceBundle: "com.cronometer.app" }),
    z(Q + "DietaryEnergyConsumed", "2026-09-04T12:00:00Z", "2026-09-04T12:00:00Z", { value: 500, sourceBundle: "com.myfitnesspal.mfp" }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  assert.equal(p.tage.length, 0);
  assert.deepEqual(p.bilanzen, [{ date: "2026-09-04", quelle: "Cronometer", calories: 1800, carbs: 210, protein: 120, fat: 0, naehrstoffe: null }]);
});

test("Menstruationsfluss: Rohwerte 1..5 werden zu Text, Tage ausserhalb der Anfrage fallen weg", () => {
  assert.equal(flussText(2), "leicht");
  assert.equal(flussText(4), "stark");
  assert.equal(flussText(5), "keine");
  assert.equal(flussText(9), null);
  const zeilen = [
    z(C + "MenstrualFlow", "2026-09-04T00:00:00Z", "2026-09-04T00:00:00Z", { categoryValue: 3 }),
    z(C + "MenstrualFlow", "2026-09-05T00:00:00Z", "2026-09-05T00:00:00Z", { categoryValue: 2 }),
  ];
  const p = projiziereTage(zeilen, TZ, new Set(["2026-09-04"]));
  assert.equal(p.tage.length, 1);
  assert.equal(p.tage[0].menstrualFlow, "mittel");
});

test("Workout: Typ, Ortszeit-Start, Pace, Verlauf — und die Loeschungs-Kennung", () => {
  assert.equal(workoutTyp(37), "Lauf");
  assert.equal(workoutTyp("HKWorkoutActivityTypeCycling"), "Rad");
  assert.equal(workoutTyp("traditionalStrengthTraining"), "Kraft");
  assert.equal(workoutTyp("soccer"), "Fussball");
  assert.equal(workoutTyp(9999), "Training");
  const s = {
    uuid: "W-1",
    type: "HKWorkoutTypeIdentifier",
    familie: "workout",
    start: new Date("2026-09-04T05:30:00Z"),
    end: new Date("2026-09-04T06:30:00Z"),
    value: null,
    unit: null,
    categoryValue: null,
    sourceBundle: "com.apple.health.watch",
    sourceName: "Apple Watch",
    device: null,
    metadata: null,
    workout: { activityType: 37, name: null, durationSec: 3600, distanceM: 12000, energyKcal: 800, avgHr: 148.4, maxHr: 175, avgPower: null, normalizedPower: null, elevationM: 120, verlauf: { schrittSek: 5, startAt: "2026-09-04T05:30:00Z", reihen: { heartRate: [120, 130] } } },
  };
  const e = projiziereWorkout(s, TZ);
  assert.equal(e.externalId, "hk-W-1");
  assert.equal(e.date, "2026-09-04");
  assert.equal(e.startedAt, "2026-09-04 07:30:00");
  assert.equal(e.type, "Lauf");
  assert.equal(e.title, "Lauf");
  assert.equal(e.distanceKm, 12);
  assert.equal(e.durationMin, 60);
  assert.equal(e.avgHr, 148);
  assert.equal(e.avgPaceMinPerKm, 5);
  assert.equal(e.deviceWatts, null);
  assert.equal(e.verlauf.reihen.heartRate.length, 2);
  // Die vier Werte, die bis zum 08.09. im Batch ankamen und verworfen wurden:
  // Kalorien in die Spalte, Max-Puls/Hoehenmeter/Kalorien in die Detailansicht
  // (dieselbe Struktur wie bei Garmin, mit Herkunft).
  assert.equal(e.calories, 800);
  assert.equal(e.detail.quelle, "Apple Health");
  assert.equal(e.detail.maxHr, 175);
  assert.equal(e.detail.hoehenmeter, 120);
  assert.equal(e.detail.kalorien, 800);
  assert.equal(e.detail.startZeit, "2026-09-04T05:30:00.000Z");
  // Ein Max-Puls von 300 ist ein Sensorfehler, kein Wert — dann greift der Verlauf.
  const kaputt = projiziereWorkout({ ...s, workout: { ...s.workout, maxHr: 300, verlauf: { schrittSek: 5, startAt: "x", reihen: { heartRate: [120, 168] } } } }, TZ);
  assert.equal(kaputt.detail.maxHr, 168);
  // Ohne Kalorien/Hoehenmeter fehlen die Felder, statt als 0 dazustehen.
  const leer = projiziereWorkout({ ...s, workout: { ...s.workout, energyKcal: null, elevationM: null, maxHr: null, verlauf: null } }, TZ);
  assert.equal(leer.calories, null);
  assert.equal("kalorien" in leer.detail, false);
  assert.equal("hoehenmeter" in leer.detail, false);
  // Eine fremde App im Namen, wenn das Workout keinen eigenen Namen hat.
  const g = projiziereWorkout({ ...s, sourceBundle: "com.garmin.connect.mobile", sourceName: "Connect" }, TZ);
  assert.equal(g.title, "Lauf (Garmin)");
});

test("betroffeneTage: nur abgebildete Typen, im lokalen Datum", () => {
  const t = betroffeneTage(
    [
      { type: Q + "StepCount", endAt: new Date("2026-09-03T23:30:00Z") },
      { type: Q + "EnvironmentalAudioExposure", endAt: new Date("2026-09-03T23:30:00Z") },
      { type: C + "SleepAnalysis", endAt: new Date("2026-09-04T05:00:00Z") },
    ],
    TZ,
  );
  assert.deepEqual([...t], ["2026-09-04"]);
});
