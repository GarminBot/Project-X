// Garmins Pushes in unsere Werte uebersetzen (lib/garminPushDaten.ts) — rein.
import test from "node:test";
import assert from "node:assert/strict";
import {
  aktivitaetAus, bodyBatteryAus, eckwerteAus, fitnessTeil, geraetAus, hrvAus, koerperAus, legeTageZusammen, nachtTeil, ruhepulsAus, schlafAus, schlafStatus, tagesTeil, waageTeil, zyklusAus,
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
    distanceKm: 10, durationMin: 50, avgHr: 148, avgPaceMinPerKm: 5, calories: 640, elevationGainM: 210, elevationLossM: 205, source: "Garmin",
  });
});

test("Geraet, Hoechstpuls und Frequenz stehen schon in der Meldung", () => {
  const e = { deviceName: "Garmin Testuhr 1", maxHeartRateInBeatsPerMinute: 181, averageRunCadenceInStepsPerMinute: 171.6, activeKilocalories: 512 };
  assert.deepEqual(eckwerteAus(e), { geraet: "Garmin Testuhr 1", maxHr: 181, trittfrequenz: 172, kalorien: 512, nurZusammenfassung: true });
  assert.equal(eckwerteAus({ averageBikeCadenceInRoundsPerMinute: 88 }).trittfrequenz, 88);
  assert.deepEqual(eckwerteAus({ maxRunCadenceInStepsPerMinute: 191, maxSpeedInMetersPerSecond: 5, steps: 6400 }), {
    frequenzMax: 191, bestesTempoMinProKm: 3.333, schritte: 6400, nurZusammenfassung: true,
  });
  assert.equal(eckwerteAus({ numberOfActiveLengths: 60 }).bahnen, 60);
  assert.equal(eckwerteAus({ averageSwimCadenceInStrokesPerMinute: 27 }).trittfrequenz, 27);
  assert.equal(eckwerteAus({ activityName: "Lauf" }), null, "nichts zu sagen heisst nichts zu speichern");
  // Von Hand erfasst: es war kein Geraet dabei.
  assert.equal(geraetAus({ deviceName: "unknown" }), null);
  assert.equal(eckwerteAus({ deviceName: "unknown", maxHeartRateInBeatsPerMinute: 0 }), null);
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
  assert.equal("calories" in a, false, "ohne Angabe kein Wert");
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
  const ende = (START - 8 * 3600 + 27_000 + 900) * 1000;
  assert.equal(schlafAus(ohne).sleepEndAt.getTime(), ende);
  // Was nicht messbar war, gehoert zur Nacht, in beiden Schreibweisen.
  assert.equal(schlafAus({ ...ohne, unmeasurableSleepInSeconds: 600 }).sleepEndAt.getTime(), ende + 600_000);
  assert.equal(schlafAus({ ...ohne, unmeasurableSleepDurationInSeconds: 600 }).sleepEndAt.getTime(), ende + 600_000);
});

test("fehlt der Kalendertag, gehoert die Nacht zu dem Tag, an dem er aufwacht", () => {
  const { calendarDate, ...ohne } = nacht;
  assert.equal(schlafAus(ohne).date, calendarDate);
  // 23:30 Uhr Ortszeit eingeschlafen, 00:30 Uhr UTC-Tag davor: es zaehlt die Uhr am Arm.
  assert.equal(schlafAus({ startTimeInSeconds: START - 86_400, startTimeOffsetInSeconds: 0, durationInSeconds: 20 * 3600 }).date, "2026-12-20");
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
  // Uhr erst mittags angezogen: kein Morgenwert, auch nicht der vom Abend.
  assert.equal(bodyBatteryAus({ calendarDate: "2026-12-20", startTimeInSeconds: mitternacht, startTimeOffsetInSeconds: 3600, timeOffsetBodyBatteryValues: { [13 * 3600]: 55, [23 * 3600]: 40 } }), null);
});

test("Body Battery: an den Tagen der Zeitumstellung liegt die 12-Uhr-Grenze richtig", () => {
  const amTag = (date, beginn, versatz, werte) => {
    const start = Date.parse(beginn) / 1000;
    const karte = Object.fromEntries(werte.map(([wann, wert]) => [Date.parse(wann) / 1000 - start, wert]));
    return bodyBatteryAus({ calendarDate: date, startTimeInSeconds: start, startTimeOffsetInSeconds: versatz, timeOffsetBodyBatteryValues: karte })?.bodyBattery;
  };
  // Sommerzeit ab So 28.03.2027: 34 um 07:00, Nickerchen auf 47 um 12:50.
  assert.equal(amTag("2027-03-28", "2027-03-27T23:00:00Z", 3600, [["2027-03-28T05:00:00Z", 34], ["2027-03-28T10:50:00Z", 47]]), 34);
  // Winterzeit ab So 25.10.2026: ausgeschlafen bis 11:30 mit 70, um 10:59 erst 64.
  assert.equal(amTag("2026-10-25", "2026-10-24T22:00:00Z", 7200, [["2026-10-25T09:59:00Z", 64], ["2026-10-25T10:30:00Z", 70]]), 70);
  // Wer in einer anderen Zeitzone ist, stellt nicht mit uns um.
  assert.equal(amTag("2027-03-28", "2027-03-28T00:00:00Z", 0, [["2027-03-28T07:00:00Z", 34], ["2027-03-28T11:50:00Z", 47]]), 47);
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
  assert.deepEqual(waageTeil({ measurementTimeInSeconds: START, measurementTimeOffsetInSeconds: 3600, muscleMassInGrams: 33_480, boneMassInGrams: 3210, bodyWaterInPercent: 58.27 }), {
    date: "2026-12-20", teil: { muskelKg: 33.5, knochenKg: 3.2, wasserPct: 58.3 },
  });
  assert.equal(waageTeil({ measurementTimeInSeconds: START, weightInGrams: 71_000 }), null, "das Gewicht steht in der eigenen Spalte");
  assert.deepEqual(legeTageZusammen([{ date: "a", hrv: 1 }, { date: "a", restingHr: 2 }, { date: "a", hrv: 3 }]), [{ date: "a", hrv: 3, restingHr: 2 }]);
});

test("Zyklus: nur ein eingetragener Beginn ist eine Blutung, eine Vorhersage nie", () => {
  const e = { summaryId: "z", periodStartDate: "2026-12-03", dayInCycle: 18, currentPhaseType: "LUTEAL", isPredictedCycle: false, fertileWindowStart: 11 };
  assert.deepEqual(zyklusAus(e), { beginn: "2026-12-03", stand: "2026-12-20", schwanger: null });
  assert.deepEqual(zyklusAus({ ...e, isPredictedCycle: true }), { beginn: null, stand: "2026-12-20", schwanger: null });
  assert.equal(zyklusAus({ ...e, pregnancySnapshot: {} }).schwanger, null, "ein leeres Feld heisst nicht schwanger");
  assert.equal(zyklusAus({ dayInCycle: 3 }), null);
});

test("Schwangerschaft: vom ersten Tag bis zum Termin, keine Blutung", () => {
  const e = { periodStartDate: "2026-09-01", dayInCycle: 111, currentPhaseType: "SECOND_TRIMESTER", pregnancySnapshot: { dueDate: "2027-06-08", originalDueDate: "2027-06-10", pregnancyCycleStartDate: "2026-09-01" } };
  assert.deepEqual(zyklusAus(e), { beginn: null, stand: "2026-12-20", schwanger: { von: "2026-09-01", bis: "2027-06-08" } });
  // Ohne Angaben zum Termin: 40 Wochen ab dem ersten Tag.
  assert.deepEqual(zyklusAus({ ...e, pregnancySnapshot: {} }).schwanger, { von: "2026-09-01", bis: "2027-06-08" });
});
