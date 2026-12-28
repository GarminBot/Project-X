// Der eigene Telegram-Bot fuer Freigaben (lib/marketing/telegramBot.ts,
// freigabeTelegram.ts, telegramBotAblauf.ts, app/api/marketing/telegram):
// neue Bewertungen und markierte Instagram-Beitraege. Was ein Knopf entscheidet,
// pruefen bewertungFluss und instagramFluss; hier geht es um den Weg.
//
//   - mit MARKETING_TELEGRAM_BOT_TOKEN: Meldung, Bild, Bearbeiten ueber den
//     Marketing-Bot; ohne: alles ueber den Coach-Bot
//   - bearbeitet wird mit dem Bot, der gesendet hat (alte Zeilen = Coach)
//   - 403 (nie „Start“ gedrueckt): dieselbe Nachricht ueber den Coach-Bot,
//     mit Hinweis, vermerkt als "coach" — ein Netzfehler loest das NICHT aus
//   - Webhook: ohne/mit falschem Geheimnis 401; jedes Update wirkt einmal
//   - Knoepfe des frueheren Marketing-Teams entscheiden nichts mehr und sagen es
//   - „Marketing-Bot verbinden“ schickt Adresse und Geheimnis
//   - kein Protokoll und kein zurueckgegebener Text enthaelt einen Schluessel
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

// Zwei Platzhalter in der Form echter BotFather-Schluessel.
const MK = `7000000001:MarketingTestSchluessel${"A".repeat(12)}`;
const CO = `7000000002:CoachTestSchluessel${"B".repeat(16)}`;
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.APP_URL = "https://app.test";
process.env.SESSION_SECRET = "test-session-secret-marketing-bot";
process.env.TELEGRAM_BOT_TOKEN = CO;
delete process.env.MARKETING_TELEGRAM_BOT_TOKEN;
const mitMarketing = () => {
  process.env.MARKETING_TELEGRAM_BOT_TOKEN = MK;
};
const ohneMarketing = () => {
  delete process.env.MARKETING_TELEGRAM_BOT_TOKEN;
};

// ── Protokoll mitschreiben: nichts davon darf einen Schluessel enthalten ────
const protokoll = [];
const verdeckt = (s) => s.split(MK).join("<MK>").split(CO).join("<CO>");
for (const art of ["log", "info", "warn", "error"]) {
  const echt = console[art].bind(console);
  console[art] = (...args) => {
    const text = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack ?? ""}` : typeof a === "string" ? a : JSON.stringify(a))).join(" ");
    protokoll.push(text);
    echt(verdeckt(text));
  };
}

// ── Telegram abfangen ───────────────────────────────────────────────────────
const netz = { aufrufe: [], regel: null };
let naechsteId = 5000;
const json = (daten, status = 200) => new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json" } });
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (!url.includes("api.telegram.org")) return new Response("gesperrt im Test", { status: 599 });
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
  if (eintrag.methode === "getMe") return json({ ok: true, result: { id: 1, is_bot: true, username: "sniixx_marketing_test_bot" } });
  if (eintrag.methode === "getWebhookInfo") return json({ ok: true, result: { url: "", pending_update_count: 0 } });
  return json({ ok: true, result: { message_id: naechsteId++ } });
};
const verboten403 = (e) =>
  e.bot === "marketing" && e.methode.startsWith("send") ? json({ ok: false, error_code: 403, description: "Forbidden: bot can't initiate conversation with a user" }, 403) : null;

// ── Alle Importe VOR dem ersten test() ──────────────────────────────────────
globalThis.__nachAntwort = [];
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const F = await import("../lib/marketing/freigabeTelegram.ts");
const B = await import("../lib/marketing/telegramBot.ts");
const A = await import("../lib/marketing/telegramBotAblauf.ts");
const T = await import("../lib/telegram.ts");
const route = await import("../app/api/marketing/telegram/route.ts");
const U = await import("../lib/umgebung.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");

const MARKER = `MkBot${randomUUID().slice(0, 6)}`;
const ADMIN_TG = 8_800_000_000 + Math.floor(Math.random() * 99_999_999);
const FREMD_TG = ADMIN_TG + 1;
const UNBEKANNT_TG = ADMIN_TG + 2;
const angelegt = { users: [], updates: [] };
let sperreFrei = null;

const KNOEPFE = [[{ text: "Zeigen", callback_data: `bf:j:${randomUUID()}` }]];
/** Eine Bewertung melden, wie es lib/bewertungFreigabe.ts tut. Liefert den Vermerk. */
const melde = (text = `Bewertung ${MARKER}`) => F.meldeBewertungAnInhaber(text, KNOEPFE);
const wege = () => netz.aufrufe.map((e) => [e.methode, e.bot]);
const knopf = (von, daten, chatId = von, type = "private") => ({
  update_id: 900_000_000 + Math.floor(Math.random() * 99_999_999),
  callback_query: { id: `cb-${randomUUID()}`, from: { id: von }, data: daten, message: { message_id: 4711, date: Math.floor(Date.now() / 1000), chat: { id: chatId, type } } },
});
const nachricht = (chatId, text, type = "private") => ({ update_id: 910_000_000 + Math.floor(Math.random() * 9_999_999), message: { chat: { id: chatId, type }, text } });
const anfrage = (update, geheimnis) =>
  new Request("https://app.test/api/marketing/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", ...(geheimnis ? { "x-telegram-bot-api-secret-token": geheimnis } : {}) },
    body: JSON.stringify(update),
  });
/** Schickt ein Update durch die echte Route und fuehrt danach aus, was sie in after() eingeplant hat. */
async function durchDieRoute(update, geheimnis = B.marketingWebhookGeheimnis()) {
  angelegt.updates.push(String(update.update_id));
  globalThis.__nachAntwort.length = 0;
  const r = await route.POST(anfrage(update, geheimnis));
  for (const f of globalThis.__nachAntwort.splice(0)) await f();
  return r;
}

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
});

after(async () => {
  if (angelegt.updates.length) {
    await db.delete(S.verarbeiteteUpdates).where(and(eq(S.verarbeiteteUpdates.quelle, "telegram-marketing"), inArray(S.verarbeiteteUpdates.updateId, angelegt.updates)));
  }
  if (angelegt.users.length) await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  // Der Verbinden-Stand ist eine globale Zeile — unter marketingExklusiv geschrieben, hier wieder weg.
  if (A.MARKETING_BOT_SETTINGS_ID) await db.delete(S.engineSettings).where(eq(S.engineSettings.id, A.MARKETING_BOT_SETTINGS_ID));
  globalThis.fetch = echtesFetch;
  delete globalThis.__nachAntwort;
  await sperreFrei?.();
});

// ── Welcher Bot sendet ──────────────────────────────────────────────────────

test("mit MARKETING_TELEGRAM_BOT_TOKEN: Meldung, Bild und Bearbeiten gehen ueber den Marketing-Bot — an den Betreiber", async () => {
  mitMarketing();
  try {
    netz.aufrufe.length = 0;
    const v = await melde();
    assert.deepEqual(wege(), [["sendMessage", "marketing"]]);
    assert.ok(!netz.aufrufe[0].body.text.includes(B.START_HINWEIS), "kein Start-Hinweis, wenn der Marketing-Bot schreiben darf");
    assert.deepEqual(netz.aufrufe[0].body.reply_markup.inline_keyboard, KNOEPFE);
    assert.equal(netz.aufrufe[0].body.chat_id, v.chatId);
    assert.equal(v.bot, "marketing", "vermerkt, wer gesendet hat");

    netz.aufrufe.length = 0;
    await F.schliesseBewertungsNachricht(v, "Erscheint nicht.");
    assert.deepEqual(wege(), [["editMessageText", "marketing"]], "bearbeitet mit dem Bot, der gesendet hat");

    netz.aufrufe.length = 0;
    const bild = await F.meldeInstagramAnInhaber(`Instagram ${MARKER}`, KNOEPFE, "https://scontent.cdninstagram.com/1.jpg");
    assert.deepEqual(wege(), [["sendPhoto", "marketing"]]);
    assert.deepEqual([bild.bot, bild.foto], ["marketing", true]);
  } finally {
    ohneMarketing();
  }
});

test("ohne die Variable: alles ueber den Coach-Bot — und vermerkt als coach", async () => {
  ohneMarketing();
  assert.equal(B.marketingBot(), "coach");
  netz.aufrufe.length = 0;
  const v = await melde();
  await F.schliesseBewertungsNachricht(v, "Erscheint.");
  assert.deepEqual(wege(), [["sendMessage", "coach"], ["editMessageText", "coach"]]);
  assert.equal(v.bot, "coach");
});

// ── Bearbeitet wird mit dem Bot, der gesendet hat ───────────────────────────

test("eine alte Meldung ohne Vermerk wird ueber den Coach-Bot bearbeitet — auch wenn der Marketing-Bot gesetzt ist", async () => {
  mitMarketing();
  try {
    netz.aufrufe.length = 0;
    await F.schliesseBewertungsNachricht({ chatId: ADMIN_TG, messageId: 77 }, "Erscheint.");
    assert.deepEqual(wege(), [["editMessageText", "coach"]], "nur der Absender kann die Nachricht bearbeiten");
    // Und umgekehrt: als Marketing vermerkt, aber inzwischen ohne Variable — nicht ueber den Coach-Bot.
    ohneMarketing();
    netz.aufrufe.length = 0;
    await F.schliesseBewertungsNachricht({ chatId: ADMIN_TG, messageId: 78, bot: "marketing" }, "Erscheint.");
    assert.ok(!netz.aufrufe.some((e) => e.bot === "coach"), "eine Nachricht des Marketing-Bots bearbeitet der Coach-Bot nie");
  } finally {
    ohneMarketing();
  }
});

// ── 403: Ersatz ueber den Coach-Bot ─────────────────────────────────────────

test("403 vom Marketing-Bot: Text und Bild kommen ueber den Coach-Bot, mit Start-Hinweis, vermerkt als coach", async () => {
  mitMarketing();
  netz.regel = verboten403;
  try {
    netz.aufrufe.length = 0;
    const v = await melde();
    assert.deepEqual(wege(), [["sendMessage", "marketing"], ["sendMessage", "coach"]]);
    assert.ok(netz.aufrufe[1].body.text.includes(B.START_HINWEIS), "mit der Zeile zum Start-Knopf");
    assert.deepEqual(netz.aufrufe[1].body.reply_markup.inline_keyboard, KNOEPFE, "mit denselben Knoepfen");
    assert.equal(v.bot, "coach", "vermerkt: der Coach-Bot hat gesendet");

    netz.aufrufe.length = 0;
    const bild = await F.meldeInstagramAnInhaber("x".repeat(1024), KNOEPFE, "https://scontent.cdninstagram.com/1.jpg");
    assert.deepEqual(wege(), [["sendPhoto", "marketing"], ["sendPhoto", "coach"]]);
    const text = netz.aufrufe[1].body.caption;
    assert.ok(text.includes(B.START_HINWEIS) && text.length <= 1024, `Bildtext mit Hinweis: ${text.length} Zeichen`);
    assert.equal(bild.bot, "coach");

    netz.regel = null;
    netz.aufrufe.length = 0;
    await F.schliesseBewertungsNachricht(v, "Erscheint nicht.");
    assert.deepEqual(wege(), [["editMessageText", "coach"]], "umgeschrieben vom Ersatz-Absender");
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
});

test("400 chat not found zaehlt wie 403 — ein Netzfehler oder 5xx dagegen nie (sonst droht die Nachricht doppelt)", async () => {
  mitMarketing();
  try {
    netz.regel = (e) => (e.bot === "marketing" && e.methode === "sendMessage" ? json({ ok: false, error_code: 400, description: "Bad Request: chat not found" }, 400) : null);
    netz.aufrufe.length = 0;
    assert.equal((await melde()).bot, "coach");
    assert.ok(netz.aufrufe.at(-1).body.text.includes(B.START_HINWEIS));

    netz.regel = (e) => (e.bot === "marketing" ? json({ ok: false, error_code: 502, description: "Bad Gateway" }, 502) : null);
    netz.aufrufe.length = 0;
    await assert.rejects(() => melde());
    assert.ok(!netz.aufrufe.some((e) => e.bot === "coach"), "kein Ersatzweg bei 5xx — der naechste Takt versucht es wieder");

    netz.regel = (e) => {
      if (e.bot === "marketing") throw new TypeError("fetch failed");
      return null;
    };
    netz.aufrufe.length = 0;
    await assert.rejects(() => melde());
    assert.ok(!netz.aufrufe.some((e) => e.bot === "coach"), "kein Ersatzweg bei einem Netzfehler");
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
});

// ── Webhook ─────────────────────────────────────────────────────────────────

test("Webhook: ohne, mit falschem oder ohne ableitbares Geheimnis 401", async () => {
  mitMarketing();
  try {
    const leer = { update_id: 1 };
    assert.equal((await route.POST(anfrage(leer, null))).status, 401, "ohne Kopf");
    assert.equal((await route.POST(anfrage(leer, "falsch"))).status, 401, "falscher Kopf");
    assert.equal((await route.POST(anfrage(leer, B.marketingWebhookGeheimnis().replace(/.$/, "x")))).status, 401, "fast richtig ist falsch");
    const richtig = B.marketingWebhookGeheimnis();
    assert.match(richtig, /^[0-9a-f]{64}$/, "erlaubte Zeichen fuer Telegram");
    ohneMarketing();
    assert.equal(B.marketingWebhookGeheimnis(), "");
    assert.equal((await route.POST(anfrage(leer, richtig))).status, 401, "ohne Schluessel kein Zugang, auch nicht mit dem alten Geheimnis");
    mitMarketing();
    const sitzung = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    try {
      assert.equal((await route.POST(anfrage(leer, richtig))).status, 401, "ohne SESSION_SECRET kein Zugang");
    } finally {
      process.env.SESSION_SECRET = sitzung;
    }
  } finally {
    ohneMarketing();
  }
});

test("Knoepfe des frueheren Marketing-Teams: entscheiden nichts, sagen es — im Marketing-Bot und im Coach-Bot", async () => {
  mitMarketing();
  const [aktion] = await db
    .insert(S.marketingAktionen)
    .values({ rolle: "social", typ: "aufgabe.produkt", nutzlast: {}, titel: `Alt ${MARKER}`, begruendung: "Alt", stufe: 3, status: "wartet" })
    .returning();
  const stand = async () => (await db.select({ s: S.marketingAktionen.status }).from(S.marketingAktionen).where(eq(S.marketingAktionen.id, aktion.id)))[0].s;
  try {
    for (const [name, bot, schicke] of [
      ["Marketing-Bot", "marketing", (u) => durchDieRoute(u)],
      ["Coach-Bot", "coach", (u) => T.handleTelegramUpdate(u)],
    ]) {
      netz.aufrufe.length = 0;
      await schicke(knopf(ADMIN_TG, `mk:j:${aktion.id}`));
      assert.deepEqual(wege(), [["answerCallbackQuery", bot]], `${name}: nur quittiert`);
      assert.equal(netz.aufrufe[0].body.text, A.ALTE_FREIGABE, name);
      assert.equal(await stand(), "wartet", `${name}: die alte Freigabe bleibt, wie sie war`);
    }
    assert.ok(A.ALTE_FREIGABE.length <= 190, "Telegram zeigt hoechstens 200 Zeichen");
  } finally {
    await db.delete(S.marketingAktionen).where(eq(S.marketingAktionen.id, aktion.id));
    ohneMarketing();
  }
});

test("Webhook: Start vom Admin bekommt die kurze Antwort, Fremde nur einen Satz, sonst Stille", async () => {
  mitMarketing();
  try {
    netz.aufrufe.length = 0;
    await durchDieRoute(nachricht(ADMIN_TG, "/start"));
    assert.equal(netz.aufrufe.length, 1);
    assert.equal(netz.aufrufe[0].bot, "marketing");
    assert.equal(netz.aufrufe[0].body.text, A.ANTWORT_ADMIN);

    netz.aufrufe.length = 0;
    await durchDieRoute(nachricht(UNBEKANNT_TG, "/start"));
    assert.deepEqual(netz.aufrufe.map((e) => [e.bot, e.body.text]), [["marketing", A.ANTWORT_FREMD]]);

    netz.aufrufe.length = 0;
    await durchDieRoute(nachricht(FREMD_TG, "Hallo Coach, wie war mein Lauf?"));
    await durchDieRoute(nachricht(-100123, "/start", "group"));
    assert.equal(netz.aufrufe.length, 0, "kein Gespraech, keine Antwort in Gruppen");
  } finally {
    ohneMarketing();
  }
});

test("Webhook: Telegram wiederholt ein Update — es wirkt genau einmal (Knopf und /start)", async () => {
  mitMarketing();
  try {
    const tipp = knopf(ADMIN_TG, `mk:n:${randomUUID()}`);
    netz.aufrufe.length = 0;
    assert.equal((await durchDieRoute(tipp)).status, 200);
    assert.equal((await durchDieRoute(tipp)).status, 200, "die Wiederholung bekommt trotzdem 200, sonst wiederholt Telegram endlos");
    assert.deepEqual(wege(), [["answerCallbackQuery", "marketing"]], "einmal quittiert, nicht zweimal");

    const start = nachricht(ADMIN_TG, "/start");
    netz.aufrufe.length = 0;
    await durchDieRoute(start);
    await durchDieRoute(start);
    assert.equal(netz.aufrufe.filter((e) => e.methode === "sendMessage").length, 1, "eine Antwort auf /start, nicht zwei");
  } finally {
    ohneMarketing();
  }
});

test("Webhook: ein Knopf aus einer Gruppe entscheidet nichts — auch nicht, wenn ihn der Admin drueckt", async () => {
  mitMarketing();
  try {
    for (const art of ["group", "supergroup", "channel"]) {
      for (const daten of [`bf:j:${randomUUID()}`, `ig:j:${randomUUID()}`]) {
        netz.aufrufe.length = 0;
        await durchDieRoute(knopf(ADMIN_TG, daten, -100_777_000, art));
        assert.deepEqual(wege(), [["answerCallbackQuery", "marketing"]], `${art}, ${daten.slice(0, 4)}: nur quittiert, damit der Knopf nicht haengt`);
        assert.equal(netz.aufrufe[0].body.text, undefined, "ohne Ergebnis: es wurde nichts entschieden");
      }
    }
  } finally {
    ohneMarketing();
  }
});

// ── Verbinden, Lage, Testnachricht ──────────────────────────────────────────

test("Marketing-Bot verbinden: setWebhook mit der richtigen Adresse und dem Geheimnis, das die Route annimmt", async () => {
  ohneMarketing();
  netz.aufrufe.length = 0;
  const ohne = await A.verbindeMarketingBot();
  assert.equal(ohne.ok, false);
  assert.match(ohne.text, /MARKETING_TELEGRAM_BOT_TOKEN/);
  assert.equal(netz.aufrufe.length, 0, "ohne Schluessel kein Aufruf");

  mitMarketing();
  try {
    netz.aufrufe.length = 0;
    const r = await A.verbindeMarketingBot();
    assert.equal(r.ok, true, r.text);
    assert.equal(netz.aufrufe.length, 1);
    const [s] = netz.aufrufe;
    assert.equal(s.methode, "setWebhook");
    assert.equal(s.bot, "marketing");
    assert.equal(s.body.url, "https://app.test/api/marketing/telegram");
    assert.equal(s.body.secret_token, B.marketingWebhookGeheimnis());
    assert.deepEqual([...s.body.allowed_updates].sort(), ["callback_query", "message"]);
    assert.equal(s.body.drop_pending_updates, true);
    // Was Telegram jetzt mitschickt, nimmt die Route an.
    assert.equal((await durchDieRoute({ update_id: 920_000_000 + Math.floor(Math.random() * 9_999_999) }, s.body.secret_token)).status, 200);

    const vorher = process.env.APP_URL;
    process.env.APP_URL = "http://localhost:3000";
    netz.aufrufe.length = 0;
    try {
      const lokal = await A.verbindeMarketingBot();
      assert.equal(lokal.ok, false);
      assert.equal(netz.aufrufe.length, 0, "von einem Entwicklungsrechner nie auf localhost umbiegen");
    } finally {
      process.env.APP_URL = vorher;
    }
  } finally {
    ohneMarketing();
  }
});

test("Lage: Name per getMe, Webhook richtig nur mit der eigenen Adresse und den Knoepfen", async () => {
  ohneMarketing();
  assert.equal((await A.marketingBotLage()).gesetzt, false);
  mitMarketing();
  try {
    netz.regel = (e) => (e.methode === "getWebhookInfo" ? json({ ok: true, result: { url: "https://app.test/api/marketing/telegram", pending_update_count: 0, allowed_updates: ["callback_query", "message"] } }) : null);
    let l = await A.marketingBotLage();
    assert.equal(l.gesetzt, true);
    assert.equal(l.name, "sniixx_marketing_test_bot");
    assert.equal(l.webhook?.richtig, true);
    assert.equal(l.webhook?.mitKnoepfen, true);
    assert.equal(l.empfaenger, true);
    assert.ok(netz.aufrufe.filter((e) => e.methode === "getMe" || e.methode === "getWebhookInfo").every((e) => e.bot === "marketing"));

    netz.regel = (e) => (e.methode === "getWebhookInfo" ? json({ ok: true, result: { url: "https://app.test/api/telegram/webhook", pending_update_count: 3, allowed_updates: ["message"] } }) : null);
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.richtig, false, "zeigt auf den Coach-Webhook — falsch");
    assert.equal(l.webhook?.mitKnoepfen, false);
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
});

test("derselbe Schluessel wie der Coach: kein eigener Bot, kein setWebhook — Karte und /admin/technik melden es", async () => {
  // Wie aus Vercel kopiert (mit Leerraum) und als zweiter Schluessel DESSELBEN Bots
  // (nach /revoke): beides ist der Coach-Bot. setWebhook damit biegt den Webhook
  // des Coachs auf die Marketing-Route — und der Coach ist fuer alle stumm.
  const zweiterDesCoachs = `${CO.split(":")[0]}:${"Z".repeat(35)}`;
  try {
    for (const wert of [CO, ` ${CO}\n`, zweiterDesCoachs]) {
      process.env.MARKETING_TELEGRAM_BOT_TOKEN = wert;
      netz.aufrufe.length = 0;
      const r = await A.verbindeMarketingBot();
      assert.deepEqual(
        netz.aufrufe.map((e) => [e.methode, e.body.url ?? ""]),
        [],
        "kein Aufruf an Telegram — sonst zeigt der Webhook des Coachs auf die Marketing-Route",
      );
      assert.equal(r.ok, false);
      assert.equal(r.text, B.GLEICHER_SCHLUESSEL, "ein klarer Satz statt „verbunden“");
      assert.equal(B.marketingBot(), "coach", "derselbe Bot ist kein eigener Bot");
      assert.equal(B.marketingWebhookGeheimnis(), "", "und die Marketing-Route nimmt nichts an");
    }

    process.env.MARKETING_TELEGRAM_BOT_TOKEN = CO;
    netz.aufrufe.length = 0;
    assert.equal((await melde()).bot, "coach", "Meldungen laufen und sind vermerkt wie ohne Variable");
    assert.deepEqual(wege(), [["sendMessage", "coach"]]);

    netz.aufrufe.length = 0;
    const t = await A.sendeMarketingTestnachricht();
    assert.equal(t.ok, false);
    assert.equal(t.text, B.GLEICHER_SCHLUESSEL);
    assert.equal(netz.aufrufe.length, 0);

    netz.aufrufe.length = 0;
    const l = await A.marketingBotLage();
    assert.equal(l.gesetzt, true);
    assert.equal(l.gleichWieCoach, true, "die Karte zeigt den Fehler");
    assert.equal(netz.aufrufe.length, 0, "keine Abfrage mit dem Schluessel des Coachs");

    const quer = (env) => U.querbezuege(env, null).find((q) => q.titel.includes("MARKETING_TELEGRAM_BOT_TOKEN"));
    const gleich = quer({ TELEGRAM_BOT_TOKEN: CO, MARKETING_TELEGRAM_BOT_TOKEN: ` ${CO}` });
    assert.equal(gleich?.ok, false, "/admin/technik meldet es");
    assert.ok(!gleich.text.includes(CO) && !gleich.text.includes(CO.split(":")[0]), "ohne den Wert");
    assert.equal(quer({ TELEGRAM_BOT_TOKEN: CO, MARKETING_TELEGRAM_BOT_TOKEN: zweiterDesCoachs })?.ok, false, "dieselbe Bot-Kennung ist derselbe Bot");
    assert.equal(quer({ TELEGRAM_BOT_TOKEN: CO, MARKETING_TELEGRAM_BOT_TOKEN: MK })?.ok, true, "zwei Bots: richtig so");
    assert.equal(quer({ TELEGRAM_BOT_TOKEN: CO }), undefined, "ohne Marketing-Bot keine Zeile");
  } finally {
    ohneMarketing();
  }
});

test("Lage: gruen erst mit dem Geheimnis von heute und ohne Fehler seit dem Verbinden", async () => {
  mitMarketing();
  const sitzung = process.env.SESSION_SECRET;
  const richtig = { url: "https://app.test/api/marketing/telegram", pending_update_count: 0, allowed_updates: ["callback_query", "message"] };
  let info = richtig;
  netz.regel = (e) => (e.methode === "getWebhookInfo" ? json({ ok: true, result: info }) : null);
  try {
    await db.delete(S.engineSettings).where(eq(S.engineSettings.id, A.MARKETING_BOT_SETTINGS_ID));
    let l = await A.marketingBotLage();
    assert.equal(l.webhook?.richtig, true);
    assert.equal(l.webhook?.verbunden, false, "Adresse stimmt, aber nie ueber diese Seite verbunden — ob Telegram das Geheimnis kennt, weiss niemand");

    assert.equal((await A.verbindeMarketingBot()).ok, true);
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.verbunden, true, "frisch verbunden: gruen");

    info = { ...richtig, last_error_date: Math.floor(Date.now() / 1000) - 600, last_error_message: "Connection timed out" };
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.verbunden, true, "ein Fehler von VOR dem Verbinden ist Geschichte");

    info = { ...richtig, pending_update_count: 2, last_error_date: Math.ceil(Date.now() / 1000) + 2, last_error_message: "Wrong response from the webhook: 401 Unauthorized" };
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.fehlerAktuell, true);
    assert.equal(l.webhook?.verbunden, false, "ein Fehler NACH dem Verbinden ist kein gruenes „verbunden“");
    assert.match(l.webhook?.letzterFehler ?? "", /401/);

    // SESSION_SECRET erneuert: das abgeleitete Geheimnis ist ein anderes, und
    // Telegram meldet noch nichts, weil noch niemand getippt hat.
    info = richtig;
    process.env.SESSION_SECRET = "erneuertes-session-secret-marketing-bot";
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.geheimnisPasst, false);
    assert.equal(l.webhook?.verbunden, false, "jeder Tipp bekaeme 401 — also nicht gruen");
    assert.equal((await A.verbindeMarketingBot()).ok, true);
    l = await A.marketingBotLage();
    assert.equal(l.webhook?.verbunden, true, "nach erneutem Verbinden wieder gruen");
  } finally {
    process.env.SESSION_SECRET = sitzung;
    netz.regel = null;
    ohneMarketing();
  }
});

test("Testnachricht: ueber den Marketing-Bot an den Admin — bei 403 der klare Hinweis, kein Ersatzweg", async () => {
  mitMarketing();
  try {
    netz.aufrufe.length = 0;
    const ok = await A.sendeMarketingTestnachricht();
    assert.equal(ok.ok, true, ok.text);
    assert.deepEqual(netz.aufrufe.map((e) => [e.methode, e.bot]), [["sendMessage", "marketing"]]);

    netz.regel = verboten403;
    netz.aufrufe.length = 0;
    const nein = await A.sendeMarketingTestnachricht();
    assert.equal(nein.ok, false);
    assert.match(nein.text, /Start/);
    assert.ok(!netz.aufrufe.some((e) => e.bot === "coach"), "der Test prueft den Marketing-Bot, nicht den Coach");
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
});

// ── Der Schluessel bleibt geheim ────────────────────────────────────────────

test("kein zurueckgegebener Fehlertext enthaelt einen Schluessel — auch nicht, wenn fetch die Adresse nennt", async () => {
  mitMarketing();
  // Genau so wirft fetch, wenn in Vercel ein Leerzeichen im Schluessel steht: mit der ganzen Adresse.
  netz.regel = (e, url) => {
    throw new TypeError(`Failed to parse URL from ${url}`);
  };
  try {
    const texte = [];
    texte.push((await A.verbindeMarketingBot()).text);
    texte.push((await A.sendeMarketingTestnachricht()).text);
    const l = await A.marketingBotLage();
    texte.push(l.botFehler ?? "", l.webhookFehler ?? "");
    const fehler = await T.telegramAufruf("sendMessage", { chat_id: 1, text: "x" }, "marketing").catch((err) => err);
    assert.ok(fehler instanceof Error);
    texte.push(fehler.message, fehler.stack ?? "");
    const coachFehler = await T.telegramAufruf("sendMessage", { chat_id: 1, text: "x" }).catch((err) => err);
    texte.push(coachFehler.message, coachFehler.stack ?? "");
    assert.ok(texte.some((t) => t.includes("Failed to parse URL")), "der Fehler selbst bleibt lesbar");
    for (const t of texte) {
      assert.ok(!t.includes(MK) && !t.includes(CO), `Schluessel im Text: ${verdeckt(t).slice(0, 200)}`);
    }
    // Und was Telegram selbst sagt, wird ebenfalls bereinigt.
    netz.regel = () => json({ ok: false, error_code: 400, description: `Bad Request: bot${MK} kaputt` }, 400);
    const t2 = (await A.verbindeMarketingBot()).text;
    assert.ok(!t2.includes(MK), verdeckt(t2));
    // Auch eine nicht kodierte Form wird erkannt.
    assert.equal(T.ohneTelegramSchluessel(`x ${encodeURIComponent(MK)} y`).includes("MarketingTestSchluessel"), false);
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
});

test("Protokoll: keine Zeile dieses Laufs enthaelt einen Schluessel", async () => {
  // Der Fehlerweg schreibt ins Protokoll (Nachricht nicht umgeschrieben, Bild nicht gesendet).
  mitMarketing();
  netz.regel = (e, url) => {
    throw new TypeError(`Failed to parse URL from ${url}`);
  };
  try {
    await F.schliesseBewertungsNachricht({ chatId: ADMIN_TG, messageId: 79, bot: "marketing" }, "x");
    await F.meldeInstagramAnInhaber("x", KNOEPFE, "https://scontent.cdninstagram.com/1.jpg").catch((err) => console.error("Meldung:", err));
  } finally {
    netz.regel = null;
    ohneMarketing();
  }
  assert.ok(protokoll.length > 0, "es wurde protokolliert");
  const mit = protokoll.filter((z) => z.includes(MK) || z.includes(CO));
  assert.equal(mit.length, 0, `Schluessel im Protokoll: ${mit.map(verdeckt).join(" | ").slice(0, 400)}`);
});
