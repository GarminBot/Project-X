// Der Satz, den der Athlet auf /plan unter einer Einheit liest.
//
// Anlass ist ein Fall aus dem Browser: „Intervals.icu: Intervals.icu hat den
// API-Schlüssel abgelehnt." Die Adapter formulieren ihre Fehler bereits fuer
// den Athleten und nennen den Anbieter dabei beim Namen — ein blindes Praefix
// verdoppelt ihn. Die Regel liegt deshalb in der Aufloesung, nicht in der
// Komponente, und wird hier geprueft statt im Browser nachgesehen.
//
// Reine Funktion, kein Netz, keine Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";

const { zielSatz } = await import("../lib/uhr/zielZustand.ts");

test("der gemeldete Fall: der Anbietername steht genau einmal da", () => {
  const satz = zielSatz("Intervals.icu", "fehler", "Intervals.icu hat den API-Schlüssel abgelehnt");
  assert.equal(satz, "Intervals.icu hat den API-Schlüssel abgelehnt");
  assert.equal(satz.split("Intervals.icu").length - 1, 1);
});

test("ein Fehler ohne Anbietername bekommt ihn vorangestellt", () => {
  assert.equal(zielSatz("Wahoo", "fehler", "Zeitüberschreitung"), "Wahoo: Zeitüberschreitung");
});

test("Gross- und Kleinschreibung entscheidet nicht", () => {
  assert.equal(zielSatz("Wahoo", "fehler", "wahoo bremst gerade."), "wahoo bremst gerade.");
});

test("der Name muss am ANFANG stehen — mitten im Satz zaehlt nicht", () => {
  // „… bei Wahoo …" erklaert nicht, WORAN es lag; das Praefix bleibt noetig.
  assert.equal(
    zielSatz("Wahoo", "fehler", "Der Plan liegt schon bei Wahoo"),
    "Wahoo: Der Plan liegt schon bei Wahoo",
  );
});

test("ein leerer Fehlertext wird nicht zu einer leeren Zeile", () => {
  assert.equal(zielSatz("Wahoo", "fehler", null), "Wahoo: fehlgeschlagen");
  assert.equal(zielSatz("Wahoo", "fehler", "   "), "Wahoo: fehlgeschlagen");
});

test("die zwei anderen Zustaende bleiben, wie sie waren", () => {
  assert.equal(zielSatz("Intervals.icu", "gesetzt", null), "Auch bei Intervals.icu");
  assert.equal(zielSatz("Intervals.icu", "offen", null), "Intervals.icu: steht noch aus");
  // Ein Fehlertext an einer erledigten Zeile darf den Satz nicht kippen: die
  // Spalte behaelt den letzten Fehler, auch wenn der naechste Lauf geklappt hat.
  assert.equal(zielSatz("Wahoo", "gesetzt", "Wahoo bremst gerade."), "Auch bei Wahoo");
});
