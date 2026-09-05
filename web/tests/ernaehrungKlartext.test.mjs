// Die Schlagzeile der Ernaehrungsseite: was sie sagt, und was sie NICHT sagt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ernaehrungSchlagzeile, groessterRest, tausender } from "../lib/ernaehrungKlartext.ts";

const bedarf = { calories: 3100, carbs: 420, protein: 140, fat: 95 };

test("nichts erfasst: mit Bedarf die Zahl, ohne Bedarf der Weg", () => {
  const leer = { calories: 0, carbs: 0, protein: 0, fat: 0, entries: 0 };
  assert.deepEqual(ernaehrungSchlagzeile({ heute: leer, bedarf }), {
    kopf: "Noch nichts erfasst",
    rest: "— heute brauchst du etwa 3'100 kcal.",
  });
  assert.match(ernaehrungSchlagzeile({ heute: leer, bedarf: null }).rest, /fotografiere|sag es dem Coach/);
});

test("ohne Bedarf ist die Summe kein Urteil", () => {
  const s = ernaehrungSchlagzeile({ heute: { calories: 1260, carbs: 150, protein: 60, fat: 40, entries: 3 }, bedarf: null });
  assert.equal(s.kopf, "1'260 kcal");
  assert.match(s.rest, /Tagesziel fehlt/);
  assert.doesNotMatch(s.rest, /fehlen noch/);
});

test("mit Bedarf: was fehlt, und vor allem WAS", () => {
  // 1'260 von 3'100: es fehlen 1'840 — Protein liegt relativ am weitesten zurueck (60 von 140 = 57 % Rest)
  const s = ernaehrungSchlagzeile({ heute: { calories: 1260, carbs: 250, protein: 60, fat: 60, entries: 3 }, bedarf });
  assert.equal(s.rest, "heute — 1'840 kcal fehlen noch, vor allem Protein.");
  // Fehlt von allem gleich wenig, wird kein Naehrstoff hervorgehoben
  const gleich = ernaehrungSchlagzeile({ heute: { calories: 2700, carbs: 370, protein: 122, fat: 83, entries: 4 }, bedarf });
  assert.equal(gleich.rest, "heute — 400 kcal fehlen noch bis zu deinem Bedarf.");
});

test("gedeckt ab 95 %, darueber ab 115 % die Zahl", () => {
  assert.equal(ernaehrungSchlagzeile({ heute: { calories: 2950, carbs: 400, protein: 135, fat: 90, entries: 4 }, bedarf }).rest, "heute — dein Bedarf ist gedeckt.");
  assert.equal(ernaehrungSchlagzeile({ heute: { calories: 3700, carbs: 500, protein: 160, fat: 120, entries: 5 }, bedarf }).rest, "heute — 600 kcal über deinem Bedarf.");
});

test("groessterRest rechnet relativ, nicht absolut", () => {
  // 100 g KH fehlen (24 %), 50 g Protein fehlen (36 %) -> Protein
  assert.equal(groessterRest({ calories: 0, carbs: 320, protein: 90, fat: 95 }, bedarf), "protein");
  assert.equal(groessterRest({ calories: 0, carbs: 400, protein: 130, fat: 90 }, bedarf), null);
  assert.equal(tausender(999), "999");
  assert.equal(tausender(12345), "12'345");
});
