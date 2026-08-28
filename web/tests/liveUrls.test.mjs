// Jedes Live-Werkzeug muss beim RICHTIGEN Host und Pfad landen.
//
// ANLASS: zwei Werkzeuge waren still kaputt, und beide Fehler waren
// URL-Zusammensetzung — nicht Logik.
//
//   * lib/live/suunto.ts rief "v3/workouts" ohne fuehrenden Schraegstrich.
//     Aus `https://cloudapi.suunto.com` + `v3/...` wurde der Host
//     `cloudapi.suunto.comv3` (per DNS bestaetigt: ENOTFOUND).
//   * lib/live/whoop.ts rief "/v2/recovery", obwohl API_BASE bereits auf /v2
//     endet — `/developer/v2/v2/recovery`, also 404.
//
// WARUM DER BESTEHENDE TEST SIE NICHT SAH: tests/liveAbruf.test.mjs ordnet
// die Antwort per `url.includes(teil)` zu. Der Schluessel "/v2/recovery" ist
// in "/developer/v2/v2/recovery" enthalten — der Test war gruen, und der
// Abruf haette gegen den echten Server geschlagen. Dieselbe wiederkehrende
// Stoerung dieses Projekts: die Diagnose misst das Falsche.
//
// Dieser Test prueft deshalb die VOLLSTAENDIG zusammengesetzte URL, nicht
// einen Teilstring davon. Er kann nur anschlagen, wenn wirklich etwas falsch
// ist — und haette beide Fehler gefangen.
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
const { fuehreLiveWerkzeugAus, LIVE_TOOLS } = await import("../lib/live/index.ts");

/** Erwarteter Host je Anbieter — aus den API_BASE-Konstanten der Module. */
const HOST = {
  strava: "www.strava.com",
  whoop: "api.prod.whoop.com",
  oura: "api.ouraring.com",
  polar: "www.polaraccesslink.com",
  suunto: "cloudapi.suunto.com",
};

/** Werkzeugname -> Anbieter. get_calendar_events braucht kein Anbieter-Token. */
function anbieterVon(name) {
  for (const p of Object.keys(HOST)) if (name.startsWith(`get_${p}_`)) return p;
  if (name === "get_live_garmin_data") return null;
  return null;
}

const echtesFetch = globalThis.fetch;

async function konto(provider) {
  const [u] = await db
    .insert(users)
    .values({ email: `urls-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "A" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values({
    userId: u.id,
    provider,
    accessTokenEnc: encrypt("token"),
    refreshTokenEnc: encrypt("refresh"),
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return u.id;
}

test("jedes Live-Werkzeug fragt den richtigen Host und einen sauberen Pfad an", async (t) => {
  const nachAnbieter = new Map();
  for (const def of LIVE_TOOLS) {
    const p = anbieterVon(def.name);
    if (!p) continue;
    if (!nachAnbieter.has(p)) nachAnbieter.set(p, []);
    nachAnbieter.get(p).push(def.name);
  }
  assert.ok(nachAnbieter.size >= 4, `zu wenige Anbieter erkannt (${nachAnbieter.size}) — greift anbieterVon noch?`);

  t.after(() => {
    globalThis.fetch = echtesFetch;
  });

  for (const [provider, werkzeuge] of nachAnbieter) {
    await t.test(`${provider}: ${werkzeuge.length} Werkzeug(e)`, async (tt) => {
      const userId = await konto(provider);
      tt.after(async () => {
        await db.delete(users).where(eq(users.id, userId));
      });

      for (const name of werkzeuge) {
        const angefragt = [];
        globalThis.fetch = async (url) => {
          angefragt.push(String(url));
          // Leere, aber gueltige Antwort — es geht hier nur um die URL.
          return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
        };
        await fuehreLiveWerkzeugAus(userId, name, {});

        assert.ok(angefragt.length > 0, `${name}: hat gar keinen Abruf ausgeloest`);
        for (const roh of angefragt) {
          const u = new URL(roh);
          assert.equal(u.host, HOST[provider], `${name}: falscher Host in ${roh}`);

          // Zwei gleiche Segmente hintereinander — genau der WHOOP-Fehler.
          const segmente = u.pathname.split("/").filter(Boolean);
          for (let i = 1; i < segmente.length; i++) {
            assert.notEqual(
              segmente[i],
              segmente[i - 1],
              `${name}: Pfadsegment "${segmente[i]}" doppelt in ${u.pathname} — endet die Basis-URL schon darauf?`,
            );
          }
          assert.ok(u.pathname.startsWith("/"), `${name}: Pfad ohne fuehrenden Schraegstrich`);
        }
      }
    });
  }
});
