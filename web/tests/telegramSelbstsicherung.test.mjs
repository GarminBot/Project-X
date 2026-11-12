// Der Telegram-Webhook blieb offen, weil niemand einen Knopf gedrueckt hat —
// und der Fix dafuer hat prompt eine neue Falle eingebaut.
//
// TEIL 1 (das urspruengliche Loch): die Pruefung fiel offen aus, solange auf
// /admin nicht einmal "Telegram-Webhook sichern" geklickt wurde. Ein Klick,
// der nie faellig wird, faellt nie auf — und offen heisst: wer die ratbare
// Adresse kennt, kann eine Nachricht im Namen eines verknuepften Athleten
// faelschen. Der Coach fuehrt daraufhin Werkzeuge aus und antwortet mit dem
// vollen Gesundheitskontext.
//
// TEIL 2 (die Falle im Fix): das automatische Scharfschalten hat einen
// Zustand geschaffen, den es vorher nur nach einem bewussten Klick gab.
// Aendert sich das Geheimnis danach — SESSION_SECRET rotiert, oder jemand
// setzt nachtraeglich TELEGRAM_WEBHOOK_SECRET —, passt der Header nie wieder,
// und die strenge Pruefung stand VOR dem Selbstheilungs-Zweig. Telegram waere
// still und dauerhaft tot gewesen, mit 401 auf jedes Update und ohne Hinweis
// auf die Ursache.
import { test, before, after } from "node:test";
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
const { istEchterTelegramAufruf, telegramWebhookGeheimnis, geheimnisFingerabdruck, webhookIstGesichert, TELEGRAM_SETTINGS_ID } =
  await import("../lib/telegramWebhook.ts");

// Die Zeile "telegram" ist global, und tests/telegramKnoepfe.test.mjs schreibt
// sie in seinen Webhook-Faellen auch. Ohne Sperre liefen die zwei Dateien
// ineinander (tests/telegramSperre.mjs). Die Datei haelt sie von Anfang bis Ende.
const { telegramExklusiv } = await import("./telegramSperre.mjs");
let sperreFrei = null;
before(async () => {
  sperreFrei = await telegramExklusiv();
});
after(async () => {
  await sperreFrei?.();
});

const zuruecksetzen = () => db.delete(engineSettings).where(eq(engineSettings.id, TELEGRAM_SETTINGS_ID));
const setzeZustand = (z) =>
  db
    .insert(engineSettings)
    .values({ id: TELEGRAM_SETTINGS_ID, settings: z, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: z, updatedAt: new Date() } });
const leseZustand = async () => {
  const [r] = await db.select().from(engineSettings).where(eq(engineSettings.id, TELEGRAM_SETTINGS_ID)).limit(1);
  return r?.settings ?? null;
};
const anfrage = (header) =>
  new Request("https://beispiel.invalid/api/telegram/webhook", {
    method: "POST",
    headers: header ? { "x-telegram-bot-api-secret-token": header } : {},
  });
const kurzWarten = () => new Promise((r) => setTimeout(r, 400));

/** Netz abfangen und mitschreiben, damit kein Test Telegram wirklich ruft. */
function mitNetz(fn) {
  return async (...args) => {
    const echt = globalThis.fetch;
    const gerufen = [];
    const vorherToken = process.env.TELEGRAM_BOT_TOKEN;
    const vorherUrl = process.env.APP_URL;
    process.env.TELEGRAM_BOT_TOKEN = `test-${randomUUID()}`;
    process.env.APP_URL = "https://ai-coach.beispiel.invalid";
    globalThis.fetch = async (url, init) => {
      gerufen.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
    };
    try {
      return await fn(gerufen, ...args);
    } finally {
      globalThis.fetch = echt;
      if (vorherToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = vorherToken;
      if (vorherUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = vorherUrl;
    }
  };
}

test("das Geheimnis wird abgeleitet, nicht konfiguriert", async (t) => {
  await t.test("aus SESSION_SECRET, das ohnehin gesetzt sein muss", () => {
    const g = telegramWebhookGeheimnis();
    assert.ok(g.length > 0, "ohne Geheimnis kann gar nicht geprueft werden");
    assert.match(g, /^[a-f0-9]{64}$/, "Telegram erlaubt nur A-Z a-z 0-9 _ -");
  });

  await t.test("und ist stabil ueber Aufrufe hinweg", () => {
    assert.equal(telegramWebhookGeheimnis(), telegramWebhookGeheimnis());
  });

  await t.test("der Fingerabdruck ist NICHT das Geheimnis", () => {
    // Er landet in der Datenbank; das Geheimnis soll dort nicht stehen.
    const g = telegramWebhookGeheimnis();
    const f = geheimnisFingerabdruck(g);
    assert.notEqual(f, g);
    assert.equal(f.length, 16);
    assert.equal(g.includes(f), false);
  });
});

test("ein korrekter Header schaltet scharf, ohne dass jemand klickt", async (t) => {
  await zuruecksetzen();
  try {
    assert.equal(await webhookIstGesichert(), false, "Ausgangslage: ungesichert");

    const ok = await istEchterTelegramAufruf(anfrage(telegramWebhookGeheimnis()));
    await t.test("der Aufruf gilt als echt", () => assert.equal(ok, true));

    await kurzWarten();
    await t.test("der Zustand ist gesichert — MIT Fingerabdruck", async () => {
      const z = await leseZustand();
      assert.equal(z.gesichert, true);
      assert.equal(z.fingerabdruck, geheimnisFingerabdruck(telegramWebhookGeheimnis()));
    });

    await t.test("danach wird ein Aufruf OHNE Header abgewiesen", async () => {
      assert.equal(await istEchterTelegramAufruf(anfrage(null)), false);
    });

    await t.test("und einer mit FALSCHEM Header ebenso", async () => {
      assert.equal(await istEchterTelegramAufruf(anfrage("f".repeat(64))), false);
    });
  } finally {
    await zuruecksetzen();
  }
});

test("DIE FALLE: das Geheimnis rotiert", async (t) => {
  await zuruecksetzen();
  const vorher = process.env.SESSION_SECRET;
  try {
    // Erst regulaer scharf schalten.
    await istEchterTelegramAufruf(anfrage(telegramWebhookGeheimnis()));
    await kurzWarten();
    const alterAbdruck = (await leseZustand()).fingerabdruck;

    // Jetzt rotiert SESSION_SECRET — das abgeleitete Geheimnis ist ein anderes.
    process.env.SESSION_SECRET = `rotiert-${randomUUID()}`;
    assert.notEqual(geheimnisFingerabdruck(telegramWebhookGeheimnis()), alterAbdruck);

    await mitNetz(async (gerufen) => {
      // Telegram schickt weiterhin den ALTEN Header — der passt nicht mehr.
      const durchgelassen = await istEchterTelegramAufruf(anfrage("alter-header-passt-nicht"));
      await kurzWarten();

      await t.test("der Aufruf wird trotzdem ABGEWIESEN", () => {
        // Das ist der Unterschied zum offenen Zustand: die Rotation macht
        // kein Loch auf.
        assert.equal(durchgelassen, false);
      });

      await t.test("aber es wird nachregistriert — sonst waere der Kanal tot", () => {
        // GENAU DAS war vorher unmoeglich: die strenge Pruefung stand vor dem
        // Selbstheilungs-Zweig, der war damit unerreichbar.
        assert.equal(gerufen.length, 1, "keine Nachregistrierung ausgeloest");
        assert.match(gerufen[0].url, /\/setWebhook$/);
        assert.equal(gerufen[0].body.secret_token, telegramWebhookGeheimnis(), "das NEUE Geheimnis muss mit");
      });

      await t.test("und der naechste Aufruf mit dem neuen Header kommt durch", async () => {
        assert.equal(await istEchterTelegramAufruf(anfrage(telegramWebhookGeheimnis())), true);
      });
    })();
  } finally {
    process.env.SESSION_SECRET = vorher;
    await zuruecksetzen();
  }
});

test("eine Altbestands-Zeile ohne Fingerabdruck", async (t) => {
  // Genau die Zeile, die heute in Produktion steht.
  await zuruecksetzen();
  try {
    await setzeZustand({ gesichert: true });

    await mitNetz(async (gerufen) => {
      await t.test("ein headerloser Aufruf wird abgewiesen — kein Loch", async () => {
        assert.equal(await istEchterTelegramAufruf(anfrage(null)), false);
      });

      await kurzWarten();
      await t.test("es wird nachregistriert, weil der Abdruck fehlt", () => {
        // Fehlt er, ist eine Rotation nicht ausschliessbar — also
        // nachregistrieren, aber ohne durchzulassen.
        assert.equal(gerufen.length, 1);
      });
    })();

    await t.test("und ein korrekter Header traegt den Abdruck nach", async () => {
      await istEchterTelegramAufruf(anfrage(telegramWebhookGeheimnis()));
      await kurzWarten();
      const z = await leseZustand();
      assert.equal(z.fingerabdruck, geheimnisFingerabdruck(telegramWebhookGeheimnis()));
      assert.equal(z.gesichert, true);
    });
  } finally {
    await zuruecksetzen();
  }
});

test("ohne Header und ohne Sicherung wird durchgelassen und nachregistriert", async (t) => {
  await zuruecksetzen();
  try {
    await mitNetz(async (gerufen) => {
      const ok = await istEchterTelegramAufruf(anfrage(null));

      await t.test("dieser Aufruf kommt durch", () => {
        // Ihn abzuweisen wuerde eine frische Installation tot machen — und
        // genau dieses Risiko war der Grund fuer die offene Vorgabe.
        assert.equal(ok, true);
      });

      await kurzWarten();
      await t.test("setWebhook laeuft, mit Geheimnis und derselben Adresse", () => {
        assert.equal(gerufen.length, 1);
        assert.equal(gerufen[0].body.secret_token, telegramWebhookGeheimnis());
        assert.equal(gerufen[0].body.url, "https://ai-coach.beispiel.invalid/api/telegram/webhook");
      });
    })();
  } finally {
    await zuruecksetzen();
  }
});

test("die Nachregistrierung ist gedrosselt", async (t) => {
  await zuruecksetzen();
  try {
    await mitNetz(async (gerufen) => {
      // Zwanzig headerlose Aufrufe in Folge — ohne Drossel waeren das zwanzig
      // ausgehende setWebhook-Requests. Ein Angreifer koennte damit Telegrams
      // eigene Drosselung ausloesen und die Selbstheilung aktiv verhindern.
      for (let i = 0; i < 20; i++) {
        await istEchterTelegramAufruf(anfrage(null));
        await kurzWarten();
      }

      await t.test("aus 20 Aufrufen wird EIN setWebhook", () => {
        assert.equal(gerufen.length, 1, `${gerufen.length} Registrierungen statt 1`);
      });

      await t.test("und der Zeitstempel steht in der Datenbank, nicht im Prozessspeicher", async () => {
        // Auf Vercel hat jede Invocation ihren eigenen Speicher — eine
        // Modul-Variable waere wirkungslos.
        const z = await leseZustand();
        assert.equal(typeof z.letzterVersuch, "number");
        assert.ok(Date.now() - z.letzterVersuch < 60_000);
      });
    })();
  } finally {
    await zuruecksetzen();
  }
});

test("lokal wird nicht nachregistriert", async (t) => {
  await zuruecksetzen();
  const echt = globalThis.fetch;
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
    globalThis.fetch = echt;
    if (vorherToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = vorherToken;
    if (vorherUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = vorherUrl;
    await zuruecksetzen();
  }
});

test("der /admin-Knopf schreibt den Fingerabdruck mit", async (t) => {
  // Sonst entstuende ueber den anderen Weg wieder eine Zeile, die eine
  // Rotation nicht erkennen kann.
  const s = readFileSync(new URL("../lib/adminActions.ts", import.meta.url), "utf8");
  await t.test("merkeWebhookGesichert bekommt den Fingerabdruck", () => {
    // Bewusst OHNE die schliessende Klammer festgenagelt: seit dem
    // Domainwechsel-Fix nimmt die Funktion ein zweites Argument (die
    // registrierte URL) entgegen. Der Waechter soll die FEHLENDE Uebergabe
    // des Fingerabdrucks fangen, nicht die Anzahl der Argumente — sonst wird
    // er bei jeder Erweiterung rot, ohne dass etwas kaputt ist.
    assert.match(s, /merkeWebhookGesichert\(geheimnisFingerabdruck\(geheimnis\)[,)]/);
  });
});
