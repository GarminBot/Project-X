// Phase 10 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: Live-Zugriff auf jede
// verbundene App.
//
// Bis hierhin endete der Blick des Coachs bei sechs von sieben abrufbaren
// Anbietern am letzten Sync — nur Garmin hatte ein Live-Werkzeug.
//
// DREI DINGE SIND HIER WICHTIGER ALS DIE ABRUFE SELBST:
//
// 1. DER PROMPT-PREFIX DARF NICHT WACHSEN. Zurueckgehaltene Werkzeuge
//    (defer_loading) schliesst die API aus dem Prefix aus. Waere auch nur
//    eines nicht zurueckgehalten, kostete es bei JEDER Nachricht.
// 2. AUFFINDBARKEIT. Ein zurueckgehaltenes Werkzeug findet das Modell
//    ausschliesslich ueber Name und Beschreibung. In Session 43 waren 12 von
//    24 Kategorien unauffindbar, weil dort nur der Singular stand — geprueft
//    wird deshalb mit den Woertern, die ein ATHLET benutzt, nicht mit
//    Feldnamen.
// 3. NICHT VERBUNDEN IST KEINE STOERUNG. Der Coach soll das sagen koennen,
//    ohne dass die Antwort kippt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") {
    process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, connections } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { COACH_TOOLS, coachTools, dispatchCoachTool } = await import("../lib/coachTools.ts");
const { LIVE_TOOLS, LIVE_SUCHBEGRIFFE, fuehreLiveWerkzeugAus } = await import("../lib/live/index.ts");

const LIVE_NAMEN = new Set(LIVE_TOOLS.map((t) => t.name));
const groesse = (arr) => arr.reduce((s, t) => s + JSON.stringify(t).length, 0);

test("Der Prompt-Prefix waechst nicht", async (t) => {
  const geladen = coachTools(true);
  const imPrefix = geladen.filter((t) => !t.defer_loading);

  await t.test("kein Live-Werkzeug steht im Prefix", () => {
    const drin = imPrefix.filter((t) => LIVE_NAMEN.has(t.name)).map((t) => t.name);
    assert.deepEqual(drin, [], "ein Live-Werkzeug ist nicht zurueckgehalten und kostet damit bei jeder Nachricht");
  });

  await t.test("der Prefix ist mit und ohne Live-Werkzeuge gleich gross", () => {
    const ohneLive = imPrefix.filter((t) => !LIVE_NAMEN.has(t.name));
    assert.equal(groesse(imPrefix), groesse(ohneLive));
  });

  await t.test("und es sind wirklich welche zurueckgehalten — sonst prueft der Test nichts", () => {
    const zurueck = geladen.filter((t) => t.defer_loading && LIVE_NAMEN.has(t.name));
    assert.equal(zurueck.length, LIVE_TOOLS.length);
    assert.ok(LIVE_TOOLS.length >= 10, `nur ${LIVE_TOOLS.length} Live-Werkzeuge`);
  });

  await t.test("der Notausgang bleibt auf den Kernwerkzeugen", () => {
    // Ohne Nachladen gehen ALLE Definitionen bei jeder Nachricht mit. Waeren
    // die Live-Werkzeuge dabei, waere dieser Zweig fast doppelt so teuer wie
    // vor Phase 10 — er soll aber genau den Zustand von vorher herstellen.
    const ohne = coachTools(false);
    assert.equal(
      ohne.some((t) => LIVE_NAMEN.has(t.name)),
      false,
      "der Notausgang schickt jetzt auch die Live-Werkzeuge mit",
    );
    assert.ok(groesse(ohne) < groesse(coachTools(false).concat(LIVE_TOOLS)));
  });
});

test("Jedes Live-Werkzeug ist mit Athletenworten auffindbar", async (t) => {
  const geladen = coachTools(true);
  // Was die Suche sieht: Name plus die (gekuerzte) Beschreibung mit den
  // Suchbegriffen. Genau danach sucht das Modell.
  const suchtext = (name) => {
    const t = geladen.find((x) => x.name === name);
    return `${name} ${t?.description ?? ""}`.toLowerCase();
  };

  const FRAGEN = {
    get_strava_gear: ["schuhe", "kilometerstand", "ausruestung"],
    get_strava_zones: ["pulszonen", "wattzonen"],
    get_strava_segment: ["segment", "bestzeit"],
    get_whoop_recovery: ["recovery", "hauttemperatur", "spo2"],
    get_whoop_strain: ["strain", "tagesbelastung"],
    get_oura_readiness: ["readiness", "koerpertemperatur"],
    get_oura_activity: ["schritte", "sitzzeit"],
    get_oura_sessions: ["nickerchen", "meditation"],
    get_polar_recharge: ["nightly recharge", "atemfrequenz"],
    get_polar_thresholds: ["aerobe schwelle", "vo2max"],
    get_polar_cardio_load: ["cardio load"],
    get_suunto_workouts: ["suunto"],
    get_calendar_events: ["termine", "ferien", "kalender"],
  };

  await t.test("die Liste deckt jedes Werkzeug ab", () => {
    assert.deepEqual(
      LIVE_TOOLS.map((x) => x.name).filter((n) => !(n in FRAGEN)),
      [],
      "ein Live-Werkzeug hat hier keine Probe — dann ist seine Auffindbarkeit ungeprueft",
    );
  });

  for (const [name, woerter] of Object.entries(FRAGEN)) {
    await t.test(`${name} findet man ueber ${woerter[0]}`, () => {
      const text = suchtext(name);
      for (const w of woerter) {
        assert.ok(text.includes(w.toLowerCase()), `"${w}" steht weder im Namen noch in der Beschreibung`);
      }
    });
  }

  await t.test("kein Werkzeug ohne Suchbegriffe", () => {
    const ohne = LIVE_TOOLS.filter((x) => !(LIVE_SUCHBEGRIFFE[x.name] ?? "").includes(","));
    assert.deepEqual(ohne.map((x) => x.name), []);
  });

  await t.test("Gegenprobe: ein Fantasiewort findet nichts", () => {
    const treffer = LIVE_TOOLS.filter((x) => suchtext(x.name).includes("quastenflosser"));
    assert.deepEqual(treffer, []);
  });
});

test("Nicht verbunden ist eine Auskunft, keine Stoerung", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `live-${Date.now()}@example.invalid`, passwordHash: "x", name: "Live" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, u.id));
  });

  await t.test("jedes Anbieter-Werkzeug sagt es im Klartext", async () => {
    for (const w of LIVE_TOOLS) {
      // Der Kalender haengt an keiner einzelnen Verbindung — er meldet
      // stattdessen die fehlende Freigabe.
      if (w.name === "get_calendar_events") continue;
      const antwort = await fuehreLiveWerkzeugAus(u.id, w.name, {});
      assert.ok(typeof antwort === "string" && antwort.length > 10, `${w.name} liefert nichts Lesbares`);
      assert.match(antwort, /nicht verbunden/i, `${w.name}: ${antwort}`);
    }
  });

  await t.test("der Kalender nennt die fehlende Freigabe", async () => {
    const antwort = await fuehreLiveWerkzeugAus(u.id, "get_calendar_events", {});
    assert.match(antwort, /freigegeben/i);
  });

  await t.test("ein fremder Name gehoert nicht uns", async () => {
    assert.equal(await fuehreLiveWerkzeugAus(u.id, "log_meal", {}), null);
  });

  await t.test("und der Dispatch reicht die Live-Werkzeuge durch", async () => {
    const antwort = await dispatchCoachTool(u.id, { name: "get_strava_gear", input: {} });
    assert.match(antwort, /nicht verbunden/i);
  });
});

test("Ein Anbieter-Fehler kippt die Antwort nicht", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `live2-${Date.now()}@example.invalid`, passwordHash: "x", name: "Live2" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  // Verbunden, aber der Anbieter antwortet gleich mit einem Fehler.
  await db.insert(connections).values({
    userId: u.id,
    provider: "strava",
    accessTokenEnc: encrypt("kaputt"),
    refreshTokenEnc: encrypt("auch-kaputt"),
    expiresAt: new Date(Date.now() + 3600_000),
  });
  const echtesFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("nope", { status: 500 });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, u.id));
  });

  const antwort = await fuehreLiveWerkzeugAus(u.id, "get_strava_gear", {});
  assert.ok(typeof antwort === "string");
  assert.match(antwort, /abgelehnt|fehlgeschlagen/i);
  assert.equal(antwort.includes("[object"), false, "da steht ein rohes Objekt statt eines Satzes");
});

test("Die Werkzeugzahl bleibt im vereinbarten Rahmen", () => {
  // Der Korridor ist eine Obergrenze, kein Soll — aber er soll auch nicht
  // unbemerkt gerissen werden. Anthropic nennt als Faustregel, dass die
  // Treffsicherheit ab 30-50 Werkzeugen leidet.
  assert.ok(COACH_TOOLS.length <= 35, `${COACH_TOOLS.length} Werkzeuge — das ist ueber dem, was hier begruendet ist`);
  assert.ok(COACH_TOOLS.length >= 25);
});
