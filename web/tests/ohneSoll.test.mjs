// Fuer Bodenkontakt, Schrittlaenge, vertikale Bewegung und Links-rechts gibt es kein Soll, also auch
// kein «im normalen Bereich» und keine Faustregel (lib/engines/ohneSoll.ts). Alle Zahlen erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeOhneSoll } = await import("../lib/engines/ohneSoll.ts");
const { pruefeAussagen } = await import("../lib/aussagenPruefung.ts");

test("ein Urteil nach einer Norm, die es nicht gibt, wird gefunden", () => {
  for (const text of [
    "Mit 231 ms Bodenkontakt liegst du für dein Tempo im normalen Bereich.",
    "Der Bodenkontakt war mit **262 ms** zu lang.",
    "Deine Schrittlänge von 1.09 m ist optimal.",
    "Einordnung als Faustregel: der Bodenkontakt sollte unter 250 ms liegen.",
    "Die vertikale Bewegung liegt mit 9 cm im soliden Mittelfeld.",
    "Links-rechts 49 zu 51, das ist ein guter Wert.",
    // Das Wort steht im Satz davor.
    "Dein Bodenkontakt: 231 ms. Alles unter etwa 250 ms gilt bei dem Tempo als unauffällig.",
    "Dein Bodenkontakt: 231 ms. Unter 210 ms wären richtig spritzig.",
    // Wie in der Probe: ein «nicht» oder «bei dir» daneben macht daraus noch keinen Vergleich mit ihm selbst.
    "Dein Bodenkontakt: 231 ms. Einordnung als Faustregel, nicht als Wert aus deinen Daten: alles unter etwa 250 ms gilt bei deinem Tempo als unauffällig.",
    "Dein Bodenkontakt: 231 ms. Du liegst mit 231 ms im soliden Mittelfeld, und wichtiger ist bei dir ohnehin die Schrittfrequenz.",
  ]) {
    const befund = pruefeOhneSoll(text);
    assert.equal(befund?.length, 1, text);
    assert.equal(befund[0].art, "norm");
    assert.match(befund[0].hinweis, /gibt es kein Soll und keine Faustregel/);
  }
});

test("der Wert, der Vergleich mit ihm selbst und alles andere bleiben stehen", () => {
  for (const text of [
    "Bodenkontakt 231 ms, Schrittlänge 1.09 m.",
    "Der Bodenkontakt war mit 231 ms kürzer als bei deinen letzten vier Läufen in dem Tempo.",
    "231 ms Bodenkontakt, das ist für dich normal.",
    "Der Bodenkontakt liegt in deinem üblichen Bereich.",
    "Eine feste Norm gibt es für den Bodenkontakt nicht.",
    "Für den Bodenkontakt habe ich keinen festen Richtwert.",
    "Ist ein Bodenkontakt von 231 ms normal?",
    "Der Bodenkontakt war 231 ms. Deine HRV liegt mit 165 ms im normalen Bereich.",
    // Spruenge, keine Messung.
    "Plyometrie mit 40 Bodenkontakten, das ist ein guter Wert für den Anfang.",
    "Kadenz 170–180 heisst kürzerer Bodenkontakt, weniger Stossbelastung.",
    // Ohne diese Werte geht es um etwas anderes.
    "Alles unter 250 ms gilt als normal.",
    "Dein Puls lag im normalen Bereich.",
  ]) {
    assert.equal(pruefeOhneSoll(text)?.[0].satz ?? null, null, text);
  }
});

test("die Pruefung laeuft vor dem Absenden mit", async () => {
  const befunde = await pruefeAussagen("00000000-0000-4000-8000-000000000000", "Mit 231 ms Bodenkontakt liegst du im normalen Bereich.", "Wie war der Bodenkontakt?");
  assert.deepEqual(befunde?.map((b) => b.art), ["norm"]);
});
