// Der Bot arbeitet nur im privaten Chat (24.09.2026). Vorher liess sich eine
// GRUPPE per /link mit einem Konto verknuepfen, und der Coach haette dort
// Plan und Gesundheitswerte fuer alle Mitglieder lesbar hineingeschrieben.
// Echte (lokale) Datenbank, echter Handler; nur das Netz ist abgefangen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (!process.env[name]) process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-key";
process.env.SESSION_SECRET ??= "test-session-secret";

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, linkCodes } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");

const echtesFetch = globalThis.fetch;
const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto() {
  const [u] = await db.insert(users).values({ email: `privat-${randomUUID()}@example.invalid`, name: "Privat" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

async function mitNetz(arbeit) {
  const spur = { gesendet: [], modell: 0 };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("api.telegram.org/bot")) {
      if (u.endsWith("/sendMessage")) spur.gesendet.push(JSON.parse(init.body).text);
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.includes("openrouter.ai")) spur.modell++;
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await arbeit();
  } finally {
    globalThis.fetch = echtesFetch;
  }
  return spur;
}

const update = (chat, text) => ({ update_id: 1, message: { chat, text } });
const kopplung = (userId) =>
  db.select().from(connections).where(and(eq(connections.userId, userId), eq(connections.provider, "telegram")));

test("/link in einer Gruppe koppelt nichts — derselbe Code im privaten Chat schon", async () => {
  const userId = await konto();
  const code = `GR${randomUUID().slice(0, 6).toUpperCase()}`;
  await db.insert(linkCodes).values({ userId, channel: "telegram", code, expiresAt: new Date(Date.now() + 10 * 60_000) });

  const gruppe = { id: -1001234567890, type: "supergroup", title: "Laufgruppe" };
  const spurGruppe = await mitNetz(() => handleTelegramUpdate(update(gruppe, `/link ${code}`)));
  assert.equal((await kopplung(userId)).length, 0, "die Gruppe wurde mit dem Konto verknuepft");
  assert.equal(spurGruppe.gesendet.length, 1);
  assert.match(spurGruppe.gesendet[0], /nur im privaten Chat/);

  // Der Code war gueltig — sonst misst der Test oben nur einen ungueltigen Code.
  const privat = { id: 900_000_000 + Math.floor(Math.random() * 1_000_000), type: "private", first_name: "Test" };
  await mitNetz(() => handleTelegramUpdate(update(privat, `/link ${code}`)));
  const k = await kopplung(userId);
  assert.equal(k.length, 1, "im privaten Chat muss derselbe Code koppeln");
  assert.equal(k[0].externalId, String(privat.id));
});

test("eine Nachricht in einer Gruppe bleibt still — auch wenn die Gruppe (von frueher) gekoppelt waere", async () => {
  const userId = await konto();
  const gruppe = { id: -1009876543210, type: "group", title: "Familie" };
  await db.insert(connections).values({ userId, provider: "telegram", externalId: String(gruppe.id), meta: { chatId: gruppe.id } });
  const spur = await mitNetz(() => handleTelegramUpdate(update(gruppe, "Wie sieht mein Plan morgen aus?")));
  assert.equal(spur.gesendet.length, 0, "der Bot antwortet in eine Gruppe");
  assert.equal(spur.modell, 0, "fuer eine Gruppennachricht lief ein Modellaufruf");
});

test("ein Kanal wird wie eine Gruppe behandelt, ein privater Chat ohne Typ wie bisher", async () => {
  const kanal = await mitNetz(() => handleTelegramUpdate(update({ id: -1005555555555, type: "channel" }, "/start")));
  assert.match(kanal.gesendet[0] ?? "", /nur im privaten Chat/);
  const ohneTyp = await mitNetz(() => handleTelegramUpdate(update({ id: 900_111_222, first_name: "Alt" }, "/start")));
  assert.match(ohneTyp.gesendet[0] ?? "", /Sniixx-Coach/, "ohne Typ muss die normale Begruessung kommen");
});
