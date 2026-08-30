// Zeitbudget der Plan-Routen — ein Verdrahtungs-Waechter.
//
// Der Vorfall (30.08.2026): beide Plan-Routen standen auf maxDuration 60,
// die Frist-Arithmetik liess dem Modellaufruf damit je nach Ausloeser nur
// 18-49 s, und GLMs Latenz-Schwanz (gemessen 21/33/48 s) riss durch — der
// vollstaendige Neuaufbau scheiterte in Produktion tagelang bei ALLEN vier
// Athleten ("Die Planerstellung hat laenger als N Sekunden gebraucht"),
// waehrend nur der rollende Tag die Plaene am Leben hielt. Die Chat-Route
// lief laengst mit 300 (Fluid compute erlaubt das auch auf Hobby) — die
// Erkenntnis war nur nie auf die Plan-Routen uebertragen worden.
//
// Faellt einer der Werte wieder unter 300, ist das eine bewusste
// Entscheidung und dieser Test ihr Merkposten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

for (const datei of [
  "app/api/coach/route.ts",
  "app/api/internal/plan-regenerate/route.ts",
  "app/api/cron/plan-review/route.ts",
]) {
  test(`${datei}: maxDuration 300 (Modellaufrufe brauchen den GLM-Latenz-Schwanz)`, () => {
    const s = lies(datei);
    assert.match(s, /export const maxDuration = 300;/, `${datei} ist unter 300 gefallen`);
    assert.ok(!/export const maxDuration = 60;/.test(s));
  });
}
