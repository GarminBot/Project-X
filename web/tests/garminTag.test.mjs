// Was die Uhr ueber den Tag schickt: lesen (lib/garminTagDaten.ts),
// zusammenlegen und in Worte fassen (lib/garminTag.ts). Alle Werte erfunden.
import test from "node:test";
import assert from "node:assert/strict";

const T = await import("../lib/garminTag.ts");
const D = await import("../lib/garminTagDaten.ts");

/** Mitternacht am 20.12. in Zuerich, in Weltzeit. */
const MITTERNACHT = Date.parse("2026-12-19T23:00:00Z") / 1000;
const um = (h, min = 0) => h * 3600 + min * 60;
const tag = { calendarDate: "2026-12-20", startTimeInSeconds: MITTERNACHT, startTimeOffsetInSeconds: 3600 };
/** Eine Karte "Sekunden seit Beginn -> Wert" ueber den ganzen Tag. */
const karte = (vonH, bisH, wert, schrittMin = 5) => Object.fromEntries(Array.from({ length: ((bisH - vonH) * 60) / schrittMin }, (_, i) => [um(vonH) + i * schrittMin * 60, wert]));

test("Tageswerte: Ziele, Bewegung und der Puls je Viertelstunde in Ortszeit", () => {
  const s = D.tagAusTageswerten({
    ...tag, activeKilocalories: 812, bmrKilocalories: 1760, distanceInMeters: 9400, activeTimeInSeconds: 6300, minHeartRateInBeatsPerMinute: 43, maxHeartRateInBeatsPerMinute: 171,
    maxStressLevel: 88, restStressDurationInSeconds: 21_600, lowStressDurationInSeconds: 7200, highStressDurationInSeconds: 0, stressQualifier: "balanced", stepsGoal: 8000,
    timeOffsetHeartRateSamples: { 0: 50, 300: 54, [um(7)]: 60, [um(23, 59)]: 58, 60: 0 },
  });
  assert.equal(s.date, "2026-12-20");
  assert.deepEqual(s.tag, {
    aktivKcal: 812, grundumsatzKcal: 1760, distanzM: 9400, aktiveMin: 105, pulsMin: 43, pulsMax: 171, stressMax: 88, stressMinuten: { ruhe: 360, tief: 120 }, stressUrteil: "balanced", schrittziel: 8000,
  });
  assert.equal(s.verlauf.puls.length, 96);
  assert.deepEqual([s.verlauf.puls[0], s.verlauf.puls[1], s.verlauf.puls[28], s.verlauf.puls[95]], [52, null, 60, 58]);
  assert.equal(D.tagAusTageswerten({ steps: 5 }), null, "ohne Tag kein Tag");
});

test("aktive Kalorien ersetzen die Schaetzung nur fuer einen ganzen, getragenen Tag", () => {
  const e = { ...tag, activeKilocalories: 900, durationInSeconds: 86_400, timeOffsetHeartRateSamples: karte(0, 20, 60) };
  assert.deepEqual(D.aktiveKalorienAus(e), { date: "2026-12-20", activeKcal: 900 });
  assert.equal(D.aktiveKalorienAus({ ...e, durationInSeconds: 20 * 3600 }), null, "der Tag laeuft noch");
  assert.equal(D.aktiveKalorienAus({ ...e, timeOffsetHeartRateSamples: karte(0, 9, 60) }), null, "die Uhr lag auf dem Nachttisch");
  assert.equal(D.aktiveKalorienAus({ ...e, timeOffsetHeartRateSamples: undefined }), null);
  // Die Umstellung auf Sommerzeit macht den Tag 23 Stunden lang, er ist trotzdem ganz.
  assert.ok(D.aktiveKalorienAus({ ...e, durationInSeconds: 23 * 3600 }));
});

test("Stress und Body Battery: Verlauf, letzter Stand und was sie bewegt hat", () => {
  const s = D.tagAusStress({
    ...tag, timeOffsetStressLevelValues: { 0: 20, 180: 30, 360: -1, [um(14)]: 60 }, timeOffsetBodyBatteryValues: { 0: 40, [um(7)]: 91, [um(14, 10)]: 55, [um(14, 5)]: 57 },
    bodyBatteryActivityEvents: [{ eventType: "nap", eventStartTimeInSeconds: MITTERNACHT + um(13), eventStartTimeOffsetInSeconds: 3600, duration: 1500, bodyBatteryImpact: 6 }, { eventType: "ACTIVITY" }],
  });
  assert.deepEqual(s.tag, { batterieJetzt: { um: "14:10", wert: 55 }, batterieEreignisse: [{ um: "13:00", art: "NAP", minuten: 25, wirkung: 6 }] });
  assert.deepEqual([s.verlauf.stress[0], s.verlauf.stress[56]], [25, 60], "-1 heisst nicht getragen und ist kein Stress");
  assert.equal(s.verlauf.bodyBattery[56], 55, "ein Stand, kein Mittel");
  assert.equal(D.tagAusStress({ ...tag }), null);
});

test("ohne Kalendertag teilt sich eine Lieferung auf die Tage auf, die sie beruehrt", () => {
  const abend = { startTimeInSeconds: MITTERNACHT + um(23, 50), startTimeOffsetInSeconds: 3600 };
  const s = D.tagAusAtmung({ ...abend, timeOffsetEpochToBreaths: { 0: 14, 300: 15, 900: 13, 60: -2 } });
  assert.deepEqual(s.map((x) => [x.date, x.verlauf.atmung.at(-1)]), [["2026-12-20", 14.5], ["2026-12-21", 13]]);
});

test("an den Tagen der Zeitumstellung stimmen die Uhrzeiten nach der Umstellung", () => {
  // Sommerzeit ab So 28.03.2027, 02:00: um 05:00 Weltzeit ist es 07:00.
  const start = Date.parse("2027-03-27T23:00:00Z") / 1000;
  const um7 = Date.parse("2027-03-28T05:00:00Z") / 1000 - start;
  const sommer = { calendarDate: "2027-03-28", startTimeInSeconds: start, startTimeOffsetInSeconds: 3600 };
  const s = D.tagAusStress({ ...sommer, timeOffsetStressLevelValues: { 0: 20, [um7]: 44 }, timeOffsetBodyBatteryValues: { [um7]: 80 } });
  assert.deepEqual([s.verlauf.stress[0], s.verlauf.stress[28], s.tag.batterieJetzt.um], [20, 44, "07:00"]);
  // Die Nacht beginnt davor und endet danach.
  const nacht = D.tagAusSchlaf({ ...sommer, startTimeInSeconds: start - 1800, durationInSeconds: 21_600, sleepLevelsMap: { deep: [{ startTimeInSeconds: start, endTimeInSeconds: start + um7 }], awake: [{ startTimeInSeconds: start + um7 - 7200, endTimeInSeconds: start + um7 - 6600 }] } });
  assert.deepEqual(nacht.tag.nacht, { von: "23:30", bis: "07:00", wach: [{ um: "05:00", minuten: 10 }] });
  // Winterzeit ab So 25.10.2026, 03:00: um 10:30 Weltzeit ist es 11:30.
  const herbst = Date.parse("2026-10-24T22:00:00Z") / 1000;
  const w = D.tagAusStress({ calendarDate: "2026-10-25", startTimeInSeconds: herbst, startTimeOffsetInSeconds: 7200, timeOffsetBodyBatteryValues: { [Date.parse("2026-10-25T10:30:00Z") / 1000 - herbst]: 70 } });
  assert.equal(w.tag.batterieJetzt.um, "11:30");
});

test("Sauerstoff: laufend gemessen ist ein Verlauf, von Hand gemessen eine Messung", () => {
  const e = { ...tag, timeOffsetSpo2Values: { [um(3)]: 95 } };
  assert.equal(D.tagAusSauerstoff(e)[0].verlauf.spo2[12], 95);
  assert.deepEqual(D.tagAusSauerstoff({ ...e, onDemand: true }), [{ date: "2026-12-20", tag: { spo2Einzeln: [{ um: "03:00", wert: 95 }] } }]);
});

test("Viertelstunden: je Bewegungsart ein Eintrag, zusammen erst die Viertelstunde", () => {
  const e = (activityType, steps, activeTimeInSeconds, activeKilocalories, ab = um(8)) => ({ startTimeInSeconds: MITTERNACHT + ab, startTimeOffsetInSeconds: 3600, activityType, steps, activeTimeInSeconds, activeKilocalories });
  const [s] = D.tagAusViertelstunden([e("WALKING", 600, 400, 20), e("RUNNING", 300, 120, 15), e("SEDENTARY", 0, 380, 0), e("SLEEP", 0, 900, 0, um(2))]);
  assert.equal(s.date, "2026-12-20");
  assert.deepEqual([s.verlauf.schritte[32], s.verlauf.aktivKcal[32], s.verlauf.aktiveMin[32]], [900, 35, 8.7]);
  assert.equal(s.verlauf.aktiveMin[8] ?? null, null, "Schlafen und Sitzen sind keine Bewegung");
});

test("von der Uhr erkannte Bewegung ist keine Einheit", () => {
  const s = D.tagAusErkannt({ calendarDate: "2026-12-20", startTimeInSeconds: MITTERNACHT + um(12) + 0.4, offsetInSeconds: 3600, durationInSeconds: 1200, activityType: "Walking", activitySubType: "Hurdles" });
  assert.deepEqual(s, { date: "2026-12-20", tag: { erkannt: [{ um: "12:00", minuten: 20, art: "Walking, Hurdles" }] } });
  assert.match(T.erkanntText(s.tag), /nicht als Einheit aufgezeichnet: 12:00 Walking, Hurdles 20 Min/);
});

test("die Nacht: Zeiten, Wachphasen, Urteile, Nickerchen", () => {
  const e = {
    ...tag, startTimeInSeconds: MITTERNACHT - 1800, durationInSeconds: 27_000, awakeDurationInSeconds: 720,
    sleepLevelsMap: { deep: [{ startTimeInSeconds: MITTERNACHT, endTimeInSeconds: MITTERNACHT + um(6, 45) }], awake: [{ startTimeInSeconds: MITTERNACHT + um(3), endTimeInSeconds: MITTERNACHT + um(3, 12) }, { startTimeInSeconds: MITTERNACHT + um(4), endTimeInSeconds: MITTERNACHT + um(4, 1) }] },
    sleepScores: { totalDuration: { qualifierKey: "GOOD" }, deepPercentage: { qualifierKey: "EXCELLENT" } },
    naps: [{ napStartTimeInSeconds: MITTERNACHT + um(14), napOffsetInSeconds: 3600, napDurationInSeconds: 1500 }],
  };
  assert.deepEqual(D.tagAusSchlaf(e), {
    date: "2026-12-20",
    tag: { nacht: { von: "23:30", bis: "06:45", wach: [{ um: "03:00", minuten: 12 }] }, nickerchen: [{ um: "14:00", minuten: 25 }], schlafUrteile: { dauer: "good", tief: "excellent" } },
  });
  // Ein Nickerchen ohne Nacht traegt keinen Kalendertag und gehoert zu seinem eigenen.
  const { calendarDate, sleepLevelsMap, ...nurNap } = { ...e, durationInSeconds: 0, sleepScores: undefined };
  assert.ok(calendarDate && sleepLevelsMap);
  assert.deepEqual(D.tagAusSchlaf(nurNap), { date: "2026-12-20", tag: { nickerchen: [{ um: "14:00", minuten: 25 }] } });
});

test("HRV, Hauttemperatur, Atemvariation, Zwei-Minuten-Messung, Blutdruck", () => {
  const hrv = D.jeTag(D.tagAusHrv({ ...tag, lastNight5MinHigh: 92, hrvValues: { [um(2)]: 60, [um(2, 5)]: 70 } }));
  assert.deepEqual(hrv, [{ date: "2026-12-20", tag: { hrvHoechst: 92 }, verlauf: { hrv: [...Array(8).fill(null), 65] } }]);
  assert.deepEqual(D.tagAusHaut({ ...tag, avgDeviationCelsius: -0.32 }).tag, { hautAbweichungC: -0.3 });
  assert.deepEqual(D.tagAusAtemvariation({ ...tag, variation: "OCCASIONAL" }).tag, { atemVariation: "occasional" });
  assert.equal(D.tagAusAtemvariation({ ...tag, variation: "UNMEASURABLE" }), null);
  const m = D.tagAusMomentaufnahme({ ...tag, startTimeInSeconds: MITTERNACHT + um(9), summaries: [{ summaryType: "heart_rate", avgValue: 58.4 }, { summaryType: "rmssd_hrv", avgValue: 41 }, { summaryType: "stress", avgValue: -1 }] });
  assert.deepEqual(m.tag, { momentaufnahmen: [{ um: "09:00", puls: 58, rmssd: 41 }] });
  assert.match(T.tagTeile(m.tag)[0], /HRV im Sitzen 41 ms \(nicht mit der Nacht vergleichbar\)/);
  const bd = (systolic, diastolic) => D.tagAusBlutdruck({ measurementTimeInSeconds: MITTERNACHT + um(8), measurementTimeOffsetInSeconds: 3600, systolic, diastolic, pulse: 61 });
  assert.deepEqual(bd(128, 79).tag, { blutdruck: [{ um: "08:00", sys: 128, dia: 79, puls: 61 }] });
  assert.equal(bd(79, 128), null, "vertauscht ist keine Messung");
});

test("Trinken und Essen: die Summe des Tages und seine Mahlzeiten", () => {
  assert.deepEqual(D.trinkenAus({ ...tag, fluidIntakeInML: 0 }), { date: "2026-12-20", ml: 0 }, "zurueckgenommen ist auch eine Angabe");
  const f = (zeit, kiloCalories, proteinInGrams) => ({ mealConsumedTimeInLocal: zeit, nutritionContentIntake: { kiloCalories, proteinInGrams } });
  const { essen } = D.essenAus({ ...tag, dailyNutritionIntake: { kiloCalories: 1450, carbsInGrams: 180.24, proteinInGrams: 90, fatInGrams: 41 }, loggedFoods: [f("12:30:00", 500, 30), f("08:00:00", 350, 12.5), f("12:30:00", 100, 5), { mealConsumedTimeInLocal: "9 Uhr" }] });
  assert.deepEqual(essen, { kcal: 1450, kh: 180.2, eiweiss: 90, fett: 41, mahlzeiten: [{ um: "08:00", kcal: 350, eiweiss: 12.5 }, { um: "12:30", kcal: 600, kh: undefined, eiweiss: 35, fett: undefined }] });
  assert.match(T.essenText(essen), /1.450 kcal, 180 g Kohlenhydrate, 90 g Protein, 41 g Fett\. Einträge: 08:00 350 kcal \(13 g Protein\), 12:30 600 kcal/);
  assert.deepEqual(D.essenAus({ ...tag, dailyNutritionIntake: { kiloCalories: 0 }, loggedFoods: [] }), { date: "2026-12-20", essen: null }, "alles geloescht");
  assert.equal(D.essenAus(tag), null);
});

test("zusammenlegen: Messwerte vom spaeteren Stand, Zaehler nie kleiner, Listen ohne Doppel", () => {
  const a = { schrittziel: 8000, batterieJetzt: { um: "14:00", wert: 60 }, erkannt: [{ um: "08:00", minuten: 10, art: "Walking" }], blutdruck: [{ um: "07:00", sys: 130, dia: 80 }] };
  const b = { batterieJetzt: { um: "12:00", wert: 70 }, erkannt: [{ um: "08:00", minuten: 25, art: "Walking" }, { um: "07:30", minuten: 12, art: "Cycling" }] };
  const vorwaerts = T.legeTagZusammen(a, b);
  assert.deepEqual(vorwaerts.erkannt, [{ um: "07:30", minuten: 12, art: "Cycling" }, { um: "08:00", minuten: 25, art: "Walking" }]);
  assert.deepEqual([vorwaerts.batterieJetzt.wert, vorwaerts.schrittziel, vorwaerts.blutdruck.length], [60, 8000, 1], "der juengere Stand der Body Battery gilt");
  assert.deepEqual(T.legeTagZusammen(b, a), vorwaerts, "die Reihenfolge der Lieferungen ist egal");
  assert.deepEqual(T.legeVerlaufZusammen({ puls: [50, null, 60], schritte: [100, 200] }, { puls: [null, 55, 62, 70], schritte: [80, 260] }), { puls: [50, 55, 62, 70], schritte: [100, 260] });
  assert.equal(T.uhrGetragen({ puls: Array(56).fill(60) }), true);
  assert.equal(T.uhrGetragen({ puls: Array(55).fill(60) }), false);
});

test("Klartext: bei jeder Nachricht nur das, was heute etwas aendert", () => {
  const t = {
    batterieJetzt: { um: "14:10", wert: 55 }, batterieGeladen: 62, batterieEreignisse: [{ um: "13:00", art: "NAP", minuten: 25, wirkung: 6 }, { um: "17:00", art: "ACTIVITY", minuten: 70, wirkung: -14 }],
    nickerchen: [{ um: "13:00", minuten: 25 }], stressMax: 88, stressMinuten: { ruhe: 360, hoch: 45 }, hautAbweichungC: 0.6, distanzM: 9400, schrittziel: 8000,
  };
  assert.deepEqual(T.uhrTagKurz(t), ["Nickerchen 25 Min"], "die Body Battery hoert er nur auf seine Frage (R-142)");
  assert.deepEqual(T.uhrTagKurz(null), []);
  assert.match(T.batterieText(t), /zuletzt 55\/100 um 14:10, geladen 62, Was sie bewegt hat: 13:00 Nickerchen 25 Min \(\+6\), 17:00 Aktivität 1 h 10 Min \(-14\)/);
  assert.match(T.stressText(t), /höchster 88, Dauer: Ruhe 6 h 0 Min, hoch 45 Min/);
  assert.match(T.nachtText(t), /Hauttemperatur \+0\.6 °C gegenüber der eigenen Norm\. Nickerchen: 13:00 25 Min/);
  assert.equal(T.nachtText({}), "");
  assert.equal(T.stundenText({ puls: [50, 54, null, null, 60], schritte: [0, 0, 0, 0, 300] }), "00 Uhr: Puls 52\n01 Uhr: Puls 60, 300 Schritte");
});
