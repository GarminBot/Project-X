// Kraft auf der Uhr: Uebungsnamen und Saetze — die Strukturen sind ECHT,
// abgeschrieben aus planned_workouts.watch_plan der Produktion (21.09.2026).
//
// pruefeStrukturTreue zaehlt Wiederholungen des TEXTES gegen Belastungs-
// abschnitte und liess diese Strukturen alle durch. Hier wird die andere
// Frage gestellt: taugt die Schrittfolge auf dem Handgelenk?

import { test } from "node:test";
import assert from "node:assert/strict";
import { NAMENSPFLICHT, pruefeKraftStruktur, strukturHinweisOderNull } from "../lib/uhrStrukturTreue.ts";

const iv = (description, durationMinutes, extra = {}) => ({
  kind: "single",
  stepType: "interval",
  durationMinutes,
  ...(description ? { description } : {}),
  ...extra,
});
const rest = (durationMinutes, description = "Pause") => ({ kind: "single", stepType: "rest", durationMinutes, description });
const rep = (iterations, steps) => ({ kind: "repeat", iterations, steps });

// ── Fynn, 26.09., "Krafttraining In-Season-Erhalt": 40 Min, fuenf Uebungen im Text ──
const OHNE_NAMEN = [
  { kind: "single", stepType: "warmup", durationMinutes: 5, target: { type: "heart_rate", min: 5, max: 5 } },
  rep(10, [iv(undefined, 0.5, { target: { type: "heart_rate", min: 5, max: 5 } })]),
];

test("der Fall vom 26.09.: zehn Schritte, keiner heisst wie eine Uebung", () => {
  const k = pruefeKraftStruktur("strength", OHNE_NAMEN);
  assert.equal(k.ok, false);
  assert.match(k.hinweis, /Kein Belastungsschritt trägt einen Übungsnamen — auf der Uhr stünde dort nur „Interval“\./);
});

// ── Testkonto, 18.09., "Athletik: Maximalkraft": vier Saetze als EIN Schritt ──
const GEFALTET = [
  { kind: "single", stepType: "warmup", durationMinutes: 10 },
  iv("Kniebeuge: 4 Saetze a 8-12 Wdh., moderate Last (2 Wdh. Reserve), 2-3 Min Pause", 12),
  iv("Beinstrecke: 3 Saetze a 8-12 Wdh., moderate Last (2 Wdh. Reserve), 90s Pause", 8),
  iv("Plank: 3x60s Halten, 60s Pause", 6),
  { kind: "single", stepType: "cooldown", durationMinutes: 2 },
];

test("der Fall vom 18.09.: 'Kniebeuge: 4 Saetze' als ein 12-Minuten-Schritt ist gefaltet", () => {
  const k = pruefeKraftStruktur("strength", GEFALTET);
  assert.equal(k.ok, false);
  // Auf 40 Zeichen gekuerzt — der Name ist im Hinweis Anhaltspunkt, nicht Zitat.
  assert.match(k.hinweis, /„Kniebeuge: 4 Saetze a 8-12 Wdh\., moderat“ fasst mehrere Sätze in einen Schritt/);
  assert.match(k.hinweis, /Wiederholungsblock mit Übung und Pause/);
});

test("der Fall vom 11.09.: '3x 6 Wiederholungen' in einem Schritt ebenso", () => {
  const k = pruefeKraftStruktur("strength", [iv("Kniebeuge: 3x 6 Wiederholungen mit 90-120s Pause, Last konservativ", 12)]);
  assert.equal(k.ok, false);
});

// ── Noe, 11.09., "Kraftausdauer: Griff/Nacken/Rumpf": so soll es aussehen ──
const RICHTIG = [
  rep(4, [iv("Halter haengen: 3-4 Sätze à 45-60 Sek (RPE 6-7), Griff halten", 1), rest(1.5, "Pause, Unterarme locker schuetteln")]),
  rep(3, [iv("Nacken isometrisch - Flexion: Stirn gegen Hand/Widerstand, 45 Sek", 0.75), rest(0.75)]),
  rep(3, [iv("Pallof Press: ca. 10 kontrollierte Wiederholungen je Satz, Rumpfspannung halten", 0.75), rest(1)]),
  rep(3, [iv("Suitcase Carry: ca. 30-40 m Gehstrecke je Satz, Schulter unten halten", 1), rest(1)]),
];

test("jeder Satz ein Schritt, jeder Schritt benannt: kein Befund", () => {
  assert.deepEqual(pruefeKraftStruktur("strength", RICHTIG), { ok: true });
});

test("'3-4 Sätze' in einem 4er-Block: die untere Zahl zaehlt, kein Befund", () => {
  assert.equal(pruefeKraftStruktur("strength", [rep(4, [iv("Halter: 3-4 Sätze", 1), rest(1)])]).ok, true);
  assert.equal(pruefeKraftStruktur("strength", [rep(2, [iv("Halter: 3-4 Sätze", 1), rest(1)])]).ok, false, "zwei Durchgaenge fuer drei Saetze");
});

test("ausgeschriebene Saetze mit gleichem Namen sind nicht gefaltet", () => {
  const drei = [iv("Kniebeuge 3x5", 1), rest(2), iv("Kniebeuge 3x5", 1), rest(2), iv("Kniebeuge 3x5", 1)];
  assert.equal(pruefeKraftStruktur("strength", drei).ok, true);
  // Nur zweimal geschrieben, dreimal versprochen: gefaltet.
  assert.equal(pruefeKraftStruktur("strength", drei.slice(0, 3)).ok, false);
});

test("Wiederholungen sind keine Saetze: '8-12 Wdh.' und '10 Wiederholungen' loesen nichts aus", () => {
  assert.equal(pruefeKraftStruktur("strength", [iv("Kniebeuge 8-12 Wdh.", 1), iv("Rudern 10 Wiederholungen", 1)]).ok, true);
});

test("Namenspflicht gilt fuer Kraft, Yoga, Pilates, HIIT, Cardio — nicht fuer Laufen und Rad", () => {
  assert.deepEqual([...NAMENSPFLICHT].sort(), ["cardio", "hiit", "pilates", "strength", "yoga"]);
  for (const sport of ["running", "cycling", "swimming", "walking", "hiking", "rowing", "elliptical", "other", null, undefined]) {
    assert.deepEqual(pruefeKraftStruktur(sport, OHNE_NAMEN), { ok: true }, `${sport} kennt keine Namenspflicht`);
  }
});

test("Warmup, Cooldown und Pausen brauchen keinen Namen", () => {
  const k = pruefeKraftStruktur("strength", [
    { kind: "single", stepType: "warmup", durationMinutes: 5 },
    rep(3, [iv("Plank", 1), { kind: "single", stepType: "rest", durationMinutes: 1 }]),
    { kind: "single", stepType: "cooldown", durationMinutes: 3 },
  ]);
  assert.deepEqual(k, { ok: true });
});

test("teilweise benannt: die Zahl steht im Hinweis", () => {
  const k = pruefeKraftStruktur("strength", [iv("Plank", 1), iv(undefined, 1), iv(undefined, 1)]);
  assert.equal(k.ok, false);
  assert.match(k.hinweis, /^2 von 3 Belastungsschritten tragen keinen Übungsnamen/);
});

// ── die eine Anzeige-Funktion kennt beide Pruefungen ────────────────────────
test("strukturHinweisOderNull: mit Sportart kommt der Kraft-Befund, ohne bleibt es bei der Treue", () => {
  const detail = "40 Min Kraft: Kniebeuge, Ausfallschritt, Plank.";
  assert.equal(strukturHinweisOderNull(detail, OHNE_NAMEN), null, "ohne Sportart kein Kraft-Urteil");
  assert.match(strukturHinweisOderNull(detail, OHNE_NAMEN, "strength"), /Übungsnamen/);
  assert.equal(strukturHinweisOderNull(detail, RICHTIG, "strength"), null);
  // Die Wiederholungs-Treue geht vor: sie ist der aeltere, schwerere Befund.
  assert.match(strukturHinweisOderNull("6 Antritte à 50 m", [iv(undefined, 28)], "strength"), /nennt 6 Wiederholungen/);
});

test("wirft bei keiner Eingabe", () => {
  for (const steps of [null, undefined, [], [{ kind: "repeat", iterations: 3 }], [{ kind: "single" }]]) {
    assert.doesNotThrow(() => pruefeKraftStruktur("strength", steps));
  }
});
