// efTrend muss sagen, ueber welchen ZEITRAUM er laeuft.
//
// Er lieferte `anzahl` — die Zahl der brauchbaren Einheiten. Das ist etwas
// anderes: sechs Einheiten koennen zehn Tage oder ein halbes Jahr abdecken, je
// nachdem wie viele davon Puls oder Watt mitgebracht haben. Abschnitt 6.1
// Zeile 2 nennt aber ausdruecklich einen Zeitraum ("Leistung sinkt trotz
// konsistentem Training | > 3-4 Wochen"), keine Anzahl.
//
// Der Zeitraum wird in efTrend selbst gebildet und nicht beim Aufrufer: die
// Reihe wird dort schon sortiert und zweifach gefiltert (nur lockere Einheiten,
// nur die haeufigere EF-Basis). Draussen nachgebaut koennte er von `anzahl`
// abweichen, ohne dass es auffaellt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { efTrend } from "../lib/execution.ts";

/** Eine brauchbare Einheit: lockere Einheit mit EF und Basis. */
const e = (date, ef, basis = "tempo") => ({
  date,
  efficiencyFactor: ef,
  efBasis: basis,
  lockereEinheit: true,
});

test("efTrend-Zeitraum", async (t) => {
  await t.test("nennt den ersten und letzten Tag der tatsaechlichen Reihe", () => {
    const r = efTrend([
      e("2026-07-01", 0.007),
      e("2026-07-10", 0.007),
      e("2026-07-20", 0.007),
      e("2026-08-01", 0.006),
      e("2026-08-10", 0.006),
      e("2026-08-19", 0.006),
    ]);
    assert.ok(r, "kein Trend geliefert");
    assert.equal(r.vonDatum, "2026-07-01");
    assert.equal(r.bisDatum, "2026-08-19");
    assert.equal(r.anzahl, 6);
  });

  await t.test("die Reihenfolge der Eingabe spielt keine Rolle", () => {
    // efTrend sortiert selbst. Ein Aufrufer, der die Daten neueste-zuerst
    // liefert (wie getActivities), bekaeme sonst die Spanne verkehrt herum.
    const tage = ["2026-08-19", "2026-08-10", "2026-08-01", "2026-07-20", "2026-07-10", "2026-07-01"];
    const r = efTrend(tage.map((d) => e(d, 0.007)));
    assert.equal(r.vonDatum, "2026-07-01");
    assert.equal(r.bisDatum, "2026-08-19");
  });

  await t.test("die Spanne bezieht sich auf die GEFILTERTE Reihe, nicht auf die Eingabe", () => {
    // Das ist der Grund, warum es nicht beim Aufrufer nachgebaut werden darf:
    // die Watt-Einheiten fallen raus, weil Tempo haeufiger ist — und mit ihnen
    // die aeussersten Daten.
    const r = efTrend([
      e("2026-01-01", 2.1, "watt"),
      e("2026-07-01", 0.007),
      e("2026-07-10", 0.007),
      e("2026-07-20", 0.007),
      e("2026-08-01", 0.006),
      e("2026-08-10", 0.006),
      e("2026-08-19", 0.006),
      e("2026-12-31", 2.2, "watt"),
    ]);
    assert.equal(r.basis, "tempo");
    assert.equal(r.anzahl, 6);
    assert.equal(r.vonDatum, "2026-07-01", "der ausgefilterte Watt-Tag bestimmt die Spanne");
    assert.equal(r.bisDatum, "2026-08-19", "der ausgefilterte Watt-Tag bestimmt die Spanne");
  });

  await t.test("sechs Einheiten koennen zehn Tage sein — genau darum geht es", () => {
    const r = efTrend([
      e("2026-08-10", 0.007),
      e("2026-08-12", 0.007),
      e("2026-08-14", 0.007),
      e("2026-08-16", 0.006),
      e("2026-08-18", 0.006),
      e("2026-08-19", 0.006),
    ]);
    assert.equal(r.anzahl, 6, "gleich viele Einheiten wie im ersten Fall");
    assert.equal(r.vonDatum, "2026-08-10", "aber ein voellig anderer Zeitraum");
  });

  await t.test("die bisherigen Felder bleiben unveraendert (Regression)", () => {
    const r = efTrend([
      e("2026-07-01", 0.008),
      e("2026-07-10", 0.008),
      e("2026-07-20", 0.008),
      e("2026-08-01", 0.006),
      e("2026-08-10", 0.006),
      e("2026-08-19", 0.006),
    ]);
    assert.equal(r.richtung, "fallend");
    assert.equal(r.basis, "tempo");
    assert.equal(r.anzahl, 6);
    assert.equal(r.aenderungPct, -25);
  });

  await t.test("zu wenige Einheiten liefern weiterhin null (Regression)", () => {
    assert.equal(efTrend([e("2026-08-19", 0.006)]), null);
    assert.equal(efTrend([]), null);
  });
});
