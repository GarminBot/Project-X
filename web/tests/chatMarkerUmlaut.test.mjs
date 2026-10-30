// Punkt 7 der Datenmodell-Session (07.09.2026): der Coach schreibt den Marker
// gelegentlich mit Umlaut — "[[vorschläge: …]]" statt "[[vorschlaege: …]]".
// Das Muster kannte nur die transliterierte Form: die Chips fehlten, und die
// Klammern verschwanden erst durch das Auffangnetz. Tolerant lesen statt den
// Prompt zu verschaerfen — ein Modell, das deutsch schreibt, wird den Umlaut
// immer wieder setzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leseMarker, strippeMarker } from "../lib/chatMarker.ts";

const FRAGE = "Was ist dein Ziel für die Saison?";
const CHIPS = ["Sub-3 beim Marathon", "Erster Halbmarathon"];

test("[[vorschläge: …]] mit Umlaut ergibt dieselben Chips wie [[vorschlaege: …]]", () => {
  const mit = leseMarker(`${FRAGE}\n\n[[vorschläge: Sub-3 beim Marathon | Erster Halbmarathon]]`);
  const ohne = leseMarker(`${FRAGE}\n\n[[vorschlaege: Sub-3 beim Marathon | Erster Halbmarathon]]`);
  assert.deepEqual(mit.chips.map((c) => c.text), CHIPS);
  assert.deepEqual(mit, ohne, "beide Schreibweisen fuehren zum identischen Ergebnis");
  assert.equal(mit.text, FRAGE, "der Marker ist restlos aus dem Text");
  assert.ok(mit.chips.every((c) => c.senden === false), "Vorschlaege fuellen vor, sie senden nicht");
});

test("Grossschreibung und die zerlegte Umlautform (a + Trema) werden ebenfalls erkannt", () => {
  const gross = leseMarker(`${FRAGE}\n\n[[Vorschläge: Sub-3 beim Marathon | Erster Halbmarathon]]`);
  assert.deepEqual(gross.chips.map((c) => c.text), CHIPS);
  // a + kombinierendes Trema (U+0308), NICHT das vorkomponierte ä.
  const nfd = leseMarker(`${FRAGE}\n\n[[vorschla\u0308ge: Sub-3 beim Marathon | Erster Halbmarathon]]`);
  assert.deepEqual(nfd.chips.map((c) => c.text), CHIPS);
});

test("im Messenger werden die Vorschlaege ausgeschrieben statt zu verschwinden", () => {
  const text = strippeMarker(`${FRAGE}\n\n[[vorschläge: Sub-3 beim Marathon | Erster Halbmarathon]]`);
  assert.match(text, /Sub-3 beim Marathon · Erster Halbmarathon/);
  assert.doesNotMatch(text, /\[\[|\]\]/, "keine Klammern nach aussen");
});

test("Regression: [[antworten: …]] bleibt ein Sofort-Chip, [[verbinden]] bleibt erkannt", () => {
  const r = leseMarker("Welche Sportart?\n\n[[antworten: Laufsport | Rad]]\n[[verbinden]]");
  assert.deepEqual(r.chips.map((c) => [c.text, c.senden]), [["Laufsport", true], ["Rad", true]]);
  assert.equal(r.verbinden, true);
  assert.equal(r.text, "Welche Sportart?");
});

test("die zwei Verschreiber aus den echten Chats (Christof, Oktober 2026) ergeben dieselben Chips", () => {
  // "vorschlaegen" am 13.10., "vorschlage" ohne e — beide liessen die Knoepfe fehlen.
  for (const name of ["vorschlaegen", "vorschlage", "vorschlägen"]) {
    const r = leseMarker(`${FRAGE}\n\n[[${name}: Sub-3 beim Marathon | Erster Halbmarathon]]`);
    assert.deepEqual(r.chips.map((c) => c.text), CHIPS, name);
    assert.equal(r.text, FRAGE, `${name}: der Marker ist restlos aus dem Text`);
  }
});
