// Das Ziel als Kennwert, die Tests im Vergleich, die Spanne je Testzyklus (lib/fortschrittspfad.ts,
// Fynns Delta vom 14.11.2026): «10 km unter 35 Min, kein Datum» erzeugte keinen Anspruch auf
// Fortschritt. Standort, Abstand und Stufen prueft tests/zielleiter.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEST_VERLAUF_MAX,
  distanzAus,
  lauftestsAus,
  leistungszielAus,
  spanneJeZyklus,
  testPfad,
  testPfadSaetze,
  testVerlaufNeu,
  testwertHeute,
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
  // Klammern sind Kontext: die Vorgeschichte ist nicht das Ziel (Produktionsprobe 17.11.2026).
  assert.equal(leistungszielAus("10 km unter 38 Minuten (Wunschziel) — mit Vorgeschichte (2:50 Marathon, 3x Ironman)").label, "10 km in 38:00");
  // Zwei Distanzen, zwei Zeiten: der Reihe nach gepaart, es gilt die erste.
  assert.equal(leistungszielAus("Schneller werden (5 km / 10 km Richtung 23:10 / 48:30)"), null, "alles in Klammern: kein Ziel");
  assert.equal(leistungszielAus("5 km / 10 km Richtung 23:10 / 48:30").label, "5 km in 23:10");
  assert.equal(leistungszielAus("Marathon in 3:15, danach 10 km unter 42").label, "Marathon in 3:15:00", "die zuerst genannte Distanz mit ihrer eigenen Zeit");
  // Zielzeit auf eine Stunde umgerechnet (Riegel 1.06): 10 km in 35:00 → Schwelle rund 3:37/km.
  assert.ok(Math.abs(zielSchwellenpace({ km: 10, zeitSek: 2100 }) - 3.608) < 0.005);
});

test("Die Spanne je Testzyklus nach Trainingsalter", () => {
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 1, wiedereinstieg: false }), [2, 4]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 3, wiedereinstieg: false }), [1, 2.5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: false }), [0.5, 1.5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: true }), [2, 4], "Wiedereinsteiger mit Vorgeschichte schneller");
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: null, wiedereinstieg: false }), [1, 2.5]);
  // «nach Trainingsalter UND Abstand»: weit unter dem eigenen Niveau geht es am Anfang schneller.
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: false, abstandProzent: 20 }), [1, 2.5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 1, wiedereinstieg: false, abstandProzent: 20 }), [2.5, 5]);
  assert.deepEqual(spanneJeZyklus({ trainingAgeYears: 12, wiedereinstieg: false, abstandProzent: 14.9 }), [0.5, 1.5]);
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

const tests = (...werte) => werte.map(([datum, wert, protokoll = "30min_lauf_letzte20"]) => ({ datum, feld: "thresholdPaceMinPerKm", wert, protokoll }));
const pfad = (verlauf, spanne = [1, 2.5]) => testPfad({ feld: "thresholdPaceMinPerKm", verlauf, spanne });

test("Im Pfad, darunter, und zweimal in Folge darunter", () => {
  const p = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.92], ["2026-11-26", 3.9]));
  assert.deepEqual(p.schritte.map((s) => s.imPfad), [true, false]);
  assert.equal(p.ursachenPruefen, false);
  const zwei = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99], ["2026-11-26", 3.98]));
  assert.equal(zwei.ursachenPruefen, true);
  assert.deepEqual(pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99, "20min_lauf"])).schritte.map((s) => s.imPfad), [null], "anderes Protokoll: kein Urteil");
  // Watt: groesser ist besser.
  const rad = testPfad({ feld: "ftpWatts", verlauf: [{ datum: "2026-10-01", feld: "ftpWatts", wert: 200, protokoll: "rampentest" }, { datum: "2026-10-29", feld: "ftpWatts", wert: 206, protokoll: "rampentest" }], spanne: [1, 2.5] });
  assert.deepEqual(rad.schritte.map((s) => [Number(s.prozent.toFixed(1)), s.imPfad]), [[3, true]]);
});

test("Was der Coach zu den Tests liest: Urteil, Ursachen in fester Reihenfolge, nichts nach dem Ziel", () => {
  const zwei = pfad(tests(["2026-10-01", 4.0], ["2026-10-29", 3.99], ["2026-11-26", 3.98]));
  const s = testPfadSaetze(zwei, { erreicht: false });
  assert.equal(s[0], "Letzter Test (26.11.): +0.3 % gegenüber dem vorherigen, unter dem Pfad.");
  assert.match(s[1], /^Zweimal in Folge unter dem Pfad: prüf die Ursachen in dieser Reihenfolge und sprich sie an: 1\. Umsetzung .* 2\. Reizdosis .* 3\. Erholung und Ernährung, 4\. erst dann Ziel/);
  assert.deepEqual(testPfadSaetze(zwei, { erreicht: true }), [], "am Ziel gibt es nichts zu suchen");
  assert.deepEqual(testPfadSaetze(pfad(tests(["2026-10-01", 4.0])), { erreicht: false }), [], "ein Test ist kein Verlauf");
});

test("Derselbe Lauf vor und nach der neuen Umrechnung ist dieselbe Leistung", () => {
  // 20 Minuten mit 4:00/km: bis zum 23.12.2026 durch 0.98 geteilt, seither durch 0.95.
  const alt = { datum: "2026-12-05", feld: "thresholdPaceMinPerKm", wert: 4.08, protokoll: "20min_lauf" };
  const neu = testVerlaufNeu([alt], { thresholdPaceMinPerKm: 4.21 }, "20min_lauf", "2026-12-28");
  assert.equal(neu[1].faktor, 0.95, "der Faktor steht beim Test");
  assert.equal(testwertHeute(alt), 4.21);
  assert.equal(testwertHeute(neu[1]), 4.21);
  const p = pfad(neu);
  assert.equal(Number(p.schritte[0].prozent.toFixed(1)), 0, "keine Verschlechterung um drei Prozent");
  // Ein anderes Protokoll rechnet nie um.
  assert.equal(testwertHeute({ ...alt, protokoll: "30min_lauf_letzte20" }), 4.08);
  // Als Leistung: rund 5 km in 20 Minuten, gleich in beiden Faellen.
  const [a, b] = lauftestsAus(neu);
  assert.ok(Math.abs(a.km - 5) < 0.01 && Math.abs(b.km - 5) < 0.01, `${a.km} und ${b.km}`);
  assert.deepEqual([a.sek, a.label, a.gelaufen], [1200, "20-Minuten-Test", true]);
});

test("Ein Laktattest liefert die Schwelle, gelaufen hat er die Stunde nicht; ohne bekanntes Protokoll keine Leistung", () => {
  const e = (protokoll) => ({ datum: "2026-11-01", feld: "thresholdPaceMinPerKm", wert: 4, protokoll });
  assert.deepEqual(lauftestsAus([e("laktat_stufentest")]).map((t) => [t.km, t.sek, t.gelaufen]), [[15, 3600, false]]);
  assert.deepEqual(lauftestsAus([e("wettkampf"), e("toString"), { ...e("20min_lauf"), feld: "ftpWatts" }]), []);
  assert.deepEqual(lauftestsAus(null), []);
});

test("Die Distanz in einem Namen: die erste, ohne Klammern", () => {
  assert.deepEqual(distanzAus("Stadtmarathon (mit Halbmarathon-Variante)"), { km: 42.195, label: "Marathon" });
  assert.equal(distanzAus("Greifenseelauf"), null);
  assert.deepEqual(distanzAus("(Vorbereitung auf den Halbmarathon) Stadtlauf 10 km"), { km: 10, label: "10 km" }, "was in Klammern steht, zaehlt nicht");
});

test("Verdrahtung: das Werkzeug schreibt den Verlauf, die Leiter liest ihn", () => {
  assert.match(lies("../lib/performanceTool.ts"), /const verlauf = testVerlaufNeu\(bisher\?\.testVerlauf, patch, testProtokoll, heute\);\n\s*if \(verlauf\) merged\.testVerlauf = verlauf;/);
  assert.match(lies("../lib/coach.ts"), /schwellen: schwellen \? \{ \.\.\.schwellen, testVerlauf: profile\.performanceSettings\?\.testVerlauf \} : null,/);
});
