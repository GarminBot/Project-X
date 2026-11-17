// Steuergroessen neben dem Level (lib/steuergroessen.ts, Fynns Delta vom 14.11.2026). Das Level
// bleibt die Wahl des Athleten (Entscheid 17.11.2026); die Steuergroessen geben ueber 10 h den
// vierten Reiz nur als Double-Threshold-Tag frei: drei Jahre Trainingsalter und sichere Steuerung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { doubleThresholdAus, steuergroessenZeile, steuerungAus } from "../lib/steuergroessen.ts";
import { reizFenster } from "../lib/intensitaet.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const MIT_TEST = { ftpWatts: 280, ftpProtokoll: { protokoll: "rampentest_letzte_minute", wert: 280 } };

test("Sichere Steuerung heisst: eine Schwelle aus einem Test mit Protokoll", () => {
  assert.equal(steuerungAus(MIT_TEST).sicher, true);
  assert.match(steuerungAus(MIT_TEST).grund, /^Schwelle aus einem Test \(Rampentest/);
  assert.equal(steuerungAus({ ftpWatts: 280 }).sicher, false, "eine Schwelle ohne Test");
  assert.equal(steuerungAus({ ftpWatts: 290, ftpProtokoll: { protokoll: "rampentest_letzte_minute", wert: 280 } }).sicher, false, "danach anders gesetzt: das Protokoll gilt nicht mehr");
  assert.equal(steuerungAus(null).sicher, false);
});

test("Der Double-Threshold-Tag: ueber 10 h, drei Jahre, sichere Steuerung", () => {
  const sicher = steuerungAus(MIT_TEST);
  assert.equal(doubleThresholdAus({ trainingAgeYears: 5, wochenstunden: 12, steuerung: sicher }).frei, true);
  assert.match(doubleThresholdAus({ trainingAgeYears: 2, wochenstunden: 12, steuerung: sicher }).grund, /weniger als 3 Jahre Trainingsalter/);
  assert.match(doubleThresholdAus({ trainingAgeYears: null, wochenstunden: 12, steuerung: sicher }).grund, /Trainingsalter nicht bekannt/);
  assert.equal(doubleThresholdAus({ trainingAgeYears: 5, wochenstunden: 10, steuerung: sicher }).frei, false, "genau 10 h ist nicht ueber 10");
  assert.match(doubleThresholdAus({ trainingAgeYears: 5, wochenstunden: 12, steuerung: steuerungAus({}) }).grund, /keine Schwelle aus einem Test/);
});

test("Das Fenster ueber 10 h: vier nur mit Freigabe, sonst drei; ohne Angabe wie bisher", () => {
  const f = (doubleThreshold) => reizFenster(12, "amateur", 1, { sport: "laufsport", doubleThreshold });
  assert.equal(f(undefined).max, 4);
  assert.equal(f(true).max, 4);
  assert.equal(f(false).max, 3);
  assert.equal(reizFenster(8, "amateur", 1, { sport: "laufsport", doubleThreshold: false }).max, 3, "zwischen 6 und 10 h ohnehin drei");
});

test("Im Pruef-Kontext: das Trainingsalter aus dem Profil entscheidet die Obergrenze", () => {
  const k = (o) =>
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 12, trainingSkeleton: null, beschwerden: null, performanceSettings: MIT_TEST, ...o },
      races: [],
      heute: "2026-11-23",
      aktivitaeten: [],
      krank: false,
      terminTage: [],
      rennserien: [],
    }).soll("2026-11-23", "2026-11-29").qualitaet.max;
  assert.equal(k({}), 4, "ohne das Feld wie bisher");
  assert.equal(k({ trainingAgeYears: 6 }), 4);
  assert.equal(k({ trainingAgeYears: 1 }), 3);
  assert.equal(k({ trainingAgeYears: null }), 3);
  assert.equal(k({ trainingAgeYears: 6, performanceSettings: { ftpWatts: 280 } }), 3);
});

test("Die Zeile im Athletenblock nur ueber 10 h", () => {
  assert.equal(steuergroessenZeile({ trainingAgeYears: 6, wochenstunden: 8, performanceSettings: MIT_TEST }), null);
  assert.match(steuergroessenZeile({ trainingAgeYears: 6, wochenstunden: 12, performanceSettings: MIT_TEST }), /^Double-Threshold-Tag \(zwei Schwelleneinheiten am selben Tag\): frei — 6 Jahre Trainingsalter, Schwelle aus einem Test/);
  assert.match(steuergroessenZeile({ trainingAgeYears: 1, wochenstunden: 12, performanceSettings: MIT_TEST }), /^Double-Threshold-Tag: nicht frei \(weniger als 3 Jahre Trainingsalter\)\. Die Woche traegt hoechstens drei Qualitaetsreize\.$/);
  assert.match(lies("../lib/coach.ts"), /steuergroessenZeile\(\{ trainingAgeYears: profile\.trainingAgeYears, wochenstunden: profile\.weeklyGoalHours, performanceSettings: profile\.performanceSettings \}\),/);
});
