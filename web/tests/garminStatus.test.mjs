// Garmins Trainingsstatus als Wort — die EINE Uebersetzung fuer Dashboard,
// /analytics und /admin (lib/garminStatus.ts). Die Woerter sind die aus
// Garmins eigener App: der Athlet liest auf der Uhr "Formerhalt".
import test from "node:test";
import assert from "node:assert/strict";
import { statusText } from "../lib/garminStatus.ts";

test("jeder Garmin-Schluessel wird zum Wort der Garmin-App, mit Faerbung", () => {
  assert.deepEqual(statusText("MAINTAINING_6"), { text: "Formerhalt", ton: "neutral" });
  assert.deepEqual(statusText("PRODUCTIVE_1"), { text: "produktiv", ton: "gut" });
  assert.deepEqual(statusText("PEAKING"), { text: "Formhoch", ton: "gut" });
  assert.deepEqual(statusText("RECOVERY"), { text: "Erholung", ton: "warn" });
  assert.deepEqual(statusText("OVERREACHING_2"), { text: "Überlastung", ton: "schlecht" });
  assert.deepEqual(statusText("DETRAINING"), { text: "Formverlust", ton: "schlecht" });
  assert.deepEqual(statusText("UNPRODUCTIVE"), { text: "unproduktiv", ton: "schlecht" });
  assert.deepEqual(statusText("NO_STATUS"), { text: "kein Urteil", ton: "neutral" });
});

test("Gross-/Kleinschreibung des Schluessels ist egal", () => {
  assert.equal(statusText("maintaining").text, "Formerhalt");
});

test("ein unbekannter Schluessel bleibt lesbar statt zu verschwinden", () => {
  assert.deepEqual(statusText("STRAINED_NEW"), { text: "strained new", ton: "neutral" });
});
