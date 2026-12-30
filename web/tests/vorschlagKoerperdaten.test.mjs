// Ein Vorschlag des Coachs nennt nie Jahrgang, Groesse oder Gewicht: das weiss nur der Athlet, und im
// Messenger schickt ein Tipp den Knopf sofort ab (lib/chatMarker.ts). Alle Zahlen hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leseMarker, strippeMarker } from "../lib/chatMarker.ts";
import { baueTastatur } from "../lib/telegramTasten.ts";
import { whatsappFassung } from "../lib/whatsappFassung.ts";

const texte = (s) => leseMarker(s).chips.map((c) => c.text);

test("erfundene Koerperdaten werden kein Knopf, weder im Web noch im Messenger", () => {
  const antwort = "Mir fehlen Jahrgang, Grösse und Gewicht.\n\nFür den Bedarf: [[vorschlaege: Jahrgang 1990, 178 cm, 75 kg]]";
  const m = leseMarker(antwort);
  assert.deepEqual(m.chips, []);
  assert.equal(m.text, "Mir fehlen Jahrgang, Grösse und Gewicht.", "der leere Anlauf geht mit");
  assert.equal(strippeMarker(antwort), m.text);
  assert.equal(baueTastatur(m, "https://app.example.invalid"), null);
  assert.doesNotMatch(JSON.stringify(whatsappFassung(antwort, "https://app.example.invalid")), /1990|178|75 kg/);
});

test("auch einzeln, mit Umlaut im Marker und in anderer Schreibweise", () => {
  for (const wert of ["75 kg", "75,5 kg", "ca. 75 kg", "~75 kg", "Ich wiege 75 kg", "Gewicht: 75 kg", "Mein Gewicht: 75 kg", "178 cm", "1.78 m", "1,78 m", "34 Jahre alt", "geboren 1990", "Geburtsjahr 1990", "jahrgang 90"]) {
    assert.deepEqual(texte(`Was fehlt?\n[[vorschläge: ${wert}]]`), [], wert);
  }
});

test("Ziele mit Zahlen bleiben, und eine Auswahl unter antworten auch", () => {
  const ziele = ["5 kg abnehmen", "Kniebeuge 100 kg", "Bankdrücken 80 kg", "Sub-3 beim Marathon", "10 km unter 45 Min", "3 Stunden am Stück"];
  assert.deepEqual(texte(`Was ist dein Ziel?\n[[vorschlaege: ${ziele.slice(0, 3).join(" | ")}]]\n[[vorschlaege: ${ziele.slice(3).join(" | ")}]]`), ziele);
  assert.deepEqual(texte("Was wiegst du etwa?\n[[antworten: 70–72 kg | 72–74 kg | anderes]]"), ["70–72 kg", "72–74 kg", "anderes"]);
  assert.deepEqual(texte("[[vorschlaege: 75 kg | 5 kg abnehmen]]"), ["5 kg abnehmen"], "nur der erfundene Wert fällt weg");
});

test("der Anlauf faellt nur weg, wenn nichts von ihm uebrig bleibt und er keine Frage traegt", () => {
  assert.equal(leseMarker("Gut.\n\nFür dein Ziel: [[vorschlaege: Sub-3 beim Marathon]]").text, "Gut.\n\nFür dein Ziel:", "mit Knopf bleibt er");
  assert.equal(leseMarker("Wie schwer bist du: [[vorschlaege: 75 kg]]").text, "Wie schwer bist du:", "eine Frage geht nie verloren");
  assert.equal(leseMarker("Für den Bedarf brauche ich noch dein Gewicht: [[vorschlaege: 75 kg]]").text, "Für den Bedarf brauche ich noch dein Gewicht:");
  assert.equal(leseMarker("Für dein Ziel: [[vorschlaege: ]]").text, "Für dein Ziel:", "ohne Vorschlag war er nie gemeint");
  assert.equal(leseMarker("Gut.\nZum Beispiel:\n\n[[vorschlaege: 75 kg]]").text, "Gut.");
});
