// Rechenhelfer der handgezeichneten Diagramme (lib/svgChart.ts) und die
// Monotonie/Strain-Rechnung (lib/trainingLoad.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { achsenTage, formatWert, glaetten, glatterPfad, massstab, netteTicks, netteZeitTicks, pfad, spanne, trend, datumKurz } from "../lib/svgChart.ts";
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

// --- Werte im Bild: auseinanderschieben und stapeln ----------------------
import { entzerre, stapleWerte } from "../lib/svgChart.ts";
import { treiberText } from "../lib/trainingLoad.ts";

test("entzerre laesst getrennte Werte stehen und schiebt nahe auseinander, Reihenfolge bleibt", () => {
  assert.deepEqual(entzerre([10, 50, 90], 12, 0, 100), [10, 50, 90]);
  // drei fast gleiche Werte: gleichmaessig auf Abstand, um den Mittelwert herum
  const e = entzerre([50, 51, 52], 12, 0, 100);
  assert.equal(e[1] - e[0], 12);
  assert.equal(e[2] - e[1], 12);
  // Rand: nichts darf unter min oder ueber max rutschen
  const oben = entzerre([2, 3], 12, 0, 100);
  assert.ok(oben[0] >= 0 && oben[1] - oben[0] === 12);
  const unten = entzerre([98, 99], 12, 0, 100);
  assert.ok(unten[1] <= 100 && unten[1] - unten[0] === 12);
  // null bleibt null und stoert die anderen nicht
  assert.deepEqual(entzerre([null, 40, null], 12, 0, 100), [null, 40, null]);
  // Reihenfolge: wer unten war, bleibt unten
  const r = entzerre([60, 59], 12, 0, 100);
  assert.ok(r[0] > r[1]);
});

test("stapleWerte liefert die Basis jeder Schicht und die Tagessummen", () => {
  const { basis, summen } = stapleWerte([
    [1, 2, null],
    [3, null, null],
    [null, 4, null],
  ]);
  assert.deepEqual(basis, [
    [0, 0, 0],
    [1, 2, 0],
    [4, 2, 0],
  ]);
  assert.deepEqual(summen, [4, 6, null]);
  assert.deepEqual(stapleWerte([]), { basis: [], summen: [] });
});

test("treiberText uebersetzt die englischen Schluessel der Risiko-Treiber", () => {
  assert.equal(treiberText("Acwr Very High"), "Load Ratio sehr hoch");
  assert.equal(treiberText("Acwr Very Low"), "Load Ratio sehr tief");
  assert.equal(treiberText("Acwr Normal"), "Load Ratio normal");
  assert.equal(treiberText("Ramp Rate High"), "Rampe hoch");
  assert.equal(treiberText("Ramp Rate Normal"), "Rampe normal");
  assert.equal(treiberText("Sonstiges"), "Sonstiges");
});

test("formatWert 'dauer' schreibt Sekunden als m:ss bzw. h:mm:ss, netteZeitTicks nimmt Zeit-Schritte", () => {
  assert.equal(formatWert(1334, "dauer"), "22:14");
  assert.equal(formatWert(14145, "dauer"), "3:55:45");
  assert.equal(formatWert(59.6, "dauer"), "1:00");
  assert.equal(formatWert(0, "dauer"), "0:00");
  assert.equal(formatWert(null, "dauer"), "—");
  // Eine Marathon-Spanne von 212 s: netteTicks gaebe 50er-Schritte
  // (3:55:50, 3:56:40), die Zeit-Schritte nehmen ganze Minuten.
  assert.deepEqual(netteZeitTicks(14140, 14360, 4), [14160, 14220, 14280, 14340]);
  // Eine 5-km-Spanne von 9 s: 5-Sekunden-Schritte, hoechstens `anzahl` Striche.
  assert.deepEqual(netteZeitTicks(1331, 1340, 4), [1335, 1340]);
  assert.deepEqual(netteZeitTicks(3, 3), [3]);
  assert.deepEqual(netteZeitTicks(Number.NaN, 1), []);
  // Oberhalb der Liste: Vielfache von sechs Stunden — als exakte Erwartung.
  // Ein .every() mit einer Obergrenze allein war hohl: auf einer LEEREN Liste
  // ist beides wahr, und genau die kam heraus, als der Rueckfall oberhalb der
  // Schrittliste kaputt war (Schleife mit NaN als Start laeuft nie). Der
  // Waechter blieb dabei gruen.
  assert.deepEqual(netteZeitTicks(0, 40 * 3600, 4), [0, 43200, 86400, 129600]);
});

test("eine Spanne aus reinem Rundungsrest ist ein konstanter Wert, keine Achse", () => {
  // Der gemeldete Absturz (20.09.2026): min 28.6, max 28.600000000000005 —
  // 3.55e-15 Spanne aus lauter 0.1er-Summen. Der Schritt wurde kleiner als
  // die Gleitkomma-Aufloesung an dieser Stelle, `v += schritt` aenderte v
  // nicht mehr, und das Array wuchs bis "Invalid array length". Die ganze
  // Analyse-Seite fiel damit aus.
  const t = netteTicks(28.6, 28.600000000000005, 4);
  assert.deepEqual(t, [28.6], "ein Strich, wie bei zwei gleichen Werten");
});

test("eine echte, kleine Spanne bekommt weiterhin Striche", () => {
  // Die Gegenrichtung: 28.6 bis 28.9 ist ein echter Unterschied und darf
  // nicht als konstant durchgehen.
  const t = netteTicks(28.6, 28.9, 4);
  assert.ok(t.length >= 2, `mindestens zwei Striche, bekam ${JSON.stringify(t)}`);
  assert.ok(t.every((v) => v >= 28.6 && v <= 28.9), "und alle in der Spanne");
});

test("keine Achse sprengt ihre Strichzahl, egal was hineingeht", () => {
  // Das Netz unter der Regel: auch fuer Kombinationen, an die niemand denkt,
  // bleibt die Zahl der Striche endlich.
  for (const [a, b] of [
    [0, 1e-13],
    [1e12, 1e12 + 1e-4],
    [-0.0000001, 0.0000001],
    [1e-320, 2e-320],
    [Number.MIN_VALUE, Number.MIN_VALUE * 3],
  ]) {
    const t = netteTicks(a, b, 4);
    assert.ok(t.length <= 64, `netteTicks(${a}, ${b}) lieferte ${t.length} Striche`);
  }
});
