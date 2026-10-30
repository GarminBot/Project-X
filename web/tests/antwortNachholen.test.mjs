// Die gespeicherte Antwort nach einem Abriss im Web-Chat (lib/antwortNachholen.ts).
// Anlass: Alain, 18.10.2026 — "Load failed" im Browser, die Antwort stand aber
// auf dem Server; er schickte dieselbe Nachricht dreimal.
import { test } from "node:test";
import assert from "node:assert/strict";

const { antwortNachNachricht, NACHHOLEN_FENSTER_MS } = await import("../lib/antwortNachholen.ts");

const JETZT = new Date("2026-10-18T08:05:00Z");
const vor = (min) => new Date(JETZT.getTime() - min * 60_000);
const z = (role, content, minVorher) => ({ role, content, createdAt: vor(minVorher) });
/** Der Browser hat vor `min` Minuten gesendet. */
const gesendetVor = (min) => ({ jetzt: JETZT, seitMs: min * 60_000 });

const FRAGE = "Ich bin frisch papa. Da sind die nächte sehr unterschiedlich.";

test("findet die Nachricht und die erste Coach-Antwort danach", () => {
  const r = antwortNachNachricht(
    [
      z("assistant", "Guten Morgen Alain …", 120),
      z("user", FRAGE, 3),
      z("assistant", "Alles klar — und gut, dass du es sagst.", 2),
      z("assistant", "Stark, das war die Einheit.", 1),
    ],
    FRAGE,
    gesendetVor(3),
  );
  assert.deepEqual(r, { angekommen: true, antwort: "Alles klar — und gut, dass du es sagst." });
});

test("angekommen, aber der Zug laeuft noch: keine Antwort, aber angekommen", () => {
  const r = antwortNachNachricht([z("assistant", "Guten Morgen", 30), z("user", FRAGE, 1)], FRAGE, gesendetVor(1));
  assert.deepEqual(r, { angekommen: true, antwort: null });
});

test("nie angekommen: nichts gefunden — dann geht die Nachricht zurueck ins Feld", () => {
  const r = antwortNachNachricht([z("user", "etwas anderes", 2), z("assistant", "Antwort darauf", 1)], FRAGE, gesendetVor(2));
  assert.deepEqual(r, { angekommen: false, antwort: null });
});

test("Chip 'Ja' neun Minuten nach 'Ja, aber nur 45 Min': die alte Antwort wird NICHT geholt (Pruefung 30.10.)", () => {
  const verlauf = [z("user", "Ja, aber nur 45 Min", 9), z("assistant", "Gut, 45 Min eingetragen.", 9)];
  // Das neue "Ja" ist noch nicht gespeichert.
  assert.deepEqual(antwortNachNachricht(verlauf, "Ja", gesendetVor(0.1)), { angekommen: false, antwort: null });
  // Auch ein frueheres GLEICHES "Ja" ausserhalb des Fensters seit dem Senden zaehlt nicht.
  assert.deepEqual(antwortNachNachricht([z("user", "Ja", 9), z("assistant", "Alte Antwort", 9)], "Ja", gesendetVor(0.1)), { angekommen: false, antwort: null });
});

test("ohne Fenster vom Browser (alter Stand): 15 Minuten; aelter zaehlt nicht", () => {
  const alt = NACHHOLEN_FENSTER_MS / 60_000 + 5;
  assert.equal(antwortNachNachricht([z("user", FRAGE, alt), z("assistant", "Alte Antwort", alt - 1)], FRAGE, { jetzt: JETZT }).angekommen, false);
  assert.equal(antwortNachNachricht([z("user", FRAGE, 3)], FRAGE, { jetzt: JETZT }).angekommen, true);
});

test("die JUENGSTE gleiche Nachricht im Fenster zaehlt (dreimal geschickt)", () => {
  const r = antwortNachNachricht([z("user", FRAGE, 4), z("assistant", "Antwort eins", 3.5), z("user", FRAGE, 2)], FRAGE, gesendetVor(4));
  assert.deepEqual(r, { angekommen: true, antwort: null }, "die Antwort auf die fruehere ist nicht die auf diese");
});

test("mit Anhang: der Server haengt den Hinweis an; ohne Text zaehlt nur eine reine Anhang-Nachricht", () => {
  const verlauf = [z("user", "Was meinst du dazu?\n\n📎 plan.jpg", 2), z("assistant", "Sieht gut aus.", 1)];
  assert.deepEqual(antwortNachNachricht(verlauf, "Was meinst du dazu?", gesendetVor(2)), { angekommen: true, antwort: "Sieht gut aus." });
  assert.deepEqual(antwortNachNachricht([z("user", "\n\n📎 plan.jpg", 2)], "", gesendetVor(2)), { angekommen: true, antwort: null });
  // Ein Foto MIT Text ist nicht das Foto ohne Text.
  assert.equal(antwortNachNachricht(verlauf, "", gesendetVor(2)).angekommen, false);
});

test("ein laengerer Text mit gleichem Anfang ist eine andere Nachricht", () => {
  const r = antwortNachNachricht([z("user", `${FRAGE} Und noch etwas.`, 1), z("assistant", "Antwort", 0.5)], FRAGE, gesendetVor(1));
  assert.equal(r.angekommen, false);
});
