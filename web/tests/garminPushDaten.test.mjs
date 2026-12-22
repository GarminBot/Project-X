// Garmins Pushes in unsere Werte uebersetzen (lib/garminPushDaten.ts) — rein.
import test from "node:test";
import assert from "node:assert/strict";
import {
  aktivitaetAus, bodyBatteryAus, fitnessTeil, hrvAus, koerperAus, legeTageZusammen, nachtTeil, ruhepulsAus, schlafAus, schlafStatus, tagesTeil,
} from "../lib/garminPushDaten.ts";
import { schlafGuete } from "../lib/engines/schlafGuete.ts";

const START = Date.parse("2026-12-20T07:00:00Z") / 1000;

test("eine Einheit bekommt dieselbe Kennung und Form wie beim alten Weg", () => {
  const a = aktivitaetAus({
    userId: "g", summaryId: "123", activityId: 123, activityName: "Morgenlauf", activityType: "TRAIL_RUNNING",
    startTimeInSeconds: START, startTimeOffsetInSeconds: 3600, durationInSeconds: 3000, distanceInMeters: 10_000,
    averageHeartRateInBeatsPerMinute: 148, totalElevationGainInMeters: 210.4, totalElevationLossInMeters: 205, activeKilocalories: 640,
  });
  assert.deepEqual(a, {
    externalId: "garmin-123", date: "2026-12-20", startedAt: "2026-12-20 08:00:00", title: "Morgenlauf", type: "trail_running",
    distanceKm: 10, durationMin: 50, avgHr: 148, avgPaceMinPerKm: 5, elevationGainM: 210, elevationLossM: 205, source: "Garmin",
  });
});

test("der Tag ist der Tag des Athleten, nicht der in Weltzeit", () => {
  const spaet = Date.parse("2026-12-20T23:30:00Z") / 1000;
  assert.equal(aktivitaetAus({ activityId: 1, startTimeInSeconds: spaet, startTimeOffsetInSeconds: 3600 }).date, "2026-12-21");
  assert.equal(aktivitaetAus({ activityId: 1, startTimeInSeconds: spaet, startTimeOffsetInSeconds: -5 * 3600 }).date, "2026-12-20");
});

test("Kraft ohne Distanz und Puls ergibt leere Werte, keine Nullen", () => {
  const a = aktivitaetAus({ activityId: "77", activityType: "STRENGTH_TRAINING", startTimeInSeconds: START, durationInSeconds: 2700 });
  assert.equal(a.distanceKm, 0);
  assert.equal(a.avgPaceMinPerKm, null);
  assert.equal(a.avgHr, null);
  assert.equal("calories" in a, false, "nur aktive Kalorien — die ganzen stehen in der Aufzeichnung");
  assert.equal(aktivitaetAus({ activityId: 78, startTimeInSeconds: START, manual: true, activeKilocalories: 300 }).calories, 300);
  assert.equal(aktivitaetAus({ activityId: "abc", startTimeInSeconds: START }), null);
  // Bei einer von Hand erfassten Einheit ist nur die summaryId zugesagt.
  assert.equal(aktivitaetAus({ summaryId: "79", startTimeInSeconds: START, manual: true }).externalId, "garmin-79");
  assert.equal(aktivitaetAus({ summaryId: "79-file", startTimeInSeconds: START }), null, "eine Aufzeichnung ist keine Einheit");
  assert.equal(aktivitaetAus({ activityId: 5 }), null, "ohne Startzeit keine Einheit");
});

const nacht = {
  calendarDate: "2026-12-20", startTimeInSeconds: START - 8 * 3600, startTimeOffsetInSeconds: 3600, durationInSeconds: 27_000,
  deepSleepDurationInSeconds: 5400, lightSleepDurationInSeconds: 15_600, remSleepInSeconds: 6000, awakeDurationInSeconds: 900,
  sleepLevelsMap: { deep: [{ startTimeInSeconds: START - 28_800, endTimeInSeconds: START - 23_400 }], light: [{ startTimeInSeconds: START - 2000, endTimeInSeconds: START - 900 }] },
  validation: "ENHANCED_FINAL", overallSleepScore: { value: 84, qualifierKey: "GOOD" },
  timeOffsetSleepRespiration: { 0: 14, 60: 15, 120: 0 }, timeOffsetSleepSpo2: { 0: 95, 60: 97 },
};

test("eine Nacht: Dauer ohne Wachzeit, Phasen, Ende, Bewertung", () => {
  const z = schlafAus(nacht);
  assert.equal(z.sleepHours, 7.5);
  assert.equal(z.sleepEndAt.getTime(), (START - 900) * 1000);
  assert.deepEqual(z.sleepDetail, {
    tiefMin: 90, leichtMin: 260, remMin: 100, wachMin: 15, score: 84, scoreLabel: "GOOD", atmungProMin: 14.5, spo2Prozent: 96, stressSchnitt: null, unruhigeMomente: null,
  });
  assert.deepEqual(nachtTeil(z), { date: "2026-12-20", teil: { respirationAvg: 14.5, spo2Avg: 96 } });
});

test("ohne Abschnitte rechnet sich das Ende aus den Dauern", () => {
  const { sleepLevelsMap, ...ohne } = nacht;
  assert.ok(sleepLevelsMap);
  assert.equal(schlafAus(ohne).sleepEndAt.getTime(), (START - 8 * 3600 + 27_000 + 900) * 1000);
});

test("die Uhr lag daneben: nur die Dauer, keine erfundenen Phasen", () => {
  const z = schlafAus({ ...nacht, validation: "OFF_WRIST", overallSleepScore: undefined, timeOffsetSleepRespiration: null, timeOffsetSleepSpo2: null });
  assert.equal(z.sleepHours, 7.5);
  assert.equal(z.sleepDetail, null);
  assert.equal(schlafAus({ ...nacht, durationInSeconds: 0 }), null, "nur ein Nickerchen ist keine Nacht");
});

test("Garmins Urteil landet in den Stufen, auf die die Morgennachricht geeicht ist", () => {
  for (const v of ["AUTO_FINAL", "ENHANCED_FINAL", "MANUAL", "AUTO_MANUAL", "DEVICE"]) assert.equal(schlafGuete(schlafStatus(v)), "final", v);
  // Wer zwei Garmin-Geraete hat, bekommt nie etwas anderes. "vorlaeufig" hiesse
  // fuer ihn: jeden Tag erst die Notbremse.
  for (const v of ["AUTO_TENTATIVE", "ENHANCED_TENTATIVE", "OFF_WRIST"]) assert.equal(schlafGuete(schlafStatus(v)), "gewertet", v);
  assert.equal(schlafStatus(undefined), null);
});

test("Body Battery: der Hoechstwert des Morgens, nicht der des Abends", () => {
  const mitternacht = Date.parse("2026-12-19T23:00:00Z") / 1000; // 00:00 Ortszeit
  const z = bodyBatteryAus({
    calendarDate: "2026-12-20", startTimeInSeconds: mitternacht, startTimeOffsetInSeconds: 3600,
    timeOffsetBodyBatteryValues: { 0: 30, [7 * 3600]: 81, [12 * 3600]: 99, [20 * 3600]: 100, 60: -1 },
  });
  assert.deepEqual(z, { date: "2026-12-20", bodyBattery: 81 });
  assert.equal(bodyBatteryAus({ calendarDate: "2026-12-20", startTimeInSeconds: mitternacht }), null);
});

test("Tageswerte: Intensitaetspunkte wie bei Garmin, 'zu wenig gemessen' ist kein Stress", () => {
  const e = {
    calendarDate: "2026-12-20", steps: 9120, floorsClimbed: 11, moderateIntensityDurationInSeconds: 1200, vigorousIntensityDurationInSeconds: 1800,
    restingHeartRateInBeatsPerMinute: 47, averageStressLevel: -1,
  };
  assert.deepEqual(tagesTeil(e), { date: "2026-12-20", teil: { steps: 9120, floors: 11, intensityMinutes: 80, restingHr: 47 } });
  assert.deepEqual(ruhepulsAus(e), { date: "2026-12-20", restingHr: 47, restingHrMethod: ruhepulsAus(e).restingHrMethod });
  assert.equal(ruhepulsAus({ calendarDate: "2026-12-20", minHeartRateInBeatsPerMinute: 41 }), null, "das Tagesminimum ist kein Ruhepuls");
  assert.equal(tagesTeil({ calendarDate: "gestern", steps: 5 }), null);
});

test("HRV, VO2max und Waage", () => {
  assert.deepEqual(hrvAus({ calendarDate: "2026-12-20", lastNightAvg: 62 }), { date: "2026-12-20", hrv: 62 });
  assert.equal(hrvAus({ calendarDate: "2026-12-20" }), null);
  assert.deepEqual(fitnessTeil({ calendarDate: "2026-12-20", vo2Max: 52.04, vo2MaxCycling: null, fitnessAge: 31 }), { date: "2026-12-20", teil: { vo2maxRunning: 52, fitnessAge: 31 } });
  assert.deepEqual(koerperAus({ measurementTimeInSeconds: START, measurementTimeOffsetInSeconds: 3600, weightInGrams: 71_460, bodyFatInPercent: 14.26 }), { date: "2026-12-20", weightKg: 71.5, bodyFatPct: 14.3 });
  assert.equal(koerperAus({ measurementTimeInSeconds: START }), null);
  assert.deepEqual(legeTageZusammen([{ date: "a", hrv: 1 }, { date: "a", restingHr: 2 }, { date: "a", hrv: 3 }]), [{ date: "a", hrv: 3, restingHr: 2 }]);
});
