// Der Telegram-Webhook blieb offen, weil niemand einen Knopf gedrueckt hat.
//
// Die Pruefung fiel offen aus, solange auf /admin nicht einmal
// "Telegram-Webhook sichern" geklickt wurde. Ein Klick, der nie faellig wird,
// faellt aber nie auf — und offen heisst: wer die Adresse kennt (sie ist
// ratbar: <APP_URL>/api/telegram/webhook), kann eine Nachricht im Namen eines
// verknuepften Athleten faelschen. Der Coach fuehrt daraufhin Werkzeuge aus
// (Trainings aendern und loeschen, Gedaechtnis loeschen) und antwortet mit dem
// vollen Gesundheitskontext. Die Chat-ID ist eine Zahl, kein Geheimnis.
//
// Jetzt heilt sich der Zustand selbst, in beide Richtungen:
//  - kam das Geheimnis einmal korrekt an, wird scharf geschaltet;
//  - kam es nie an, registriert sich der Webhook selbst nach.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test schreibt in engine_settings — nur gegen eine lokale Datenbank.");
}
process.env.SESSION_SECRET ??= "test-session-secret-fuer-die-ableitung";

const { db } = await import("../db/index.ts");
const { engineSettings } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { istEchterTelegramAufruf, telegramWebhookGeheimnis, webhookIstGesichert, TELEGRAM_SETTINGS_ID } = await import(
  "../lib/telegramWebhook.ts"
);

const zuruecksetzen = () => db.delete(engineSettings).where(eq(engineSettings.id, TELEGRAM_SETTINGS_ID));
const anfrage = (header) =>
  new Request("https://beispiel.invalid/api/telegram/webhook", {
    method: "POST",
    headers: header ? { "x-telegram-bot-api-secret-token": header } : {},
  });
// Warten, bis der absichtlich nicht abgewartete Schreibvorgang durch ist.
const kurzWarten = () => new Promise((r) => setTimeout(r, 300));

test("das Geheimnis wird abgeleitet, nicht konfiguriert", async (t) => {
  await t.test("aus SESSION_SECRET, das ohnehin gesetzt sein muss", () => {
    const g = telegramWebhookGeheimnis();
    assert.ok(g.length > 0, "ohne Geheimnis kann gar nicht geprueft werden");
    assert.match(g, /^[a-f0-9]{64}$/, "Telegram erlaubt nur A-Z a-z 0-9 _ -");
  });

  await t.test("und ist stabil ueber Aufrufe hinweg", () => {
    // Waere es das nicht, wuerde jeder Neustart den Webhook toeten.
    assert.equal(telegramWebhookGeheimnis(), telegramWebhookGeheimnis());
  });
});

test("ein korrekter Header schaltet scharf, ohne dass jemand klickt", async (t) => {
  await zuruecksetzen();
  try {
    assert.equal(await webhookIstGesichert(), false, "Ausgangslage: ungesichert");

    const ok = await istEchterTelegramAufruf(anfrage(telegramWebhookGeheimnis()));
    await t.test("der Aufruf gilt als echt", () => assert.equal(ok, true));

    await kurzWarten();
    await t.test("und der Zustand ist jetzt gesichert", async () => {
      assert.equal(await webhookIstGesichert(), true);
    });

    await t.test("danach wird ein Aufruf OHNE Header abgewiesen", async () => {
      // Das ist der eigentliche Zweck: die Tuer ist zu, ohne Zutun.
      assert.equal(await istEchterTelegramAufruf(anfrage(null)), false);
    });

    await t.test("und einer mit FALSCHEM Header ebenso", async () => {
      assert.equal(await istEchterTelegramAufruf(anfrage("f".repeat(64))), false);
    });
  } finally {
    await zuruecksetzen();
  }
});

test("ohne Header und ohne Sicherung wird nachregistriert", async (t) => {
  await zuruecksetzen();
  const echterFetch = globalThis.fetch;
  const gerufen = [];
  // Kein Bot-Token gesetzt heisst: die Nachregistrierung kehrt frueh zurueck.
  // Damit der Weg ueberhaupt begangen wird, setzen wir einen und fangen den
  // Aufruf ab — ein echter Request an Telegram gehoert nicht in einen Test.
  const vorherToken = process.env.TELEGRAM_BOT_TOKEN;
  const vorherUrl = process.env.APP_URL;
  process.env.TELEGRAM_BOT_TOKEN = `test-${randomUUID()}`;
  process.env.APP_URL = "https://ai-coach.beispiel.invalid";
  globalThis.fetch = async (url, init) => {
    gerufen.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
  };

  try {
    const ok = await istEchterTelegramAufruf(anfrage(null));

    await t.test("dieser eine Aufruf kommt noch durch", () => {
      // Ihn abzuweisen wuerde Telegram tot machen, bis jemand eingreift —
      // und genau dieses Risiko war der Grund fuer die offene Vorgabe.
      assert.equal(ok, true);
    });

    await kurzWarten();
    await t.test("aber setWebhook laeuft, mit Geheimnis", () => {
      assert.equal(gerufen.length, 1, "keine Nachregistrierung ausgeloest");
      assert.match(gerufen[0].url, /\/setWebhook$/);
      assert.equal(gerufen[0].body.secret_token, telegramWebhookGeheimnis());
    });

    await t.test("und zwar auf DIESELBE Adresse, die ohnehin registriert ist", () => {
      // setWebhook ueberschreibt die Registrierung — mit einer anderen
      // Adresse waere Telegram danach an die falsche Stelle gerichtet.
      assert.equal(gerufen[0].body.url, "https://ai-coach.beispiel.invalid/api/telegram/webhook");
    });
  } finally {
    globalThis.fetch = echterFetch;
    if (vorherToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = vorherToken;
    if (vorherUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = vorherUrl;
    await zuruecksetzen();
  }
});

test("lokal wird nicht nachregistriert", async (t) => {
  await zuruecksetzen();
  const echterFetch = globalThis.fetch;
  const gerufen = [];
  const vorherToken = process.env.TELEGRAM_BOT_TOKEN;
  const vorherUrl = process.env.APP_URL;
  process.env.TELEGRAM_BOT_TOKEN = `test-${randomUUID()}`;
  process.env.APP_URL = "http://localhost:3000";
  globalThis.fetch = async (url) => {
    gerufen.push(String(url));
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  try {
    await istEchterTelegramAufruf(anfrage(null));
    await kurzWarten();
    await t.test("sonst zeigte der Produktions-Bot auf einen Entwicklungsrechner", () => {
      assert.deepEqual(gerufen, []);
    });
  } finally {
    globalThis.fetch = echterFetch;
    if (vorherToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = vorherToken;
    if (vorherUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = vorherUrl;
    await zuruecksetzen();
  }
});
