// Jeder Weg in den Plan schreibt die Dauer, die der Ablauf braucht (R-135, 29.12.2026, lib/planDauer.ts).
//
//   Chat       lib/planEditTool.ts: vor allen Pruefungen, und der Coach erfaehrt die richtige Zahl
//   Planer     lib/phasePlan.ts, lib/planBatch.ts, lib/umplanungAblauf.ts: vor den Wochenminuten
//   alles      lib/repo.ts: das Netz unter jedem Schreiben
//
// Die Regel selbst steht in planDauer.test.mjs. Alle Einheiten sind erfunden.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.OPENROUTER_API_KEY ??= "test-schluessel";
process.env.ENABLE_OPENROUTER = "1";
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const skip = !LOKAL;

/** 10 + 3 × 12 + 2 × 4 + 8 = 62 Minuten. */
const SERIEN = "10 Min einrollen, 3 Serien à 12×30/30 s, zwischen den Serien 4 Min locker, 8 Min ausrollen.";
/** Mit der letzten Pause 58 Minuten. */
const SCHWELLE = "15 Min einlaufen, 3×8 Min an der Schwelle, 3 Min Trab, 10 Min auslaufen.";

let db, S, eq, and, repo, executePlanEditTool, shiftIsoDate, wochenMontag, wochentag, TAG;
const konten = [];
before(async () => {
  if (skip) return;
  ({ db } = await import("../db/index.ts"));
  S = await import("../db/schema.ts");
  ({ eq, and } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  ({ executePlanEditTool } = await import("../lib/planEditTool.ts"));
  const zeit = await import("../lib/time.ts");
  ({ shiftIsoDate, wochenMontag, weekdayShortZurich: wochentag } = zeit);
  TAG = (n) => shiftIsoDate(zeit.todayIsoZurich(), n);
});
after(async () => {
  for (const id of konten) await db.delete(S.users).where(eq(S.users.id, id));
});
async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(S.users).values({ id, email: `dauer-${id}@test.invalid`, name: "Dauer" });
  await db.insert(S.athleteProfiles).values({ userId: id, sport: "laufsport", secondarySports: ["radsport"], level: "amateur" });
  return id;
}
const am = async (id, datum) => (await db.select().from(S.plannedWorkouts).where(and(eq(S.plannedWorkouts.userId, id), eq(S.plannedWorkouts.date, datum))));
const sae = (id, datum, mehr) =>
  db.insert(S.plannedWorkouts).values({ userId: id, date: datum, day: wochentag(datum), slot: "ganztags", title: "Schwelle", detail: SCHWELLE, durationMin: 55, arbeitMin: 24, sessionTyp: "schwelle", herkunft: "coach", watchEligible: true, watchPlan: { sport: "running", steps: [] }, ...mehr });
const rufe = (id, op, mehr = {}) => executePlanEditTool(id, { operations: [op], ...mehr });

// ── DER CHAT ────────────────────────────────────────────────────────────────

test("Chat: die neue Einheit steht mit der Dauer ihres Ablaufs im Plan, und der Coach erfaehrt sie", { skip }, async () => {
  const id = await konto();
  const op = { action: "set", date: TAG(3), title: "Kurze Intervalle", detail: `${SERIEN} Ca. 40 Min.`, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchSport: "cycling", watchEligible: true };
  const antwort = await rufe(id, op);
  const [z] = await am(id, TAG(3));
  assert.deepEqual([z.durationMin, z.detail, z.arbeitMin], [62, `${SERIEN} Ca. 62 Min.`, 18]);
  assert.match(antwort, /der Ablauf in detail dauert 62 Min, nicht 40\. Im Plan stehen jetzt 62 Min, nenn ihm diese Zahl\./);
  assert.doesNotMatch(antwort, /Nichts geändert/);
});

test("Chat: die Woche ist mit der Dauer des Ablaufs gerechnet, auch wenn der Coach nur nachfragt", { skip }, async () => {
  const id = await konto();
  const montag = wochenMontag(TAG(7));
  for (let n = 0; n < 7; n++) {
    const datum = shiftIsoDate(montag, n);
    await sae(id, datum, n === 5
      ? { title: "Lockerer Dauerlauf", detail: "50 Min locker.", durationMin: 50, arbeitMin: null, sessionTyp: "z1z2" }
      : { title: "Ruhetag", detail: "Kein Training an diesem Tag.", durationMin: 0, arbeitMin: null, sessionTyp: "ruhe", watchPlan: null, watchEligible: false });
  }
  const mittwoch = shiftIsoDate(montag, 2);
  const text = await rufe(id, { action: "set", date: mittwoch, title: "Kurze Intervalle", detail: SERIEN, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchSport: "cycling", watchEligible: true }, { nurPruefen: true });
  assert.match(text, /jetzt 50 Min, mit dieser Änderung 112 Min/, "50 und 62, nicht 50 und 40");
  assert.match(text, /der Ablauf in detail dauert 62 Min, nicht 40\. Gerechnet ist mit 62 Min/);
  assert.equal((await am(id, mittwoch))[0].title, "Ruhetag", "nur gerechnet");
});

test("Chat: geht die Einheit aus einem anderen Grund nicht, steht ihre richtige Dauer trotzdem in der Antwort", { skip }, async () => {
  const id = await konto();
  // Am Tag nach der Schwelle ist kein Platz fuer einen harten Reiz.
  await sae(id, TAG(3));
  const antwort = await rufe(id, { action: "set", date: TAG(4), title: "Kurze Intervalle", detail: SERIEN, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchSport: "cycling", watchEligible: true });
  assert.match(antwort, /^Nichts geändert — so gespeichert würde der Plan eine Grenze brechen/);
  assert.match(antwort, /der Ablauf in detail dauert 62 Min, nicht 40\. Gerechnet ist mit 62 Min, nenn ihm diese Zahl\. Sollen es 40 Min sein, pass den Ablauf an und schick detail und durationMin zusammen\./);
  assert.deepEqual(await am(id, TAG(4)), []);
});

test("Chat: nur eine andere Dauer neben einem Ablauf wird nicht geschrieben, mit dem neuen Ablauf schon", { skip }, async () => {
  const id = await konto();
  await sae(id, TAG(3));
  const [vorher] = await am(id, TAG(3));
  const nein = await rufe(id, { action: "edit", date: TAG(3), durationMin: 40 });
  assert.match(nein, /Nichts geändert für .*"Schwelle" beschreibt einen Ablauf von 58 Min, gewünscht sind 40\. Schick 'edit' noch einmal/);
  assert.deepEqual(await am(id, TAG(3)), [vorher]);
  assert.match(await rufe(id, { action: "edit", date: TAG(3), durationMin: 40 }, { nurPruefen: true }), /Ablauf von 58 Min, gewünscht sind 40\. Sagt er Ja, schick mit durationMin auch den angepassten Ablauf/);

  const detail = "10 Min einlaufen, 3×5 Min an der Schwelle, 3 Min Trab, 8 Min auslaufen.";
  const ja = await rufe(id, { action: "edit", date: TAG(3), durationMin: 40, detail, arbeitMin: 15 });
  const [z] = await am(id, TAG(3));
  assert.deepEqual([z.durationMin, z.detail, z.arbeitMin], [40, detail, 15]);
  assert.doesNotMatch(ja, /Nichts geändert|nenn ihm diese Zahl/);
});

test("Chat: ein einfacher Text geht mit der neuen Dauer mit", { skip }, async () => {
  const id = await konto();
  await sae(id, TAG(3), { title: "Lockerer Dauerlauf", detail: "Ca. 50 Min locker im Grundlagenbereich, rund 8 km.", durationMin: 50, arbeitMin: null, sessionTyp: "z1z2" });
  const antwort = await rufe(id, { action: "edit", date: TAG(3), durationMin: 40 });
  const [z] = await am(id, TAG(3));
  assert.deepEqual([z.title, z.durationMin, z.detail], ["Lockerer Dauerlauf", 40, "Ca. 40 Min locker im Grundlagenbereich, rund 6.5 km."]);
  assert.match(antwort, /angepasst \(Beschreibung, Dauer\)/);
});

test("Chat: aendert sich nur die Gesamtdauer im Text, fragt niemand nach der Arbeitszeit", { skip }, async () => {
  const id = await konto();
  await sae(id, TAG(3), { detail: `${SCHWELLE} Ca. 55 Min.` });
  const antwort = await rufe(id, { action: "edit", date: TAG(3), durationMin: 57 });
  const [z] = await am(id, TAG(3));
  assert.deepEqual([z.durationMin, z.detail, z.arbeitMin], [57, `${SCHWELLE} Ca. 57 Min.`, 24]);
  assert.doesNotMatch(antwort, /arbeitMin|Nichts geändert/);
});

// ── DAS NETZ UNTER JEDEM SCHREIBEN ──────────────────────────────────────────

test("Netz: jeder der drei Schreibwege traegt die Dauer des Ablaufs ein", { skip }, async () => {
  const zeile = (n, mehr = {}) => ({ date: TAG(n), day: wochentag(TAG(n)), title: "Kurze Intervalle", detail: `${SERIEN} Ca. 40 Min.`, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchPlan: { sport: "cycling", steps: [] }, ...mehr });
  const passt = { title: "Dauerlauf", detail: "45 Min locker.", durationMin: 45, arbeitMin: null, sessionTyp: "z1z2", watchPlan: { sport: "running", steps: [] } };
  const wege = {
    setPlannedWorkout: async (id) => {
      const w = zeile(3);
      delete w.date;
      await repo.setPlannedWorkout(id, TAG(3), w);
      await repo.setPlannedWorkout(id, TAG(4), { ...w, ...passt });
    },
    replacePlannedWorkouts: (id) => repo.replacePlannedWorkouts(id, [zeile(3), zeile(4, passt)], TAG(3)),
    saeeStandardZeilen: (id) => repo.saeeStandardZeilen(id, [zeile(3), zeile(4, passt)]),
  };
  for (const [name, schreibe] of Object.entries(wege)) {
    const id = await konto();
    await schreibe(id);
    const [falsch] = await am(id, TAG(3)), [richtig] = await am(id, TAG(4));
    assert.deepEqual([falsch.durationMin, falsch.detail], [62, `${SERIEN} Ca. 62 Min.`], name);
    assert.deepEqual([richtig.durationMin, richtig.detail], [45, "45 Min locker."], name);
  }
});

test("Netz: dieselbe Beschreibung bleibt Wort fuer Wort, ausser die Dauer daneben war falsch", { skip }, async () => {
  const id = await konto();
  // Zwei Leerzeichen und ein Zeilenumbruch: was schon dasteht, putzt niemand (R-148).
  const eigen = "Ca.  45 Min locker,\n am Schluss auslaufen.";
  await sae(id, TAG(3), { title: "Dauerlauf", detail: eigen, durationMin: 45, arbeitMin: null, sessionTyp: "z1z2" });
  await repo.setPlannedWorkout(id, TAG(3), { day: wochentag(TAG(3)), title: "Dauerlauf", detail: eigen, durationMin: 46, sessionTyp: "z1z2", watchPlan: { sport: "running", steps: [] } });
  assert.deepEqual((await am(id, TAG(3))).map((z) => [z.durationMin, z.detail]), [[46, eigen]]);

  const text = `${SERIEN} Ca. 40 Min.`;
  await sae(id, TAG(4), { title: "Kurze Intervalle", detail: text, durationMin: 40, sessionTyp: "hit", watchPlan: { sport: "cycling", steps: [] } });
  await repo.setPlannedWorkout(id, TAG(4), { day: wochentag(TAG(4)), title: "Kurze Intervalle", detail: text, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchPlan: { sport: "cycling", steps: [] } });
  assert.deepEqual((await am(id, TAG(4))).map((z) => [z.durationMin, z.detail]), [[62, `${SERIEN} Ca. 62 Min.`]]);
});

// ── DER PLANER ──────────────────────────────────────────────────────────────

test("Planer: die Antwort des Modells kommt mit den richtigen Minuten heraus, bevor jemand die Woche rechnet", async (t) => {
  const { generatePlanFromKnowledge } = await import("../lib/phasePlan.ts");
  const { planFenster } = await import("../lib/planFenster.ts");
  const { GLM } = await import("../lib/llm/modelle.ts");
  const fenster = planFenster(new Date("2027-01-10T17:30:00Z"), "wochenplanung");
  const tag = (n) => new Date(Date.parse(`${fenster.von}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const workouts = [...Array(14).keys()].map((n) =>
    n === 2
      ? { date: tag(n), title: "Kurze Intervalle", detail: `${SERIEN} Ca. 40 Min.`, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchSport: "cycling" }
      : { date: tag(n), title: "Lockerer Lauf", detail: "45 Min locker.", durationMin: 45, sessionTyp: "z1z2", watchSport: "running" },
  );
  const echt = globalThis.fetch;
  t.after(() => (globalThis.fetch = echt));
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ workouts, currentPhase: { label: "Aufbau", focus: "Grundlage" }, macroOutlook: [] }) }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
  const r = await generatePlanFromKnowledge("Kontext", fenster, undefined, undefined, GLM, "medium");
  assert.equal(r.ok, true);
  assert.deepEqual([r.workouts[2].durationMin, r.workouts[2].detail], [62, `${SERIEN} Ca. 62 Min.`]);
  assert.deepEqual(r.workouts.filter((_, i) => i !== 2), workouts.filter((_, i) => i !== 2));
});

test("Planer: der Batch-Weg und die kleine Umplanung lesen ihre Antwort genauso", () => {
  const code = (datei) => readFileSync(new URL(`../lib/${datei}`, import.meta.url), "utf8");
  assert.match(code("planBatch.ts"), /function werteAus[\s\S]*parsed\?\.workouts \?\? \[\]\)\.map\(mitStimmigerDauer\)/);
  assert.match(code("umplanungAblauf.ts"), /tage: tage\.map\(mitStimmigerDauer\)/);
});
