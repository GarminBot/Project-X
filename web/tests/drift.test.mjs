// Aerobe Drift nur aus langen lockeren Einheiten, erste gegen zweite Haelfte nach ZEIT (28.12.2026).
//
// Der Anlass: an einer Radgrundlage mit Antritten stand «Aerobe Drift 25 % — meist Hitze, Fluessigkeit
// oder Ermuedung». Geteilt war nach der Anzahl Runden, also 58 Minuten gegen das Ausrollen. Und an
// Laeufen von 30 bis 60 Minuten stand der Satz fast immer: dort misst die Zahl das Einlaufen. Das
// Trainingsdokument will die Drift nur an langen lockeren Einheiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { berechneDecoupling, berechneExecution, istLockereEinheit } from "../lib/execution.ts";
import { STARTWERTE } from "../lib/startwerte.ts";

const GURT = ["Pulssensor"];
const runde = (minuten, puls = 140, paceMinProKm = 6) => ({ sekunden: minuten * 60, puls, paceMinProKm });
/** Zehn gleich lange Runden, die zweite Haelfte 8 % langsamer bei gleichem Puls. */
const driftet = (minuten) => Array.from({ length: 10 }, (_, i) => runde(minuten / 10, 140, i < 5 ? 6 : 6.5));
const einheit = (durationMin, mehr = {}) => ({
  date: "2026-11-15",
  type: "running",
  title: "Longrun locker",
  durationMin,
  distanceKm: durationMin / 6.2,
  avgHr: 140,
  avgWatts: null,
  normalizedWatts: null,
  garminDetail: { runden: driftet(durationMin), sensoren: GURT, ...(mehr.detail ?? {}) },
  ...(mehr.titel ? { title: mehr.titel } : {}),
  ...(mehr.hoehenmeter ? { hoehenmeter: mehr.hoehenmeter } : {}),
});
const kennzahlen = (...a) => berechneExecution(einheit(...a), null);
const zurDrift = (k) => k.hinweise.filter((h) => /drift|aerob/i.test(h));

test("Lang und locker: die Drift steht da, mit dem Satz dazu", () => {
  const lang = kennzahlen(110);
  assert.equal(lang.decouplingPct, 7.7);
  assert.match(zurDrift(lang).join(), /^Aerobe Drift 7\.7 % \(zweite Hälfte langsamer bei gleichem Puls\)/);
  const ruhig = berechneExecution({ ...einheit(110), garminDetail: { runden: Array.from({ length: 10 }, () => runde(11)), sensoren: GURT } }, null);
  assert.deepEqual(zurDrift(ruhig), ["Aerob stabil über die ganze Einheit (Drift 0.0 %)."]);
});

test("Kuerzer gibt es weder Zahl noch Satz: dort misst sie das Einlaufen", () => {
  assert.equal(STARTWERTE.drift.abMin, 90, "die Grenze aus dem Trainingsdokument");
  assert.equal(kennzahlen(90).decouplingPct, 7.7, "ab der Grenze");
  for (const minuten of [30, 60, 89]) {
    const k = kennzahlen(minuten);
    assert.deepEqual([k.decouplingPct, zurDrift(k)], [null, []], `${minuten} Min`);
    assert.ok(k.efficiencyFactor > 0, "die Effizienz bleibt, sie lebt vom Verlauf ueber Wochen");
  }
});

test("Eine harte Einheit traegt keine Drift, auch wenn sie lang ist", () => {
  for (const titel of ["Schwelle 3x12 Min", "Longrun mit Intervallen", "VO2max Bergwiederholungen", "Rennen in Bern"]) {
    assert.equal(kennzahlen(110, { titel }).decouplingPct, null, titel);
  }
  assert.equal(kennzahlen(110, { detail: { trainingseffektAnaerob: 2.4 } }).decouplingPct, null, "die Uhr sah harte Anteile");
  assert.equal(istLockereEinheit({ title: "VO2max kurz" }), false, "VO2max stand als locker im Oekonomie-Trend");
  assert.equal(istLockereEinheit({ title: "Radgrundlage mit Antritten" }), true);
});

test("Am Berg steht der Satz «nicht bewertet» nur dort, wo sonst eine Drift stuende", () => {
  assert.match(zurDrift(kennzahlen(110, { hoehenmeter: 900 })).join(), /nicht bewertet/);
  assert.deepEqual(zurDrift(kennzahlen(60, { hoehenmeter: 500 })), []);
});

test("Halb heisst nach Zeit: kurze Runden am Schluss sind nicht die zweite Haelfte", () => {
  // 90 Minuten gleichmaessig in drei Runden, danach acht kurze zum Ausrollen, langsam bei hohem Puls.
  const runden = [runde(30), runde(30), runde(30), ...Array.from({ length: 8 }, () => runde(1, 150, 9))];
  const nachAnzahl = (() => {
    const q = (rs) => rs.reduce((s, r) => s + r.sekunden / r.paceMinProKm, 0) / rs.reduce((s, r) => s + r.sekunden * r.puls, 0);
    return Math.round((1 - q(runden.slice(5)) / q(runden.slice(0, 5))) * 100);
  })();
  assert.ok(nachAnzahl > 30, `nach der Anzahl geteilt waeren es ${nachAnzahl} %`);
  const drift = berechneDecoupling({ runden });
  assert.ok(drift > 0 && drift < 10, `Drift ${drift}`);
});

test("Traegt eine Runde fast die ganze Einheit, gibt es keinen Vergleich", () => {
  const grob = [runde(100), ...Array.from({ length: 9 }, () => runde(1, 150, 9))];
  assert.equal(berechneDecoupling({ runden: grob }), null);
  // Umgekehrt ebenso: die lange Runde am Schluss.
  assert.equal(berechneDecoupling({ runden: [...grob].reverse() }), null);
  // Zwei Teile zu rund 40 und 60 Prozent lassen sich vergleichen.
  assert.equal(berechneDecoupling({ runden: [runde(20), runde(20), runde(30), runde(30)] }), 0);
});
