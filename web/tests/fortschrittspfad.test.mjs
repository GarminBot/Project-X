// Der Fortschrittspfad fuer ein Leistungsziel ohne Wettkampfdatum (lib/fortschrittspfad.ts, Fynns
// Delta vom 14.11.2026): «10 km unter 35 Min, kein Datum» erzeugte keinen Anspruch auf Fortschritt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEST_VERLAUF_MAX,
  fortschrittspfadAus,
  fortschrittspfadBlock,
  leistungszielAus,
  spanneJeZyklus,
  testVerlaufNeu,
  zielSchwellenpace,
} from "../lib/fortschrittspfad.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Das Ziel als Kennwert: Distanz und Zeit oder FTP", () => {
  assert.deepEqual(leistungszielAus("10 km unter 35 Min"), { art: "lauf", km: 10, zeitSek: 2100, label: "10 km in 35:00" });
  assert.equal(leistungszielAus("Halbmarathon in 1:45").zeitSek, 6300);
  assert.equal(leistungszielAus("Marathon sub 3:30").zeitSek, 12600);
  assert.equal(leistungszielAus("5 km unter 20:00").zeitSek, 1200);
  assert.equal(leistungszielAus("10k sub 40").zeitSek, 2400);
  assert.deepEqual(leistungszielAus("FTP auf 300 W bringen"), { art: "rad", ftpWatt: 300, label: "FTP 300 W" });
  assert.equal(leistungszielAus("fitter werden und Spass haben"), null);
  assert.equal(leistungszielAus("10 km laufen"), null, "ohne Zeit kein Kennwert");
  assert.equal(leistungszielAus("10 km unter 5 Min"), null, "unmoeglich schnell");
  // Zielzeit auf eine Stunde umgerechnet (Riegel 1.06): 10 km in 35:00 → Schwelle rund 3:37/km.
  assert.ok(Math.abs(zielSchwellenpace({ km: 10, zeitSek: 2100 }) - 3.608) < 0.005);
});

test("Die Spanne je Testzyklus nach Trainingsalter", () => {
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 1, wiedereinstieg: false }), [2, 4]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 3, wiedereinstieg: false }), [1, 2.5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: false }), [0.5, 1.5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: true }), [2, 4], "Wiedereinsteiger mit Vorgeschichte schneller");
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: null, wiedereinstieg: false }), [1, 2.5]);
});

test("Der Testverlauf: nur mit Protokoll, derselbe Tag ersetzt sich, hoechstens zwoelf", () => {
  assert.equal(testVerlaufNeu([], { ftpWatts: 280 }, null, "2026-11-23"), null);
  const a = testVerlaufNeu([], { ftpWatts: 280 }, "rampentest", "2026-11-23");
  assert.deepEqual(a, [{ datum: "2026-11-23", feld: "ftpWatts", wert: 280, protokoll: "rampentest" }]);
  assert.deepEqual(testVerlaufNeu(a, { ftpWatts: 285 }, "rampentest", "2026-11-23"), [{ datum: "2026-11-23", feld: "ftpWatts", wert: 285, protokoll: "rampentest" }]);
  let v = [];
  for (let i = 0; i < 15; i++) v = testVerlaufNeu(v, { ftpWatts: 200 + i }, "rampentest", `2026-0${1 + Math.floor(i / 2)}-1${i % 2}`.replace("-010", "-10"));
  assert.equal(v.length, TEST_VERLAUF_MAX);
  assert.equal(v[v.length - 1].wert, 214);
});

const tests = (...werte) => werte.map(([datum, wert, protokoll = "30min_lauf"]) => ({ datum, feld: "thresholdPaceMinPerKm", wert, protokoll }));
const pfad = (verlauf, o = {}) =>
  fortschrittspfadAus({
    goal: "10 km unter 35 Min",
    performanceSettings: { thresholdPaceMinPerKm: verlauf[verlauf.length - 1].wert, testVerlauf: verlauf },
    trainingAgeYears: 3,
    wiedereinstieg: false,
    ...o,
  });

test("Im Pfad, darunter, und zweimal in Folge darunter", () => {
  const p = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.92], ["2026-11-26", 3.9]));
  assert.ok(p.abstandProzent > 7 && p.abstandProzent < 8.5);
  assert.deepEqual(p.zyklen.length, 2);
  assert.deepEqual(p.schritte.map((s) => s.imPfad), [true, false]);
  assert.equal(p.ursachenPruefen, false);
  const zwei = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99], ["2026-11-26", 3.98]));
  assert.equal(zwei.ursachenPruefen, true);
  const wechsel = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99, "20min_lauf"]));
  assert.deepEqual(wechsel.schritte.map((s) => s.imPfad), [null], "anderes Protokoll: kein Urteil");
  assert.equal(fortschrittspfadAus({ goal: "10 km unter 35 Min", performanceSettings: {}, trainingAgeYears: 3, wiedereinstieg: false }), null, "ohne Schwelle kein Pfad");
});

test("Der Block: Kennwert, Abstand, Spanne, Urteil, nie ein Datum", () => {
  const b = fortschrittspfadBlock(pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99], ["2026-11-26", 3.98])));
  assert.match(b, /^## Fortschrittspfad \(Ziel ohne Wettkampfdatum\)\nZiel: 10 km in 35:00 → Schwelle bei rund 3:37\/km \(gerechnet\)\. Heute: 3:59\/km \(Test vom 26\.11\.\)\. Abstand /);
  assert.match(b, /Erwartet je Testzyklus \(rund 4 Wochen\): 1 % bis 2\.5 % — realistisch in \d+ bis \d+ Zyklen, etwa \d+ bis \d+ Monate\./);
  assert.match(b, /Letzter Test \(26\.11\.\): \+0\.3 % gegenüber dem vorherigen — unter dem Pfad\./);
  assert.match(b, /Zweimal in Folge unter dem Pfad: prüf die Ursachen in dieser Reihenfolge und sprich sie an — 1\. Umsetzung/);
  assert.match(b, /nie als Datum/);
  const erreicht = fortschrittspfadBlock(pfad(tests(["2026-11-26", 3.5])));
  assert.match(erreicht, /Der Kennwert ist erreicht/);
  const rad = fortschrittspfadBlock(fortschrittspfadAus({ goal: "FTP 300 W", performanceSettings: { ftpWatts: 270 }, trainingAgeYears: 12, wiedereinstieg: false }));
  assert.match(rad, /Ziel: FTP 300 W → FTP 300 W \(gerechnet\)\. Heute: 270 W\. Abstand 11\.1 %\./);
  assert.equal(fortschrittspfadBlock(null), "");
});

test("Verdrahtung: nur ohne A-Wettkampf im vollen Kontext; das Werkzeug schreibt den Verlauf", () => {
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /if \(compact \|\| saison\) return "";\n\s*const block = fortschrittspfadBlock\(\n\s*fortschrittspfadAus\(\{/);
  assert.match(lies("../lib/performanceTool.ts"), /const verlauf = testVerlaufNeu\(bisher\?\.testVerlauf, patch, protokoll, zurichDayKey\(new Date\(\)\)\);\n\s*if \(verlauf\) merged\.testVerlauf = verlauf;/);
});
