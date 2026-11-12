// Etappe 2 des Telegram-Menues (25.09.2026): Knoepfe unter den Nachrichten.
//
// Was der Coach im Web-Chat als Chip anbietet, ist in Telegram ein Knopf;
// dazu die Skala 1–10 nach dem Training und Verweise in die App. Geprueft:
// die reinen Bausteine (lib/chatMarker.ts, lib/telegramTasten.ts), der Tipp
// ueber den echten Handler gegen die lokale Datenbank (Netz abgefangen, jeder
// Aufruf ausser Telegram laesst den Test scheitern) und die Erneuerung der
// Webhook-Registrierung.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:knoepfe";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-knoepfe";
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
const { users, athleteProfiles, connections, activities, coachMessages, engineSettings, verarbeiteteUpdates } = await import("../db/schema.ts");
const { and, eq, like } = await import("drizzle-orm");
const { leseMarker, strippeMarker, ohneCodeMarker, istAppPfad } = await import("../lib/chatMarker.ts");
const T = await import("../lib/telegramTasten.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { toAlternatingMessages } = await import("../lib/conversation.ts");
const { renderProaktivVerlauf } = await import("../lib/proaktivVerlauf.ts");
const W = await import("../lib/telegramWebhook.ts");

// ── Sperre ──────────────────────────────────────────────────────────────────
//
// Die Zeile "telegram" in engine_settings ist global, und
// tests/telegramSelbstsicherung.test.mjs schreibt sie auch. Ohne Sperre lief
// sie zwischen die zwei Aufrufe von pruefeWebhookAdresse in den Webhook-Faellen
// unten (tests/telegramSperre.mjs). Die Datei haelt sie von Anfang bis Ende.
const { telegramExklusiv } = await import("./telegramSperre.mjs");
let sperreFrei = null;
before(async () => {
  sperreFrei = await telegramExklusiv();
});
after(async () => {
  await sperreFrei?.();
});

// ── Netz ────────────────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let aufrufe = [];
let webhookInfo = null;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    aufrufe.push({ methode, rumpf: init?.body ? JSON.parse(init.body) : {} });
    if (methode === "getWebhookInfo") return json({ ok: true, result: webhookInfo });
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
  await db.delete(verarbeiteteUpdates).where(and(eq(verarbeiteteUpdates.quelle, "telegram-knopf"), like(verarbeiteteUpdates.updateId, "9901%")));
});

const ID = "0f8e2a4c-1b3d-4e5f-8a9b-0c1d2e3f4a5b";

// ── Rein: Marker und Tastatur ───────────────────────────────────────────────

test("Marker: Skala und Verweise werden gelesen — Verweise nur auf Pfade der App", () => {
  const m = leseMarker(
    `Stark gelaufen. Wie hat es sich angefühlt?\n\n[[rpe: ${ID.toUpperCase()}]]\n[[link: Plan öffnen | /plan]]\n[[link: Böse | https://example.com]]\n[[link: Auch böse | //example.com/x]]\n[[link: Relativ | plan]]`,
  );
  assert.equal(m.rpe, ID);
  assert.deepEqual(m.verweise, [{ text: "Plan öffnen", pfad: "/plan" }], "fremde Adressen fallen stillschweigend weg");
  assert.equal(m.text, "Stark gelaufen. Wie hat es sich angefühlt?");
  for (const p of ["/plan", "/ernaehrung#wochenplan", "/coach?x=1"]) assert.equal(istAppPfad(p), true, p);
  for (const p of ["https://a.b", "//a.b", "/\\a.b", "plan", "/plan onclick", "javascript:alert(1)", ""]) assert.equal(istAppPfad(p), false, p);
});

test("strippeMarker (WhatsApp, Rueckfall): die Skala als Satz mit «1 bis 10», Verweise als Adresse", () => {
  const t = strippeMarker(`Gut gemacht.\n[[rpe: ${ID}]]\n[[link: Plan öffnen | /plan]]`, "https://sniixx.com");
  assert.equal(
    t,
    "Gut gemacht.\n\nWie anstrengend war es? Antworte mit einer Zahl von 1 bis 10 (1 = sehr locker · 10 = am Limit).\nPlan öffnen: https://sniixx.com/plan",
  );
});

test("das Modell sieht die Code-Marker nie — [[antworten]] schon", () => {
  const roh = `Frage?\n[[antworten: Ja | Nein]]\n[[rpe: ${ID}]]\n[[link: Plan öffnen | /plan]]`;
  assert.equal(ohneCodeMarker(roh), "Frage?\n[[antworten: Ja | Nein]]");
  const verlauf = toAlternatingMessages([
    { role: "user", content: "Hallo" },
    { role: "assistant", content: roh },
  ]);
  assert.ok(!/\[\[(rpe|link)/.test(verlauf[1].content), verlauf[1].content);
  assert.match(verlauf[1].content, /\[\[antworten: Ja \| Nein\]\]/);
  const block = renderProaktivVerlauf([{ role: "assistant", content: roh, createdAt: new Date() }], "Europe/Zurich");
  assert.ok(!/\[\[(rpe|link)/.test(block), block);
});

test("Tastatur: kurze Antworten nebeneinander, lange je Zeile, Skala 2×5, Verweise nur mit https", () => {
  const app = "https://sniixx.com";
  const kurz = T.baueTastatur(leseMarker("?\n[[antworten: Ja | Nein | Weiss nicht]]"), app);
  assert.deepEqual(kurz, {
    inline_keyboard: [
      [
        { text: "Ja", callback_data: "a:0" },
        { text: "Nein", callback_data: "a:1" },
        { text: "Weiss nicht", callback_data: "a:2" },
      ],
    ],
  });
  const lang = T.baueTastatur(leseMarker("?\n[[antworten: Ja, montags | Ja, an einem anderen Tag | Nein, danke]]"), app);
  assert.deepEqual(
    lang.inline_keyboard.map((z) => z.map((k) => k.text)),
    [["Ja, montags"], ["Ja, an einem anderen Tag"], ["Nein, danke"]],
  );
  const skala = T.baueTastatur(leseMarker(`Wie war es?\n[[rpe: ${ID}]]\n[[link: Plan öffnen | /plan]]\n[[verbinden]]`), app);
  assert.deepEqual(
    skala.inline_keyboard.map((z) => z.map((k) => k.text)),
    [["1", "2", "3", "4", "5"], ["6", "7", "8", "9", "10"], ["Geräte verbinden"], ["Plan öffnen"]],
  );
  assert.equal(skala.inline_keyboard[0][0].callback_data, `r:${ID}:1`);
  assert.equal(skala.inline_keyboard[1][4].callback_data, `r:${ID}:10`);
  assert.deepEqual(skala.inline_keyboard[3][0], { text: "Plan öffnen", url: "https://sniixx.com/plan" });
  assert.equal(T.baueTastatur(leseMarker("x\n[[link: Plan öffnen | /plan]]"), "http://localhost:3000"), null, "Telegram lehnt http://localhost ab — lokal bleibt der Verweis Text");
  // Telegram erlaubt 64 Byte je Knopf — auch mit Umlauten und der laengsten Kennung.
  for (const k of [...skala.inline_keyboard.flat(), ...lang.inline_keyboard.flat()]) {
    if (k.callback_data) assert.ok(Buffer.byteLength(k.callback_data) <= 64, k.callback_data);
  }
});

test("telegramFassung: Text ohne ausgeschriebene Antworten, Hinweis zur Skala, Rueckfall mit allem", () => {
  const f = T.telegramFassung(`Wie war es?\n[[rpe: ${ID}]]\n[[antworten: Gut | Zaeh]]`, "https://sniixx.com");
  assert.equal(f.text, "Wie war es?\n\n1 = sehr locker · 10 = am Limit");
  assert.equal(
    f.zusatzOhneTastatur,
    "Gut · Zaeh\nWie anstrengend war es? Antworte mit einer Zahl von 1 bis 10 (1 = sehr locker · 10 = am Limit).",
  );
  const lokal = T.telegramFassung("Wochenplan.\n[[link: Plan öffnen | /plan]]", "http://localhost:3000");
  assert.equal(lokal.tastatur, null);
  assert.equal(lokal.text, "Wochenplan.\n\nPlan öffnen: http://localhost:3000/plan");
});

test("beim Tipp: Daten lesen, Beschriftung finden, Tastatur umbauen", () => {
  assert.deepEqual(T.leseTastenDaten("a:2"), { art: "antwort", nummer: 2 });
  assert.deepEqual(T.leseTastenDaten(`r:${ID}:7`), { art: "rpe", activityId: ID, wert: 7 });
  assert.deepEqual(T.leseTastenDaten("x"), { art: "erledigt" });
  for (const d of [undefined, "", `r:${ID}:11`, `r:${ID}:0`, "r:keine-id:5", "a:x", "boese"]) {
    assert.equal(T.leseTastenDaten(d), null, String(d));
  }
  const t = {
    inline_keyboard: [
      [
        { text: "Ja", callback_data: "a:0" },
        { text: "Nein", callback_data: "a:1" },
      ],
      [{ text: "1", callback_data: `r:${ID}:1` }],
      [{ text: "Plan öffnen", url: "https://sniixx.com/plan" }],
    ],
  };
  assert.equal(T.tastenText(t, "a:1"), "Nein");
  assert.equal(T.tastenText(t, "a:5"), null);
  assert.deepEqual(T.nachWahl(t, "antwort", "Nein").inline_keyboard, [
    [{ text: "✓ Nein", callback_data: "x" }],
    [{ text: "1", callback_data: `r:${ID}:1` }],
    [{ text: "Plan öffnen", url: "https://sniixx.com/plan" }],
  ]);
  assert.deepEqual(T.nachWahl(t, "rpe", "Anstrengung 7/10 · fordernd").inline_keyboard[1], [
    { text: "✓ Anstrengung 7/10 · fordernd", callback_data: "x" },
  ]);
  assert.deepEqual(T.ohneAntworten(t).inline_keyboard, [
    [{ text: "1", callback_data: `r:${ID}:1` }],
    [{ text: "Plan öffnen", url: "https://sniixx.com/plan" }],
  ]);
});

// ── Der Tipp ueber den echten Handler ──────────────────────────────────────

async function athlet(chatId) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `knoepfe-${id}@test.invalid`, name: "Knopf" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
  return id;
}
async function einheit(userId, rpe = null) {
  const [a] = await db
    .insert(activities)
    .values({ userId, source: "Garmin", type: "Lauf", title: "Testlauf", date: new Date().toISOString().slice(0, 10), distanceKm: 8, durationMin: 45, rpe })
    .returning({ id: activities.id });
  return a.id;
}
let updateId = 5_000_000;
function tipp(chatId, daten, { tastatur, vorSek = 30, typ = "private", nachrichtId = 77 } = {}) {
  updateId++;
  return {
    update_id: updateId,
    callback_query: {
      id: `cb${updateId}`,
      from: { id: chatId },
      data: daten,
      message: { message_id: nachrichtId, date: Math.floor(Date.now() / 1000) - vorSek, chat: { id: chatId, type: typ }, reply_markup: tastatur },
    },
  };
}
const nur = (methode) => aufrufe.filter((a) => a.methode === methode);

test("RPE per Knopf: an die Einheit geschrieben, die Skala wird ein Haken — ohne Modell", async () => {
  aufrufe = [];
  const chat = 990101;
  const uid = await athlet(chat);
  const aid = await einheit(uid);
  const tastatur = T.baueTastatur(leseMarker(`Wie war es?\n[[rpe: ${aid}]]\n[[link: Plan öffnen | /plan]]`), "https://sniixx.com");
  await handleTelegramUpdate(tipp(chat, `r:${aid}:7`, { tastatur }));
  const [a] = await db.select({ rpe: activities.rpe }).from(activities).where(eq(activities.id, aid));
  assert.equal(a.rpe, 7);
  assert.deepEqual(aufrufe.map((x) => x.methode), ["answerCallbackQuery", "editMessageReplyMarkup"]);
  assert.equal(aufrufe[0].rumpf.text, "Notiert: 7/10");
  assert.deepEqual(aufrufe[1].rumpf.reply_markup.inline_keyboard, [
    [{ text: "✓ Anstrengung 7/10 · fordernd", callback_data: "x" }],
    [{ text: "Plan öffnen", url: "https://sniixx.com/plan" }],
  ]);
});

test("eine fremde Einheit laesst sich nicht bewerten", async () => {
  aufrufe = [];
  const chat = 990102;
  await athlet(chat);
  const fremd = await athlet(990103);
  const fremdeEinheit = await einheit(fremd);
  const tastatur = T.baueTastatur(leseMarker(`?\n[[rpe: ${fremdeEinheit}]]`), "https://sniixx.com");
  await handleTelegramUpdate(tipp(chat, `r:${fremdeEinheit}:9`, { tastatur }));
  const [a] = await db.select({ rpe: activities.rpe }).from(activities).where(eq(activities.id, fremdeEinheit));
  assert.equal(a.rpe, null);
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.text]), [["answerCallbackQuery", "Diese Einheit gibt es nicht mehr."]]);
});

test("eine Antwort auf die juengste Frage geht wie getippt an den Coach — genau einmal, auch bei zwei Tipps", async () => {
  aufrufe = [];
  const chat = 990104;
  const uid = await athlet(chat);
  const frage = "Was willst du sehen?\n[[antworten: /woche | /heute]]";
  await db.insert(coachMessages).values({ userId: uid, role: "assistant", content: frage, createdAt: new Date(Date.now() - 60_000) });
  const tastatur = T.baueTastatur(leseMarker(frage), "https://sniixx.com");
  // Zwei Tipps gleichzeitig (auf zwei Knoepfe) — nur einer darf durch.
  await Promise.all([
    handleTelegramUpdate(tipp(chat, "a:0", { tastatur, vorSek: 50 })),
    handleTelegramUpdate(tipp(chat, "a:1", { tastatur, vorSek: 50 })),
  ]);
  const vomAthleten = (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "user")))).map(
    (m) => m.content,
  );
  assert.equal(vomAthleten.length, 1, `zwei Tipps, eine Antwort: ${JSON.stringify(vomAthleten)}`);
  assert.ok(["/woche", "/heute"].includes(vomAthleten[0]));
  assert.equal(nur("answerCallbackQuery").length, 2, "jeder Tipp wird quittiert");
  assert.equal(nur("sendMessage").length, 1, "und genau eine Antwort geht raus");
  assert.deepEqual(nur("editMessageReplyMarkup")[0].rumpf.reply_markup.inline_keyboard, [[{ text: `✓ ${vomAthleten[0]}`, callback_data: "x" }]]);
});

test("eine ueberholte Frage: kein Modell, die Antwort-Knoepfe verschwinden, der Verweis bleibt", async () => {
  aufrufe = [];
  const chat = 990105;
  const uid = await athlet(chat);
  await db.insert(coachMessages).values({ userId: uid, role: "assistant", content: "Eine neuere Nachricht.", createdAt: new Date() });
  const tastatur = {
    inline_keyboard: [[{ text: "Ja", callback_data: "a:0" }], [{ text: "Plan öffnen", url: "https://sniixx.com/plan" }]],
  };
  await handleTelegramUpdate(tipp(chat, "a:0", { tastatur, vorSek: 600 }));
  assert.deepEqual(aufrufe.map((x) => x.methode), ["answerCallbackQuery", "editMessageReplyMarkup"]);
  assert.match(aufrufe[0].rumpf.text, /schon weiter/);
  assert.deepEqual(aufrufe[1].rumpf.reply_markup.inline_keyboard, [[{ text: "Plan öffnen", url: "https://sniixx.com/plan" }]]);
  const vomAthleten = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "user")));
  assert.equal(vomAthleten.length, 0, "nichts ging an den Coach");
});

test("Gruppe, unbekannter Chat, schon erledigt: nur eine Quittung", async () => {
  const ja = { inline_keyboard: [[{ text: "Ja", callback_data: "a:0" }]] };
  aufrufe = [];
  await handleTelegramUpdate(tipp(-100123, "a:0", { typ: "group", tastatur: ja }));
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.text]), [["answerCallbackQuery", undefined]]);
  aufrufe = [];
  await handleTelegramUpdate(tipp(990199, "a:0", { tastatur: ja }));
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.text]), [["answerCallbackQuery", "Dieser Chat ist mit keinem Konto mehr verknüpft."]]);
  aufrufe = [];
  await handleTelegramUpdate(tipp(990199, "x", {}));
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.text]), [["answerCallbackQuery", "Schon erledigt."]]);
});

// ── Die Registrierung ──────────────────────────────────────────────────────

const ADRESSE = "https://sniixx.com/api/telegram/webhook";
async function mitTelegramZustand(t, zustand) {
  const [vorher] = await db.select().from(engineSettings).where(eq(engineSettings.id, W.TELEGRAM_SETTINGS_ID));
  t.after(async () => {
    if (vorher) {
      await db
        .insert(engineSettings)
        .values({ id: W.TELEGRAM_SETTINGS_ID, settings: vorher.settings, updatedAt: new Date() })
        .onConflictDoUpdate({ target: engineSettings.id, set: { settings: vorher.settings, updatedAt: new Date() } });
    } else {
      await db.delete(engineSettings).where(eq(engineSettings.id, W.TELEGRAM_SETTINGS_ID));
    }
  });
  await db
    .insert(engineSettings)
    .values({ id: W.TELEGRAM_SETTINGS_ID, settings: zustand, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: zustand, updatedAt: new Date() } });
}
const telegramZustand = async () => (await db.select().from(engineSettings).where(eq(engineSettings.id, W.TELEGRAM_SETTINGS_ID)))[0]?.settings;

test("Webhook: eine Registrierung ohne callback_query wird von selbst erneuert — danach kein Netzaufruf mehr", async (t) => {
  // Der Stand vor dem 25.09.2026: Adresse gemerkt, die Update-Arten nicht.
  await mitTelegramZustand(t, { gesichert: true, registrierteUrl: ADRESSE });
  aufrufe = [];
  webhookInfo = { url: ADRESSE, pending_update_count: 0, allowed_updates: ["message"] };
  const lage = await W.pruefeWebhookAdresse();
  assert.equal(lage.art, "neu-registriert", JSON.stringify(lage));
  const gesetzt = nur("setWebhook");
  assert.equal(gesetzt.length, 1);
  assert.deepEqual(gesetzt[0].rumpf.allowed_updates, ["message", "callback_query"]);
  assert.equal(gesetzt[0].rumpf.url, ADRESSE);
  assert.equal((await telegramZustand()).registrierteUpdates, "message,callback_query");

  aufrufe = [];
  assert.equal((await W.pruefeWebhookAdresse()).art, "unveraendert");
  assert.equal(aufrufe.length, 0, "erneuert heisst: der naechste Takt fragt nicht mehr");
});

test("Webhook: meldet Telegram keine Arten (seine Vorgabe), gilt die Adresse als bestaetigt", async (t) => {
  await mitTelegramZustand(t, { gesichert: true, registrierteUrl: ADRESSE });
  aufrufe = [];
  webhookInfo = { url: ADRESSE, pending_update_count: 0 };
  assert.equal((await W.pruefeWebhookAdresse()).art, "bestaetigt");
  assert.equal(nur("setWebhook").length, 0);
  assert.equal((await telegramZustand()).registrierteUpdates, "message,callback_query");
  assert.equal(W.abonniertAlles(undefined), true);
  assert.equal(W.abonniertAlles([]), true, "eine leere Liste ist Telegrams Vorgabe");
  assert.equal(W.abonniertAlles(["message"]), false);
  assert.equal(W.abonniertAlles(["callback_query", "message", "edited_message"]), true);
});
