// Die Planung haelt die Grenze von 100'000 Token in JEDEM Anlauf (R-137): der erste Versuch, die
// Wiederholung nach einer leeren Antwort, der Rueckfall auf das Gegenmodell, der zweite Vorschlag mit
// der Korrektur und der Batch. Gesendet wird ueber den echten Weg, nur das Netz ist ersetzt.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgres://localhost:1/keine";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test";
process.env.ANTHROPIC_API_KEY = "test";
process.env.LLM_BACKOFF_MS = "1";

const { generatePlanFromKnowledge, bauePlanRequest } = await import("../lib/phasePlan.ts");
const { starteBatch } = await import("../lib/llm/batch.ts");
const { schaetzeTokens, kuerzeTexte, MARKE_AELTER } = await import("../lib/llm/eingabeGrenze.ts");
const { route } = await import("../lib/modelRouting.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { planFenster } = await import("../lib/planFenster.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const GRENZE = STARTWERTE.kosten.eingabeMax;
const MODELL = route("plan", undefined, { fremdErlaubt: true }).model;
const FENSTER = planFenster(new Date("2026-12-26T12:00:00Z"));
const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const zeilen = (n, laenge) =>
  Array.from({ length: n }, (_x, i) => {
    const d = new Date(Date.UTC(2026, 11, 25) - i * 86_400_000);
    return `- ${WOCHENTAG[d.getUTCDay()]} ${d.toISOString().slice(0, 10)}: ${"x".repeat(laenge)}`;
  }).join("\n");
const GESCHUETZT = [
  "## Krankheitszeichen (gerechnet)\nFieber gestern: heute kein Training.",
  "## Beschwerden\nKnie links, offen seit 3 Tagen: keine Laufeinheit.",
  "## Wochenskelett (fest vereinbart, gilt dauerhaft)\nMittwoch frei.",
];
const KORREKTUR = "## Dein erster Vorschlag bricht feste Vorgaben\n- Mittwoch ist frei.\nErzeuge den GANZEN Plan noch einmal.";
// Ohne lesbare Sportart geht das ganze Trainingsdokument mit: der groesste Rahmen, den es gibt.
const KONTEXT = [GESCHUETZT[0], `## Letzte Trainings\n${zeilen(120, 500)}`, `## Gesundheitsdaten\n${zeilen(120, 300)}`, ...GESCHUETZT.slice(1)].join("\n\n");

const text = (c) => (typeof c === "string" ? c : c.map((x) => x.text ?? "").join(""));
/** Faengt alles ab, was hinausginge, und gibt die gesendeten Anfragen zurueck. */
async function gesendet(antwort, lauf) {
  const echt = globalThis.fetch;
  const alt = { log: console.log, warn: console.warn, error: console.error };
  const anfragen = [];
  for (const k of Object.keys(alt)) console[k] = () => {};
  globalThis.fetch = async (_url, init) => {
    const b = JSON.parse(init.body);
    anfragen.push(b);
    return antwort(b, anfragen.length);
  };
  try {
    await lauf();
  } finally {
    globalThis.fetch = echt;
    Object.assign(console, alt);
  }
  return anfragen;
}
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const leer = (b) => json({ model: b.model, provider: "T", choices: [{ message: { role: "assistant", content: "" }, finish_reason: "stop" }], usage: {} });

function pruefe(b, model, dabei) {
  const alles = [...(b.system ? [text(b.system)] : []), ...b.messages.map((m) => text(m.content))].join("\n");
  const t = schaetzeTokens(alles.length, model);
  assert.ok(t <= GRENZE, `${model}: ${t} Token`);
  assert.ok(t > GRENZE * 0.8, `${model}: nur ${t} Token, es wurde mehr gekuerzt als noetig`);
  for (const x of dabei) assert.ok(alles.includes(x), `fehlt: ${x.split("\n")[0]}`);
}

test("ohne Grenze waeren diese Anfragen zu gross", () => {
  const r = bauePlanRequest(KONTEXT, FENSTER, MODELL);
  assert.ok(schaetzeTokens(text(r.system).length + text(r.messages[0].content).length, MODELL) > GRENZE * 1.2);
});

test("beide Anlaeufe eines Laufs, auch mit der Korrektur des zweiten Vorschlags", async () => {
  for (const [kontext, dabei] of [[KONTEXT, GESCHUETZT], [`${KONTEXT}\n\n${KORREKTUR}`, [...GESCHUETZT, KORREKTUR]]]) {
    const anfragen = await gesendet(leer, () => generatePlanFromKnowledge(kontext, FENSTER, undefined, undefined, MODELL, "high", 100_000));
    assert.ok(anfragen.length >= 2, `nur ${anfragen.length} Anlauf`);
    for (const b of anfragen) pruefe(b, b.model, dabei);
  }
});

test("der Rueckfall auf das Gegenmodell sendet die gekuerzte Fassung", async () => {
  const anfragen = await gesendet(() => json({ error: { message: "kaputt", code: 502 } }, 502), () => generatePlanFromKnowledge(KONTEXT, FENSTER, undefined, undefined, MODELL, "high", 100_000));
  assert.ok(new Set(anfragen.map((b) => b.model)).size >= 2, `nur ${[...new Set(anfragen.map((b) => b.model))]}`);
  for (const b of anfragen) pruefe(b, b.model, GESCHUETZT);
});

test("der Batch-Weg: gekuerzt gesendet, oder gar nicht", async () => {
  const batch = (system) => gesendet(() => json({ id: "msgbatch_test", type: "message_batch" }), () =>
    starteBatch([{ customId: "plan", params: { ...bauePlanRequest(KONTEXT, FENSTER, "claude-sonnet-5", true), ...(system ? { system } : {}) } }]));
  const [a, ...rest] = await batch([{ type: "text", text: "Regeln. ".repeat(9_000) }]);
  assert.equal(rest.length, 0);
  pruefe(a.requests[0].params, "claude-sonnet-5", GESCHUETZT);
  // Anthropic zaehlt denselben Text als rund 60 % mehr Token. Das ganze Trainingsdokument passt dort
  // auch gekuerzt nicht unter die Grenze: dann geht nichts hinaus, und der bisherige Plan bleibt.
  await assert.rejects(batch(), { name: "EingabeZuGross" });
});

test("das Muster der Tageszeilen passt zu dem, was der Coach-Kontext wirklich schreibt", () => {
  const heute = todayIsoZurich();
  const vor = (n) => shiftIsoDate(heute, -n);
  for (const compact of [false, true]) {
    const text = buildAthleteContext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), performanceSettings: null, timezone: "Europe/Zurich", secondarySports: [] },
      memory: [],
      activities: Array.from({ length: 24 }, (_, n) => ({ id: `e${n}`, date: vor(n + 1), type: "Lauf", title: "Grundlage", source: "Garmin", durationMin: 40, distanceKm: 7, avgHr: 135 })),
      healthDays: Array.from({ length: 21 }, (_, n) => ({ date: vor(n), sleepHours: 7.6, restingHr: 48, hrv: 80, bodyBattery: null, stressScore: null })),
      races: [], plan: [], compact, tiefe: "voll",
    });
    const [neu] = kuerzeTexte([text], 1e9);
    const block = (t, name) => t.slice(t.indexOf(`\n## ${name}\n`) + 1).split("\n## ", 1)[0];
    for (const [name, da, weg] of [["Letzte Trainings", 1, 24], ["Gesundheitsdaten", 0, 20]]) {
      const [vorher, nachher] = [block(text, name), block(neu, name)];
      assert.ok(vorher.includes(` ${vor(weg)}:`), `${name}: der aelteste Tag stand da`);
      assert.ok(!nachher.includes(` ${vor(weg)}:`), `${name}: der aelteste Tag ist weg`);
      assert.ok(nachher.includes(` ${vor(da)}:`), `${name}: der neueste Tag bleibt`);
      assert.ok(nachher.includes(MARKE_AELTER), name);
    }
  }
});
