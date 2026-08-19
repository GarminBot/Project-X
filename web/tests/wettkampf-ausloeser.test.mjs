// Wann entwertet eine Wettkampf-Aenderung den Trainingsblock?
//
// Zwei unabhaengige Bruchstellen hatten den Ausloeser in planRefreshNeed zu
// totem Code gemacht: getRaces reichte createdAt/updatedAt gar nicht durch,
// und kein Schreibweg schrieb updatedAt fort.
//
// Diese Datei prueft die zweite Haelfte — und vor allem die Gegenrichtung: was
// KEINE Neuplanung ausloesen darf. Ein Neuaufbau kostet gemessen 0.12 $, und
// der Kalender-Abruf laeuft mehrmals taeglich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANRELEVANTE_RENNFELDER, rennAenderungBetrifftPlan } from "../lib/framework.ts";

test("plan-relevante Aenderungen loesen aus", async (t) => {
  await t.test("ein verschobener Wettkampf — der gemeldete Fall", () => {
    assert.equal(rennAenderungBetrifftPlan({ date: "2026-09-12" }), true);
  });

  await t.test("Prioritaet: erst A und B werden ueberhaupt getapert", () => {
    assert.equal(rennAenderungBetrifftPlan({ priority: "A" }), true);
  });

  await t.test("Enddatum eines Trainingslagers (18.1 braucht den Zeitraum)", () => {
    assert.equal(rennAenderungBetrifftPlan({ endDate: "2026-09-20" }), true);
  });

  await t.test("aus einem Wettkampf wird ein Trainingslager", () => {
    assert.equal(rennAenderungBetrifftPlan({ kind: "trainingslager" }), true);
  });

  await t.test("gemischt: ein relevantes Feld reicht", () => {
    assert.equal(rennAenderungBetrifftPlan({ name: "Neuer Name", date: "2026-09-12" }), true);
  });
});

test("alles andere loest NICHT aus (der teure Teil)", async (t) => {
  await t.test("eine korrigierte Schreibweise im Namen", () => {
    // Genau das zieht der Kalender-Abruf mehrmals taeglich nach.
    assert.equal(rennAenderungBetrifftPlan({ name: "FC Taegerig" }), false);
  });

  await t.test("Notiz, Sportart, Vorbereitungstyp, Streckenprofil", () => {
    assert.equal(rennAenderungBetrifftPlan({ note: "Zielzeit 3:10" }), false);
    assert.equal(rennAenderungBetrifftPlan({ sport: "laufsport" }), false);
    assert.equal(rennAenderungBetrifftPlan({ vorbereitung: "hitze" }), false);
    assert.equal(rennAenderungBetrifftPlan({ course: { punkte: [] } }), false);
  });

  await t.test("ein leerer Patch", () => {
    assert.equal(rennAenderungBetrifftPlan({}), false);
  });

  await t.test("ein Feld, das nur mit undefined dabeisteht", () => {
    // Drizzle laesst undefined-Felder beim Schreiben weg — es aendert sich
    // also nichts, und ein bedingter Spread erzeugt genau solche Patches.
    assert.equal(rennAenderungBetrifftPlan({ date: undefined }), false);
    assert.equal(rennAenderungBetrifftPlan({ date: undefined, name: "x" }), false);
  });

  await t.test("null zaehlt dagegen als Aenderung", () => {
    // endDate: null heisst "das Trainingslager ist keins mehr" — das ist eine
    // Aussage, kein fehlender Wert.
    assert.equal(rennAenderungBetrifftPlan({ endDate: null }), true);
  });
});

test("die Feldliste ist die, die der Taper braucht", () => {
  // Faellt hier ein Feld dazu oder weg, soll das auffallen: computeTaper
  // haengt an date und priority, 18.1 zusaetzlich an endDate und kind.
  assert.deepEqual([...PLANRELEVANTE_RENNFELDER], ["date", "endDate", "priority", "kind"]);
});
