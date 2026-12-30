// Wie der Coach eine Einheit auch schreibt: auf der Uhr steht, was dasteht (lib/uhr/bauplan.ts, R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Eine Intervalleinheit lag am 29.12.2026 als ein einziger Block auf der Uhr. Die Pruefungen fanden den Fehler nicht,
// weil sie nur Schreibweisen kannten, die jemand schon einmal gesehen hatte. Hier stehen darum viele: gebaute links mit
// ihrem Ablauf rechts, und solche, die der Code bewusst nicht baut (tests/uhrFormenFaelle.mjs).
//
// ── WAS GEPRUEFT WIRD ────────────────────────────────────────────────────────
//   - Der Erbauer liefert genau diesen Ablauf.
//   - Die Gegenprobe (lib/uhr/gegenprobe.ts) liest denselben Text fuer sich und beanstandet nichts. Ein Fehlalarm ist
//     so schlimm wie eine Luecke: er verwirft auch die richtige Schrittfolge eines Modells, und auf der Uhr steht
//     wieder nur ein Block.
//   - Kein Zielwert sitzt am falschen Schritt (lib/uhr/gegenprobeZiele.ts).
//   - Was der Code nicht sicher lesen kann, baut er nicht, und er sagt, warum.
//
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { kurzform, zweiteLesung } from "./uhrBauplanHilfe.mjs";
import { ABGELEHNT, GEBAUT } from "./uhrFormenFaelle.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
const baue = (title, detail, sport, durationMin, mehr = {}) => bauePlan({ title, detail, sport, durationMin, schwellen: SCHWELLEN, ...mehr });
const befunde = (detail, sport, durationMin, steps) => zweiteLesung({ detail, sport, durationMin, steps, schwellen: SCHWELLEN });
const minuten = (d) => (d ? `[${d}]` : "[ohne Dauer]");

for (const [gruppe, zeilen] of Object.entries(GEBAUT)) {
  for (const [title, detail, sport, dauer, soll, mehr] of zeilen) {
    test(`${gruppe}: ${minuten(dauer)} ${detail.slice(0, 110)}`, () => {
      const r = baue(title, detail, sport, dauer, mehr);
      assert.equal(r.ok ? kurzform(r.steps) : `NEIN: ${r.grund}`, soll);
      assert.deepEqual(befunde(detail, sport, dauer, r.steps), [], "Die zweite Lesung sieht es anders");
    });
  }
}

for (const [title, detail, sport, dauer, grund, mehr] of ABGELEHNT) {
  test(`Nicht gebaut: ${minuten(dauer)} ${detail.slice(0, 110)}`, () => {
    const r = baue(title, detail, sport, dauer, mehr);
    assert.equal(r.ok ? kurzform(r.steps) : r.grund.split(/:\s/)[0], grund);
  });
}

// Zwei Lesarten, und nur eine davon stimmt: Hier baut der Erbauer etwas, das die Gegenprobe zu Recht beanstandet. Dann
// kommt es nicht auf die Uhr (`schritteAusText`, lib/watchStepGen.ts, verwirft jeden Befund).
for (const [detail, sport, dauer, fund] of [
  ["10 Min einlaufen. 3×5 Min bei 5:20/km mit 5 Min bei 4:50/km dazwischen. 10 Min auslaufen.", "running", 50, "offen: 5 Min neben 3×5 Min"],
  ["40 Min locker: 10 Min einrollen, dann 3×1 Min flott, dazwischen je 2 Min locker. Rest ausrollen, zum Schluss 5 Min ausklingen.", "cycling", 40, "offen: 5 Min"],
  ["15 Min locker einlaufen, dann 3x2 km (4:40-4:50/km) mit 3 Min Trabpause dazwischen, 10 Min locker auslaufen, zum Schluss 4 kurze Sprints über 20 Sek mit voller Erholung.", "running", 65, "verschoben: 4×20 s (nach 10 Min)"],
  ["3 Stunden locker rollen, in jeder vollen Stunde ein 10-Minuten-Block zügig, dazwischen wieder locker.", "cycling", 180, "offen: 10 Min"],
  ["15 Min Einlaufen (davon 5 Min zügiger), 5×3 Min hart mit 2 Min Trab, 10 Min Auslaufen.", "running", 50, "erfunden: 15 Min am Stück"],
  ["10 Min locker gehen, 5 Runden: 3 Min zügig bergauf, 1 Min gehen, 2 Min zügig gehen. 10 Min ausgehen.", "walking", 50, "fehlt: 2 Min als Belastung"],
  ["10 Min einlaufen, 6×30 s hart (3 Min), 10 Min auslaufen.", "running", 40, "fehlt: 3 Min als Pause bei 6×30 s"],
  ["10 Min einlaufen, 5×3 Min zügig / 2 Min, 10 Min auslaufen.", "running", 51, "fehlt: 2 Min als Pause"],
  ["20 Min einlaufen, davon 5 Min Lauf-ABC. 20 Min zügig, 10 Min auslaufen.", "running", 50, "erfunden: 20 Min am Stück"],
  // «Zuckeln» kennt der Code nicht. Dass die 2 Minuten nach jeder Wiederholung kommen, sagt nur ihr Platz.
  ["15 Min einlaufen, 5×3 Min hart; danach 2 Min Zuckeln; 10 Min auslaufen.", "running", 50, "fehlt: 2 Min nach jeder Wiederholung"],
]) {
  test(`Die zweite Lesung hält es auf: ${minuten(dauer)} ${detail.slice(0, 100)}`, () => {
    const r = baue("Einheit", detail, sport, dauer);
    assert.ok(r.ok, r.ok ? "" : r.grund);
    assert.ok(befunde(detail, sport, dauer, r.steps).includes(fund), `${kurzform(r.steps)}\n${befunde(detail, sport, dauer, r.steps).join("\n")}`);
  });
}

test("die Sammlung bleibt gross und nennt keine Einheit zweimal", () => {
  const alle = [...Object.values(GEBAUT).flat(), ...ABGELEHNT];
  assert.ok(alle.length > 900, `${alle.length} Beispiele`);
  const schluessel = alle.map(([, detail, sport, dauer, , mehr]) => JSON.stringify([detail, sport, dauer, mehr]));
  assert.deepEqual(schluessel.filter((x, i) => schluessel.indexOf(x) !== i), []);
});
