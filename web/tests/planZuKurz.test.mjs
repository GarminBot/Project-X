// Ein Plan mit nur wenigen Tagen ist ein Anbieter-Aussetzer, keine Planung.
//
// Am 24.09.2026 lieferte ein echter Neuaufbau (GLM ueber OpenRouter) genau
// EINEN Tag zurueck — und generatePlanFromKnowledge meldete ok: true. Die
// Fuellung in lib/plan.ts endet mit dem letzten gelieferten Tag; der
// Neuaufbau haette den ganzen 14-Tage-Plan durch diesen einen Tag ersetzt.
// Jetzt: abgelehnt, einmal wiederholt, der bisherige Plan bleibt.
//
// Der Aufruf laeuft echt durch strukturierterAufruf, nur fetch ist gestellt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.OPENROUTER_API_KEY ??= "test-schluessel";
process.env.ENABLE_OPENROUTER = "1";

const { generatePlanFromKnowledge, planZuKurz, MIN_PLAN_TAGE } = await import("../lib/phasePlan.ts");
const { GLM } = await import("../lib/llm/modelle.ts");

const HEUTE = "2026-09-24";
const tag = (n) => new Date(Date.parse(`${HEUTE}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const einheit = (n) =>
  n % 7 === 6
    ? { date: tag(n), title: "Ruhetag", detail: "Frei.", durationMin: 0, sessionTyp: "ruhe", startTime: null }
    : { date: tag(n), title: "Lockerer Lauf", detail: "45 Minuten locker.", durationMin: 45, sessionTyp: "locker", startTime: null };
const plan = (tage) => ({
  workouts: tage.map(einheit),
  currentPhase: { label: "Aufbau", focus: "Grundlage" },
  macroOutlook: [],
});

/** Stellt fetch: jede Anfrage an OpenRouter bekommt der Reihe nach die naechste Antwort. */
function stelleOpenRouter(antworten) {
  const echt = globalThis.fetch;
  let aufrufe = 0;
  globalThis.fetch = async (url) => {
    if (!String(url).includes("openrouter")) throw new Error(`unerwartete Anfrage: ${url}`);
    const inhalt = antworten[Math.min(aufrufe, antworten.length - 1)];
    aufrufe++;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(inhalt) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1000, completion_tokens: 500 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  return { aufrufe: () => aufrufe, zurueck: () => (globalThis.fetch = echt) };
}

test("planZuKurz: weniger als sieben Tage im 14-Tage-Fenster sind kein Plan", () => {
  assert.equal(MIN_PLAN_TAGE, 7);
  assert.match(planZuKurz(plan([0]).workouts, HEUTE), /nur 1 der 14 Tage/);
  assert.match(planZuKurz(plan([0, 1, 2, 3, 4, 5]).workouts, HEUTE), /nur 6 der 14 Tage/);
  assert.equal(planZuKurz(plan([0, 1, 2, 3, 4, 5, 6]).workouts, HEUTE), null);
  // Doppeltage zaehlen einmal, Tage ausserhalb des Fensters gar nicht.
  assert.match(planZuKurz(plan([0, 0, 1, 1, 2, 2, 3, 3, -1, 20]).workouts, HEUTE), /nur 4 der 14 Tage/);
  // Ein Plan, der Wettkampf- oder vereinbarte Tage auslaesst, bleibt ein Plan.
  assert.equal(planZuKurz(plan([0, 1, 2, 4, 5, 8, 9, 10, 11, 12, 13]).workouts, HEUTE), null);
});

test("generatePlanFromKnowledge: ein Tag wird abgelehnt und einmal wiederholt", async (t) => {
  const or = stelleOpenRouter([plan([0]), plan([0])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", HEUTE, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, false);
  assert.match(r.error, /nur 1 der 14 Tage/);
  assert.match(r.error, /Der bisherige Plan bleibt/);
  assert.equal(or.aufrufe(), 2, "ein Aussetzer ist einen zweiten Anlauf wert");
});

test("generatePlanFromKnowledge: der zweite Anlauf mit vollem Plan gilt", async (t) => {
  const or = stelleOpenRouter([plan([0]), plan([...Array(14).keys()])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", HEUTE, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, true);
  assert.equal(r.workouts.length, 14);
  assert.equal(or.aufrufe(), 2);
});

test("generatePlanFromKnowledge: ein voller Plan geht beim ersten Mal durch", async (t) => {
  const or = stelleOpenRouter([plan([...Array(14).keys()])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", HEUTE, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, true);
  assert.equal(or.aufrufe(), 1);
});

test("Batch-Weg: dieselbe Pruefung (werteAus)", () => {
  const code = readFileSync(new URL("../lib/planBatch.ts", import.meta.url), "utf8");
  assert.match(code, /const kurz = planZuKurz\(workouts, todayIso\);\s*if \(kurz\) return \{ ok: false, error: kurz \};/);
  assert.match(code, /ergebnis: werteAus\(msg, z\.todayIso\)/);
});
