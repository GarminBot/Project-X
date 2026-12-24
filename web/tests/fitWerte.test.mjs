// Alles, was die Uhr ausser Puls, Tempo und Leistung misst (lib/fitWerte.ts).
//
// Die Dateien baut Garmins eigener Encoder, gelesen werden sie auf demselben Weg
// wie eine echte Aufzeichnung: leseFit, teileDatei, werteAus.
import test from "node:test";
import assert from "node:assert/strict";
import { Encoder, Profile } from "@garmin/fitsdk";
import { leseFit, teileDatei, werteAus } from "../lib/garminFit.ts";
import { detailAusFit } from "../lib/corosFit.ts";
import { baueTriathlon } from "./garminFitBau.mjs";

const T0 = new Date("2026-12-20T07:00:00Z");
const s = (i) => new Date(T0.getTime() + i * 1000);

/** Eine Datei aus [Nachrichtenart, Felder]-Paaren. */
function datei(...nachrichten) {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, timeCreated: T0, serialNumber: 1 });
  for (const [art, felder] of nachrichten) enc.onMesg(Profile.MesgNum[art], felder);
  return enc.close();
}
const session = (sek, felder) => ["SESSION", { timestamp: s(sek), startTime: T0, messageIndex: 0, subSport: "generic", totalElapsedTime: sek, totalTimerTime: sek, ...felder }];
const runde = (i, von, sek, felder) => ["LAP", { timestamp: s(von + sek), startTime: s(von), messageIndex: i, totalElapsedTime: sek, totalTimerTime: sek, ...felder }];

async function lese(bytes, type) {
  const [teil] = teileDatei(await leseFit(bytes));
  return werteAus(teil.nachrichten, { type, settings: null, startZeit: null });
}

const LAUF_SEK = 600;
const LAUF_RECORDS = Array.from({ length: LAUF_SEK }, (_, i) => [
  "RECORD",
  {
    timestamp: s(i), heartRate: 150, distance: i * 3, cadence: 88, enhancedAltitude: 400 + i / 100,
    // Der Bodenkontakt wird ueber die Einheit laenger, wie bei einem muede werdenden Laeufer.
    stanceTime: 230 + i / 20, stanceTimeBalance: 49.5, verticalOscillation: 86, verticalRatio: 7.7, stepLength: 1120,
    enhancedRespirationRate: 34,
  },
]);
const LAUF = datei(
  ["DEVICE_INFO", { timestamp: T0, deviceIndex: 0, sourceType: "local", deviceType: 0 }],
  ["DEVICE_INFO", { timestamp: T0, deviceIndex: 1, sourceType: "antplus", deviceType: 120 }],
  ...LAUF_RECORDS,
  runde(0, 0, 300, { totalDistance: 900, avgHeartRate: 145, maxHeartRate: 158, avgCadence: 86, avgFractionalCadence: 0.5, intensity: "warmup", avgStanceTime: 238, avgStanceTimeBalance: 49.8, avgVerticalOscillation: 85, avgVerticalRatio: 7.6, avgStepLength: 1110, totalAscent: 12, totalDescent: 3, enhancedAvgRespirationRate: 32, enhancedMaxSpeed: 3.6 }),
  runde(1, 300, 300, { totalDistance: 960, avgHeartRate: 165, maxHeartRate: 176, avgCadence: 91, intensity: "interval", avgStanceTime: 252, avgStepLength: 1130 }),
  ["MAX_MET_DATA", { updateTime: s(LAUF_SEK), vo2Max: 54.32, sport: "running", subSport: "generic" }],
  ["SPLIT_SUMMARY", { messageIndex: 0, splitType: "rwdRun", numSplits: 3, totalTimerTime: 520, totalDistance: 1700, avgHeartRate: 158 }],
  ["SPLIT_SUMMARY", { messageIndex: 1, splitType: "rwdWalk", numSplits: 2, totalTimerTime: 70, totalDistance: 100, avgHeartRate: 140 }],
  ["SPLIT_SUMMARY", { messageIndex: 2, splitType: "intervalOther", numSplits: 1, totalTimerTime: 600 }],
  session(LAUF_SEK, {
    sport: "running", totalMovingTime: 588, totalDistance: 1860, totalCycles: 880, avgHeartRate: 155, maxHeartRate: 176, minHeartRate: 92,
    avgCadence: 88, avgFractionalCadence: 0.5, maxCadence: 96, maxFractionalCadence: 0.5, enhancedMaxSpeed: 5,
    avgStanceTime: 245, avgStanceTimeBalance: 49.6, avgVerticalOscillation: 86, avgVerticalRatio: 7.68, avgStepLength: 1120,
    enhancedAvgRespirationRate: 34.4, enhancedMinRespirationRate: 18, enhancedMaxRespirationRate: 44,
    trainingLoadPeak: 142.4, enhancedMinAltitude: 398, enhancedMaxAltitude: 421,
  }),
);

test("Laufen: Schrittfrequenz, Laufdynamik, Atmung, Trainingslast und der Rest kommen an", async () => {
  const { detail: d } = await lese(LAUF, "running");
  assert.equal(d.trittfrequenz, 177, "zu Fuss zaehlt die Datei ein Bein, dazu die halben Schritte");
  assert.equal(d.frequenzMax, 193);
  assert.equal(d.schritte, 1760, "die Datei zaehlt Doppelschritte");
  assert.equal(d.bodenkontaktMs, 245);
  assert.equal(d.bodenkontaktLinksPct, 49.6);
  assert.equal(d.vertikaleBewegungCm, 8.6);
  assert.equal(d.vertikalesVerhaeltnisPct, 7.7);
  assert.equal(d.schrittlaengeM, 1.12);
  assert.equal(d.bestesTempoMinProKm, 3.333);
  assert.equal(d.bewegtSek, 588);
  assert.equal(d.minHr, 92);
  assert.deepEqual([d.atmungAvg, d.atmungMin, d.atmungMax], [34, 18, 44]);
  assert.equal(d.trainingslastUhr, 142);
  assert.deepEqual([d.hoeheMinM, d.hoeheMaxM], [398, 421]);
  assert.equal(d.vo2max, 54.3);
  assert.deepEqual(d.sensoren, ["Pulssensor"]);
  assert.deepEqual(d.phasen, [
    { art: "gelaufen", anzahl: 3, sekunden: 520, distanzM: 1700, puls: 158 },
    { art: "gegangen", anzahl: 2, sekunden: 70, distanzM: 100, puls: 140 },
  ]);
  assert.equal(d.zuege, undefined, "Schritte sind keine Zuege");
});

test("je Runde: Frequenz und Art stehen bei der Runde, der Rest daneben in derselben Reihenfolge", async () => {
  const { detail: d } = await lese(LAUF, "running");
  assert.deepEqual(d.runden.map((r) => [r.sekunden, r.frequenz, r.art]), [[300, 173, "aufwaermen"], [300, 182, "belastung"]]);
  assert.deepEqual(d.rundenMehr[0], {
    maxPuls: 158, hmAuf: 12, hmAb: 3, atmung: 32, bodenkontaktMs: 238, bodenkontaktLinksPct: 49.8,
    vertikaleBewegungCm: 8.5, vertikalesVerhaeltnisPct: 7.6, schrittlaengeM: 1.11, bestesTempoMinProKm: 4.63,
  });
  assert.deepEqual(d.rundenMehr[1], { maxPuls: 176, bodenkontaktMs: 252, schrittlaengeM: 1.13 });
});

test("der Verlauf traegt die Laufdynamik in einem groeberen Raster, die Reihen je Sekunde bleiben, wie sie waren", async () => {
  const { verlauf } = await lese(LAUF, "running");
  assert.equal(verlauf.schrittSek, 1);
  assert.deepEqual(Object.keys(verlauf.reihen).sort(), ["altitude", "cadence", "distance", "heartRate"]);
  const { zusatz } = verlauf;
  assert.equal(zusatz.schrittSek, 10);
  assert.equal(zusatz.reihen.bodenkontaktMs.length, 60);
  assert.deepEqual([zusatz.reihen.bodenkontaktMs[0], zusatz.reihen.bodenkontaktMs[59]], [230, 260]);
  assert.equal(zusatz.reihen.schrittlaengeCm[5], 112);
  assert.equal(zusatz.reihen.vertikaleBewegungCm[5], 8.6);
  assert.equal(zusatz.reihen.bodenkontaktLinksPct[5], 49.5);
  assert.equal(zusatz.reihen.atmung[5], 34);
});

test("ohne Training auf der Uhr heisst jede Runde gleich: dann steht keine Art da", async () => {
  const bytes = datei(...[0, 1, 2].map((i) => runde(i, i * 300, 300, { totalDistance: 1000, intensity: "active" })), session(900, { sport: "running" }));
  const { detail: d } = await lese(bytes, "running");
  assert.equal(d.runden.length, 3);
  assert.ok(d.runden.every((r) => !("art" in r)));
});

test("Rad: Tritt, Seiten, Stehen, Arbeit und die Werte der Uhr", async () => {
  const records = Array.from({ length: 120 }, (_, i) => ["RECORD", { timestamp: s(i), heartRate: 140, power: 220, cadence: 90, leftRightBalance: 0x80 | (i < 60 ? 48 : 52) }]);
  const bytes = datei(
    ...records,
    runde(0, 0, 60, { avgPower: 210, maxPower: 400, normalizedPower: 215, leftRightBalance: 0x8000 | 4800 }),
    runde(1, 60, 60, { avgPower: 230, leftRightBalance: 0x8000 | 5200 }),
    session(3600, {
      sport: "cycling", totalCycles: 5400, avgCadence: 90, maxCadence: 121, enhancedMaxSpeed: 16.7, totalWork: 792000,
      trainingStressScore: 78.4, intensityFactor: 0.884, leftRightBalance: 0x8000 | 5120,
      avgLeftTorqueEffectiveness: 82, avgRightTorqueEffectiveness: 79, avgLeftPedalSmoothness: 23, avgRightPedalSmoothness: 21,
      timeStanding: 140, standCount: 9, totalGrit: 12.4, avgFlow: 3.2, jumpCount: 4,
    }),
  );
  const { detail: d, verlauf } = await lese(bytes, "road_biking");
  assert.equal(d.trittfrequenz, 90, "auf dem Rad wird nichts verdoppelt");
  assert.equal(d.frequenzMax, 121);
  assert.equal(d.balanceLinksPct, 48.8, "die Datei traegt den Anteil des rechten Beins");
  assert.deepEqual([d.drehmomentLinksPct, d.drehmomentRechtsPct, d.trittruheLinksPct, d.trittruheRechtsPct], [82, 79, 23, 21]);
  assert.deepEqual([d.stehendSek, d.stehendAnzahl], [140, 9]);
  assert.deepEqual([d.arbeitKj, d.tssUhr, d.intensitaetUhr], [792, 78, 0.88]);
  assert.deepEqual([d.grit, d.flow, d.spruenge], [12.4, 3.2, 4]);
  assert.ok(Math.abs(d.bestesTempoMinProKm - 60 / (16.7 * 3.6)) < 0.001);
  assert.equal(d.zuege, undefined, "5400 Umdrehungen sind keine Zuege");
  assert.equal(d.schritte, undefined);
  assert.deepEqual(d.rundenMehr[0], { normWatt: 215, maxWatt: 400, balanceLinksPct: 52 });
  assert.equal(d.rundenMehr[1].balanceLinksPct, 48);
  assert.deepEqual([verlauf.zusatz.reihen.balanceLinksPct[0], verlauf.zusatz.reihen.balanceLinksPct[11]], [52, 48]);
});

test("die Seite ist nur bekannt, wenn die Datei es sagt", async () => {
  const { detail: d } = await lese(datei(session(3600, { sport: "cycling", leftRightBalance: 4800 })), "road_biking");
  assert.equal(d.balanceLinksPct, undefined);
});

test("Schwimmen: Bahnen, Zuege je Bahn und SWOLF aus den geschwommenen Bahnen, Pausen zaehlen nicht", async () => {
  const bahn = (i, felder) => ["LENGTH", { timestamp: s(i * 30 + 30), startTime: s(i * 30), messageIndex: i, totalElapsedTime: 30, totalTimerTime: 30, ...felder }];
  const bytes = datei(
    bahn(0, { lengthType: "active", totalStrokes: 18, swimStroke: "freestyle" }),
    bahn(1, { lengthType: "active", totalStrokes: 20, swimStroke: "freestyle" }),
    bahn(2, { lengthType: "idle" }),
    bahn(3, { lengthType: "active", totalStrokes: 25, swimStroke: "freestyle" }),
    runde(0, 0, 60, { totalDistance: 50, firstLengthIndex: 0, numLengths: 2, numActiveLengths: 2 }),
    runde(1, 60, 60, { totalDistance: 25, firstLengthIndex: 2, numLengths: 2, numActiveLengths: 1 }),
    session(120, { sport: "swimming", subSport: "lapSwimming", totalDistance: 75, totalCycles: 63, poolLength: 25, numActiveLengths: 3, swimStroke: "freestyle", avgCadence: 38 }),
  );
  const { detail: d } = await lese(bytes, "lap_swimming");
  assert.deepEqual([d.bahnen, d.beckenM, d.zuege, d.zuegeJeBahn, d.swolf, d.schwimmstil], [3, 25, 63, 21, 51, "Kraul"]);
  assert.deepEqual(d.rundenMehr, [{ bahnen: 2, zuegeJeBahn: 19, swolf: 49 }, { bahnen: 1, zuegeJeBahn: 25, swolf: 55 }]);
});

test("Ski: Abfahrt und Lift getrennt, gleiche Arten zusammengezaehlt", async () => {
  const teil = (i, splitType, felder) => ["SPLIT_SUMMARY", { messageIndex: i, splitType, ...felder }];
  const bytes = datei(
    teil(0, "skiRunSplit", { numSplits: 6, totalTimerTime: 2400, totalDistance: 18000, totalDescent: 2100, avgHeartRate: 120 }),
    teil(1, "skiLiftSplit", { numSplits: 6, totalTimerTime: 3600, totalDistance: 9000, totalAscent: 2100, avgHeartRate: 90 }),
    teil(2, "skiRunSplit", { numSplits: 2, totalTimerTime: 600, totalDistance: 4000, totalDescent: 500, avgHeartRate: 130 }),
    session(6600, { sport: "alpineSkiing" }),
  );
  const { detail: d } = await lese(bytes, "resort_skiing");
  assert.deepEqual(d.phasen, [
    { art: "Abfahrt", anzahl: 8, sekunden: 3000, distanzM: 22000, puls: 122, hmAb: 2600 },
    { art: "Lift", anzahl: 6, sekunden: 3600, distanzM: 9000, puls: 90, hmAuf: 2100 },
  ]);
});

test("was der Sensor nicht misst, fehlt: keine Null, kein Hoechstwert, keine Hauttemperatur", async () => {
  const bytes = datei(
    session(600, {
      sport: "running", avgCadence: 0, avgStanceTime: 0, avgVerticalOscillation: 0, avgStepLength: 0, trainingLoadPeak: 0,
      enhancedMaxSpeed: 40, avgTemperature: 31, maxTemperature: 33, totalCycles: 5,
    }),
  );
  const { detail: d } = await lese(bytes, "running");
  const erwartet = { gesamtSek: 600, startZeit: d.startZeit };
  assert.deepEqual(d, erwartet);
});

test("Triathlon: jeder Teil bekommt nur seine VO2max und keine Phase, die niemand zuordnen kann", async () => {
  const roh = await leseFit(baueTriathlon());
  roh.maxMetDataMesgs = [{ sport: "cycling", vo2Max: 61 }, { sport: "running", vo2Max: 55 }];
  roh.splitSummaryMesgs = [{ splitType: "rwdRun", totalTimerTime: 600 }, { splitType: "rwdWalk", totalTimerTime: 60 }];
  const teile = teileDatei(roh);
  const lauf = await werteAus(teile[4].nachrichten, { type: "running", settings: null, startZeit: null });
  const rad = await werteAus(teile[2].nachrichten, { type: "road_biking", settings: null, startZeit: null });
  assert.equal(lauf.detail.vo2max, 55);
  assert.equal(rad.detail.vo2max, 61);
  assert.equal(lauf.detail.phasen, undefined);
});

test("eine COROS-Datei geht denselben Weg", async () => {
  const d = await detailAusFit(LAUF, { type: "Lauf", settings: null });
  assert.equal(d.detail.quelle, "Coros");
  assert.equal(d.detail.bodenkontaktMs, 245);
  assert.equal(d.detail.runden[1].frequenz, 182);
});
