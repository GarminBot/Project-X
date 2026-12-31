// Eine Rueckmeldung je Einheit — auch wenn die Zweitquelle WAEHREND der
// ersten Rueckmeldung hereinkommt.
//
// Erich, 16.09. und 06.10.2026: zwei verschiedene Rueckmeldungen zur selben
// Einheit in derselben Minute (eine kuerzte die Intervalle, die andere strich
// sie). Der Mechanismus: Lauf A reserviert die Garmin-Zeile und schreibt die
// Rueckmeldung; noch bevor die Notiz steht, kommt die Strava-Kopie herein. Lauf
// B sieht die Einheit als offen, kann nur die Strava-Zeile reservieren — und
// schrieb mit dieser einen Zeile eine zweite Rueckmeldung.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:teilreservierung";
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
const { users, athleteProfiles, activities, coachMessages, connections } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { currentTimeIn } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
let modellAufrufe = 0;
let telegram = 0;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    modellAufrufe++;
    const body = JSON.parse(init?.body ?? "{}");
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "ZWEITE RUECKMELDUNG" }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    telegram++;
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

function zoneAmTag() {
  const kandidaten = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"];
  const z = kandidaten.find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  if (!z) throw new Error("keine Zeitzone mit Tag gefunden");
  return z;
}

const HEUTE = new Date().toISOString().slice(0, 10);

async function erichMitZweiQuellen() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `teilres-${id}@test.invalid`, name: "Erich" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: zoneAmTag() });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "990301" });
  const lauf = { userId: id, type: "Lauf", title: "Bakken", date: HEUTE, distanceKm: 12.4, durationMin: 64, avgHr: 141, startedAt: `${HEUTE} 11:36:46` };
  // Lauf A haelt die Garmin-Zeile: reserviert, die Notiz steht noch nicht.
  const [g] = await db.insert(activities).values({ ...lauf, source: "Garmin", externalId: `g-${randomUUID()}`, garminDetailAt: new Date(), coachNoteClaimedAt: new Date() }).returning({ id: activities.id });
  // Die Kopie aus Apple Health kommt gerade herein.
  const [s] = await db.insert(activities).values({ ...lauf, type: "Lauf", source: "Apple Health", externalId: `a-${randomUUID()}`, startedAt: `${HEUTE}T11:36:46Z` }).returning({ id: activities.id });
  return { id, garmin: g.id, kopie: s.id };
}

const zeile = async (aid) => (await db.select().from(activities).where(eq(activities.id, aid)))[0];
const coachNachrichten = async (uid) =>
  db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));

test("Zweitquelle waehrend der ersten Rueckmeldung: keine zweite Rueckmeldung, die Reservierung wird freigegeben", async () => {
  const { id, garmin, kopie } = await erichMitZweiQuellen();
  modellAufrufe = 0;
  telegram = 0;
  await sendPostWorkoutFeedback(id);
  assert.equal(modellAufrufe, 0, "es entstand eine zweite Rueckmeldung zur selben Einheit");
  assert.equal(telegram, 0);
  assert.equal((await coachNachrichten(id)).length, 0);
  assert.equal((await zeile(kopie)).coachNoteClaimedAt, null, "die Kopie bleibt nicht reserviert liegen");
  assert.ok((await zeile(garmin)).coachNoteClaimedAt, "die Reservierung von Lauf A bleibt unberuehrt");
});

test("ist Lauf A fertig, erbt die Kopie seine Notiz — ohne Modell und ohne Nachricht", async () => {
  const { id, garmin, kopie } = await erichMitZweiQuellen();
  await db.update(activities).set({ coachNote: "Die fuenf Bloecke sitzen sauber." }).where(eq(activities.id, garmin));
  modellAufrufe = 0;
  telegram = 0;
  await sendPostWorkoutFeedback(id);
  assert.equal(modellAufrufe, 0);
  assert.equal(telegram, 0);
  assert.equal((await zeile(kopie)).coachNote, "Die fuenf Bloecke sitzen sauber.");
});
