// Was in einem Abschnitt des Trainings auf der Uhr zu lesen ist (lib/uhr/schrittText.ts)
// und der Ablauf in seiner Beschreibung (lib/uhr/garminGemeinsam.ts, lib/planRender.ts).
//
// Fynn, 24.12.2026: der Ablauf der Einheit soll bei Garmin in die Abschnitte. Die
// Texte unten sind aus der Produktion abgeschrieben (30.09. bis 27.12.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockNotiz, schrittNotiz, schrittText } from "../lib/uhr/schrittText.ts";
import { markerRef, trainingsBeschreibung, WORKOUT_MARKER } from "../lib/uhr/garminGemeinsam.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const s = (mehr = {}) => ({ kind: "single", stepType: "interval", durationMinutes: 1, ...mehr });

test("Name, Beschriftung und Hinweis werden eine Zeile, nichts steht doppelt", () => {
  for (const [felder, erwartet] of [
    [{ uebung: "Sprint (maximal)" }, "Sprint (maximal)"],
    [{ uebung: "Stretching", hinweis: "Ruhig halten, keine Dehnung erzwingen." }, "Stretching: Ruhig halten, keine Dehnung erzwingen."],
    [{ uebung: "Kadenz-Block", description: "95-105 U/min, gleichmaessig treten" }, "Kadenz-Block: 95-105 U/min, gleichmaessig treten"],
    [{ uebung: "Kniebeuge", description: "Kniebeuge 55 kg", hinweis: "Knie über den Zehen" }, "Kniebeuge 55 kg - Knie über den Zehen"],
    [{ uebung: "Kniebeugen", description: "Kniebeuge 55 kg" }, "Kniebeuge 55 kg"],
    [{ uebung: "Sprungkniebeuge", description: "Sprung-Kniebeuge, 5 Wdh." }, "Sprung-Kniebeuge, 5 Wdh."],
    [{ description: "Plank, Becken stabil halten", hinweis: "Becken stabil, nicht durchhängen" }, "Plank, Becken stabil halten - nicht durchhängen"],
    // normalisiereSchritte legt einen Hinweis gekuerzt in die leere Beschriftung.
    [{ description: "Locker weiterlaufen, Schritte kurz", hinweis: "Locker weiterlaufen; Schritte kurz und leicht halten" }, "Locker weiterlaufen; Schritte kurz und leicht halten"],
    [{ description: "Locker weiterlaufen" }, "Locker weiterlaufen"],
    [{}, null],
  ]) {
    assert.equal(schrittText(s(felder)), erwartet, JSON.stringify(felder));
  }
});

test("Rohdaten, interne Kennungen und die Art des Schritts gehen nicht auf die Uhr", () => {
  assert.equal(schrittText(s({ description: 'Locker und gleichmässig bleiben. **watchSteps** ```json {"steps":[{"kind":"repeat"' })), "Locker und gleichmässig bleiben.");
  assert.equal(schrittText(s({ description: "Knieheben (R-66), ruhig" })), "Knieheben, ruhig");
  assert.equal(schrittText(s({ uebung: "warmup" })), null);
  assert.equal(schrittText(s({ uebung: "Warmup", hinweis: "Locker einpedalieren oder traben" })), "Locker einpedalieren oder traben");
  assert.equal(blockNotiz("Serie 1 (R-66)"), "Serie 1");
  assert.equal(blockNotiz(undefined), null);
});

test("eine Belastung hat immer ein Wort; was Garmin selbst beschriftet, bleibt ohne Text leer", () => {
  assert.deepEqual([schrittNotiz(s(), "running", true), schrittNotiz(s(), "running", false)], ["Belastung", "Hauptteil"]);
  for (const stepType of ["warmup", "recovery", "rest", "cooldown"]) assert.equal(schrittNotiz(s({ stepType }), "running", true), null, stepType);
  assert.equal(schrittNotiz(s({ stepType: "rest", uebung: "Seitenwechsel" }), "other", true), "Seitenwechsel");
});

test("eine sehr lange Notiz endet an einer Wortgrenze", () => {
  const t = schrittText(s({ uebung: "Grundlage", hinweis: "locker rollen und trinken, ".repeat(20) }));
  assert.ok(t.length <= 200, String(t.length));
  assert.match(t, /^Grundlage: locker rollen.*(?:rollen|und|trinken|locker) \.\.\.$/);
});

const kraft = (uebungen, hinweis) => ({
  sport: "strength",
  steps: Array.from({ length: uebungen }, (_, i) => ({ kind: "repeat", iterations: 3, steps: [
    s({ uebung: `Übung ${String.fromCharCode(65 + i)}`, reps: 8, hinweis }),
    { kind: "single", stepType: "rest", durationMinutes: 1.5 },
  ] })),
});

test("die Beschreibung nennt den Ablauf und darunter den Marker, an dem das Aufräumen hängt", () => {
  assert.equal(
    trainingsBeschreibung(kraft(1, "langsam absenken"), ID),
    `A  Übung A — 3 Sätze · 8 Wdh.\n     langsam absenken\n     1:30 Min Pause zwischen den Sätzen\n\n${WORKOUT_MARKER} [ref:${ID}]`,
  );
  // Gekoppelt: die Sportart steht ueber ihrem Teil, ohne die Sternchen des Messengers.
  const koppel = trainingsBeschreibung({ sport: "cycling", steps: [s({ durationMinutes: 40, uebung: "Grundlage" }), s({ sport: "strength", uebung: "Plank" })] }, ID);
  assert.match(koppel, /^Rad\nA  Hauptteil — 40 Min\n     Grundlage\nKraft\nB  Plank — 1 Min\n/);
  assert.equal(trainingsBeschreibung(kraft(1), ID, { ohneAblauf: true }), `${WORKOUT_MARKER} [ref:${ID}]`, "der zweite Versuch nach einer Ablehnung");
  assert.equal(trainingsBeschreibung({ sport: "running", steps: [] }), WORKOUT_MARKER);
});

test("wird es zu lang, fallen zuerst die Hinweise weg, dann ganze Zeilen am Ende — der Marker nie", () => {
  const hinweis = "aufrecht bleiben, langsam und kontrolliert absenken, Rumpf fest";
  const [kurz, mittel, lang] = [4, 9, 20].map((n) => trainingsBeschreibung(kraft(n, hinweis), ID));
  assert.ok(kurz.includes(hinweis));
  assert.ok(!mittel.includes(hinweis));
  assert.match(mittel, /I  Übung I — 3 Sätze · 8 Wdh\.\n     1:30 Min Pause zwischen den Sätzen\n\nVon/, "sonst fehlt nichts");
  assert.match(lang, /zwischen den Sätzen\n\.\.\.\n\nVon deinem AI-Coach|\d Wdh\.\n\.\.\.\n\nVon deinem AI-Coach/);
  for (const t of [kurz, mittel, lang]) {
    assert.ok(t.length <= 900, String(t.length));
    assert.equal(markerRef(t), ID);
  }
});
