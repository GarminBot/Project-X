// Health-Connect-Datensaetze → Wire hc1 (src/hcUmwandlung.ts). Die Eingaben
// haben die Form der LESE-Ergebnisse von react-native-health-connect 4.1.3
// (Gewicht in weight.inKilograms, Zonen als totalSeconds, Schlafstufen als
// Zahl, Tagesgruppen mit LocalDateTime als startTime).
import { test } from "node:test";
import assert from "node:assert/strict";

const { einheitAus, nachtAus, messungAus, nachtMittel, verlaufAusSerien, tageAus, offsetMin, SCHLAFSTUFEN } = await import("../src/hcUmwandlung.ts");

const SPORT = { 0: "OTHER_WORKOUT", 8: "BIKING", 56: "RUNNING", 70: "STRENGTH_TRAINING" };
const meta = (id, over = {}) => ({ id, dataOrigin: "com.sec.android.app.shealth", lastModifiedTime: "2026-10-30T18:00:00Z", device: { manufacturer: "Samsung", model: "Galaxy Watch7", type: 1 }, ...over });

test("Einheit: Sportart ueber die Namen der Bibliothek, Herkunft, Geraet, Zone, Aenderungszeit", () => {
  const e = einheitAus(
    { startTime: "2026-10-30T16:00:00Z", endTime: "2026-10-30T16:50:00Z", startZoneOffset: { id: "+01:00", totalSeconds: 3600 }, exerciseType: 56, title: " Morgenlauf ", metadata: meta("abc") },
    SPORT,
  );
  assert.deepEqual(e, {
    id: "abc",
    herkunft: "com.sec.android.app.shealth",
    geraet: "Samsung Galaxy Watch7",
    start: "2026-10-30T16:00:00.000Z",
    ende: "2026-10-30T16:50:00.000Z",
    startOffsetMin: 60,
    typ: "RUNNING",
    titel: "Morgenlauf",
    aktivSek: null,
    geaendert: "2026-10-30T18:00:00Z",
  });
  // Unbekannter Code (ein neues Health Connect) wird ein "anderes Training", nicht verworfen.
  assert.equal(einheitAus({ startTime: "2026-10-30T16:00:00Z", endTime: "2026-10-30T17:00:00Z", exerciseType: 999, metadata: meta("x") }, SPORT).typ, "OTHER_WORKOUT");
});

test("Einheit: Pausen-Segmente (PAUSE 39, REST 44) zaehlen nicht zur Bewegungszeit", () => {
  const e = einheitAus(
    {
      startTime: "2026-10-30T16:00:00Z",
      endTime: "2026-10-30T17:00:00Z",
      exerciseType: 70,
      segments: [
        { startTime: "2026-10-30T16:10:00Z", endTime: "2026-10-30T16:15:00Z", segmentType: 39 },
        { startTime: "2026-10-30T16:20:00Z", endTime: "2026-10-30T16:25:00Z", segmentType: 44 },
        { startTime: "2026-10-30T16:30:00Z", endTime: "2026-10-30T16:40:00Z", segmentType: 5 },
      ],
      metadata: meta("p"),
    },
    SPORT,
  );
  assert.equal(e.aktivSek, 50 * 60);
});

test("Einheit ohne Kennung oder Zeit ist nicht adressierbar — sie faellt weg", () => {
  assert.equal(einheitAus({ startTime: "2026-10-30T16:00:00Z", endTime: "2026-10-30T17:00:00Z", exerciseType: 56, metadata: {} }, SPORT), null);
  assert.equal(einheitAus({ startTime: "kaputt", endTime: "2026-10-30T17:00:00Z", exerciseType: 56, metadata: meta("k") }, SPORT), null);
});

test("Nacht: alle acht Stufen, auch 7 = wach im Bett, die die Bibliothek nicht kennt", () => {
  assert.equal(SCHLAFSTUFEN[7], "AWAKE_IN_BED");
  const n = nachtAus({
    startTime: "2026-10-30T22:00:00Z",
    endTime: "2026-10-31T06:00:00Z",
    endZoneOffset: { totalSeconds: 3600 },
    stages: [
      { startTime: "2026-10-30T22:00:00Z", endTime: "2026-10-30T22:20:00Z", stage: 7 },
      { startTime: "2026-10-30T22:20:00Z", endTime: "2026-10-31T00:00:00Z", stage: 4 },
      { startTime: "2026-10-31T00:00:00Z", endTime: "2026-10-31T01:00:00Z", stage: 5 },
      { startTime: "2026-10-31T01:00:00Z", endTime: "2026-10-31T02:00:00Z", stage: 6 },
      { startTime: "kaputt", endTime: "2026-10-31T03:00:00Z", stage: 4 },
    ],
    metadata: meta("n"),
  });
  assert.deepEqual(n.phasen.map((p) => p.stufe), ["AWAKE_IN_BED", "LIGHT", "DEEP", "REM"], "eine Phase ohne lesbare Zeit faellt weg");
  assert.equal(n.endeOffsetMin, 60);
});

test("Messungen: die Felder der Lese-Ergebnisse", () => {
  const m = (art, r) => messungAus(art, { time: "2026-10-31T06:00:00Z", zoneOffset: { totalSeconds: 7200 }, metadata: meta(`${art}-1`), ...r });
  assert.equal(m("ruhepuls", { beatsPerMinute: 48 }).wert, 48);
  assert.equal(m("hrv_rmssd", { heartRateVariabilityMillis: 61.5 }).wert, 61.5);
  assert.equal(m("gewicht", { weight: { inKilograms: 71.2, inGrams: 71200 } }).wert, 71.2);
  assert.equal(m("koerperfett", { percentage: 14.5 }).wert, 14.5);
  assert.equal(m("vo2max", { vo2MillilitersPerMinuteKilogram: 52.1 }).wert, 52.1);
  assert.equal(m("ruhepuls", { beatsPerMinute: 48 }).offsetMin, 120);
  assert.equal(m("gewicht", { weight: {} }), null, "ohne Wert keine Messung");
});

test("SpO2 und Atmung: EIN Mittelwert je Nacht, nur Werte in der Nacht, Zeit in der Mitte", () => {
  const nacht = { id: "N1", herkunft: "x", geraet: null, start: "2026-10-30T22:00:00.000Z", ende: "2026-10-31T06:00:00.000Z", endeOffsetMin: 60, phasen: [] };
  const roh = [
    { time: "2026-10-30T23:00:00Z", percentage: 96 },
    { time: "2026-10-31T03:00:00Z", percentage: 98 },
    { time: "2026-10-31T14:00:00Z", percentage: 88 },
  ];
  const [w] = nachtMittel("spo2", roh, [nacht]);
  assert.equal(w.id, "N1:spo2");
  assert.equal(w.wert, 97);
  assert.equal(w.zeit, "2026-10-31T02:00:00.000Z");
  assert.deepEqual(nachtMittel("atemfrequenz", [], [nacht]), [], "ohne Werte kein Eintrag");
  assert.equal(nachtMittel("atemfrequenz", [{ time: "2026-10-31T01:00:00Z", rate: 14.44 }], [nacht])[0].wert, 14.4);
});

test("Verlauf: Puls gemittelt, Distanz je Scheibe summiert, dieselben Reihennamen wie auf dem iPhone", () => {
  const v = verlaufAusSerien("2026-10-30T16:00:00Z", "2026-10-30T16:01:00Z", {
    puls: [{ samples: [{ time: "2026-10-30T16:00:01Z", beatsPerMinute: 140 }, { time: "2026-10-30T16:00:03Z", beatsPerMinute: 150 }] }],
    distanz: [
      { startTime: "2026-10-30T16:00:00Z", endTime: "2026-10-30T16:00:04Z", distance: { inMeters: 12 } },
      { startTime: "2026-10-30T16:00:00Z", endTime: "2026-10-30T16:00:02Z", distance: { inMeters: 6 } },
    ],
    leistung: [{ samples: [{ time: "2026-10-30T16:00:06Z", power: { inWatts: 250 } }] }],
  });
  assert.equal(v.schrittSek, 5);
  assert.equal(v.reihen.heartRate[0], 145);
  assert.equal(v.reihen.distance[0], 18, "Summe, nicht Mittel");
  assert.equal(v.reihen.power[1], 250);
  assert.equal(verlaufAusSerien("2026-10-30T16:00:00Z", "2026-10-30T16:01:00Z", {}), null);
});

test("Tageszaehler: Datum aus der LocalDateTime der Bibliothek, Schritte und aktive Kalorien, Herkunft entdoppelt", () => {
  const tage = tageAus(
    [
      { startTime: "2026-10-30T00:00", result: { COUNT_TOTAL: 10234.4, dataOrigins: ["com.sec.android.app.shealth", "android"] } },
      { startTime: "2026-10-31T00:00", result: { COUNT_TOTAL: 812, dataOrigins: ["android"] } },
    ],
    [{ startTime: "2026-10-30T00:00", result: { ACTIVE_CALORIES_TOTAL: { inKilocalories: 512.6 }, dataOrigins: ["com.sec.android.app.shealth"] } }],
  );
  assert.deepEqual(tage, [
    { datum: "2026-10-30", schritte: 10234, aktivKcal: 513, herkunft: ["com.sec.android.app.shealth", "android"] },
    { datum: "2026-10-31", schritte: 812, aktivKcal: null, herkunft: ["android"] },
  ]);
});

test("Zonen-Versatz: Sekunden → Minuten, fehlend → null", () => {
  assert.equal(offsetMin({ totalSeconds: -14400 }), -240);
  assert.equal(offsetMin(undefined), null);
});
