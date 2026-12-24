// R-135 (F-15, S-28): Was Garmin gespeichert hat, wird mit dem verglichen, was wir geschickt haben
// (lib/uhr/zuruecklesen.ts). Der ganze Weg mit einem nachgestellten Garmin: tests/uhrTraining.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baueTraining } from "../lib/uhr/garminTraining.ts";
import { abweichungsText, uhrAbweichung, uhrMarke, vergleicheUhr } from "../lib/uhr/zuruecklesen.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const einzel = (stepType, mass, target) => ({ kind: "single", stepType, ...mass, ...(target ? { target } : {}) });
const PULS = { type: "heart_rate", min: 120, max: 140 };
const PLAENE = {
  Laufen: {
    sport: "running",
    steps: [
      einzel("warmup", { durationMinutes: 10 }, PULS),
      { kind: "repeat", iterations: 4, steps: [einzel("interval", { distanceMeters: 800 }, { type: "pace", min: 4, max: 4.5 }), einzel("recovery", { durationMinutes: 2 })] },
      einzel("cooldown", { durationMinutes: 5 }, { type: "power", min: 200, max: 250 }),
    ],
  },
  Schwimmen: {
    sport: "swimming",
    steps: [
      einzel("warmup", { distanceMeters: 300 }, PULS),
      { kind: "repeat", iterations: 6, steps: [einzel("interval", { distanceMeters: 100 }, { type: "pace", min: 18, max: 20 }), einzel("rest", { durationMinutes: 0.5 })] },
      einzel("cooldown", { distanceMeters: 200 }),
    ],
  },
  Kraft: {
    sport: "strength",
    steps: [
      einzel("warmup", { durationMinutes: 5, description: "Armkreisen" }),
      { kind: "repeat", iterations: 3, steps: [einzel("interval", { durationMinutes: 1, description: "Bankdrücken 8 Wdh.", reps: 8, gewichtKg: 60 }), einzel("recovery", { durationMinutes: 1.5 })] },
    ],
  },
};
const kopie = (x) => JSON.parse(JSON.stringify(x));
const unterschiede = (plan, aendere) => {
  const gesendet = baueTraining("X", PLAENE[plan], ID);
  const gelesen = kopie(gesendet);
  aendere(gelesen.segments[0].steps, gelesen);
  const a = vergleicheUhr(gesendet, gelesen);
  return a.stimmt === false ? a.unterschiede.join(" | ") : a.stimmt;
};

test("dasselbe Training stimmt, in jeder Sportart und mit Garmins eigenen Feldern dazu", () => {
  for (const [name, plan] of Object.entries(PLAENE)) {
    const gesendet = baueTraining("X", plan, ID);
    const gelesen = { ...kopie(gesendet), workoutId: 5, ownerId: 1, createdDate: "2026-12-24" };
    gelesen.segments[0].steps.forEach((s) => Object.assign(s, { drillType: null, durationValueType: null }));
    assert.deepEqual(vergleicheUhr(gesendet, gelesen), { stimmt: true }, name);
  }
});

test("gerundete Werte sind dasselbe Training", () => {
  assert.equal(unterschiede("Laufen", (s) => {
    s[0].durationValue += 1;
    s[1].steps[0].targetValueLow = Math.round(s[1].steps[0].targetValueLow * 100) / 100;
    s[1].steps[0].targetValueHigh = Math.round(s[1].steps[0].targetValueHigh * 100) / 100;
  }), true);
});

test("jede Abweichung wird gefunden und in Worten genannt: Dauer, Strecke, Zielwert, Runden, Schritte", () => {
  assert.match(unterschiede("Laufen", (s) => { s[0].durationValue = 1200; }), /33:00 Min statt 23:00 Min \| Schritt 1: 20:00 Min statt 10:00 Min/);
  assert.match(unterschiede("Laufen", (s) => { s[1].steps[0].durationValue = 1000; }), /4 km statt 3\.2 km \| Schritt 2: 1 km statt 800 m/);
  assert.equal(unterschiede("Laufen", (s) => { s[0].targetValueHigh = 150; }), "Schritt 1: 120–150 Puls statt 120–140 Puls");
  assert.match(unterschiede("Laufen", (s) => { s[1].steps[0].targetValueLow = 1000 / 360; }), /Schritt 2: 4:00–6:00\/km statt 4:00–4:30\/km/);
  assert.equal(unterschiede("Laufen", (s) => { s[0].targetType = "OPEN"; }), "Schritt 1: ohne Ziel statt 120–140 Puls");
  assert.match(unterschiede("Laufen", (s) => { s[1].repeatValue = 5; }), /Schritt 2: 5× statt 4×/);
  assert.match(unterschiede("Laufen", (s) => { s.pop(); }), /3 statt 4 Schritte/);
  assert.match(unterschiede("Schwimmen", (s) => { s[1].steps[0].secondaryTargetValueHigh = 2; }), /Schritt 2: .* statt /, "im Becken steht das Tempo als zweites Ziel");
  assert.match(unterschiede("Kraft", (s) => { s[1].steps[0].durationValue = 10; }), /Schritt 2: 10 Wdh\. statt 8 Wdh\./);
});

test("höchstens drei Unterschiede, sonst liest es niemand", () => {
  const text = unterschiede("Laufen", (s) => {
    s[0].durationValue = 60;
    s[0].targetValueHigh = 180;
    s[1].repeatValue = 9;
    s[2].durationValue = 60;
  });
  assert.equal(text.split(" | ").length, 3);
});

test("eine unbekannte Form ist keine Abweichung, sondern «nicht verstanden»", () => {
  const gesendet = baueTraining("X", PLAENE.Laufen, ID);
  for (const x of [null, "kaputt", {}, { segments: null }, { segments: [{ steps: null }] }, { segments: [{ steps: [{ durationType: "NEU", durationValue: 5 }] }] }]) {
    assert.deepEqual(vergleicheUhr(gesendet, x), { stimmt: null }, JSON.stringify(x));
  }
  assert.deepEqual(vergleicheUhr({ segments: [] }, { segments: [] }), { stimmt: null }, "ohne Schritte ist nichts bestaetigt");
});

test("die Zeile: eine Abweichung ist kein gescheitertes Entfernen und kein «liegt auf der Uhr»", () => {
  const mit = { watchStatus: "pushed", watchPushError: abweichungsText(["25:00 Min statt 10:00 Min"]) };
  assert.equal(uhrAbweichung(mit), "25:00 Min statt 10:00 Min");
  assert.equal(uhrMarke(mit), "Andere Werte auf der Uhr");
  assert.equal(uhrAbweichung({ watchStatus: "pushed", watchPushError: "Garmin antwortet nicht" }), null);
  assert.equal(uhrAbweichung({ ...mit, watchStatus: "pending_approval" }), null, "geaendert: der naechste Push raeumt auf");
  assert.deepEqual(["pushed", "pending_approval", "push_failed", "none", null].map((watchStatus) => uhrMarke({ watchStatus })), ["Liegt auf der Uhr", "Bereit für die Uhr", "Uhr-Push fehlgeschlagen", null, null]);
});
