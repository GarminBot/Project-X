// Eine Antwort auf eine Freigabe in Telegram heisst „Ändern“ (Fynn, 01.11.2026:
// „wenn mir ein beitrag nicht gefällt, kann ich auf telegram sagen was mir
// nicht gefällt und er macht es dann neu?“) — lib/marketing/telegramBotAblauf.ts
// marketingAntwort, freigabeTelegram.ts freigabeZuNachricht.
//
//   - die Antwort des Admins auf die Freigabe-Nachricht geht mit ihrem Text als
//     Wunsch an die Rolle zurueck (wie „Ändern …“ auf der Seite): Status
//     abgelehnt + aenderungswunsch, die Nachricht ohne Knoepfe umgeschrieben,
//     eine Bestaetigung als Antwort darunter
//   - auch eine Antwort auf eines der Bilder: meldeWartende vermerkt ihre Nummern
//   - nur der Bot, der gesendet hat — die Nummern zaehlen je Bot
//   - nur ein Admin, nur privat, nur eine wartende Freigabe; ein blosses Ja oder
//     Nein entscheidet nichts (dafuer die Knoepfe)
//   - der Coach-Bot (alte Nachrichten, Ersatzweg): dieselbe Regel, und die
//     Antwort erreicht den Coach nicht
//
// Gegen die lokale Datenbank, Telegram abgefangen (zwei Platzhalter-Schluessel).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");

const MK = `7000000011:MarketingAntwortTest${"A".repeat(15)}`;
const CO = `7000000012:CoachAntwortTest${"B".repeat(19)}`;
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.APP_URL = "https://app.test";
process.env.SESSION_SECRET = "test-session-secret-marketing-antwort";
process.env.TELEGRAM_BOT_TOKEN = CO;
process.env.MARKETING_TELEGRAM_BOT_TOKEN = MK;

// ── Telegram abfangen ───────────────────────────────────────────────────────
const netz = { aufrufe: [], regel: null };
let naechsteId = 7000;
const json = (daten, status = 200) => new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json" } });
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (!url.includes("api.telegram.org")) {
    netz.aufrufe.push({ bot: "kein-telegram", methode: url, body: {} });
    return new Response("gesperrt im Test", { status: 599 });
  }
  let body = {};
  try {
    body = JSON.parse(init?.body ?? "{}");
  } catch {
    body = {};
  }
  const eintrag = { bot: url.includes(MK) ? "marketing" : url.includes(CO) ? "coach" : "anderer", methode: url.split("/").pop(), body };
  netz.aufrufe.push(eintrag);
  const eigen = netz.regel?.(eintrag, url);
  if (eigen) return eigen;
  return json({ ok: true, result: { message_id: naechsteId++ } });
};

// ── Alle Importe VOR dem ersten test() ──────────────────────────────────────
globalThis.__nachAntwort = [];
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { and, eq, inArray, like } = await import("drizzle-orm");
const F = await import("../lib/marketing/freigabeTelegram.ts");
const B = await import("../lib/marketing/telegramBot.ts");
const A = await import("../lib/marketing/telegramBotAblauf.ts");
const T = await import("../lib/telegram.ts");
const route = await import("../app/api/marketing/telegram/route.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");

const MARKER = `MkAntw${randomUUID().slice(0, 6)}`;
const ADMIN_TG = 8_700_000_000 + Math.floor(Math.random() * 99_999_999);
const FREMD_TG = ADMIN_TG + 1;
const angelegt = { users: [], aktionen: [], updates: [] };
let sperreFrei = null;
let alt = 0;
let naechsteNachricht = 300;

/** Eine wartende Aktion. Sehr alt angelegt, damit sie unter den ersten FREIGABEN_JE_TAKT einer Runde ist. */
async function neueAktion(extra = {}) {
  const [a] = await db
    .insert(S.marketingAktionen)
    .values({
      rolle: "lebenszyklus",
      typ: "aufgabe.produkt",
      nutzlast: { was: `Antwort ${MARKER}`, warum: "Test der Antwort auf eine Freigabe.", entwurf: "" },
      titel: `Antwort ${MARKER}`,
      begruendung: "Test der Antwort auf eine Freigabe",
      stufe: 3,
      status: "wartet",
      createdAt: new Date(Date.UTC(2000, 0, 1) + alt++ * 1000),
      ...extra,
    })
    .returning();
  angelegt.aktionen.push(a.id);
  return a;
}
const zweiEigeneFolien = () => ({
  rolle: "social",
  typ: "instagram.beitrag",
  nutzlast: {
    folien: [
      { vorlage: "eigen", bild: randomUUID(), titel: `Folie eins ${MARKER}`, text: "Dein Plan kennt deine Nacht." },
      { vorlage: "eigen", bild: randomUUID(), titel: `Folie zwei ${MARKER}`, text: "Und deinen Kalender." },
    ],
    beschriftung: "Test",
    geplantFuer: null,
  },
});
const zeile = async (id) => (await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, id)))[0];
/** Eine Antwort (Reply) im Chat auf die Nachricht `aufId`. */
const antwort = (chatId, aufId, text, type = "private") => ({
  update_id: 920_000_000 + Math.floor(Math.random() * 9_999_999),
  message: { message_id: naechsteNachricht++, chat: { id: chatId, type }, text, reply_to_message: { message_id: aufId } },
});
const anfrage = (update, geheimnis) =>
  new Request("https://app.test/api/marketing/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", ...(geheimnis ? { "x-telegram-bot-api-secret-token": geheimnis } : {}) },
    body: JSON.stringify(update),
  });
/** Schickt ein Update durch die echte Route des Marketing-Bots und fuehrt danach aus, was sie in after() eingeplant hat. */
async function durchDieRoute(update) {
  angelegt.updates.push(String(update.update_id));
  globalThis.__nachAntwort.length = 0;
  const r = await route.POST(anfrage(update, B.marketingWebhookGeheimnis()));
  for (const f of globalThis.__nachAntwort.splice(0)) await f();
  return r;
}
const gesendet = (bot) => netz.aufrufe.filter((e) => e.bot === bot && e.methode === "sendMessage");

before(async () => {
  sperreFrei = await marketingExklusiv();
  const admin = randomUUID();
  const fremd = randomUUID();
  await db.insert(S.users).values([
    { id: admin, email: `${MARKER.toLowerCase()}-admin@test.local`, name: `Admin ${MARKER}` },
    { id: fremd, email: `${MARKER.toLowerCase()}-fremd@test.local`, name: `Fremd ${MARKER}` },
  ]);
  await db.insert(S.athleteProfiles).values([
    { userId: admin, role: "admin", coachIntroCompleted: true },
    { userId: fremd, role: "athlete", coachIntroCompleted: true },
  ]);
  await db.insert(S.connections).values([
    { userId: admin, provider: "telegram", externalId: String(ADMIN_TG) },
    { userId: fremd, provider: "telegram", externalId: String(FREMD_TG) },
  ]);
  angelegt.users.push(admin, fremd);
  vergissBetreiber();
});

after(async () => {
  if (angelegt.aktionen.length) await db.delete(S.marketingAktionen).where(inArray(S.marketingAktionen.id, angelegt.aktionen));
  await db.delete(S.marketingAktionen).where(like(S.marketingAktionen.titel, `%${MARKER}%`));
  if (angelegt.updates.length) {
    await db.delete(S.verarbeiteteUpdates).where(and(eq(S.verarbeiteteUpdates.quelle, "telegram-marketing"), inArray(S.verarbeiteteUpdates.updateId, angelegt.updates)));
  }
  if (angelegt.users.length) await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  vergissBetreiber();
  globalThis.fetch = echtesFetch;
  delete globalThis.__nachAntwort;
  await sperreFrei?.();
});

// ── Marketing-Bot ───────────────────────────────────────────────────────────

test("Marketing-Bot: die Antwort des Admins auf eine Freigabe geht mit ihrem Text als Wunsch an die Rolle zurueck", async () => {
  const a = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6101, bot: "marketing" } });
  netz.aufrufe.length = 0;
  const update = antwort(ADMIN_TG, 6101, "Kürzer, und ohne Emoji bitte.");
  const r = await durchDieRoute(update);
  assert.equal(r.status, 200);
  const z = await zeile(a.id);
  assert.equal(z.status, "abgelehnt", "zurueck an die Rolle heisst: diese Fassung ist abgelehnt");
  assert.equal(z.aenderungswunsch, "Kürzer, und ohne Emoji bitte.", "der Text der Antwort ist der Wunsch");
  assert.equal(z.entschiedenVon, "du");
  const edit = netz.aufrufe.find((e) => e.methode === "editMessageText");
  assert.equal(edit?.bot, "marketing", "umgeschrieben ueber den Bot, der gesendet hat");
  assert.equal(edit.body.message_id, 6101);
  assert.match(edit.body.text, /✎ Zurück an die Rolle: „Kürzer, und ohne Emoji bitte\.“/);
  assert.deepEqual(edit.body.reply_markup, { inline_keyboard: [] }, "die Knoepfe sind weg");
  const [bestaetigung, ...mehr] = gesendet("marketing");
  assert.equal(mehr.length, 0, "genau eine Nachricht zurueck");
  assert.match(bestaetigung.body.text, /Geht mit deinem Wunsch zurück an die Rolle\. Sie überarbeitet den Vorschlag bei ihrem nächsten Lauf\./);
  assert.equal(bestaetigung.body.reply_parameters?.message_id, update.message.message_id, "als Antwort auf seine Nachricht");
  assert.ok(!netz.aufrufe.some((e) => e.bot !== "marketing"), "der Coach-Bot und kein Modell kommen vor");
});

test("auch die Antwort auf eines der Bilder zaehlt — meldeWartende vermerkt ihre Nummern, und jede Freigabe sagt, wie es geht", async () => {
  netz.regel = (e) => (e.methode === "sendMediaGroup" ? json({ ok: true, result: [{ message_id: 6201 }, { message_id: 6202 }] }) : null);
  try {
    const a = await neueAktion(zweiEigeneFolien());
    netz.aufrufe.length = 0;
    await F.meldeWartende();
    const z = await zeile(a.id);
    assert.equal(z.telegram.bot, "marketing");
    assert.equal(z.telegram.bilderGezeigt, true);
    assert.deepEqual(z.telegram.bilderIds, [6201, 6202], "die Nummern der Bild-Nachrichten stehen am Vermerk");
    const freigabe = netz.aufrufe.find((e) => e.methode === "sendMessage" && JSON.stringify(e.body).includes(a.id));
    assert.ok(freigabe.body.text.endsWith(F.ANTWORT_HINWEIS), "unter jeder neuen Freigabe steht, dass eine Antwort sie aendert");

    netz.aufrufe.length = 0;
    // meldeWartende schreibt dem ersten Admin mit Telegram — in einer lokalen Datenbank nicht zwingend diesem.
    await durchDieRoute(antwort(z.telegram.chatId, 6202, "Das zweite Bild ist zu dunkel."));
    const nach = await zeile(a.id);
    assert.equal(nach.status, "abgelehnt");
    assert.equal(nach.aenderungswunsch, "Das zweite Bild ist zu dunkel.");
    const edit = netz.aufrufe.find((e) => e.methode === "editMessageText");
    assert.equal(edit?.body.message_id, z.telegram.messageId, "umgeschrieben wird die Freigabe, nicht das Bild");
    assert.ok(!edit.body.text.includes(F.ANTWORT_HINWEIS), "nach dem Entscheid steht der Hinweis nicht mehr da");
  } finally {
    netz.regel = null;
  }
});

test("die Nummern zaehlen je Bot — dieselbe Nummer im anderen Bot ist keine Antwort auf die Freigabe", async () => {
  // Eine alte Freigabe ohne Vermerk kam ueber den Coach-Bot.
  const coach = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6301 } });
  netz.aufrufe.length = 0;
  await durchDieRoute(antwort(ADMIN_TG, 6301, "Anders bitte."));
  assert.equal((await zeile(coach.id)).status, "wartet", "im Marketing-Bot meint 6301 eine andere Nachricht");
  assert.equal(gesendet("marketing")[0]?.body.text.startsWith(A.ANTWORT_ADMIN), true, "die gewohnte Antwort");

  const marketing = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6302, bot: "marketing" } });
  assert.equal(await A.marketingAntwort(ADMIN_TG, 6302, "Anders bitte.", "coach"), null, "im Coach-Bot meint 6302 eine andere Nachricht");
  assert.equal((await zeile(marketing.id)).status, "wartet");
  assert.equal(await A.marketingAntwort(ADMIN_TG, 6399, "Anders bitte.", "marketing"), null, "keine Freigabe unter dieser Nummer");

  // Dieselbe Nummer im Chat einer anderen Person (etwa eines zweiten Admins) meint dort eine andere Nachricht.
  const anderswo = await neueAktion({ telegram: { chatId: FREMD_TG, messageId: 6303, bot: "marketing" } });
  assert.equal(await A.marketingAntwort(ADMIN_TG, 6303, "Anders bitte.", "marketing"), null, "die Nummer zaehlt nur im eigenen Chat");
  assert.equal((await zeile(anderswo.id)).status, "wartet");
});

test("nur ein Admin, nur privat, nur eine wartende Freigabe", async () => {
  // Ein Nicht-Admin — selbst wenn eine Freigabe in seinem Chat stuende.
  const fremd = await neueAktion({ telegram: { chatId: FREMD_TG, messageId: 6401, bot: "marketing" } });
  netz.aufrufe.length = 0;
  await durchDieRoute(antwort(FREMD_TG, 6401, "Mach das anders."));
  assert.equal((await zeile(fremd.id)).status, "wartet", "ein Nicht-Admin entscheidet nichts");
  assert.equal(netz.aufrufe.length, 0, "und bekommt keine Antwort");
  assert.equal(await A.marketingAntwort(FREMD_TG, 6401, "Mach das anders.", "marketing"), null);

  // In einer Gruppe — auch vom Admin.
  const gruppe = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6402, bot: "marketing" } });
  await durchDieRoute({ ...antwort(-100_555, 6402, "Mach das anders.", "group") });
  assert.equal((await zeile(gruppe.id)).status, "wartet");
  assert.equal(netz.aufrufe.length, 0, "in Gruppen kein Wort");

  // Schon entschieden: nichts aendert sich, der Admin liest, was daraus wurde.
  const vorbei = await neueAktion({ status: "freigegeben", telegram: { chatId: ADMIN_TG, messageId: 6403, bot: "marketing" } });
  await durchDieRoute(antwort(ADMIN_TG, 6403, "Doch lieber anders."));
  const z = await zeile(vorbei.id);
  assert.equal(z.status, "freigegeben");
  assert.equal(z.aenderungswunsch, null);
  assert.match(gesendet("marketing").at(-1).body.text, /^Schon entschieden: freigegeben\.$/);
  assert.ok(!netz.aufrufe.some((e) => e.methode === "editMessageText"), "eine entschiedene Freigabe wird nicht umgeschrieben");
});

test("ein blosses Ja oder Nein als Antwort entscheidet nichts — dafuer sind die Knoepfe da", async () => {
  const a = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6501, bot: "marketing" } });
  for (const kurz of ["Ja", "nein!", "ok", "Nei."]) {
    netz.aufrufe.length = 0;
    await durchDieRoute(antwort(ADMIN_TG, 6501, kurz));
    const z = await zeile(a.id);
    assert.equal(z.status, "wartet", `„${kurz}“ entscheidet nichts`);
    assert.equal(z.aenderungswunsch, null);
    assert.deepEqual(gesendet("marketing").map((e) => e.body.text), [A.NUR_JA_NEIN_TEXT], `„${kurz}“: der Hinweis auf die Knoepfe`);
  }
  // Ein Befehl als Antwort ist auch keiner — wie im Coach-Bot.
  netz.aufrufe.length = 0;
  await durchDieRoute(antwort(ADMIN_TG, 6501, "/start"));
  assert.equal((await zeile(a.id)).status, "wartet", "„/start“ als Antwort entscheidet nichts");
  assert.ok(gesendet("marketing")[0]?.body.text.startsWith(A.ANTWORT_ADMIN), "sondern bekommt die gewohnte Antwort");
  // Ein Satz, der mit Ja anfaengt, ist ein Wunsch.
  await durchDieRoute(antwort(ADMIN_TG, 6501, "Ja, aber mit einem echten Foto."));
  assert.equal((await zeile(a.id)).aenderungswunsch, "Ja, aber mit einem echten Foto.");
});

test("ohne Antwort auf eine Freigabe: der Admin liest den Satz mit dem Hinweis aufs Antworten", async () => {
  netz.aufrufe.length = 0;
  await durchDieRoute({ update_id: 930_000_000 + Math.floor(Math.random() * 9_999_999), message: { message_id: naechsteNachricht++, chat: { id: ADMIN_TG, type: "private" }, text: "Hallo" } });
  const [n] = gesendet("marketing");
  assert.ok(n.body.text.startsWith(A.ANTWORT_ADMIN));
  assert.match(A.ANTWORT_ADMIN, /antworte direkt auf seine Nachricht/);
  assert.match(n.body.text, /\/admin\/marketing\/freigaben/);
});

// ── Coach-Bot (alte Nachrichten, Ersatzweg) ─────────────────────────────────

test("Coach-Bot: die Antwort auf eine Freigabe, die ueber ihn kam, geht an die Rolle — nicht an den Coach", async () => {
  const a = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6601 } });
  netz.aufrufe.length = 0;
  const update = antwort(ADMIN_TG, 6601, "Mehr Bezug zur Schweiz.");
  await T.handleTelegramUpdate(update);
  const z = await zeile(a.id);
  assert.equal(z.status, "abgelehnt");
  assert.equal(z.aenderungswunsch, "Mehr Bezug zur Schweiz.");
  assert.deepEqual(
    netz.aufrufe.map((e) => [e.methode, e.bot]).sort(),
    [
      ["editMessageText", "coach"],
      ["sendMessage", "coach"],
    ],
    "umgeschrieben und bestaetigt ueber den Coach-Bot — kein Modell, kein Tippen",
  );
  const bestaetigung = gesendet("coach")[0];
  assert.match(bestaetigung.body.text, /Geht mit deinem Wunsch zurück an die Rolle\./);
  assert.equal(bestaetigung.body.reply_parameters?.message_id, update.message.message_id);
});

test("Coach-Bot: eine Antwort auf eine Freigabe des Marketing-Bots ist dort keine — sie bleibt wartend", async () => {
  const a = await neueAktion({ telegram: { chatId: ADMIN_TG, messageId: 6602, bot: "marketing" } });
  assert.equal(await A.marketingAntwort(ADMIN_TG, 6602, "Mehr Bezug zur Schweiz.", "coach"), null);
  assert.equal((await zeile(a.id)).status, "wartet");
});
