// Die Morgen-Karte (26.09.2026): die vier Items der Morgennachricht zum
// Antippen, in Telegram Schritt fuer Schritt, im Web-Chat als vier Zeilen.
//
// Gemeldet: *„bei der morgennachricht hat er wieder die 4 sachen mit 1-5
// gefragt, ich konnte aber keine knöpfe drücken"* — der Coach fragte in einem
// Satz, man musste tippen (57 Mal gefragt, an 6 Tagen beantwortet).
//
// Geprueft: die reinen Bausteine, die Morgennachricht ueber den echten Ablauf
// (Modell und Telegram abgefangen), der Versand der Karte, jeder Tipp bis in
// die Datenbank und die Regel, welcher Morgen noch offen ist.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:morgen";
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
const { users, athleteProfiles, connections, coachMessages, healthMetrics } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { leseMarker, strippeMarker, ohneCodeMarker } = await import("../lib/chatMarker.ts");
const T = await import("../lib/telegramTasten.ts");
const { morgenKarteOffen, morgenStand } = await import("../lib/morgenCheck.ts");
const { ladeMorgenStand } = await import("../lib/morgenKarteSpeichern.ts");
const { fragtNach, schnellAntwort } = await import("../lib/engines/quickReply.ts");
const { handleTelegramUpdate, sendMessage } = await import("../lib/telegram.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

// ── Netz ────────────────────────────────────────────────────────────────────

const MORGEN_TEXT = "Hoi Test, 7.8 h geschlafen, Ruhepuls 48 — gut. Heute 45 Min locker.";
const echtesFetch = globalThis.fetch;
let aufrufe = [];
let karteAblehnen = false;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: MORGEN_TEXT }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    const rumpf = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    aufrufe.push({ methode, rumpf });
    if (karteAblehnen && methode === "sendMessage" && rumpf.reply_markup) return json({ ok: false, description: "Bad Request: abgelehnt" }, 400);
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoIn("Europe/Zurich");

async function athlet(chatId) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `morgen-${id}@test.invalid`, name: "Morgen" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
  return id;
}
let updateId = 7_000_000;
function tipp(chatId, daten) {
  updateId++;
  return {
    update_id: updateId,
    callback_query: {
      id: `cb${updateId}`,
      from: { id: chatId },
      data: daten,
      message: { message_id: 55, date: Math.floor(Date.now() / 1000) - 20, chat: { id: chatId, type: "private" }, reply_markup: T.morgenTasten(HEUTE, []) },
    },
  };
}
const manuell = async (uid, datum) =>
  (await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, uid), eq(healthMetrics.source, "Manuell"), eq(healthMetrics.date, datum))))[0];

// ── Rein ───────────────────────────────────────────────────────────────────

test("Marker: gelesen, fuer WhatsApp als die Frage von frueher, fuers Modell weg", () => {
  const roh = `Guten Morgen.\n\n[[morgencheck: ${HEUTE}]]`;
  const m = leseMarker(roh);
  assert.equal(m.morgenCheck, HEUTE);
  assert.equal(m.text, "Guten Morgen.");
  assert.equal(strippeMarker(roh), "Guten Morgen.\n\nKurz in Zahlen von 1 bis 5: Müdigkeit, Muskelkater, Stress, Motivation?");
  assert.equal(ohneCodeMarker(roh), "Guten Morgen.");
  const f = T.telegramFassung(roh, "https://sniixx.com");
  assert.equal(f.text, "Guten Morgen.", "die Frage steht nicht ausgeschrieben unter der Morgennachricht — die Karte kommt eigens");
  assert.equal(f.tastatur, null);
  assert.equal(f.morgenDatum, HEUTE);
});

test("Karte: Frage, Skala und bisherige Werte je Schritt — der Fortschritt steht im Knopf", () => {
  assert.equal(T.morgenFrage([]), "Kurz in Zahlen (1/4): **Müdigkeit?**\n1 = ausgeruht · 5 = erschöpft");
  assert.equal(T.morgenFrage([2, 3]), "Kurz in Zahlen (3/4): **Stress?**\n1 = entspannt · 5 = extrem\n\nMüdigkeit 2 · Muskelkater 3");
  assert.equal(T.morgenFrage([2, 3, 2]), "Kurz in Zahlen (4/4): **Motivation?**\n1 = keine Lust · 5 = brennt\n\nMüdigkeit 2 · Muskelkater 3 · Stress 2");
  assert.deepEqual(
    T.morgenTasten("2026-09-26", [2, 3]).inline_keyboard[0].map((k) => k.callback_data),
    ["m:2026-09-26:231", "m:2026-09-26:232", "m:2026-09-26:233", "m:2026-09-26:234", "m:2026-09-26:235"],
  );
  assert.equal(
    T.morgenNotiert({ muedigkeit: 2, muskelkater: 3, stress: 2, motivation: 4 }),
    "✓ Notiert: Müdigkeit 2 · Muskelkater 3 · Stress 2 · Motivation 4",
  );
  assert.deepEqual(T.leseTastenDaten("m:2026-09-26:2324"), { art: "morgen", datum: "2026-09-26", werte: [2, 3, 2, 4] });
  for (const d of ["m:2026-09-26:6", "m:2026-09-26:23456", "m:26.09.:1", "m:2026-09-26:"]) assert.equal(T.leseTastenDaten(d), null, d);
});

test("offen sind heute und die zwei Tage davor — in der Zeitzone des Athleten", () => {
  assert.equal(morgenKarteOffen("2026-09-26", "2026-09-26"), true);
  assert.equal(morgenKarteOffen("2026-09-24", "2026-09-26"), true);
  assert.equal(morgenKarteOffen("2026-09-23", "2026-09-26"), false);
  assert.equal(morgenKarteOffen("2026-09-27", "2026-09-26"), false, "kein Morgen aus der Zukunft");
  assert.equal(morgenKarteOffen("2026-02-28", "2026-03-02"), true, "ueber den Monatswechsel");
});

test("Stand: Stress kommt aus dem Stress-Wert zurueck (1-10 → 1-5)", () => {
  assert.deepEqual(morgenStand({ muedigkeit: 2, muskelkater: 3, motivation: 4 }, 4), { muedigkeit: 2, muskelkater: 3, motivation: 4, stress: 2 });
  assert.equal(morgenStand({}, 7).stress, 4, "getippt als 7/10 → gerundet 4");
  assert.deepEqual(morgenStand(null, null), {});
});

test("ein „ok“ auf die Karte ist eine Antwort fuer den Coach, keine Quittung", () => {
  const nachricht = `Guten Morgen.\n\n[[morgencheck: ${HEUTE}]]`;
  assert.equal(fragtNach(nachricht), true);
  assert.equal(schnellAntwort("ok", { activities: [] }, nachricht), null);
});

// ── Versand und Tipps ──────────────────────────────────────────────────────

test("Versand: die Morgennachricht, dann die Karte als eigene Nachricht — scheitert die Karte, bleibt es dabei", async () => {
  aufrufe = [];
  await sendMessage(990301, `Guten Morgen.\n\n[[morgencheck: ${HEUTE}]]`);
  const gesendet = aufrufe.filter((a) => a.methode === "sendMessage");
  assert.equal(gesendet.length, 2);
  assert.equal(gesendet[0].rumpf.text, "Guten Morgen.");
  assert.equal(gesendet[0].rumpf.reply_markup, undefined);
  assert.match(gesendet[1].rumpf.text, /^Kurz in Zahlen \(1\/4\): <b>Müdigkeit\?<\/b>/);
  assert.deepEqual(gesendet[1].rumpf.reply_markup.inline_keyboard[0].map((k) => k.callback_data), [1, 2, 3, 4, 5].map((n) => `m:${HEUTE}:${n}`));

  // lib/deliver.ts wiederholt bei einem Fehler die GANZE Zustellung — die
  // Karte darf deshalb nie werfen, sonst kaeme die Morgennachricht doppelt.
  aufrufe = [];
  karteAblehnen = true;
  try {
    await sendMessage(990301, `Guten Morgen.\n\n[[morgencheck: ${HEUTE}]]`);
  } finally {
    karteAblehnen = false;
  }
  assert.equal(aufrufe.filter((a) => a.methode === "sendMessage" && !a.rumpf.reply_markup).length, 1, "die Morgennachricht genau einmal");
});

test("vier Tipps: jedes Item sofort gespeichert, die Karte schaltet weiter, am Ende der Haken", async () => {
  const chat = 990302;
  const uid = await athlet(chat);
  const schritte = [
    ["2", "(2/4)", { muedigkeit: 2 }],
    ["23", "(3/4)", { muedigkeit: 2, muskelkater: 3 }],
    ["232", "(4/4)", { muedigkeit: 2, muskelkater: 3 }],
    ["2324", null, { muedigkeit: 2, muskelkater: 3, motivation: 4 }],
  ];
  for (const [ziffern, weiter, erwartet] of schritte) {
    aufrufe = [];
    await handleTelegramUpdate(tipp(chat, `m:${HEUTE}:${ziffern}`));
    assert.deepEqual(aufrufe.map((a) => a.methode), ["answerCallbackQuery", "editMessageText"], ziffern);
    const edit = aufrufe[1].rumpf;
    if (weiter) {
      assert.ok(edit.text.startsWith(`Kurz in Zahlen ${weiter}`), edit.text);
      assert.equal(edit.reply_markup.inline_keyboard[0][0].callback_data, `m:${HEUTE}:${ziffern}1`);
    } else {
      assert.equal(edit.text, "✓ Notiert: Müdigkeit 2 · Muskelkater 3 · Stress 2 · Motivation 4");
      assert.deepEqual(edit.reply_markup, { inline_keyboard: [] });
    }
    const zeile = await manuell(uid, HEUTE);
    assert.deepEqual(zeile.morgenCheck, erwartet, `nach ${ziffern}`);
  }
  // Stress wie beim Werkzeug des Coachs: als Stress-Wert 1-10.
  assert.equal((await manuell(uid, HEUTE)).stressScore, 4);
  assert.deepEqual((await ladeMorgenStand(uid, [HEUTE]))[HEUTE], { muedigkeit: 2, muskelkater: 3, motivation: 4, stress: 2 });
});

test("ein Morgen von vor drei Tagen ist vorbei: nichts gespeichert, die Knoepfe gehen weg", async () => {
  const chat = 990303;
  const uid = await athlet(chat);
  const alt = shiftIsoDate(HEUTE, -3);
  aufrufe = [];
  await handleTelegramUpdate(tipp(chat, `m:${alt}:4`));
  assert.deepEqual(aufrufe.map((a) => [a.methode, a.rumpf.text]), [
    ["answerCallbackQuery", "Dieser Morgen ist vorbei."],
    ["editMessageReplyMarkup", undefined],
  ]);
  assert.equal(await manuell(uid, alt), undefined);
});

// ── Die Morgennachricht ueber den echten Ablauf ─────────────────────────────

test("Morgennachricht ohne Morgen-Items: die Karte haengt daran — im Chat und als eigene Telegram-Nachricht", async () => {
  aufrufe = [];
  const chat = 990304;
  const uid = await athlet(chat);
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  const chatNachricht = (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant"))))[0];
  assert.equal(chatNachricht.content, `${MORGEN_TEXT}\n\n[[morgencheck: ${HEUTE}]]`);
  const gesendet = aufrufe.filter((a) => a.methode === "sendMessage");
  assert.equal(gesendet.length, 2);
  assert.equal(gesendet[0].rumpf.text, MORGEN_TEXT);
  assert.match(gesendet[1].rumpf.text, /Kurz in Zahlen \(1\/4\)/);
});

test("Morgennachricht, wenn die Items schon da sind: keine Karte", async () => {
  aufrufe = [];
  const chat = 990305;
  const uid = await athlet(chat);
  await db.insert(healthMetrics).values({ userId: uid, date: HEUTE, source: "Manuell", morgenCheck: { muedigkeit: 2, muskelkater: 1, motivation: 5 } });
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  const chatNachricht = (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant"))))[0];
  assert.doesNotMatch(chatNachricht.content, /\[\[morgencheck/);
  assert.equal(aufrufe.filter((a) => a.methode === "sendMessage").length, 1);
});
