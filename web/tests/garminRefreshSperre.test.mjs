// Garmin war der einzige Anbieter ohne Sperre um den Token-Refresh.
//
// Strava, Whoop, Oura und Suunto benutzen alle beanspruecheTokenRefresh.
// Garmin laeuft ueber das SDK, und dessen TokenStorage-Interface fuehrt die
// Sperre als OPTIONAL — mit einem Kommentar, der genau unsere Lage beschreibt:
//
//   "AuthService will fall back to an in-process lock, which protects one SDK
//    instance but cannot coordinate separate SDK instances or processes that
//    share token state."
//
// Jede Vercel-Invocation baut ihre eigene SDK-Instanz, und Garmin wird aus
// mehreren Richtungen gleichzeitig angefasst (10-Minuten-Cron, Nachhol-Lauf
// beim App-Besuch, Strava-Webhook, Knoepfe auf /verbindungen). Die eingebaute
// Sperre schuetzt zwischen diesen nichts.
//
// Der Schaden waere nicht bloss ein doppelter Aufruf: AuthService #refreshTokens
// benutzt das Refresh-Token aus dem Arbeitsspeicher SEINER Instanz. Loest ein
// zweiter Lauf ein bereits verbrauchtes Token ein, antwortet Garmin mit 401 —
// und das SDK ruft daraufhin logout(). Die Verbindung waere dauerhaft tot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Lokale Datenbank, und zwar nachweislich — siehe tests/batchFreigabe.test.mjs.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { connections, users } = await import("../db/schema.ts");
const { beanspruecheTokenRefresh, gibTokenRefreshFrei } = await import("../lib/repo.ts");

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `garmin-${Date.now()}@example.invalid`, passwordHash: "x", name: "Garmintest" })
    .returning({ id: users.id });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "x" });
  return u.id;
}

test("Garmin-Refresh-Sperre", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("von fuenf gleichzeitigen Anlaeufen gewinnt genau einer", async () => {
    // Genau das verhindert den zweiten Refresh mit einem verbrauchten Token.
    const ergebnisse = await Promise.all([
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
    ]);
    assert.equal(
      ergebnisse.filter(Boolean).length,
      1,
      `${ergebnisse.filter(Boolean).length} Laeufe haetten gleichzeitig erneuert`,
    );
  });

  await t.test("nach der Freigabe ist wieder einer dran", async () => {
    await gibTokenRefreshFrei(userId, "garmin");
    assert.equal(await beanspruecheTokenRefresh(userId, "garmin"), true);
    await gibTokenRefreshFrei(userId, "garmin");
  });

  await t.test("die Sperre eines ANDEREN Anbieters blockiert Garmin nicht", async () => {
    // Sonst wuerde ein haengender Strava-Refresh den Garmin-Sync mitreissen.
    await db.insert(connections).values({ userId, provider: "strava", accessTokenEnc: "x" });
    assert.equal(await beanspruecheTokenRefresh(userId, "strava"), true);
    assert.equal(await beanspruecheTokenRefresh(userId, "garmin"), true);
    await gibTokenRefreshFrei(userId, "strava");
    await gibTokenRefreshFrei(userId, "garmin");
  });
});

test("die Verdrahtung stimmt", async (t) => {
  const ohneKommentare = (p) =>
    readFileSync(new URL(p, import.meta.url), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
      .join("\n");

  await t.test("DbTokenStorage bietet withRefreshLock an", () => {
    const code = ohneKommentare("../lib/garminConnect.ts");
    assert.ok(/async withRefreshLock<T>/.test(code), "der SDK-Haken fehlt — dann greift nur die In-Prozess-Sperre");
    assert.ok(/beanspruecheTokenRefresh\(this\.userId, "garmin"\)/.test(code), "die Reservierung wird nicht benutzt");
    assert.ok(/gibTokenRefreshFrei\(this\.userId, "garmin"\)/.test(code), "die Reservierung wird nie freigegeben");
  });

  await t.test("freigegeben wird nur, wer sie auch bekommen hat", () => {
    // Sonst gaebe ein Wartender die Reservierung des Gewinners frei.
    const code = ohneKommentare("../lib/garminConnect.ts");
    const ab = code.indexOf("async withRefreshLock");
    const abschnitt = code.slice(ab, ab + 900);
    assert.ok(/if \(selbst\) await gibTokenRefreshFrei/.test(abschnitt), "die Freigabe ist nicht an den Gewinn gebunden");
    assert.ok(/finally/.test(abschnitt), "die Freigabe steht nicht im finally");
  });

  await t.test("das Warten auf einen fremden Refresh pollt, statt einmal fest zu warten", () => {
    // Die Wartelogik liegt seit dem Zusammenlegen in lib/anbieterZugang.ts.
    // Der Grund fuer die lange Frist steht dort: mit 2.5 Sekunden erschien auf
    // /verbindungen ein roter Eintrag, obwohl nichts kaputt war und der andere
    // Lauf gerade das Token beschaffte, das gebraucht wurde.
    const code = ohneKommentare("../lib/anbieterZugang.ts");
    assert.ok(!/FREMDER_REFRESH_WARTE_MS/.test(code), "die feste Wartezeit ist zurueck");
    const ab = code.indexOf("export async function frischesToken");
    const abschnitt = code.slice(ab);
    assert.ok(/while \(Date\.now\(\) < bis\)/.test(abschnitt), "es wird nicht gepollt");
    assert.ok(/TOKEN_FRIST_MS/.test(abschnitt), "die Obergrenze ist nicht an die Frist des Gewinners gebunden");
  });

  await t.test("und es gibt sie nur EINMAL", () => {
    // Der eigentliche Punkt des Zusammenlegens. Die Beschaffung stand fuenfmal
    // fast wortgleich in sync.ts und ein sechstes Mal fuer die
    // Live-Werkzeuge — und die Kopien waren bereits auseinandergelaufen (15 s
    // im 500-ms-Takt gegen 30 s im 250-ms-Takt). Wer sie erneut kopiert,
    // faellt hier auf.
    for (const datei of ["../lib/sync.ts", "../lib/live/hilfe.ts"]) {
      const code = ohneKommentare(datei);
      assert.ok(
        !/beanspruecheTokenRefresh|warteAufFremdenRefresh/.test(code),
        `${datei} beschafft wieder selbst ein Token — das gehoert in lib/anbieterZugang.ts`,
      );
    }
  });
});
