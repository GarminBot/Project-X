// Eine Sprachnachricht ueber WhatsApp, von Ende zu Ende — echte Datenbank,
// echter Eingang, echter Chat-Pfad; nur das Netz ist abgefangen.
//
// Am 29.10.2026 schickte Sabrina, die als Einzige WhatsApp nutzt, eine
// Sprachnachricht und bekam "konnte ich gerade nicht verarbeiten". Seit dem
// 21.10. fuehrte OpenRouter das Transkriptionsmodell nicht mehr in der
// EU-Region, und jeder Versuch endete mit 404 — auf Telegram ebenso. Fuer den
// WhatsApp-Weg gab es bis dahin keinen einzigen Test. Dieser haelt fest: die
// Aufnahme wird bei Meta geholt, transkribiert (scheitert das erste Modell,
// schreibt der Ersatz mit), und die Antwort des Coachs geht an den Athleten.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.WHATSAPP_TOKEN = "EAAtest";
process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
process.env.WHATSAPP_APP_SECRET = "0".repeat(32);
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-whatsapp-sprache";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-key";
// Fuer die Betreiber-Meldung, wenn beide hoerenden Modelle scheitern.
process.env.TELEGRAM_BOT_TOKEN = "123:whatsapp-sprache";
delete process.env.OPENROUTER_PROVIDER;
delete process.env.COACH_TRANSKRIPTIONS_MODELL;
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
const { users, athleteProfiles, connections, coachMessages, verarbeiteteUpdates } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const { handleWhatsAppUpdate } = await import("../lib/whatsapp.ts");
const { TRANSKRIPTION, TRANSKRIPTION_RUECKFALL } = await import("../lib/llm/modelle.ts");
const { SPRACH_MARKER } = await import("../lib/telegramDatei.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");

const echtesFetch = globalThis.fetch;
const TRANSKRIPT = "Bis auf die Krafteinheit am Montag habe ich alles nachgeholt. Bitte den Plan nicht aendern.";
const ANTWORT = "Danke, dann bleibt der Plan, wie er ist. Heute Abend steht die Athletik an.";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const lesbar = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** Der 404, mit dem OpenRouter ab dem 21.10. jede Transkription ablehnte. */
const ohneEuRegion = () =>
  json(
    {
      error: {
        message:
          "No allowed providers are available for the selected model. Providers serving google/gemini-2.5-flash-lite: google-ai-studio, but your request's provider.only preference permits only: google-vertex/eu.",
        code: 404,
      },
    },
    404,
  );

/**
 * Das Netz: Meta (Medien-Adresse, Download, Nachrichten) und OpenRouter
 * (Transkription, erkannt am input_audio-Teil; sonst der Chat).
 * `transkription` liefert je Versuch eine Response.
 */
function stubNetz({ transkription }) {
  const spur = { meta: [], download: 0, transkription: [], chat: [], telegram: [], sonst: [] };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const rumpf = typeof init?.body === "string" ? lesbar(init.body) : null;
    if (u.startsWith("https://api.telegram.org/")) {
      spur.telegram.push({ methode: u.split("/").pop(), rumpf });
      return json({ ok: true, result: { message_id: 1 } });
    }
    if (u.startsWith("https://lookaside.fbsbx.com/")) {
      spur.download++;
      return new Response(new Uint8Array([79, 103, 103, 83]), { status: 200 });
    }
    if (u.startsWith("https://graph.facebook.com/")) {
      spur.meta.push({ url: u, rumpf });
      if (!rumpf) {
        // Die Medien-ID nennt die Download-Adresse.
        return json({ url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=test", mime_type: "audio/ogg; codecs=opus", file_size: 4 });
      }
      return json({ messaging_product: "whatsapp", messages: [{ id: `wamid.aus.${spur.meta.length}` }] });
    }
    if (u.includes("openrouter.ai")) {
      const istAudio = JSON.stringify(rumpf?.messages ?? []).includes("input_audio");
      if (istAudio) {
        spur.transkription.push(rumpf);
        return transkription[Math.min(spur.transkription.length - 1, transkription.length - 1)]();
      }
      spur.chat.push(rumpf);
      return json({
        id: "gen-test",
        model: rumpf?.model,
        provider: "Stub",
        choices: [{ message: { role: "assistant", content: ANTWORT }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.0001 },
      });
    }
    // Alles andere (Wetter, Kalender …) bekommt ein leeres Objekt und wird notiert.
    spur.sonst.push(u);
    return json({});
  };
  return spur;
}

const transkriptAntwort = () =>
  json({
    id: "gen-test",
    model: TRANSKRIPTION_RUECKFALL,
    provider: "Google",
    choices: [{ message: { role: "assistant", content: TRANSKRIPT }, finish_reason: "stop" }],
    usage: { prompt_tokens: 532, completion_tokens: 42, cost: 0.0002 },
  });

/** Nur die Nachrichten an den Athleten (ohne "gelesen/schreibt" und ohne Medienabruf). */
const anAthlet = (spur) => spur.meta.filter((m) => m.rumpf?.type).map((m) => m.rumpf.text?.body ?? m.rumpf.interactive?.body?.text ?? "");

const konten = [];
const updateIds = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
  if (updateIds.length) await db.delete(verarbeiteteUpdates).where(inArray(verarbeiteteUpdates.updateId, updateIds));
});

let nummer = 41790000900;
async function athlet() {
  const id = randomUUID();
  konten.push(id);
  const nr = String(nummer++);
  await db.insert(users).values({ id, email: `wa-sprache-${id}@test.invalid`, name: "Sabrina" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "fitness", level: "einsteiger", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "whatsapp", externalId: nr, meta: { letzteEingehende: new Date().toISOString() } });
  return { id, nr };
}

/** Eine Sprachnachricht, wie Meta sie schickt. */
function sprachnachricht(from) {
  const id = `wamid.sprache.${randomUUID()}`;
  updateIds.push(id);
  return {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                { from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "audio", audio: { id: "media-123", mime_type: "audio/ogg; codecs=opus", voice: true } },
              ],
            },
          },
        ],
      },
    ],
  };
}

test("Sprachnachricht ueber WhatsApp: das erste Modell ist in der EU-Region weg, der Ersatz schreibt mit, der Coach antwortet", async () => {
  _sicherungZuruecksetzen();
  const a = await athlet();
  try {
    const spur = stubNetz({ transkription: [ohneEuRegion, transkriptAntwort] });
    try {
      await handleWhatsAppUpdate(sprachnachricht(a.nr));
    } finally {
      globalThis.fetch = echtesFetch;
    }

    assert.equal(spur.download, 1, "die Aufnahme muss bei Meta geholt werden");
    assert.deepEqual(
      spur.transkription.map((r) => r.model),
      [TRANSKRIPTION, TRANSKRIPTION_RUECKFALL],
      "erst das Modell, dann der Ersatz",
    );
    for (const r of spur.transkription) assert.deepEqual(r.provider.only, ["google-vertex/eu"]);
    assert.equal(spur.transkription[1].messages.find((m) => m.role === "user").content[0].input_audio.format, "ogg");

    // Der Coach bekommt das Transkript mit Marker — wie eine getippte Nachricht.
    assert.ok(spur.chat.length >= 1, "der Coach muss aufgerufen werden");
    assert.ok(JSON.stringify(spur.chat[0].messages).includes(`${SPRACH_MARKER}${TRANSKRIPT}`), "Transkript mit Marker fehlt im Chat-Aufruf");

    const texte = anAthlet(spur);
    assert.equal(texte.length, 1, `erwartet EINE Nachricht, bekommen: ${JSON.stringify(texte)}`);
    assert.match(texte[0], /Plan, wie er ist/);
    assert.doesNotMatch(texte[0], /nicht verarbeiten/);
    assert.equal(spur.telegram.length, 0, "schreibt der Ersatz mit, gibt es keine Betreiber-Meldung");

    const rows = await db.select().from(coachMessages).where(eq(coachMessages.userId, a.id));
    assert.ok(rows.some((r) => r.role === "user" && r.content === `${SPRACH_MARKER}${TRANSKRIPT}`), "die Nutzernachricht muss im Verlauf stehen");
  } finally {
    _sicherungZuruecksetzen();
  }
});

test("scheitern beide hoerenden Modelle: ehrliche Absage an den Athleten, kein Coach-Aufruf — und der Betreiber erfaehrt es", async () => {
  _sicherungZuruecksetzen();
  const a = await athlet();
  // Ein Admin mit Telegram: dorthin geht die Betreiber-Meldung (lib/opsAlarm.ts).
  const admin = randomUUID();
  konten.push(admin);
  const adminChat = 880_000_000 + Math.floor(Math.random() * 1_000_000);
  await db.insert(users).values({ id: admin, email: `wa-sprache-admin-${admin}@test.invalid`, name: "Betreiber" });
  await db.insert(athleteProfiles).values({ userId: admin, role: "admin", coachIntroCompleted: true });
  await db.insert(connections).values({ userId: admin, provider: "telegram", externalId: String(adminChat) });
  try {
    const spur = stubNetz({ transkription: [ohneEuRegion] });
    try {
      await handleWhatsAppUpdate(sprachnachricht(a.nr));
    } finally {
      globalThis.fetch = echtesFetch;
    }
    assert.equal(spur.transkription.length, 2, "genau ein Ersatzversuch");
    assert.equal(spur.chat.length, 0, "ohne Transkript kein Coach-Aufruf");
    const texte = anAthlet(spur);
    assert.equal(texte.length, 1);
    assert.match(texte[0], /schreib es mir kurz als Text/);
    // Vom 21. bis 29.10. scheiterte jede Sprachnachricht, und niemand merkte es.
    const meldung = spur.telegram.find((t) => t.methode === "sendMessage" && String(t.rumpf?.chat_id) === String(adminChat));
    assert.ok(meldung, `keine Betreiber-Meldung an den Admin: ${JSON.stringify(spur.telegram.map((t) => t.rumpf?.chat_id))}`);
    assert.match(meldung.rumpf.text, /Sprachnachricht liess sich nicht in Text umwandeln/);
    assert.match(meldung.rumpf.text, /No allowed providers/);
    assert.doesNotMatch(meldung.rumpf.text, new RegExp(a.id), "nur die Kurzkennung des Kontos");
  } finally {
    _sicherungZuruecksetzen();
  }
});
