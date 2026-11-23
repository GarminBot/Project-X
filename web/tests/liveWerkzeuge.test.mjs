// Phase 10 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: Live-Zugriff auf jede
// verbundene App.
//
// Bis dahin endete der Blick des Coachs bei sechs von sieben abrufbaren
// Anbietern am letzten Sync — nur Garmin hatte ein Live-Werkzeug.
//
// DREI DINGE SIND HIER WICHTIGER ALS DIE ABRUFE SELBST:
//
// 1. JEDES WERKZEUG MUSS BEIM COACH ANKOMMEN. WIE, ist eine Kostenfrage und
//    hat sich schon einmal geaendert: erst per Tool Search zurueckgehalten
//    (billiger Prefix, dafuer nur auffindbar, wenn das Modell sucht), dann
//    wieder alle Definitionen mit. Dieser Test prueft deshalb das ERGEBNIS —
//    kein Live-Werkzeug faellt unterwegs heraus — und nicht den Mechanismus.
//
//    Der Anlass ist ein echter Vorfall: der Notausgang filterte die 13
//    Live-Werkzeuge heraus, und weil die Einstellung zum Nachladen in den
//    Standardwerten auf 0 steht, war genau das der NORMALFALL. Ein Athlet
//    fragte nach seinen Strava-Segmenten, und der Coach konnte nicht
//    antworten. Ein Werkzeug, das er nicht sieht, ist fuer den Athleten
//    dasselbe wie eines, das es nicht gibt.
//
// 2. AUFFINDBARKEIT. Wird zurueckgehalten, findet das Modell ein Werkzeug
//    ausschliesslich ueber Name und Beschreibung. In Session 43 waren 12 von
//    24 Kategorien unauffindbar, weil dort nur der Singular stand — geprueft
//    wird deshalb mit den Woertern, die ein ATHLET benutzt, nicht mit
//    Feldnamen.
//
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

/**
 * Alle Aufrufformen von coachTools.
 *
 * Die Funktion nahm frueher einen Schalter (nachladen) und nimmt seit dem
 * 28.08. die verbundenen Apps entgegen: Werkzeuge fuer nicht verbundene
 * Anbieter gehen gar nicht erst mit.
 *
 * Geprueft werden deshalb die beiden Formen, in denen ALLE Live-Werkzeuge
 * erwartet werden — der sichere Rueckfall ohne Argument und ein Athlet, der
 * tatsaechlich alles verbunden hat. Dass sie bei fehlender Verbindung
 * WEGFALLEN, ist Absicht und steht in tests/werkzeugAuswahl.test.mjs.
 */
const ALLE_ANBIETER = new Set(["garmin", "strava", "whoop", "oura", "polar", "suunto", "google_health", "caldav"]);
const VARIANTEN = [coachTools(), coachTools(ALLE_ANBIETER)];

test("Kein Live-Werkzeug faellt unterwegs heraus", async (t) => {
  await t.test("es gibt ueberhaupt welche — sonst prueft der Test nichts", () => {
    assert.ok(LIVE_TOOLS.length >= 10, `nur ${LIVE_TOOLS.length} Live-Werkzeuge`);
  });

  await t.test("jede Aufrufform enthaelt alle", () => {
    for (const [i, v] of VARIANTEN.entries()) {
      const fehlen = [...LIVE_NAMEN].filter((n) => !v.some((x) => x.name === n));
      assert.deepEqual(fehlen, [], `Variante ${i}: ${fehlen.join(", ")} kommt beim Coach nie an`);
    }
  });

  await t.test("und der Dispatch kennt jedes davon", async () => {
    // Eine Definition ohne Ausfuehrung waere dasselbe Loch, nur eine Ebene
    // tiefer: das Modell ruft auf, und es passiert nichts.
    for (const name of LIVE_NAMEN) {
      const antwort = await fuehreLiveWerkzeugAus("00000000-0000-0000-0000-000000000000", name, {});
      assert.notEqual(antwort, null, `${name} hat keine Ausfuehrung`);
    }
  });

  await t.test("was zurueckgehalten wird, ist auch auffindbar", () => {
    // Nur wirksam, solange ueberhaupt zurueckgehalten wird. Wird es das nicht,
    // ist die Menge leer — und der Test bleibt trotzdem gueltig.
    const zurueck = coachTools().filter((x) => x.defer_loading && LIVE_NAMEN.has(x.name));
    for (const x of zurueck) {
      assert.ok((x.description ?? "").includes(","), `${x.name} ist zurueckgehalten, aber ohne Suchbegriffe`);
    }
    assert.ok(groesse(coachTools()) > 0);
  });
});

test("Jedes Live-Werkzeug ist mit Athletenworten auffindbar", async (t) => {
  const geladen = coachTools();
  // Was die Suche sieht: Name, Beschreibung und die hinterlegten
  // Suchbegriffe. Letztere gehen nur dann IN die Beschreibung ein, wenn
  // zurueckgehalten wird — geprueft wird deshalb die Quelle, nicht die
  // jeweilige Verpackung.
  const suchtext = (name) => {
    const x = geladen.find((y) => y.name === name);
    return `${name} ${x?.description ?? ""} ${LIVE_SUCHBEGRIFFE[name] ?? ""}`.toLowerCase();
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
    get_google_health_devices: ["fitbit", "pixel watch", "zepp", "health connect"],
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
        assert.ok(text.includes(w.toLowerCase()), `"${w}" steht weder im Namen noch in Beschreibung oder Suchbegriffen`);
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
    .values({ email: `live-${Date.now()}@example.invalid`, name: "Live" })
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
    .values({ email: `live2-${Date.now()}@example.invalid`, name: "Live2" })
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
  //
  // 36 statt 35 seit dem 23.11.2026 (find_exercise_video, Entscheid Fynn per
  // Rueckfrage): ein eigenes Werkzeug statt eines dritten Wegs in
  // consult_framework — die wiederkehrende Stoerung hier ist "das Modell ruft
  // es nicht auf", und ein eigener Name wird am ehesten gefunden. Zusammenlegen
  // ging nur ueber die Anbieter-Werkzeuge, deren Namen externe KI-Apps ueber
  // MCP sehen. Ein Athlet sieht ohnehin nur die seiner Apps (typisch 23, ohne
  // App 17). Wer hier wieder erhoeht, legt zuerst zusammen (lib/coachTools.ts).
  assert.ok(COACH_TOOLS.length <= 36, `${COACH_TOOLS.length} Werkzeuge — das ist ueber dem, was hier begruendet ist`);
  assert.ok(COACH_TOOLS.length >= 25);
});
