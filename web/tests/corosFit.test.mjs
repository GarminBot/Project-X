// FIT-Datei einer COROS-Einheit -> Detailansicht (lib/corosFit.ts).
//
// Die Datei wird mit Garmins EIGENEM Encoder gebaut und mit Garmins Decoder
// gelesen — geprueft wird also unsere Uebersetzung, nicht ein Parser-Nachbau.
// Die zwei FIT-Eigenheiten aus dem Modulkopf haben je einen Fall: kumulierte
// Distanz und halbe Laufkadenz.
import test from "node:test";
import assert from "node:assert/strict";
import { Encoder, Profile } from "@garmin/fitsdk";
import { CorosFitError, detailAusFit, detailAusFitNachrichten, istErlaubteFitAdresse } from "../lib/corosFit.ts";

const T0 = new Date("2026-09-14T06:00:00Z");
const s = (i) => new Date(T0.getTime() + i * 1000);

/** Ein 10-Minuten-Lauf mit 1-Hz-Aufzeichnung, zwei Runden, Session. */
function baueLauf({ sport = "running", cadence = 85, laps = 2 } = {}) {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "coros", product: 1, timeCreated: T0, serialNumber: 1 });
  const n = 600;
  for (let i = 0; i < n; i++) {
    enc.onMesg(Profile.MesgNum.RECORD, {
      timestamp: s(i),
      heartRate: 120 + Math.round((40 * i) / n), // 120 -> 160
      cadence,
      distance: i * 3, // KUMULIERT: 3 m/s
      power: 200,
      speed: 3,
    });
  }
  for (let l = 0; l < laps; l++) {
    const von = (l * n) / laps;
    enc.onMesg(Profile.MesgNum.LAP, {
      timestamp: s(von + n / laps),
      startTime: s(von),
      totalElapsedTime: n / laps,
      totalTimerTime: n / laps,
      totalDistance: (n / laps) * 3,
      avgHeartRate: 130 + l * 20,
    });
  }
  enc.onMesg(Profile.MesgNum.SESSION, {
    timestamp: s(n),
    startTime: T0,
    sport,
    subSport: "generic",
    totalElapsedTime: n,
    totalTimerTime: n,
    totalDistance: n * 3,
    totalCalories: 145,
    avgHeartRate: 140,
    maxHeartRate: 161,
    avgCadence: cadence,
    avgPower: 200,
    maxPower: 240,
    normalizedPower: 205,
    totalAscent: 37,
  });
  return enc.close();
}

test("ein Lauf: Session-Werte gewinnen, Runden aus den Laps, Kadenz verdoppelt, Verlauf liefert Zonen", async () => {
  const d = await detailAusFit(baueLauf(), { type: "Lauf", settings: { lthrRun: 170 } });
  assert.equal(d.detail.quelle, "Coros");
  assert.equal(d.detail.maxHr, 161);
  assert.equal(d.detail.kalorien, 145);
  assert.equal(d.detail.hoehenmeter, 37);
  assert.equal(d.detail.startZeit, "2026-09-14T06:00:00.000Z");
  assert.equal(d.detail.trittfrequenz, 170, "FIT zaehlt beim Laufen ein Bein — die Uhr zeigt Schritte");
  assert.equal(d.avgHr, 140);
  assert.deepEqual(d.watt, { avg: 200, norm: 205, max: 240 });
  assert.equal(d.cadence, 170);

  assert.ok(Array.isArray(d.detail.runden), "Runden aus den Laps");
  assert.equal(d.detail.runden.length, 2);
  assert.deepEqual(d.detail.runden[0], { sekunden: 300, distanzM: 900, paceMinProKm: 5.56, puls: 130 });
  assert.equal(d.detail.runden[1].puls, 150);

  // Der Verlauf ist angekommen: Zonen-Minuten gegen die Lauf-Schwelle.
  assert.ok(Array.isArray(d.detail.zonenMinuten), "zonenMinuten aus dem 1-Hz-Verlauf");
  const summe = d.detail.zonenMinuten.reduce((a, z) => a + (z.minuten ?? 0), 0);
  assert.ok(summe >= 9 && summe <= 10.5, `10 Minuten Verlauf, Zonen-Summe war ${summe}`);
});

test("Rad: die Kadenz bleibt, wie sie ist", async () => {
  const d = await detailAusFit(baueLauf({ sport: "cycling", cadence: 90 }), { type: "Rad", settings: { lthrRide: 165 } });
  assert.equal(d.detail.trittfrequenz, 90);
  assert.equal(d.cadence, 90);
});

test("wer steht, hat kein Tempo: die Runde bleibt, ohne min/km", () => {
  const lap = (totalTimerTime, totalDistance) => ({ totalTimerTime, totalDistance, avgHeartRate: 160 });
  const { runden } = detailAusFitNachrichten({ lapMesgs: [lap(30, 136), lap(15, 5), lap(120, 72)] }, { type: "Lauf", settings: null }).detail;
  assert.deepEqual(runden[1], { sekunden: 15, distanzM: 5, puls: 160 });
  assert.equal(runden[0].paceMinProKm, 3.68);
  assert.equal(runden[2].paceMinProKm, 27.78, "sehr langsam ist noch Bewegung");
});

test("die Leistung jeder Runde kommt mit, ein Messfehler nicht", () => {
  const lap = (avgPower) => ({ totalTimerTime: 40, avgHeartRate: 160, avgPower });
  const { runden } = detailAusFitNachrichten({ lapMesgs: [lap(310), lap(0), lap(9000)] }, { type: "Rad", settings: null }).detail;
  assert.deepEqual(runden.map((r) => r.watt), [310, undefined, undefined]);
});

test("eine einzelne Lap ist keine Runde — dann rechnet der Verlauf die Runden", async () => {
  const d = await detailAusFit(baueLauf({ laps: 1 }), { type: "Lauf", settings: null });
  // 1800 m in 10 Minuten: der Verlauf ergibt km-Runden (1 volle, 1 Rest) oder keine — nie die eine Lap.
  if (d.detail.runden) assert.notDeepEqual(d.detail.runden, [{ sekunden: 600, distanzM: 1800, paceMinProKm: 5.56, puls: 140 }]);
});

test("keine FIT-Datei und leere Nachrichten werden sauber abgewiesen", async () => {
  await assert.rejects(() => detailAusFit(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]), { type: "Lauf", settings: null }), CorosFitError);
  const leer = detailAusFitNachrichten({}, { type: "Lauf", settings: null });
  assert.deepEqual(leer.detail, { quelle: "Coros" });
  assert.equal(leer.avgHr, null);
  assert.deepEqual(leer.watt, { avg: null, norm: null, max: null });
});

test("Verlauf ohne Session: Werte kommen aus der Aufzeichnung, unplausible Session-Werte fallen weg", () => {
  const records = [];
  for (let i = 0; i < 120; i++) records.push({ timestamp: s(i), heartRate: 150, distance: i * 4 });
  const d = detailAusFitNachrichten({ recordMesgs: records, sessionMesgs: [{ maxHeartRate: 999, avgHeartRate: 5, avgPower: 9999 }] }, { type: "Lauf", settings: null });
  assert.equal(d.avgHr, null, "5 bpm ist kein Puls");
  assert.equal(d.watt.avg, null, "9999 W ist keine Leistung");
  assert.equal(d.detail.maxHr, 150, "Session-Maximum 999 verworfen, Verlauf-Maximum genommen");
});

// Viele Uhren schreiben nur, wenn sich etwas aendert: alle paar Sekunden einen Punkt.
const sparsam = (von, bis, alle, mehr = {}) => {
  const punkte = [];
  for (let i = von; i <= bis; i += alle) punkte.push({ timestamp: s(i), heartRate: 135, ...mehr });
  return punkte;
};
const zonenSumme = (d) => (d.detail.zonenMinuten ?? []).reduce((a, z) => a + z.minuten, 0);
const lauf = { type: "Lauf", settings: { lthrRun: 170 } };

test("ein Punkt alle vier Sekunden ist trotzdem eine ganze Stunde", () => {
  const records = sparsam(0, 3600, 4, { cadence: 85 }).map((r, k) => ({ ...r, distance: k * 12 }));
  const d = detailAusFitNachrichten({ recordMesgs: records }, lauf);
  assert.equal(zonenSumme(d), 60, "gezaehlt wird die Zeit, nicht die Messpunkte");
  assert.equal(d.verlauf.reihen.heartRate.filter((x) => x == null).length, 0);
  // Der Weg verteilt sich: 3 m je Sekunde statt 12 m auf einmal.
  assert.deepEqual(d.verlauf.reihen.distance.slice(1, 6), [3, 3, 3, 3, 3]);
  assert.equal(Math.round(d.verlauf.reihen.distance.reduce((a, b) => a + b, 0)), 900 * 12);
  assert.equal(d.cadence, 170);
});

test("die Hoehe steht im Verlauf: die genaue vor der groben, Unsinn faellt weg", () => {
  const records = sparsam(0, 600, 4).map((r, k) => ({ ...r, altitude: 100, enhancedAltitude: 440 + k * 0.26 }));
  const d = detailAusFitNachrichten({ recordMesgs: records }, lauf);
  assert.equal(d.verlauf.reihen.altitude.length, 601);
  assert.equal(d.verlauf.reihen.altitude[0], 440);
  assert.equal(d.verlauf.reihen.altitude[7], 440.3, "zwischen zwei Punkten gilt der letzte, auf 10 cm");
  assert.equal(d.verlauf.reihen.altitude[600], 479);
  // Aeltere Uhren schreiben nur das grobe Feld.
  const grob = detailAusFitNachrichten({ recordMesgs: sparsam(0, 60, 4, { altitude: 512 }) }, lauf);
  assert.equal(grob.verlauf.reihen.altitude[30], 512);
  // Ein ungueltiger Wert ist keine Hoehe, und ohne Hoehenmesser gibt es die Reihe nicht.
  assert.equal("altitude" in detailAusFitNachrichten({ recordMesgs: sparsam(0, 60, 4, { altitude: 12606.8 }) }, lauf).verlauf.reihen, false);
  assert.equal("altitude" in detailAusFitNachrichten({ recordMesgs: sparsam(0, 60, 4) }, lauf).verlauf.reihen, false);
});

test("was nicht gemessen wurde, wird nicht erfunden", () => {
  // Der Gurt setzt aus: die Punkte gehen weiter, der Puls fehlt.
  const ohnePuls = sparsam(604, 1200, 4).map(({ timestamp }) => ({ timestamp }));
  const d = detailAusFitNachrichten({ recordMesgs: [...sparsam(0, 600, 4), ...ohnePuls] }, lauf);
  assert.equal(zonenSumme(d), 10);
  // Und ueber eine lange Luecke ohne jeden Punkt gilt der letzte Wert auch nicht.
  const luecke = detailAusFitNachrichten({ recordMesgs: [...sparsam(0, 600, 4), ...sparsam(1500, 2100, 4)] }, lauf);
  assert.equal(zonenSumme(luecke), 20);
  // Nennt die Datei weder Start noch Stopp, ist eine Minute ohne Punkt in einer dichten Aufzeichnung eine Pause.
  const dicht = [];
  for (let k = 0; k < 10; k++) dicht.push(...sparsam(k * 120, k * 120 + 60, 1));
  assert.equal(zonenSumme(detailAusFitNachrichten({ recordMesgs: dicht }, lauf)), 10);
  const mitStart = [{ timestamp: s(0), event: "timer", eventType: "start" }];
  assert.equal(zonenSumme(detailAusFitNachrichten({ recordMesgs: dicht, eventMesgs: mitStart }, lauf)), 19, "mit Start und ohne Stopp lief die Uhr durch");
});

test("steht die Uhr, zaehlt die Zeit nicht: auch eine kurze Pause", () => {
  // Zehnmal eine Minute laufen, eine Minute stehen.
  const records = [];
  const events = [{ timestamp: s(0), event: "timer", eventType: "start" }];
  for (let k = 0; k < 10; k++) {
    records.push(...sparsam(k * 120, k * 120 + 60, 4));
    events.push({ timestamp: s(k * 120 + 60), event: "timer", eventType: "stopAll" }, { timestamp: s(k * 120 + 120), event: "timer", eventType: "start" });
  }
  assert.equal(zonenSumme(detailAusFitNachrichten({ recordMesgs: records, eventMesgs: events }, lauf)), 10);
  // Manche Uhr schreibt nach dem Stopp noch einen Punkt: dann verraet der Start die Pause.
  const nachher = events.map((e) => (e.eventType === "stopAll" ? { ...e, timestamp: new Date(e.timestamp.getTime() - 3000) } : e));
  assert.equal(zonenSumme(detailAusFitNachrichten({ recordMesgs: records, eventMesgs: nachher }, lauf)), 10);
  // Ein anderes Ereignis haelt die Uhr nicht an.
  const anderes = [{ timestamp: s(30), event: "lap", eventType: "stop" }];
  assert.equal(zonenSumme(detailAusFitNachrichten({ recordMesgs: sparsam(0, 600, 20), eventMesgs: anderes }, lauf)), 10);
});

test("nur COROS' eigene Ablage wird geladen", () => {
  assert.equal(istErlaubteFitAdresse("https://ossmedia.coros.com/fit/a.fit"), true);
  assert.equal(istErlaubteFitAdresse("https://coros.com/a.fit"), true);
  assert.equal(istErlaubteFitAdresse("http://ossmedia.coros.com/fit/a.fit"), false);
  assert.equal(istErlaubteFitAdresse("https://evil.example/ossmedia.coros.com/a.fit"), false);
  assert.equal(istErlaubteFitAdresse("https://coros.com.evil.example/a.fit"), false);
  assert.equal(istErlaubteFitAdresse("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(istErlaubteFitAdresse("kein url"), false);
});
