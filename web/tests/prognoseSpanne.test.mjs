// Die Spanne um eine gerechnete Zeit (lib/prognoseSpanne.ts, R-133 c, 26.12.2026): eine Zahl auf die
// Sekunde las der Coach als Tatsache und urteilte damit ueber ein Ziel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { grundbreite, rundeZeit, spanneUm, tempospanneText, tempoText, vollGelaufen, zeitspanneText, zielzeitText } from "../lib/prognoseSpanne.ts";
import { eigenePrognoseKontext, prognoseFuerKm, prognoseSpannenZeile } from "../lib/eigenePrognose.ts";
import { DORFLAUF, HEUTE, laeufe, LAUFTEST, prognose } from "./zielHilfe.mjs";

const um = (o = {}) => spanneUm({ km: 10, sekunden: 2400, art: "test", voll: true, belegt: false, abzug: 0, ...o });
const breite = (z) => ((z.langsam - z.schnell) / 2 / z.mitte) * 100;

test("Je weiter die Strecke vom Test weg ist und je weicher die Grundlage, desto breiter", () => {
  assert.ok(grundbreite(5) < grundbreite(10) && grundbreite(10) < grundbreite(21.0975) && grundbreite(21.0975) < grundbreite(42.195));
  // Zwischen den Stuetzen ohne Sprung.
  assert.ok(grundbreite(7.5) > grundbreite(5) && grundbreite(7.5) < grundbreite(10));
  const test10 = um();
  assert.ok(breite(um({ art: "puls" })) > breite(test10) + 2, "aus dem Puls geschaetzt");
  // Nicht voll gelaufen: er kann mehr. Nur das schnelle Ende rueckt weg.
  const [voll, locker] = [um({ art: "hart" }), um({ art: "hart", voll: false })];
  assert.ok(locker.schnell < voll.schnell - 40);
  assert.equal(locker.langsam, voll.langsam);
  // Fuer eine Strecke, die er so weit noch nie gelaufen ist, rechnet die Mitte mit einem Abschlag. Ob er
  // den braucht, weiss niemand: das schnelle Ende ist die Zeit ohne ihn, wenn die schneller ist.
  assert.deepEqual([um({ ohneAbschlagSek: 2200 }).schnell, um({ ohneAbschlagSek: 2200 }).langsam], [2200, test10.langsam]);
  assert.equal(um({ ohneAbschlagSek: 2390 }).schnell, test10.schnell);
  // Hat er so eine Strecke schon gelaufen, ist die Rechnung dort enger.
  assert.ok(breite(um({ km: 21.0975, sekunden: 5400, belegt: true })) < breite(um({ km: 21.0975, sekunden: 5400 })) - 1);
  assert.equal(test10.mitte, 2400);
  assert.ok(test10.schnell < 2400 && test10.langsam > 2400);
});

test("Voll gelaufen heisst: hoher Puls fuer die Dauer", () => {
  assert.equal(vollGelaufen(1200, 0.93), true);
  assert.equal(vollGelaufen(1200, 0.8), false);
});

test("Zeiten, die man sich merkt, und ein Tempo auf die Sekunde", () => {
  assert.equal(rundeZeit(1203, "ab"), 1200);
  assert.equal(rundeZeit(1203, "auf"), 1210);
  assert.equal(zeitspanneText({ schnell: 2413, langsam: 2563 }), "40:10 bis 42:50");
  assert.equal(zeitspanneText({ schnell: 5741, langsam: 6345 }), "1:35 bis 1:46 h");
  assert.equal(tempoText(240.4), "4:00");
  assert.equal(tempospanneText({ km: 7.5, schnell: 1787, langsam: 1890 }), "3:58 bis 4:12/km");
  assert.equal(zielzeitText(2100), "35:00");
  assert.equal(zielzeitText(5340), "1:29 h");
});

test("Ein eingetragener 20-Minuten-Test ist die Grundlage der Prognose", () => {
  const p = prognose();
  assert.equal(p.ok, true);
  assert.deepEqual([p.prognose.anker.art, p.prognose.anker.datum, p.prognose.anker.km], ["test", "2026-12-05", 5]);
  // Ohne den Test sieht die Rechnung nur lockere Laeufe: sie schaetzt aus dem Puls, langsamer und breiter.
  const ohne = prognose({ tests: [] });
  assert.equal(ohne.prognose.anker.art, "puls");
  assert.ok(ohne.prognose.distanzen[0].sekunden > p.prognose.distanzen[0].sekunden + 30);
  assert.ok(breite({ ...ohne.prognose.distanzen[0], mitte: ohne.prognose.distanzen[0].sekunden }) > breite({ ...p.prognose.distanzen[0], mitte: 1200 }) + 2);
  // Ein Test, der schon zwei Jahre alt ist, zaehlt nicht mehr.
  const alt = prognose({ tests: [{ ...LAUFTEST, datum: "2024-12-05" }] });
  assert.notEqual(alt.prognose.anker.art, "test");
});

test("Jede Strecke bis zum Marathon hat eine Zeit mit Spanne, weiter nicht", () => {
  const p = prognose().prognose;
  const zeiten = [3, 5, 7.5, 10, 15, 21.0975, 42.195].map((km) => prognoseFuerKm(p, km));
  for (const [i, z] of zeiten.entries()) {
    assert.ok(z.schnell < z.mitte && z.mitte < z.langsam);
    if (i > 0) assert.ok(z.mitte / z.km > zeiten[i - 1].mitte / zeiten[i - 1].km, "laenger heisst langsamer je Kilometer");
  }
  // Die vier Distanzen der Seite sagen dasselbe wie die Rechnung fuer diese Strecke.
  for (const d of p.distanzen) assert.deepEqual([prognoseFuerKm(p, d.km).mitte, prognoseFuerKm(p, d.km).schnell], [d.sekunden, d.schnell], d.label);
  assert.equal(prognoseFuerKm(p, 60), null);
});

test("Der Coach liest die Spanne neben der Zeit", () => {
  const lage = prognose();
  assert.equal(prognoseSpannenZeile(lage.prognose), "5 km 19:30 bis 20:30 · 10 km 40:10 bis 42:50 · Halbmarathon 1:35 bis 1:46 h · Marathon 3:35 bis 4:08 h");
  assert.ok(eigenePrognoseKontext(lage, null).includes(`- Spanne: ${prognoseSpannenZeile(lage.prognose)}. Nenn die Spanne, nicht nur die eine Zeit.`));
  assert.ok(laeufe().length === 24 && HEUTE < DORFLAUF.date);
});
