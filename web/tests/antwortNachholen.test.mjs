// Die gespeicherte Antwort nach einem Abriss im Web-Chat (lib/antwortNachholen.ts).
// Anlass: Alain, 18.10.2026 — "Load failed" im Browser, die Antwort stand aber
// auf dem Server; er schickte dieselbe Nachricht dreimal.
import { test } from "node:test";
import assert from "node:assert/strict";

const { antwortNachNachricht, NACHHOLEN_FENSTER_MS } = await import("../lib/antwortNachholen.ts");

const JETZT = new Date("2026-10-18T08:05:00Z");
const vor = (min) => new Date(JETZT.getTime() - min * 60_000);
const z = (role, content, minVorher) => ({ role, content, createdAt: vor(minVorher) });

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
    JETZT,
  );
  assert.deepEqual(r, { angekommen: true, antwort: "Alles klar — und gut, dass du es sagst." });
});

test("angekommen, aber der Zug laeuft noch: keine Antwort, aber angekommen", () => {
  const r = antwortNachNachricht([z("assistant", "Guten Morgen", 30), z("user", FRAGE, 1)], FRAGE, JETZT);
  assert.deepEqual(r, { angekommen: true, antwort: null });
});

test("nie angekommen: nichts gefunden — dann geht die Nachricht zurueck ins Feld", () => {
  const r = antwortNachNachricht([z("user", "etwas anderes", 2), z("assistant", "Antwort darauf", 1)], FRAGE, JETZT);
  assert.deepEqual(r, { angekommen: false, antwort: null });
});

test("eine alte gleiche Nachricht ausserhalb des Fensters zaehlt nicht", () => {
  const alt = NACHHOLEN_FENSTER_MS / 60_000 + 5;
  const r = antwortNachNachricht([z("user", FRAGE, alt), z("assistant", "Alte Antwort", alt - 1)], FRAGE, JETZT);
  assert.equal(r.angekommen, false);
});

test("die JUENGSTE gleiche Nachricht zaehlt, nicht eine fruehere (dreimal geschickt)", () => {
  const r = antwortNachNachricht(
    [z("user", FRAGE, 12), z("assistant", "Antwort eins", 11), z("user", FRAGE, 2)],
    FRAGE,
    JETZT,
  );
  assert.deepEqual(r, { angekommen: true, antwort: null }, "die Antwort auf die fruehere ist nicht die auf diese");
});

test("mit Anhang: der Server haengt den Hinweis an — Anfang reicht; ohne Text zaehlt der Anhang", () => {
  const verlauf = [z("user", "Was meinst du dazu?\n\n📎 plan.jpg", 2), z("assistant", "Sieht gut aus.", 1)];
  assert.deepEqual(antwortNachNachricht(verlauf, "Was meinst du dazu?", JETZT), { angekommen: true, antwort: "Sieht gut aus." });
  assert.deepEqual(antwortNachNachricht([z("user", "\n\n📎 plan.jpg", 2)], "", JETZT), { angekommen: true, antwort: null });
});
