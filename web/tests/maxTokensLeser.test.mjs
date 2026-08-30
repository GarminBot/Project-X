// Das geroutete maxTokens muss beim Modellaufruf auch ANKOMMEN.
//
// Der Befund dahinter (Opus-Review, 27.08.2026): Phase 0 hob die Budgets fuer
// plan-roll (4000 -> 8000) und profile_update (2000 -> 4000) im Routing an —
// aber KEIN Aufrufer dieser Routen las routing.maxTokens. planRoll.ts sendete
// weiter fest 4000, watchStepGen.ts fest 2000, nutritionStore.ts fest 3000.
// Der Puffer existierte als Zahl ohne Leser, und der Kommentar im Routing
// behauptete eine Absicherung, die nie beim Request ankam. Bei einem
// Pflicht-Reasoning-Modell (GLM) haette genau das die Schema-Antwort
// abgeschnitten: Denk-Tokens zaehlen gegen dieselbe Grenze, ein
// abgeschnittenes JSON wirft beim Parsen — die sechs Tage lang unerkannte
// Fehlerklasse aus tests/planTokenDeckel.test.mjs.
//
// Der Test haelt am QUELLTEXT fest, dass die bekannten Aufrufer den
// Routing-Wert benutzen (direkt oder als Math.max-Untergrenze) und kein
// nacktes Zahlenliteral an den Aufruf geben — dieselbe Bauart wie die
// Quelltext-Pruefungen in tests/openrouterBody.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("planRoll benutzt das geroutete maxTokens an beiden Aufrufen", () => {
  const s = lies("../lib/planRoll.ts");
  const treffer = s.match(/maxTokens: routing\.maxTokens/g) ?? [];
  assert.equal(treffer.length, 2, "Erstlauf UND Nachbesserung muessen den Routing-Wert lesen");
  assert.equal(/maxTokens: \d/.test(s), false, "kein Zahlenliteral mehr am Modellaufruf");
});

test("planRoll prueft stopReason an BEIDEN Aufrufen, bevor es parst", () => {
  // Review-Befund Phase 2 (Runde 1 Erstaufruf, Runde 2 Zweitversuch): ein am
  // Token-Limit abgeschnittenes JSON hiess sonst "kein JSON" bzw.
  // "SyntaxError" — und die Fehlersuche haette am Schema angesetzt statt am
  // Budget. Bei einem Pflicht-Reasoning-Modell (Denk-Tokens zaehlen gegen
  // max_tokens) ist das der wahrscheinlichste Abschneide-Grund.
  const s = lies("../lib/planRoll.ts");
  assert.match(s, /if \(stop === "max_tokens"\)/, "Erstaufruf ohne stopReason-Pruefung");
  assert.match(s, /zweite\.stopReason === "max_tokens"/, "Zweitversuch ohne stopReason-Pruefung");
});

test("planRoll reicht den gerouteten Reasoning-Effort durch", () => {
  // Ohne diese Zeile kaeme der im Routing gesetzte Effort ("medium") nie an
  // und ein Pflicht-Reasoning-Modell liefe still auf dem Default "low".
  const s = lies("../lib/planRoll.ts");
  const treffer = s.match(/routing\.reasoning \? \{ reasoningEffort: routing\.reasoning \}/g) ?? [];
  assert.equal(treffer.length, 2);
});

test("watchStepGen benutzt das geroutete maxTokens (mit erprobter Untergrenze)", () => {
  const s = lies("../lib/watchStepGen.ts");
  assert.match(s, /Math\.max\(routing\.maxTokens, MAX_TOKENS\)/);
  assert.equal(/maxTokens: MAX_TOKENS/.test(s), false, "das Literal darf nicht mehr direkt am Aufruf stehen");
});

test("nutritionStore benutzt das geroutete maxTokens an beiden Aufrufen", () => {
  const s = lies("../lib/nutritionStore.ts");
  const treffer = s.match(/maxTokens: Math\.max\(routing\.maxTokens, 3000\)/g) ?? [];
  assert.equal(treffer.length, 2);
});

test("die vier proaktiven Pfade benutzen das geroutete maxTokens (seit Phase 2)", () => {
  // Dieselbe Fehlerklasse wie oben, von der Runde-2-Verifikation der Phase 0
  // benannt: die Pfade sendeten fest COACH_PROACTIVE_MAX_TOKENS, der
  // Routing-Wert hatte dort keinen Leser. Mit GLM als proaktiv-Vorgabe
  // (Pflicht-Reasoning) gehoert die Luft aus dem Routing an den Request —
  // die erprobte Konstante bleibt als Untergrenze.
  const erwartung = /Math\.max\(routing\.maxTokens, COACH_PROACTIVE_MAX_TOKENS\)/g;
  for (const [datei, anzahl] of [
    ["../lib/briefing.ts", 2],
    ["../lib/healthAlert.ts", 1],
    ["../lib/nutrition.ts", 1],
    // Seit der geteilten Werkzeug-Runde (lib/proaktivRunde.ts, 30.08.) gibt es
    // in sync.ts nur noch EINE Budget-Stelle: die Runde traegt dasselbe
    // maxTokens fuer Erst- und Abschluss-Aufruf.
    ["../lib/sync.ts", 1],
  ]) {
    const s = lies(datei);
    const treffer = s.match(erwartung) ?? [];
    assert.equal(treffer.length, anzahl, `${datei}: ${treffer.length} statt ${anzahl} Leser`);
    assert.equal(
      /maxTokens: COACH_PROACTIVE_MAX_TOKENS\b/.test(s),
      false,
      `${datei}: die Konstante steht noch nackt am Aufruf`,
    );
  }
});
