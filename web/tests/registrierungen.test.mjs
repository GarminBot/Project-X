/**
 * Jede Registrierung, die beim Anbieter liegt und auf eine Adresse von uns
 * zeigt, wird aus dem Hintergrund-Takt geprueft — nicht aus einem eingehenden
 * Request.
 *
 * ── DER VORFALL, VERALLGEMEINERT ──────────────────────────────────────────
 * Telegram hat seit dem Domainwechsel eine Pruefung im Takt. Strava hatte nur
 * einen Knopf auf /verbindungen: zeigte die Subscription auf die alte Domain,
 * kam kein Event mehr, und nichts meldete es. Jetzt teilen sich beide die
 * Entscheidung (lib/registrierungsEntscheid.ts) und den Takt
 * (lib/registrierungen.ts); Strava bekommt dieselbe Drossel und denselben
 * Normalfall ohne Netzaufruf.
 *
 * Die Strava-Pruefung laeuft hier gegen die lokale Datenbank mit Attrappen
 * fuer Strava — geprueft wird, WANN sie zum Netz greift und was sie merkt.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
// Oeffentliche Adresse und ein (wertloser) Strava-Zugang: ohne beides wuerde
// die Pruefung zu Recht uebersprungen, und die Faelle unten waeren leer.
process.env.APP_URL = "https://sniixx.com";
process.env.STRAVA_CLIENT_ID = "test-client";
process.env.STRAVA_CLIENT_SECRET = "test-secret";

const { db } = await import("../db/index.ts");
const { engineSettings } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { entscheideVorab, entscheideNachAbfrage, ABFRAGE_ABSTAND_MS, lageText } = await import(
  "../lib/registrierungsEntscheid.ts"
);
const { pruefeStravaRegistrierung, leseStravaZustand, STRAVA_SETTINGS_ID } = await import(
  "../lib/stravaRegistrierung.ts"
);
const { REGISTRIERUNGEN, pruefeRegistrierungen, registrierungsLage, REGISTRIERUNGEN_SETTINGS_ID } = await import(
  "../lib/registrierungen.ts"
);
const telegram = await import("../lib/telegramWebhook.ts");

const JETZT = 1_757_000_000_000;
const NEU = "https://sniixx.com/api/webhooks/strava";
const ALT = "https://project-x-gamma-five.vercel.app/api/webhooks/strava";

const loesche = (id) => db.delete(engineSettings).where(eq(engineSettings.id, id));
const setze = (id, z) =>
  db
    .insert(engineSettings)
    .values({ id, settings: z, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: z, updatedAt: new Date() } });

/** Attrappe fuer Strava, die mitschreibt, was gerufen wurde. */
function attrappe({ liste = [], anlegenFehler = null, listeFehler = null } = {}) {
  const rufe = { liste: 0, anlegen: 0 };
  return {
    rufe,
    io: {
      liste: async () => {
        rufe.liste++;
        if (listeFehler) throw new Error(listeFehler);
        return liste;
      },
      anlegen: async () => {
        rufe.anlegen++;
        if (anlegenFehler) throw new Error(anlegenFehler);
        return { id: 4711, callbackUrl: NEU, recreated: liste.length > 0 };
      },
      jetzt: () => JETZT,
    },
  };
}

// ── Die gemeinsame Entscheidung ─────────────────────────────────────────────

test("die gemeinsame Vorab-Entscheidung", async (t) => {
  const eingabe = (u = {}) => ({ fehlt: null, erwartet: NEU, jetzt: JETZT, ...u });

  await t.test("der Normalfall kostet keinen Netzaufruf", () => {
    assert.equal(entscheideVorab(eingabe({ gemerkt: NEU })).art, "unveraendert");
  });
  await t.test("ein Domainwechsel loest eine Abfrage aus", () => {
    assert.equal(entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: 0 })).art, "fragen");
  });
  await t.test("ohne gemerkte Adresse wird gefragt", () => {
    assert.equal(entscheideVorab(eingabe({ letzteAbfrage: 0 })).art, "fragen");
  });
  await t.test("was fehlt, wird beim Namen genannt", () => {
    const e = entscheideVorab(eingabe({ fehlt: "STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen" }));
    assert.equal(e.art, "uebersprungen");
    assert.equal(e.grund, "STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen");
  });
  await t.test("die Drossel gilt bis genau zur Grenze", () => {
    assert.equal(entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: JETZT - 60_000 })).grund, "gedrosselt");
    assert.equal(entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: JETZT - ABFRAGE_ABSTAND_MS })).art, "fragen");
  });
  await t.test("eine lokale Adresse wird NIE registriert — auch vor der Drossel", () => {
    const e = entscheideVorab(eingabe({ erwartet: "http://localhost:3000/api/webhooks/strava", letzteAbfrage: 0 }));
    assert.equal(e.grund, "lokale Adresse");
  });
});

test("die gemeinsame Entscheidung nach der Abfrage", async (t) => {
  await t.test("keine Antwort heisst fehlgeschlagen, mit Anbieternamen", () => {
    const e = entscheideNachAbfrage(NEU, null, "Strava");
    assert.equal(e.art, "fehlgeschlagen");
    assert.equal(e.grund, "Strava nicht erreichbar");
  });
  await t.test("passt bereits", () => {
    assert.equal(entscheideNachAbfrage(NEU, NEU).art, "bestaetigt");
  });
  await t.test("zeigt woandershin", () => {
    const e = entscheideNachAbfrage(NEU, ALT);
    assert.equal(e.art, "registrieren");
    assert.equal(e.alt, ALT);
  });
  await t.test("jede Lage hat einen Kurztext", () => {
    for (const l of [
      { art: "uebersprungen", grund: "x" },
      { art: "unveraendert" },
      { art: "bestaetigt", url: NEU },
      { art: "neu-registriert", alt: ALT, neu: NEU },
      { art: "fehlgeschlagen", grund: "y" },
    ]) {
      assert.ok(lageText(l).length > 0, l.art);
    }
  });
});

test("Telegram entscheidet weiterhin gleich — nur ueber die gemeinsame Stelle", () => {
  // Die Telegram-Fassung ist jetzt eine Uebersetzung; ihre Tests
  // (telegramAdresse.test.mjs) laufen unveraendert. Hier nur die Uebersetzung
  // der Voraussetzungen, weil genau die in der Verallgemeinerung verloren
  // gehen koennte.
  const basis = { erwartet: NEU, jetzt: JETZT, letzteAbfrage: 0 };
  assert.equal(telegram.entscheideVorab({ ...basis, token: false, geheimnis: true }).grund, "kein TELEGRAM_BOT_TOKEN");
  assert.equal(telegram.entscheideVorab({ ...basis, token: true, geheimnis: false }).grund, "kein Geheimnis ableitbar");
  assert.equal(telegram.entscheideNachAbfrage(NEU, null).grund, "Telegram nicht erreichbar");
  assert.equal(telegram.ABFRAGE_ABSTAND_MS, ABFRAGE_ABSTAND_MS);
});

// ── Strava: wann wird zum Netz gegriffen, und was bleibt gemerkt? ───────────

test("die Strava-Pruefung im Takt", async (t) => {
  await loesche(STRAVA_SETTINGS_ID);
  try {
    await t.test("ohne Zugang passiert gar nichts — auch kein Netz", async () => {
      const vorher = process.env.STRAVA_CLIENT_SECRET;
      delete process.env.STRAVA_CLIENT_SECRET;
      try {
        const a = attrappe({ liste: [{ id: 1, callback_url: NEU }] });
        const lage = await pruefeStravaRegistrierung(a.io);
        assert.equal(lage.art, "uebersprungen");
        assert.equal(a.rufe.liste, 0);
      } finally {
        process.env.STRAVA_CLIENT_SECRET = vorher;
      }
    });

    await t.test("erste Pruefung: Strava wird gefragt, die passende Adresse gemerkt", async () => {
      const a = attrappe({ liste: [{ id: 1, callback_url: NEU }] });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "bestaetigt");
      assert.equal(lage.url, NEU);
      assert.equal(a.rufe.liste, 1);
      assert.equal(a.rufe.anlegen, 0);
      const z = await leseStravaZustand();
      assert.equal(z.registrierteUrl, NEU);
      assert.equal(z.letzteAbfrage, JETZT);
    });

    await t.test("danach kostet jeder Tick nichts", async () => {
      const a = attrappe({ liste: [{ id: 1, callback_url: NEU }] });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "unveraendert");
      assert.equal(a.rufe.liste, 0);
    });

    await t.test("der gemeldete Fall: Strava zeigt auf die alte Domain -> neu registriert", async () => {
      // Gemerkt ist die alte Adresse (Domainwechsel), die Drossel ist abgelaufen.
      await setze(STRAVA_SETTINGS_ID, { registrierteUrl: ALT, letzteAbfrage: 0 });
      const a = attrappe({ liste: [{ id: 1, callback_url: ALT }] });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "neu-registriert");
      assert.equal(lage.alt, ALT);
      assert.equal(lage.neu, NEU);
      assert.equal(a.rufe.liste, 1);
      assert.equal(a.rufe.anlegen, 1);
      assert.equal((await leseStravaZustand()).registrierteUrl, NEU);
    });

    await t.test("gar keine Subscription -> wird angelegt, alt heisst '(keine)'", async () => {
      await setze(STRAVA_SETTINGS_ID, { letzteAbfrage: 0 });
      const a = attrappe({ liste: [] });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "neu-registriert");
      assert.equal(lage.alt, "(keine)");
      assert.equal(a.rufe.anlegen, 1);
    });

    await t.test("Strava antwortet nicht: fehlgeschlagen, kein Anlegen, Drossel gesetzt", async () => {
      await setze(STRAVA_SETTINGS_ID, { registrierteUrl: ALT, letzteAbfrage: 0 });
      const a = attrappe({ listeFehler: "Strava-Subscriptions konnten nicht gelesen werden (503)" });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "fehlgeschlagen");
      assert.match(lage.grund, /503/);
      assert.equal(a.rufe.anlegen, 0);
      // Der Zeitstempel steht VOR der Abfrage — der naechste Tick haemmert nicht.
      assert.equal((await leseStravaZustand()).letzteAbfrage, JETZT);
      const b = attrappe({ liste: [{ id: 1, callback_url: NEU }] });
      assert.equal((await pruefeStravaRegistrierung(b.io)).grund, "gedrosselt");
      assert.equal(b.rufe.liste, 0);
    });

    await t.test("das Anlegen scheitert (Strava erreicht uns nicht): fehlgeschlagen, alte Merkung bleibt", async () => {
      await setze(STRAVA_SETTINGS_ID, { registrierteUrl: ALT, letzteAbfrage: 0 });
      const a = attrappe({ liste: [{ id: 1, callback_url: ALT }], anlegenFehler: "Strava hat die Anmeldung abgelehnt (400)" });
      const lage = await pruefeStravaRegistrierung(a.io);
      assert.equal(lage.art, "fehlgeschlagen");
      assert.match(lage.grund, /abgelehnt/);
      assert.equal((await leseStravaZustand()).registrierteUrl, ALT);
    });
  } finally {
    await loesche(STRAVA_SETTINGS_ID);
  }
});

// ── Der Takt arbeitet die Liste ab, und /admin sieht den Befund ─────────────

test("die Liste der Registrierungen und ihr Lauf", async (t) => {
  await t.test("Telegram und Strava stehen drin, mit Adresse und Pruefung", async () => {
    assert.deepEqual(
      REGISTRIERUNGEN.map((r) => r.id),
      ["telegram", "strava"],
    );
    for (const r of REGISTRIERUNGEN) {
      assert.equal(typeof r.pruefe, "function", r.id);
      assert.match(await r.erwartet(), /^https:\/\/sniixx\.com\/api\//, r.id);
    }
  });

  await t.test("der Hintergrund-Takt ruft die Liste, nicht mehr nur Telegram", () => {
    const route = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
    assert.match(route, /pruefeRegistrierungen\(\)/, "activity-check muss pruefeRegistrierungen aufrufen");
    assert.doesNotMatch(route, /pruefeWebhookAdresse/, "Telegram darf dort nicht mehr einzeln haengen");
  });

  await t.test("ein Wurf in einer Pruefung haelt die anderen nicht auf und wird zum Befund", async () => {
    await loesche(REGISTRIERUNGEN_SETTINGS_ID);
    try {
      const liste = [
        { id: "telegram", name: "T", erwartet: async () => "x", pruefe: async () => ({ art: "unveraendert" }) },
        {
          id: "strava",
          name: "S",
          erwartet: async () => "y",
          pruefe: async () => {
            throw new Error("boom");
          },
        },
      ];
      const ergebnis = await pruefeRegistrierungen(liste);
      assert.equal(ergebnis.telegram.art, "unveraendert");
      assert.equal(ergebnis.strava.art, "fehlgeschlagen");
      assert.equal(ergebnis.strava.grund, "boom");

      const lage = await registrierungsLage();
      const strava = lage.find((r) => r.id === "strava");
      assert.equal(strava.befund.art, "fehlgeschlagen");
      assert.match(strava.befund.text, /boom/);
      // "unveraendert" sagt nichts Neues und ueberschreibt keinen Befund.
      const tg = lage.find((r) => r.id === "telegram");
      assert.equal(tg.befund, null);
    } finally {
      await loesche(REGISTRIERUNGEN_SETTINGS_ID);
    }
  });
});
