// Aus dem Workout-Verlauf der Sync-App (activities.workout_series) wird die
// Detailansicht, die Garmin fertig liefert — lib/healthkit/workoutDetail.ts.
//
// Der Befund, den diese Tests festhalten: der Verlauf lag seit Phase 1 in der
// Datenbank, mit dem im Schema notierten Zweck, die Execution-Engine zu
// speisen — und hatte KEINEN Leser. Drift (berechneDecoupling) und
// Zonen-Auswertung lesen `garminDetail.runden` bzw. `.zonenMinuten`; fuer
// Apple-Einheiten blieben beide leer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detailAusVerlauf, rundenAus, hfZonenMinuten, normalizedPowerAus, zonenGrenzenBpm, MAX_RUNDEN } from "../lib/healthkit/workoutDetail.ts";
import { berechneDecoupling, berechneExecution } from "../lib/execution.ts";

// Ein 40-Minuten-Lauf in 5-Sekunden-Scheiben: 480 Scheiben, 8 km bei
// 5:00 min/km, Puls in der zweiten Haelfte hoeher (Drift).
function lauf() {
  const n = 480;
  const distance = Array.from({ length: n }, () => 1000 / 60); // 16.67 m je 5 s = 3.33 m/s = 5:00/km
  const heartRate = Array.from({ length: n }, (_, i) => (i < n / 2 ? 145 : 155));
  return { schrittSek: 5, startAt: "2026-09-04T05:30:00Z", reihen: { distance, heartRate } };
}

test("Kilometer-Runden mit Dauer, Distanz, Pace und Puls", () => {
  const runden = rundenAus(lauf());
  assert.equal(runden.length, 8);
  assert.equal(runden[0].sekunden, 300);
  assert.equal(runden[0].distanzM, 1000);
  assert.ok(Math.abs(runden[0].paceMinProKm - 5) < 0.01, `Pace ${runden[0].paceMinProKm}`);
  assert.equal(runden[0].puls, 145);
  assert.equal(runden[7].puls, 155);
});

test("je Runde auch die Frequenz, wenn die Uhr sie mitschreibt; Luecken und Stehen druecken sie nicht", () => {
  const v = lauf();
  v.reihen.cadence = Array.from({ length: 480 }, (_, i) => (i % 10 === 0 ? null : i % 10 === 1 ? 0 : i < 240 ? 172 : 168));
  const runden = rundenAus(v);
  assert.equal(runden[0].frequenz, 172);
  assert.equal(runden[7].frequenz, 168);
  assert.ok(!("frequenz" in rundenAus(lauf())[0]), "ohne Messung kein Feld");
});

test("die Drift-Engine liest die Runden ohne Sonderfall — die zweite Haelfte hoeher im Puls ergibt Drift", () => {
  const { detail } = detailAusVerlauf(lauf(), { type: "Lauf", settings: null });
  assert.equal(detail.runden.length, 8);
  const drift = berechneDecoupling(detail);
  // gleiches Tempo, Puls 145 -> 155: Tempo/Puls faellt um 6.5 %.
  assert.ok(drift != null && drift > 6 && drift < 7, `Drift ${drift}`);
  const kennzahlen = berechneExecution(
    // Mit Brustgurt: ohne geprueften Puls gibt es keine Drift (R-130, tests/pulsPruefung.test.mjs). Und
    // als lange Einheit: kuerzer steht sie nicht da (tests/drift.test.mjs).
    { type: "Lauf", title: "Lauf", durationMin: 95, distanceKm: 8, avgHr: 150, avgWatts: null, normalizedWatts: null, garminDetail: { ...detail, sensoren: ["Pulssensor"] } },
    null,
  );
  assert.equal(kennzahlen.decouplingPct, drift);
});

test("die letzte unvollstaendige Runde zaehlt ab 100 m mit, darunter nicht", () => {
  const v = lauf();
  v.reihen.distance = v.reihen.distance.slice(0, 480 - 30); // 7.5 km
  v.reihen.heartRate = v.reihen.heartRate.slice(0, 450);
  const runden = rundenAus(v);
  assert.equal(runden.length, 8);
  assert.equal(runden[7].distanzM, 500);
  v.reihen.distance = v.reihen.distance.slice(0, 425); // 7.08 km -> Rest 83 m
  v.reihen.heartRate = v.reihen.heartRate.slice(0, 425);
  assert.equal(rundenAus(v).length, 7);
});

test("ohne Distanz: Zeitscheiben mit Puls, aber ohne Tempo — und damit keine Drift", () => {
  const heartRate = Array.from({ length: 360 }, (_, i) => 120 + (i % 10)); // 30 Min Kraft
  const runden = rundenAus({ schrittSek: 5, startAt: "x", reihen: { heartRate } });
  assert.equal(runden.length, 6);
  assert.equal(runden[0].sekunden, 300);
  assert.equal(runden[0].distanzM, undefined);
  assert.equal(runden[0].paceMinProKm, undefined);
  assert.ok(runden[0].puls > 120);
  assert.equal(berechneDecoupling({ runden }), null, "ohne Strecke gibt es kein 'langsamer bei gleichem Puls'");
});

test("der Rundendeckel haelt auch bei einem Ultra (Mehrkilometer-Runden statt 120 Zeilen)", () => {
  const n = 12 * 60 * 12; // 12 h in 5-s-Scheiben
  const distance = Array.from({ length: n }, () => 120_000 / n); // 120 km
  const runden = rundenAus({ schrittSek: 5, startAt: "x", reihen: { distance } });
  assert.ok(runden.length <= MAX_RUNDEN, `${runden.length} Runden`);
  assert.equal(runden[0].distanzM, 2000);
  const zeit = rundenAus({ schrittSek: 5, startAt: "x", reihen: { heartRate: Array.from({ length: n }, () => 130) } });
  assert.ok(zeit.length <= MAX_RUNDEN);
});

test("Zonen-Minuten: eigene Grenzen vor %LTHR, jede Scheibe genau eine Zone, Scheiben ohne Puls zaehlen nirgends", () => {
  const grenzen = zonenGrenzenBpm({ lthrRun: 170 }, "run");
  assert.deepEqual(grenzen, [138, 151, 160, 168]); // 0.81/0.89/0.94/0.99 x 170
  assert.deepEqual(zonenGrenzenBpm({ lthrRun: 170, customZones: { run: { z2Max: 155 } } }, "run"), [138, 155, 160, 168]);
  assert.equal(zonenGrenzenBpm({ ftpWatts: 250 }, "run"), null, "ohne Schwellenpuls keine Zonen");
  // Rad nimmt lthrRide; "other" faellt auf Laufen zurueck (wie lib/trainingLoad.ts).
  assert.deepEqual(zonenGrenzenBpm({ lthrRide: 160, lthrRun: 170 }, "ride"), [130, 142, 150, 158]);
  assert.deepEqual(zonenGrenzenBpm({ lthrRun: 170 }, "other"), grenzen);

  const hr = [130, 130, 145, 145, 145, null, 175, 200];
  const zonen = hfZonenMinuten(hr, 60, grenzen);
  assert.equal(zonen.length, 5);
  assert.deepEqual(
    zonen.map((z) => z.minuten),
    [2, 3, 0, 0, 2],
  );
  assert.equal(zonen[0].von, 0);
  assert.equal(zonen[0].bis, 138);
  assert.equal(zonen[4].bis, undefined);
  assert.equal(zonen[1].einheit, "bpm");
  assert.deepEqual(hfZonenMinuten([null, null], 60, grenzen), []);
});

test("Normalized Power nach Coggan: gleichmaessig = Durchschnitt, Intervalle deutlich darueber", () => {
  const gleich = Array.from({ length: 360 }, () => 200);
  assert.equal(normalizedPowerAus(gleich, 5), 200);
  // 30 s 400 W / 30 s 0 W im Wechsel: Durchschnitt 200, NP klar hoeher.
  const intervalle = Array.from({ length: 360 }, (_, i) => (Math.floor(i / 6) % 2 === 0 ? 400 : 0));
  const np = normalizedPowerAus(intervalle, 5);
  assert.ok(np > 250 && np < 400, `NP ${np}`);
  assert.equal(normalizedPowerAus([200, 210, 190], 5), null, "drei Scheiben sind kein 30-s-Fenster");
});

test("detailAusVerlauf: Rad mit Leistung -> NP, Max-Watt, Leistungszonen, Trittfrequenz, Max-Puls", () => {
  const n = 720; // 60 Min
  const power = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 180 : 220));
  const cadence = Array.from({ length: n }, () => 88);
  const heartRate = Array.from({ length: n }, (_, i) => 140 + (i % 5));
  const distance = Array.from({ length: n }, () => 30_000 / n);
  const v = { schrittSek: 5, startAt: "x", reihen: { power, cadence, heartRate, distance } };
  const r = detailAusVerlauf(v, { type: "Rad", settings: { ftpWatts: 250, lthrRide: 160 } });
  assert.equal(r.normalizedWatts, 200);
  assert.equal(r.maxWatts, 220);
  assert.equal(r.maxHr, 144);
  assert.equal(r.detail.trittfrequenz, 88);
  assert.equal(r.detail.leistungsZonenMinuten.length, 7);
  // 180 W = 0.72 FTP (Zone 2), 220 W = 0.88 FTP (Zone 3): je die Haelfte der Stunde.
  assert.equal(r.detail.leistungsZonenMinuten.find((z) => z.zone === 2).minuten, 30);
  assert.equal(r.detail.leistungsZonenMinuten.find((z) => z.zone === 3).minuten, 30);
  assert.ok(r.detail.zonenMinuten.length === 5);
  assert.equal(r.detail.runden.length, 30);
});

test("Laufwatt bekommen KEINE Coggan-Zonen, Leerfaelle ergeben ein leeres Detail", () => {
  const power = Array.from({ length: 360 }, () => 300);
  const r = detailAusVerlauf({ schrittSek: 5, startAt: "x", reihen: { power } }, { type: "Lauf", settings: { ftpWatts: 250 } });
  assert.equal(r.normalizedWatts, 300);
  assert.equal(r.detail.leistungsZonenMinuten, undefined, "Coggan ist eine Radtabelle");
  assert.deepEqual(detailAusVerlauf(null, { type: "Lauf", settings: null }), { detail: {}, normalizedWatts: null, maxWatts: null, maxHr: null });
  assert.deepEqual(detailAusVerlauf({ schrittSek: 5, startAt: "x", reihen: {} }, { type: "Lauf", settings: null }).detail, {});
  // Weniger als zwei Minuten Trittfrequenz: kein Mittelwert.
  const kurz = detailAusVerlauf({ schrittSek: 5, startAt: "x", reihen: { cadence: [90, 90, 90] } }, { type: "Rad", settings: null });
  assert.equal(kurz.detail.trittfrequenz, undefined);
});
