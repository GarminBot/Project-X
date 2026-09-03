// Rechenhelfer der handgezeichneten Diagramme (lib/svgChart.ts) und die
// Monotonie/Strain-Rechnung (lib/trainingLoad.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { achsenTage, glaetten, glatterPfad, massstab, netteTicks, pfad, spanne, trend, datumKurz } from "../lib/svgChart.ts";
import { computeMonotonyStrain } from "../lib/trainingLoad.ts";

test("massstab bildet die Spanne linear ab und faellt bei leerer Spanne in die Mitte", () => {
  const y = massstab(0, 100, 200, 0);
  assert.equal(y(0), 200);
  assert.equal(y(100), 0);
  assert.equal(y(50), 100);
  assert.equal(massstab(5, 5, 0, 100)(5), 50);
});

test("netteTicks liefert runde Schritte innerhalb der Grenzen", () => {
  assert.deepEqual(netteTicks(0, 100, 4), [0, 25, 50, 75, 100]);
  assert.deepEqual(netteTicks(-25, 75, 4), [-25, 0, 25, 50, 75]);
  assert.deepEqual(netteTicks(71.5, 76, 4), [72, 74, 76]);
  assert.deepEqual(netteTicks(0, 8, 4), [0, 2, 4, 6, 8]);
  assert.deepEqual(netteTicks(3, 3), [3]);
  assert.deepEqual(netteTicks(Number.NaN, 1), []);
});

test("spanne laesst Luft und respektiert eine Mindestspanne", () => {
  assert.deepEqual(spanne([10, 20]), [9.2, 20.8]);
  assert.deepEqual(spanne([null, 5, undefined]), [4.5, 5.5]);
  assert.deepEqual(spanne([], 0.1, [0, 1]), [0, 1]);
  const [min, max] = spanne([50, 60], 0, [0, 100]);
  assert.equal(min, 0);
  assert.equal(max, 100);
});

test("pfad unterbricht bei null, glatterPfad ebenfalls und macht aus einem Einzelpunkt keine Linie", () => {
  const p = pfad([{ x: 0, y: 0 }, { x: 10, y: 5 }, null, { x: 20, y: 5 }, { x: 30, y: 0 }]);
  assert.equal(p, "M0 0 L10 5 M20 5 L30 0");
  const g = glatterPfad([{ x: 0, y: 0 }, { x: 10, y: 10 }, null, { x: 20, y: 0 }]);
  assert.match(g, /^M0 0 C/);
  assert.match(g, /M20 0$/);
  assert.equal(glatterPfad([]), "");
});

test("glaetten mittelt ueber das Fenster und ueberspringt Luecken; trend ist ein EWMA", () => {
  assert.deepEqual(glaetten([1, null, 3], 3), [1, 2, 3]);
  assert.deepEqual(glaetten([null, null], 3), [null, null]);
  const t = trend([10, null, 20, 30], 0.5);
  assert.deepEqual(t, [10, null, 15, 22.5]);
});

test("achsenTage: alle bei wenigen Tagen, sonst gleichmaessig mit erstem und letztem", () => {
  const tage = Array.from({ length: 30 }, (_, i) => `2026-08-${String(i + 1).padStart(2, "0")}`);
  const kurz = achsenTage(tage.slice(0, 5), 7);
  assert.equal(kurz.length, 5);
  const lang = achsenTage(tage, 7);
  assert.ok(lang.length <= 8);
  assert.equal(lang[0].index, 0);
  assert.equal(lang[lang.length - 1].index, 29);
  assert.equal(datumKurz("2026-09-03"), "3. Sep");
});

test("Monotonie und Strain nach Foster: gleichmaessige Wochen hoch, Ruhetage senken sie, ohne Streuung kein Wert", () => {
  const tag = (i) => `2026-08-${String(25 + i).padStart(2, "0")}`;
  const gleich = new Map([0, 1, 2, 3, 4, 5, 6].map((i) => [tag(i), 50]));
  assert.deepEqual(computeMonotonyStrain(gleich, "2026-08-31"), { monotony: null, strain: null, weekLoad: 350 });

  const mitRuhe = new Map([
    [tag(0), 80],
    [tag(1), 0],
    [tag(2), 60],
    [tag(3), 0],
    [tag(4), 90],
    [tag(5), 0],
    [tag(6), 70],
  ]);
  const r = computeMonotonyStrain(mitRuhe, "2026-08-31");
  assert.equal(r.weekLoad, 300);
  assert.ok(r.monotony != null && r.monotony > 0.9 && r.monotony < 1.2, `Monotonie ${r.monotony}`);
  assert.equal(r.strain, Math.round(300 * r.monotony));

  const fastGleich = new Map([0, 1, 2, 3, 4, 5, 6].map((i) => [tag(i), 50 + (i % 2)]));
  assert.ok(computeMonotonyStrain(fastGleich, "2026-08-31").monotony > 50, "kaum Streuung = sehr hohe Monotonie");
  assert.deepEqual(computeMonotonyStrain(new Map(), "2026-08-31"), { monotony: null, strain: null, weekLoad: 0 });
});
