// Der Hinweis zu Portionsgroessen (F-24, R-154, 23.12.2026).
//
// Bis dahin hing er an der Nachricht des Athleten und stand so im Verlauf: 15 Mal in der
// Produktion, auch unter dem Screenshot eines Trainingsplans. Er ist eine Anweisung an den
// Coach und gehoert nur in die Anfrage. Hier ueber den ganzen Weg: Webhook → Bild holen →
// Coach → Speicher, fuer Telegram und WhatsApp, mit Ersatz fuer beide Netze.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-fotohinweis";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.TELEGRAM_BOT_TOKEN = "123456:TEST-FOTO";
process.env.WHATSAPP_TOKEN = "test-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
process.env.WHATSAPP_APP_SECRET = "0".repeat(32);
delete process.env.OPENROUTER_PROVIDER;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { athleteProfiles, coachMessages, connections, rateLimits, users } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { handleWhatsAppUpdate } = await import("../lib/whatsapp.ts");
const { fotoNachricht, portionsHinweis, FOTO_OHNE_TEXT } = await import("../lib/fotoHinweis.ts");

const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
const bild = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { status: 200, headers: { "content-type": "image/jpeg" } });
const echtesFetch = globalThis.fetch;
let anfragen = [];
let verschickt = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  if (u.includes("openrouter.ai")) {
    anfragen.push(body);
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { role: "assistant", content: "Sieht gut aus." }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.includes("api.telegram.org/file/") || u.includes("lookaside.fbsbx.com")) return bild();
  if (u.endsWith("/getFile")) return json({ ok: true, result: { file_path: "photos/x.jpg" } });
  if (u.includes("graph.facebook.com") && u.includes("bild-1")) return json({ url: "https://lookaside.fbsbx.com/x", mime_type: "image/jpeg", file_size: 4 });
  verschickt.push(body);
  return json({ ok: true, result: { message_id: 1 }, messages: [{ id: `wamid.${randomUUID()}` }] });
};

const konten = [];
beforeEach(() => {
  anfragen = [];
  verschickt = [];
});
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
  await db.delete(users).where(inArray(users.id, konten));
});

let nummer = 41_790_000_000 + Math.floor(Math.random() * 9_000_000);
async function konto(provider, indexFingerCm) {
  const id = randomUUID();
  const extern = String(nummer++);
  konten.push(id);
  await db.insert(users).values({ id, email: `foto-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", indexFingerCm });
  await db.insert(connections).values({ userId: id, provider, externalId: extern });
  return { id, extern };
}
const gespeichert = async (id) =>
  (await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "user")))).map((z) => z.c);
const jetzt = () => Math.floor(Date.now() / 1000);

const wege = {
  telegram: (extern, caption) =>
    handleTelegramUpdate({ update_id: 1, message: { message_id: 1, date: jetzt(), chat: { id: Number(extern), type: "private" }, photo: [{ file_id: "f1", width: 10, height: 10 }], caption } }),
  "telegram als Datei": (extern, caption) =>
    handleTelegramUpdate({ update_id: 1, message: { message_id: 1, date: jetzt(), chat: { id: Number(extern), type: "private" }, document: { file_id: "f1", file_name: "foto.jpg", mime_type: "image/jpeg", file_size: 4 }, caption } }),
  whatsapp: (extern, caption) =>
    handleWhatsAppUpdate({ entry: [{ changes: [{ value: { messages: [{ from: extern, id: `wamid.ein.${randomUUID()}`, timestamp: String(jetzt()), type: "image", image: { id: "bild-1", mime_type: "image/jpeg", caption } }] } }] }] }),
};

for (const [name, schick] of Object.entries(wege)) {
  test(`${name}: gespeichert wird nur, was der Athlet schrieb — der Hinweis geht nur in die Anfrage`, async () => {
    const mit = await konto(name.split(" ")[0], 8.5);
    await schick(mit.extern, "Mein alter Plan");
    assert.deepEqual(await gespeichert(mit.id), ["Mein alter Plan"]);
    assert.equal(anfragen.length, 1);
    const letzte = JSON.stringify(anfragen[0].messages.at(-1));
    assert.match(letzte, /image_url/);
    assert.match(letzte, /Mein alter Plan/);
    assert.match(letzte, /Zeigefinger des Athleten ist 8\.5 cm lang/);
    assert.ok(verschickt.length > 0, "die Antwort ging hinaus");
    assert.doesNotMatch(JSON.stringify(verschickt), /Referenzmass|Zeigefinger/);
  });
}

test("F-24: ohne Bildunterschrift und ohne Mass: gespeichert wird der Platzhalter, sonst nichts", async () => {
  const ohne = await konto("telegram", null);
  await wege.telegram(ohne.extern, undefined);
  assert.deepEqual(await gespeichert(ohne.id), [FOTO_OHNE_TEXT]);
  assert.match(JSON.stringify(anfragen[0].messages.at(-1)), /kein Referenzmass/);
});

test("ein Text ohne Foto traegt keinen Hinweis", async () => {
  const k = await konto("telegram", 8.5);
  await handleTelegramUpdate({ update_id: 1, message: { message_id: 1, date: jetzt(), chat: { id: Number(k.extern), type: "private" }, text: "Wie war meine Woche insgesamt, und worauf soll ich achten?" } });
  assert.equal(anfragen.length, 1);
  assert.doesNotMatch(JSON.stringify(anfragen[0].messages.at(-1)), /Referenzmass|Zeigefinger/);
});

test("F-24: der Hinweis gilt ausdruecklich nur fuer ein Essensfoto — mit und ohne Mass", () => {
  for (const h of [portionsHinweis(8.5), portionsHinweis(null), portionsHinweis(undefined)]) {
    assert.match(h, /^<portionsmass>\nNUR wenn auf dem Foto Essen oder Trinken zu sehen ist:/);
    assert.match(h, /Zeigt es etwas anderes .*, gilt dieser Block nicht/s);
    assert.match(h, /nie/);
  }
  assert.match(portionsHinweis(8.5), /8\.5 cm/);
  assert.doesNotMatch(portionsHinweis(null), /cm lang/);
  assert.equal(fotoNachricht("  "), FOTO_OHNE_TEXT);
  assert.equal(fotoNachricht("Znacht"), "Znacht");
});
