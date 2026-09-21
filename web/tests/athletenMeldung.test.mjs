// Der eine Zusteller fuer feste Meldungen an den Athleten (lib/athletenMeldung.ts):
// Telegram, sonst Mail, immer im Chat — gegen die lokale Datenbank, mit
// abgefangenem Netz (Telegram und Resend).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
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
const { users, athleteProfiles, coachMessages, sentNotifications, connections } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { meldeAthleten } = await import("../lib/athletenMeldung.ts");

const echtesFetch = globalThis.fetch;
const netz = { telegram: [], resend: [] };
globalThis.fetch = async (url, opt) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    netz.telegram.push({ url: u, body: JSON.parse(opt.body) });
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://api.resend.com/")) {
    netz.resend.push(JSON.parse(opt.body));
    return new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return echtesFetch(url, opt);
};

async function konto(name = "Mira Meldung") {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `meldung-${id}@test.invalid`, name });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const meldung = (n = 1) => ({
  kind: "test-meldung",
  dedupKey: `anlass-${n}`,
  text: `⚠️ Testmeldung **${n}**`,
  mail: (name) => ({ betreff: `Betreff ${n}`, text: `Hallo ${name ?? "du"} — Mail ${n}` }),
});
const chat = (id) => db.select().from(coachMessages).where(eq(coachMessages.userId, id));

test("ohne Telegram und ohne Mailversand: nur der Chat — und einmal je Anlass", async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
  const id = await konto();
  try {
    const r = await meldeAthleten(id, meldung());
    assert.equal(r.status, "nur-chat");
    assert.equal(r.kanal, "chat");
    const zeilen = await chat(id);
    assert.equal(zeilen.length, 1);
    assert.equal(zeilen[0].role, "assistant");
    assert.match(zeilen[0].content, /Testmeldung \*\*1\*\*/);

    const zwei = await meldeAthleten(id, meldung());
    assert.equal(zwei.status, "schon-gesendet");
    assert.equal((await chat(id)).length, 1, "derselbe Anlass stand ein zweites Mal im Chat");

    // Bestaetigt, nicht nur reserviert — sonst uebernimmt ein spaeterer Lauf.
    const [n] = await db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, "test-meldung")));
    assert.ok(n?.confirmedAt);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Mail, wenn kein Telegram da ist — mit dem Namen aus dem Konto", async () => {
  process.env.RESEND_API_KEY = "re_test_meldung";
  delete process.env.TELEGRAM_BOT_TOKEN;
  const id = await konto("Mira Meldung");
  try {
    netz.resend.length = 0;
    const r = await meldeAthleten(id, meldung(2));
    assert.equal(r.status, "gesendet", r.grund);
    assert.equal(r.kanal, "mail");
    assert.equal(netz.resend.length, 1);
    assert.deepEqual(netz.resend[0].to, [`meldung-${id}@test.invalid`]);
    assert.equal(netz.resend[0].subject, "Betreff 2");
    assert.match(netz.resend[0].text, /Hallo Mira Meldung/);
    assert.equal((await chat(id)).length, 1, "auch bei Mail steht die Meldung im Chat");
  } finally {
    delete process.env.RESEND_API_KEY;
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Telegram gewinnt vor Mail; scheitert Telegram, bleibt der Anlass frei", async () => {
  process.env.RESEND_API_KEY = "re_test_meldung";
  process.env.TELEGRAM_BOT_TOKEN = "123:test";
  const id = await konto();
  try {
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4711" });
    netz.telegram.length = 0;
    netz.resend.length = 0;
    const r = await meldeAthleten(id, meldung(3));
    assert.equal(r.status, "gesendet", r.grund);
    assert.equal(r.kanal, "telegram");
    assert.equal(netz.telegram.length, 1);
    assert.equal(netz.telegram[0].body.chat_id, 4711);
    assert.match(netz.telegram[0].body.text, /Testmeldung/);
    assert.equal(netz.resend.length, 0, "mit Telegram darf keine Mail rausgehen");

    // Telegram lehnt ab (500): Reservierung zurueck, naechster Lauf darf erneut.
    const gemerkt = globalThis.fetch;
    globalThis.fetch = async (url, opt) =>
      String(url).startsWith("https://api.telegram.org/")
        ? new Response(JSON.stringify({ ok: false, description: "kaputt" }), { status: 500, headers: { "content-type": "application/json" } })
        : gemerkt(url, opt);
    const fehl = await meldeAthleten(id, meldung(4));
    globalThis.fetch = gemerkt;
    assert.equal(fehl.status, "fehler");
    const offen = await db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.dedupKey, "anlass-4")));
    assert.equal(offen.length, 0, "nach dem Fehlschlag blieb die Reservierung stehen — der Anlass waere verbrannt");
    const wieder = await meldeAthleten(id, meldung(4));
    assert.equal(wieder.status, "gesendet");
    // Der Chat-Eintrag entsteht erst mit dem gelungenen Versand — nicht je Versuch.
    assert.equal((await chat(id)).filter((z) => /Testmeldung \*\*4\*\*/.test(z.content)).length, 1, "nach einem Fehlversuch stand die Meldung doppelt im Chat");
  } finally {
    delete process.env.RESEND_API_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
    await db.delete(users).where(eq(users.id, id));
  }
});
