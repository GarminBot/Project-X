// Der ganze Weg einer Sprachnachricht — echte Datenbank, echter Handler,
// echter Chat-Pfad; nur das Netz ist abgefangen.
//
// Bis zum 03.09.2026 endete handleTelegramUpdate fuer eine Sprachnachricht
// mit `if (!text) return;` — keine Antwort, kein Log. Dieser Test haelt fest,
// dass aus dem Ton eine Textantwort wird: getFile mit der richtigen file_id,
// Download, Transkription ueber das hoerende Modell (Gemini, Format ogg),
// dann der normale Chat-Aufruf mit dem Transkript als Nutzernachricht, dann
// sendMessage — und im Verlauf steht die Nachricht mit dem Marker.
import { test } from "node:test";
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
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-key";
process.env.SESSION_SECRET ??= "test-session-secret";
delete process.env.OPENROUTER_PROVIDER;
delete process.env.COACH_TRANSKRIPTIONS_MODELL;

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, coachMessages } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { TRANSKRIPTION } = await import("../lib/llm/modelle.ts");
const { SPRACH_MARKER } = await import("../lib/telegramDatei.ts");

const echtesFetch = globalThis.fetch;
const TRANSKRIPT = "Ich bin heute Morgen 45 Minuten locker gelaufen, das Knie war in Ordnung.";
const ANTWORT = "Schoen, dass das Knie gehalten hat. Wie war die Anstrengung, 1 bis 10?";

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const lesbar = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** Konto mit verknuepftem Telegram-Chat, wie tryLinkCode es anlegt. */
async function konto(chatId) {
  const [u] = await db
    .insert(users)
    .values({ email: `sprach-${randomUUID()}@example.invalid`, name: "Sprach" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values({ userId: u.id, provider: "telegram", externalId: String(chatId), meta: { chatId } });
  return u.id;
}
const loeschen = (userId) => db.delete(users).where(eq(users.id, userId));

/**
 * Das Netz: Telegram (getFile, Download, sendChatAction, sendMessage) und
 * OpenRouter (Transkription, erkannt am input_audio-Teil; sonst der Chat).
 * Alles andere bekommt ein leeres Objekt und wird notiert.
 */
function stubNetz({ transkript = TRANSKRIPT } = {}) {
  const spur = { telegram: [], openrouter: [], sonst: [] };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const rumpf = typeof init?.body === "string" ? lesbar(init.body) : null;
    if (u.includes("api.telegram.org/file/")) {
      spur.telegram.push({ art: "download", url: u });
      // "OggS" — der Inhalt ist egal, er geht base64 an den Stub unten.
      return new Response(new Uint8Array([79, 103, 103, 83]), { status: 200 });
    }
    if (u.includes("api.telegram.org/bot")) {
      const methode = u.split("/").pop();
      spur.telegram.push({ art: methode, rumpf });
      if (methode === "getFile") return json({ ok: true, result: { file_path: "voice/file_1.oga" } });
      return json({ ok: true, result: {} });
    }
    if (u.includes("openrouter.ai")) {
      const istAudio = JSON.stringify(rumpf?.messages ?? []).includes("input_audio");
      spur.openrouter.push({ art: istAudio ? "transkription" : "chat", rumpf });
      return json({
        id: "gen-test",
        model: rumpf?.model,
        provider: "Stub",
        choices: [{ message: { role: "assistant", content: istAudio ? transkript : ANTWORT }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.0001 },
      });
    }
    spur.sonst.push(u);
    return json({});
  };
  return spur;
}

async function mitNetz(opts, arbeit) {
  const spur = stubNetz(opts);
  try {
    await arbeit();
  } finally {
    globalThis.fetch = echtesFetch;
  }
  return spur;
}

const gesendet = (spur) => spur.telegram.filter((x) => x.art === "sendMessage").map((x) => x.rumpf.text);
const sprachnachricht = (chatId, extra = {}) => ({
  update_id: 1,
  message: {
    chat: { id: chatId, first_name: "Test" },
    voice: { file_id: "AwACAgIAAxkBAAI-test", duration: 12, mime_type: "audio/ogg", file_size: 38000, ...extra },
  },
});

test("Sprachnachricht: Download -> Transkription -> Coach -> Textantwort", async () => {
  const chatId = 900_000_000 + Math.floor(Math.random() * 1_000_000);
  const userId = await konto(chatId);
  try {
    const spur = await mitNetz({}, () => handleTelegramUpdate(sprachnachricht(chatId)));

    // Telegram: die Datei wurde mit GENAU dieser file_id aufgeloest und geladen.
    const getFile = spur.telegram.find((x) => x.art === "getFile");
    assert.ok(getFile, "getFile muss laufen");
    assert.equal(getFile.rumpf.file_id, "AwACAgIAAxkBAAI-test");
    assert.ok(spur.telegram.some((x) => x.art === "download"), "der Download muss laufen");

    // OpenRouter: zuerst die Transkription — Gemini, Format ogg, kein anderes Modell.
    const tr = spur.openrouter.filter((x) => x.art === "transkription");
    assert.equal(tr.length, 1, "genau eine Transkription");
    assert.equal(tr[0].rumpf.model, TRANSKRIPTION);
    const audioTeil = tr[0].rumpf.messages.find((m) => m.role === "user").content[0];
    assert.equal(audioTeil.type, "input_audio");
    assert.equal(audioTeil.input_audio.format, "ogg");
    assert.equal(audioTeil.input_audio.data, Buffer.from("OggS").toString("base64"));

    // Dann der normale Chat: das Transkript ist die Nutzernachricht, mit Marker,
    // und es geht NICHT an das Transkriptionsmodell.
    const chat = spur.openrouter.filter((x) => x.art === "chat");
    assert.ok(chat.length >= 1, "der Coach muss aufgerufen werden");
    assert.notEqual(chat[0].rumpf.model, TRANSKRIPTION);
    const nutzer = JSON.stringify(chat[0].rumpf.messages.filter((m) => m.role === "user"));
    assert.ok(nutzer.includes(`${SPRACH_MARKER}${TRANSKRIPT}`), `Transkript mit Marker fehlt im Chat-Aufruf: ${nutzer.slice(0, 300)}`);

    // Zurueck an Telegram geht die Antwort des Coachs — Text, keine Sprachausgabe.
    const texte = gesendet(spur);
    assert.equal(texte.length, 1, `erwartet EINE Nachricht, bekommen: ${JSON.stringify(texte)}`);
    assert.match(texte[0], /Knie gehalten/);
    assert.ok(!spur.telegram.some((x) => x.art === "sendVoice"), "keine Sprachausgabe");

    // Der Verlauf traegt die Nachricht mit Marker — im Web-Chat sichtbar.
    const rows = await db.select().from(coachMessages).where(eq(coachMessages.userId, userId));
    const eigene = rows.find((r) => r.role === "user");
    assert.ok(eigene, "die Nutzernachricht muss persistiert sein");
    assert.equal(eigene.content, `${SPRACH_MARKER}${TRANSKRIPT}`);
    assert.ok(rows.some((r) => r.role === "assistant" && /Knie gehalten/.test(r.content)), "die Antwort muss persistiert sein");
  } finally {
    await loeschen(userId);
  }
});

test("Absagen: zu lang, unbekanntes Format, nichts verstanden — je ohne die teuren Schritte", async (t) => {
  const chatId = 910_000_000 + Math.floor(Math.random() * 1_000_000);
  const userId = await konto(chatId);
  try {
    await t.test("zu lang: Absage, KEIN Download, KEIN Modell", async () => {
      const spur = await mitNetz({}, () => handleTelegramUpdate(sprachnachricht(chatId, { duration: 600 })));
      assert.match(gesendet(spur)[0], /5 Minuten/);
      assert.ok(!spur.telegram.some((x) => x.art === "getFile"));
      assert.equal(spur.openrouter.length, 0);
    });

    await t.test("Audiodatei in unbekanntem Format: Absage mit dem Format", async () => {
      const spur = await mitNetz({}, () =>
        handleTelegramUpdate({
          update_id: 2,
          message: {
            chat: { id: chatId },
            audio: { file_id: "x", duration: 5, mime_type: "audio/midi", file_name: "song.mid", file_size: 1000 },
          },
        }),
      );
      assert.match(gesendet(spur)[0], /Audioformat \(audio\/midi\)/);
      assert.ok(!spur.telegram.some((x) => x.art === "getFile"));
      assert.equal(spur.openrouter.length, 0);
    });

    await t.test("Modell hoert nichts: ehrliche Rueckfrage, KEIN Coach-Aufruf, nichts im Verlauf", async () => {
      const spur = await mitNetz({ transkript: "[unverstaendlich]" }, () => handleTelegramUpdate(sprachnachricht(chatId)));
      assert.match(gesendet(spur)[0], /nichts verstanden/);
      assert.equal(spur.openrouter.filter((x) => x.art === "chat").length, 0);
      const rows = await db.select().from(coachMessages).where(eq(coachMessages.userId, userId));
      assert.equal(rows.length, 0, "eine leere Aufnahme darf keine Nachricht im Verlauf hinterlassen");
    });
  } finally {
    await loeschen(userId);
  }
});

test("nicht verknuepft: der Hinweis auf /link, ohne Download", async () => {
  const chatId = 920_000_000 + Math.floor(Math.random() * 1_000_000);
  const spur = await mitNetz({}, () => handleTelegramUpdate(sprachnachricht(chatId)));
  assert.match(gesendet(spur)[0], /noch nicht mit einem Konto verkn/);
  assert.ok(!spur.telegram.some((x) => x.art === "getFile"));
  assert.equal(spur.openrouter.length, 0);
});
