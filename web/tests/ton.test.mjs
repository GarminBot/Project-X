// Kein Satz, der ihm misstraut oder ihm seine Wahrnehmung abspricht (R-152, lib/engines/ton.ts).
// Rein, ohne Datenbank. Ueber Chat und Rueckmeldung: tests/gespraechsStand.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { misstraut, pruefeTon } from "../lib/engines/ton.ts";
import { aussagenHinweis, ohneAussagen } from "../lib/engines/aussagen.ts";

const saetze = (t) => (pruefeTon(t) ?? []).map((f) => f.satz);

test("Er spricht ihm nie ab, wie es sich angefuehlt hat", () => {
  for (const t of [
    "RPE 2 zu diesem Puls nehme ich dir nicht ab.",
    "Das kaufe ich dir nicht ab.",
    "Dir glaube ich das nicht.",
    "Du bildest dir das ein.",
    "Dein Gefühl täuscht.",
    "Deine Einschätzung stimmt nicht.",
    "Da täuschst du dich.",
    "RPE 3 kann nicht stimmen.",
    "Das war nie ein RPE 4.",
    "Du machst dir da etwas vor.",
  ]) assert.equal(misstraut(t), true, t);
});

test("Kein Misstrauen: Zustimmung, Frage, ein ungenaues Geraet, eine Grenze der App", () => {
  for (const t of [
    "Das glaube ich dir sofort.",
    "Du bildest dir das nicht ein, der Puls war wirklich höher.",
    "RPE 3 kann nicht stimmen, oder war der Gurt locker?",
    "Der Schnittpuls täuscht wegen der Pausen.",
    "Den Kopf kann ich dir nicht abnehmen, die Planung schon.",
    "Der Pulsgurt misst heute nicht richtig.",
    "RPE 6 passt gut zu dieser Einheit.",
    "Das ist keine Ausrede, sondern ein guter Grund.",
  ]) assert.equal(misstraut(t), false, t);
  assert.equal(pruefeTon("Starker Lauf. Morgen ist Ruhetag."), null);
});

test("Ein Widerspruch zwischen Gefuehl und Messwert steht nur mit der Frage dazu", () => {
  const wider = "RPE 2 passt nicht zu 18 Minuten bei hohem Puls.";
  assert.deepEqual(saetze(`${wider} Morgen bleibt es locker.`), [wider]);
  assert.deepEqual(saetze(`${wider} Wie war es für dich?`), []);
  assert.deepEqual(saetze(`${wider} Vielleicht war der Gurt locker. Wie war es für dich?`), [], "die Frage darf einen Satz spaeter kommen");
  assert.deepEqual(saetze("RPE 2 passt nicht zu diesem Puls, war der Gurt locker?"), [], "der Satz ist selbst die Frage");
});

test("Der zweite Anlauf fragt statt zu urteilen, und bleibt es dabei, faellt der Satz", () => {
  const text = "RPE 2 zu diesem Puls nehme ich dir nicht ab. Morgen läufst du 45 Minuten locker.";
  const falsch = pruefeTon(text);
  const hinweis = aussagenHinweis(falsch);
  assert.match(hinweis, /weiss nur er: urteile nicht darüber/);
  assert.match(hinweis, /Schreib die Antwort danach neu\.$/, "das Thema darf bleiben, nur nicht so");
  assert.equal(ohneAussagen(text, falsch), "Morgen läufst du 45 Minuten locker.");
  assert.match(ohneAussagen("RPE 2 zu diesem Puls nehme ich dir nicht ab.", falsch), /\?$/, "war es der einzige Satz, steht da eine Frage");
});
