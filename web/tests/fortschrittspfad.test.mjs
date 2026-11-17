// Der Fortschrittspfad fuer ein Leistungsziel ohne Wettkampfdatum (lib/fortschrittspfad.ts, Fynns
// Delta vom 14.11.2026): «10 km unter 35 Min, kein Datum» erzeugte keinen Anspruch auf Fortschritt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEST_VERLAUF_MAX,
  distanzAus,
  fortschrittspfadAus,
  fortschrittspfadBlock,
  leistungszielAus,
  niveauTempo,
  spanneJeZyklus,
  testVerlaufNeu,
  wettkampfZiel,
  wettkampftempoZeile,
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
  assert.match(erreicht, /Der Kennwert ist erreicht: sag es ihm, und frag, ob er das Ziel höher setzen/);
  const marathon = fortschrittspfadBlock(fortschrittspfadAus({ goal: "Marathon unter 3:40", performanceSettings: { thresholdPaceMinPerKm: 4.5 }, trainingAgeYears: 8, wiedereinstieg: false }));
  assert.match(marathon, /Der Kennwert ist erreicht: die Schwelle reicht für das Ziel, über diese Strecke entscheidet jetzt die Ausdauer/);
  const rad = fortschrittspfadBlock(fortschrittspfadAus({ goal: "FTP 300 W", performanceSettings: { ftpWatts: 270 }, trainingAgeYears: 12, wiedereinstieg: false }));
  assert.match(rad, /Ziel: FTP 300 W → FTP 300 W \(gerechnet\)\. Heute: 270 W\. Abstand 11\.1 %\./);
  // 8 bis 23 Zyklen: ueber ein Jahr — ein Zwischenziel fuer drei Zyklen.
  assert.match(rad, /Das reicht über ein Jahr hinaus: schlag ein Zwischenziel für die nächsten drei Testzyklen vor \(rund 1\.5 % bis 4\.5 % besser als heute\)/);
  assert.ok(!/Zwischenziel/.test(b), "unter einem Jahr kein Zwischenziel");
  assert.equal(fortschrittspfadBlock(null), "");
});

test("Eine Schwelle, die den eigenen Aufzeichnungen widerspricht, rechnet keinen Pfad", () => {
  const p = fortschrittspfadAus({ goal: "10 km unter 35 Min", performanceSettings: { thresholdPaceMinPerKm: 5.5 }, trainingAgeYears: 3, wiedereinstieg: false, widersprocheneFelder: ["thresholdPaceMinPerKm"] });
  assert.equal(p.widersprochen, true);
  const b = fortschrittspfadBlock(p);
  assert.match(b, /^## Fortschrittspfad \(Ziel ohne Wettkampfdatum\)\nZiel: 10 km in 35:00\. Die Schwelle widerspricht seinen eigenen Aufzeichnungen/);
  assert.ok(!/\d %|Zyklen|Monate|\/km/.test(b), "keine Zahl aus der widersprochenen Schwelle");
  assert.equal(fortschrittspfadAus({ goal: "FTP 300 W", performanceSettings: { ftpWatts: 270 }, trainingAgeYears: 3, wiedereinstieg: false, widersprocheneFelder: ["thresholdPaceMinPerKm"] }).widersprochen, false, "nur das eigene Feld");
});

test("Wettkampftempo: das Zieltempo erst innerhalb von 3 % des Testniveaus", () => {
  // 10 km in 40:00 verlangt eine Schwelle von rund 4:05.6/km.
  const zielSchwelle = zielSchwellenpace({ km: 10, zeitSek: 2400 });
  assert.ok(Math.abs(niveauTempo(10, zielSchwelle) - 4.0) < 0.001, "die Umkehrung ergibt die Zielzeit");
  const pfad = (faktor) => fortschrittspfadAus({ goal: "10 km unter 40 Min", performanceSettings: { thresholdPaceMinPerKm: zielSchwelle * faktor }, trainingAgeYears: 5, wiedereinstieg: false });
  assert.equal(
    wettkampftempoZeile(pfad(1.02)),
    "Wettkampftempo 10 km: das Zieltempo 4:00/km liegt innerhalb von 3 % des Testniveaus (heute rund 4:05/km) — wettkampfspezifische Einheiten dürfen es nutzen.",
  );
  assert.match(wettkampftempoZeile(pfad(1.05)), /^Wettkampftempo 10 km: das Zieltempo 4:00\/km liegt mehr als 3 % über dem Testniveau\. Wettkampfspezifische Einheiten laufen im Tempo, das die heutige Schwelle ergibt \(rund 4:13\/km\); das Zieltempo kommt erst, wenn der Abstand unter 3 % liegt\.$/);
  assert.match(fortschrittspfadBlock(pfad(1.05)), /\nWettkampftempo 10 km: /, "steht im Fortschrittspfad");
  // Ein Ziel langsamer als das heutige Niveau (Produktionsprobe 17.11.2026).
  assert.equal(
    wettkampftempoZeile(pfad(0.95)),
    "Wettkampftempo 10 km: das Zieltempo 4:00/km ist langsamer als das, was die heutige Schwelle ergibt (rund 3:47/km) — wettkampfspezifische Einheiten dürfen es nutzen.",
  );
  const marathon = fortschrittspfadAus({ goal: "Marathon unter 3:40", performanceSettings: { thresholdPaceMinPerKm: 4.5 }, trainingAgeYears: 8, wiedereinstieg: false });
  assert.match(wettkampftempoZeile(marathon), /dürfen es nutzen; über diese Strecke entscheidet die Ausdauer\.$/);
  assert.equal(wettkampftempoZeile(fortschrittspfadAus({ goal: "FTP 300 W", performanceSettings: { ftpWatts: 280 }, trainingAgeYears: 5, wiedereinstieg: false })), "", "nur Laufen");
  assert.equal(wettkampftempoZeile({ ...pfad(1.05), widersprochen: true }), "", "nie aus einer widersprochenen Schwelle");
  assert.equal(wettkampftempoZeile(null), "");
});

test("Das Ziel eines Wettkampfs: Distanz aus Name oder Notiz, Zielzeit aus der Notiz", () => {
  assert.deepEqual(distanzAus("Stadtmarathon (mit Halbmarathon-Variante)"), { km: 42.195, label: "Marathon" });
  assert.equal(distanzAus("Greifenseelauf"), null);
  assert.deepEqual(distanzAus("(Vorbereitung auf den Halbmarathon) Stadtlauf 10 km"), { km: 10, label: "10 km" }, "was in Klammern steht, zaehlt nicht");
  assert.deepEqual(wettkampfZiel({ name: "Stadtmarathon", note: "Zielzeit 3:15", zielzeitMin: 195 }), { art: "lauf", km: 42.195, zeitSek: 11700, label: "Marathon in 3:15:00" });
  assert.equal(wettkampfZiel({ name: "Stadtlauf", note: "10 km, Ziel 38:00", zielzeitMin: 38 }).label, "10 km in 38:00");
  assert.equal(wettkampfZiel({ name: "Stadtlauf", note: "Ziel 38:00", zielzeitMin: 38 }), null, "ohne Distanz kein Ziel");
  assert.equal(wettkampfZiel({ name: "Stadtlauf 10 km", note: null, zielzeitMin: null }), null, "ohne Zielzeit kein Ziel");
  assert.equal(wettkampfZiel({ name: "Stadtlauf 10 km", note: "Ziel 5:00", zielzeitMin: 5 }), null, "unmoeglich schnell");
});

test("Verdrahtung: nur ohne A-Wettkampf im vollen Kontext; das Werkzeug schreibt den Verlauf", () => {
  assert.match(lies("../lib/coach.ts"), /if \(compact \|\| !saison\) return "";\n\s*const anker = races\.find\(/);
  assert.match(lies("../lib/coach.ts"), /const ziel = wettkampfZiel\(\{ name: anker\.name, note: anker\.note, zielzeitMin: zielzeitAusNotiz\(anker\.note\) \}\);/);
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /if \(compact \|\| saison\) return "";\n\s*const block = fortschrittspfadBlock\(\n\s*fortschrittspfadAus\(\{/);
  assert.match(coach, /performanceSettings: schwellen \? \{ \.\.\.schwellen, testVerlauf: profile\.performanceSettings\?\.testVerlauf \} : null,/);
  assert.match(coach, /widersprocheneFelder: schwellenWiderspruchListe\.map\(\(w\) => w\.feld\),/);
  assert.match(lies("../lib/performanceTool.ts"), /const verlauf = testVerlaufNeu\(bisher\?\.testVerlauf, patch, protokoll, zurichDayKey\(new Date\(\)\)\);\n\s*if \(verlauf\) merged\.testVerlauf = verlauf;/);
});
