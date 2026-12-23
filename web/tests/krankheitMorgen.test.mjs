// Die Morgennachricht fragt nach einer offenen Krankheit (22.12.2026, lib/krankheit.ts) —
// ueber den echten Ablauf, Modell und Telegram abgefangen: geprueft wird, was im Prompt steht.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:krank";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, healthMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
let prompts = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    prompts.push(JSON.stringify(body.messages ?? []));
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "Hoi Test, ist der Husten noch da?" }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50 } });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const VOR3 = shiftIsoDate(HEUTE, -3);

/** Schickt die Morgennachricht fuer ein Konto mit diesen Tagesdetails und gibt den Prompt zurueck. */
async function morgenPrompt(tage) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `krank-morgen-${id}@test.invalid`, name: "Morgen" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(990400 + konten.length) });
  for (const [date, tagesDetail] of tage) await db.insert(healthMetrics).values({ userId: id, date, source: "Manuell", tagesDetail });
  prompts = [];
  const r = await sendMorningBriefing(id, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(prompts.length > 0, "das Modell wurde nie gefragt");
  return prompts[0];
}
// Die Zeile im Zahlenblock, nicht die Anweisung, die sie nennt.
const ZEILE = /- Krankheit offen seit \d{4}-\d{2}-\d{2} \(/;

test("offener Husten von vor drei Tagen: die Frage steht im Zahlenblock", async () => {
  const p = await morgenPrompt([[VOR3, { symptome: { Husten: 2 } }]]);
  assert.match(p, ZEILE);
  assert.match(p, /Trainingspause — kuendige kein Training an/);
});

test("heute schon eingetragen oder gesund gemeldet: keine Frage", async () => {
  assert.doesNotMatch(await morgenPrompt([[VOR3, { symptome: { Husten: 2 } }], [HEUTE, { symptome: { Husten: 1 } }]]), ZEILE);
  assert.doesNotMatch(await morgenPrompt([[VOR3, { symptome: { Husten: 2 } }], [HEUTE, { symptomfrei: true }]]), ZEILE);
});
