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

const { generatePlanFromKnowledge, planZuKurz, mindestTage } = await import("../lib/phasePlan.ts");
const { planFenster } = await import("../lib/planFenster.ts");
const { GLM } = await import("../lib/llm/modelle.ts");

// Seit dem 12.11.2026 haengt die Untergrenze am Fenster der Planung (lib/planFenster.ts),
// nicht mehr an festen 14 Tagen. Die Fenster hier sind echt gerechnet:
// die Wochenplanung am So 27.09. um 18:30 (Mo 28.09. bis So 11.10., 14 Tage) …
const FENSTER = planFenster(new Date("2026-09-27T16:30:00Z"), "wochenplanung");
// … ein Neuaufbau am Do 24.09. (bis So 04.10., 11 Tage) und einer am So 27.09. um
// 16 Uhr, vor der Wochenplanung (heute und die Vorschau-Woche, 8 Tage — das kuerzeste).
const FENSTER_DO = planFenster(new Date("2026-09-24T10:00:00Z"), "neuaufbau");
const FENSTER_SO = planFenster(new Date("2026-09-27T14:00:00Z"), "neuaufbau");
const HEUTE = FENSTER.von;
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

test("die Fenster sind die erwarteten", () => {
  assert.deepEqual(FENSTER, { von: "2026-09-28", genauBis: "2026-10-04", bis: "2026-10-11" });
  assert.deepEqual(FENSTER_DO, { von: "2026-09-24", genauBis: "2026-09-27", bis: "2026-10-04" });
  assert.deepEqual(FENSTER_SO, { von: "2026-09-27", genauBis: "2026-09-27", bis: "2026-10-04" });
});

test("planZuKurz: weniger als die Haelfte des Fensters ist kein Plan", () => {
  // Bei 14 Tagen sind das 7, wie vor den Kalenderwochen.
  assert.equal(mindestTage(FENSTER), 7);
  assert.equal(mindestTage(FENSTER_DO), 6);
  assert.equal(mindestTage(FENSTER_SO), 4);
  assert.match(planZuKurz(plan([0]).workouts, FENSTER), /nur 1 der 14 Tage/);
  assert.match(planZuKurz(plan([0, 1, 2, 3, 4, 5]).workouts, FENSTER), /nur 6 der 14 Tage/);
  assert.equal(planZuKurz(plan([0, 1, 2, 3, 4, 5, 6]).workouts, FENSTER), null);
  // Doppeltage zaehlen einmal, Tage ausserhalb des Fensters gar nicht.
  assert.match(planZuKurz(plan([0, 0, 1, 1, 2, 2, 3, 3, -1, 20]).workouts, FENSTER), /nur 4 der 14 Tage/);
  // Ein Plan, der Wettkampf- oder vereinbarte Tage auslaesst, bleibt ein Plan.
  assert.equal(planZuKurz(plan([0, 1, 2, 4, 5, 8, 9, 10, 11, 12, 13]).workouts, FENSTER), null);
});

test("planZuKurz: das kurze Fenster am Sonntag verlangt nicht 14 Tage", () => {
  // Am Sonntag vor 18 Uhr plant ein Neuaufbau heute und die Vorschau-Woche: 8 Tage.
  // Mit der alten festen Untergrenze (7 von 14) waere ein voller Plan dort knapp
  // durchgegangen, ein halber nie; jetzt zaehlt dasselbe Verhaeltnis.
  const so = (tage) => tage.map((n) => ({ date: new Date(Date.parse(`${FENSTER_SO.von}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10) }));
  assert.match(planZuKurz(so([0, 1, 2]), FENSTER_SO), /nur 3 der 8 Tage/);
  assert.equal(planZuKurz(so([0, 1, 2, 3]), FENSTER_SO), null);
  assert.equal(planZuKurz(so([...Array(8).keys()]), FENSTER_SO), null);
  // Tage hinter dem Fenster zaehlen nicht mit (ein Modell, das 14 Tage schreibt).
  assert.match(planZuKurz(so([0, 1, 2, 8, 9, 10, 11]), FENSTER_SO), /nur 3 der 8 Tage/);
});

test("generatePlanFromKnowledge: ein Tag wird abgelehnt und einmal wiederholt", async (t) => {
  const or = stelleOpenRouter([plan([0]), plan([0])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", FENSTER, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, false);
  assert.match(r.error, /nur 1 der 14 Tage/);
  assert.match(r.error, /Der bisherige Plan bleibt/);
  assert.equal(or.aufrufe(), 2, "ein Aussetzer ist einen zweiten Anlauf wert");
});

test("generatePlanFromKnowledge: der zweite Anlauf mit vollem Plan gilt", async (t) => {
  const or = stelleOpenRouter([plan([0]), plan([...Array(14).keys()])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", FENSTER, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, true);
  assert.equal(r.workouts.length, 14);
  assert.equal(or.aufrufe(), 2);
});

test("generatePlanFromKnowledge: ein voller Plan geht beim ersten Mal durch", async (t) => {
  const or = stelleOpenRouter([plan([...Array(14).keys()])]);
  t.after(or.zurueck);
  const r = await generatePlanFromKnowledge("Kontext", FENSTER, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, true);
  assert.equal(or.aufrufe(), 1);
});

test("Batch-Weg: dieselbe Pruefung (werteAus), mit dem Fenster, das beim Start galt", () => {
  const code = readFileSync(new URL("../lib/planBatch.ts", import.meta.url), "utf8");
  assert.match(code, /const kurz = planZuKurz\(workouts, fenster\);\s*if \(kurz\) return \{ ok: false, error: kurz \};/);
  // Nicht das Fenster beim Abholen: ein Batch, der am Sonntag um 17 Uhr startet und
  // um 19 Uhr fertig ist, wurde fuer heute und die Vorschau-Woche gebeten.
  assert.match(code, /ergebnis: werteAus\(msg, z\.fenster\), fenster: z\.fenster/);
});
