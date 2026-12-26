// Was eine Aufzeichnung falsch gemessen hat, zaehlt nicht zur Last (lib/messfehler.ts, R-128; Auftrag
// «Stabilisierung nach Audit» R-115: «auf bereinigten Daten: Dubletten, Messfehler, vergessene Stopps»).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./hook.mjs";

const { standAmEnde, trainierteMinuten, trainingsPuls, wegUnmoeglich } = await import("../lib/messfehler.ts");
const { activityLoad, wochenSprung } = await import("../lib/trainingLoad.ts");
const { umfangsMinuten } = await import("../lib/wochenumfang.ts");
const { computeWeeklyVolume } = await import("../lib/analyticsShaping.ts");
const { einheitenSpitzen } = await import("../lib/gelaendeRegeln.ts");

/** 60 Minuten Lauf mit 10 km, danach lief die Uhr 90 Minuten im Stehen weiter. */
const RUNDEN = [{ distanzM: 5000, sekunden: 1800, puls: 150 }, { distanzM: 5000, sekunden: 1800, puls: 150 }];
const STAND = { distanzM: 40, sekunden: 5400, puls: 70 };
const lauf = (mehr = {}) => ({ date: "2026-10-05", type: "Lauf", title: "Lauf", durationMin: 150, distanceKm: 10.04, avgHr: 102, rpe: null, garminDetail: { runden: [...RUNDEN, STAND] }, ...mehr });
const ohneStopp = { ...lauf(), durationMin: 60, distanceKm: 10, avgHr: 150, garminDetail: { runden: RUNDEN } };

test("Ein vergessener Stopp: die lange stehende letzte Runde zaehlt nicht, und ihr Puls auch nicht", () => {
  assert.equal(standAmEnde(lauf()), 90);
  assert.equal(trainierteMinuten(lauf()), 60);
  assert.equal(Math.round(trainingsPuls(lauf())), 150, "(102×150 − 70×90) / 60");
  // Ohne ihn bleibt alles, wie es ist.
  assert.deepEqual([standAmEnde(ohneStopp), trainierteMinuten(ohneStopp), trainingsPuls(ohneStopp)], [0, 60, 150]);
});

test("Die letzte Runde steht auch in der schlanken Zeile (lib/repo.ts GARMIN_SKALAR)", () => {
  assert.equal(standAmEnde(lauf({ garminDetail: { letzteRunde: STAND } })), 90);
  assert.equal(standAmEnde(lauf({ garminDetail: { runden: null, letzteRunde: STAND } })), 90);
  assert.equal(standAmEnde(lauf({ garminDetail: null })), 0, "ohne Runden laesst es sich nicht sagen");
});

test("Was Training ist, bleibt Training", () => {
  const letzte = (runde, mehr = {}) => standAmEnde(lauf({ garminDetail: { runden: [...RUNDEN, runde] }, ...mehr }));
  assert.equal(letzte({ distanzM: 40, sekunden: 14 * 60, puls: 70 }, { durationMin: 74 }), 0, "eine Viertelstunde Dehnen am Ende");
  assert.equal(letzte({ distanzM: 3000, sekunden: 2400, puls: 90 }, { durationMin: 100, distanceKm: 13 }), 0, "Ausgehen");
  assert.equal(letzte({ distanzM: 40, sekunden: 5400, puls: 140 }, { avgHr: 144 }), 0, "der Puls ist noch oben: Kraft oder Lauf-ABC am Ende");
  assert.equal(letzte(STAND, { distanceKm: 0.1 }), 0, "ohne Weg davor sagt eine Runde ohne Weg nichts: Rolle, Halle, Kraft");
  assert.equal(standAmEnde(lauf({ durationMin: 90, garminDetail: { runden: [STAND] } })), 0, "die einzige Runde ist die ganze Einheit");
  // Ohne Puls entscheiden Weg und Dauer.
  assert.equal(letzte({ distanzM: 40, sekunden: 5400 }), 90);
  assert.equal(letzte(STAND, { avgHr: null }), 90);
});

test("Unsinn vom Sensor ist kein Puls, ein unmoegliches Tempo kein Weg", () => {
  assert.deepEqual([12, 39, 40, 220, 221].map((avgHr) => trainingsPuls({ durationMin: 60, avgHr })), [null, null, 40, 220, null]);
  assert.equal(trainingsPuls({ durationMin: 60, avgHr: null }), null);
  const weg = (km, min, sport) => wegUnmoeglich({ distanceKm: km, durationMin: min }, sport);
  assert.deepEqual([weg(42, 60, "run"), weg(21, 60, "run"), weg(95, 60, "ride"), weg(45, 60, "ride"), weg(12, 60, "swim"), weg(4, 60, "swim")], [true, false, true, false, true, false]);
  assert.equal(weg(300, 60, "other"), false, "Motocross, Langlauf: keine Grenze");
  assert.equal(weg(10, 0, "run"), false, "ohne Dauer laesst sich kein Tempo rechnen");
});

test("EINE Zahl ueberall: Tageslast, Wochensprung, Wochenumfang, Wochenbalken und Einheiten-Spitze", () => {
  const settings = { lthrRun: 170 };
  assert.equal(Math.round(activityLoad(lauf(), settings)), Math.round(activityLoad(ohneStopp, settings)));
  assert.equal(umfangsMinuten(lauf()), 60);
  const vorwoche = { ...ohneStopp, date: "2026-09-28" };
  assert.equal(wochenSprung([lauf(), vorwoche], "2026-10-11").prozent, wochenSprung([ohneStopp, vorwoche], "2026-10-11").prozent);
  const balken = (e) => computeWeeklyVolume([{ avgPaceMinPerKm: null, ...e }], "2026-10-11", 1);
  assert.deepEqual(balken(lauf()), balken(ohneStopp));
  // Die Heimfahrt mit laufender Uhr: 60 km in 75 Minuten sind kein Longrun.
  const frueher = ["2026-08-20", "2026-09-10", "2026-09-17", "2026-09-24", "2026-10-01"].map((date) => ({ ...ohneStopp, date }));
  const spitzen = (e) => einheitenSpitzen([e, ...frueher], "2026-10-08").map((s) => s.wert);
  assert.deepEqual(spitzen({ ...ohneStopp, distanceKm: 15, durationMin: 90 }), [15], "ein echter langer Lauf bleibt eine Spitze");
  assert.deepEqual(spitzen({ ...ohneStopp, distanceKm: 60, durationMin: 75 }), []);
});
