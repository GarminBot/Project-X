// Die fuenf Sync-Pfade nach dem Zusammenlegen der Token-Beschaffung.
//
// WARUM DIESER TEST EXISTIERT. Die Beschaffung stand fuenfmal in lib/sync.ts,
// einmal je Anbieter, und wurde in einem Zug durch frischesToken ersetzt. Kein
// einziger Test rief diese fuenf Funktionen bisher auf — der Typecheck haette
// eine vertauschte Reihenfolge, ein vergessenes await oder ein Token, das gar
// nicht mehr beim Abruf ankommt, klaglos durchgelassen.
//
// Geprueft wird deshalb das, was der Umbau nicht kaputtmachen darf: es geht
// ein Abruf raus, und zwar MIT dem richtigen Token im Header.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY" || name === "SUUNTO_SUBSCRIPTION_KEY") {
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
const sync = await import("../lib/sync.ts");

const echtesFetch = globalThis.fetch;

/** Merkt sich jede Anfrage und antwortet mit einer leeren, gueltigen Nutzlast. */
function stubbe(anfragen) {
  globalThis.fetch = async (url, init = {}) => {
    const kopf = init.headers ?? {};
    anfragen.push({
      url: String(url),
      auth: kopf.Authorization ?? kopf.authorization ?? null,
    });
    // Formen, die alle fuenf Anbieter-Parser als "nichts da" lesen.
    return new Response(JSON.stringify({ records: [], data: [], payload: [], recharges: [], nights: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
}

async function konto(provider, token) {
  const [u] = await db
    .insert(users)
    .values({ email: `syncz-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, name: "S" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values({
    userId: u.id,
    provider,
    accessTokenEnc: encrypt(token),
    refreshTokenEnc: encrypt("refresh"),
    // Weit gueltig: geprueft wird die Weitergabe, nicht die Erneuerung (die
    // hat ihren eigenen Test in anbieterZugang.test.mjs).
    expiresAt: new Date(Date.now() + 86_400_000),
    ...(provider === "polar" ? { externalId: "polar-1" } : {}),
  });
  return u.id;
}

const FAELLE = [
  ["strava", "syncStravaForUser", "strava.com"],
  ["whoop", "syncWhoopForUser", "whoop.com"],
  ["oura", "syncOuraForUser", "ouraring.com"],
  ["polar", "syncPolarForUser", "polaraccesslink.com"],
  ["suunto", "syncSuuntoForUser", "suunto"],
  ["google_health", "syncGoogleHealthForUser", "health.googleapis.com"],
];

for (const [provider, funktion, host] of FAELLE) {
  test(`${funktion} schickt das Token an den Anbieter`, async (t) => {
    const anfragen = [];
    stubbe(anfragen);
    const userId = await konto(provider, `token-${provider}`);
    t.after(async () => {
      globalThis.fetch = echtesFetch;
      await db.delete(users).where(eq(users.id, userId));
    });

    // Ein Anbieter darf am Ende werfen (Teilfehler sammeln sich in manchen
    // Pfaden) — entscheidend ist, dass ein Abruf mit Token rausging.
    await sync[funktion](userId).catch(() => {});

    const raus = anfragen.filter((a) => a.url.includes(host));
    assert.ok(raus.length > 0, `kein Abruf an ${host} — die Beschaffung ist nicht verdrahtet`);
    assert.equal(
      raus[0].auth,
      `Bearer token-${provider}`,
      `falsches oder fehlendes Token im Header: ${raus[0].auth}`,
    );
  });
}

test("Ohne Verbindung bricht der Sync mit einer lesbaren Meldung ab", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `syncz2-${Date.now()}@example.invalid`, name: "S" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  const anfragen = [];
  stubbe(anfragen);
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, u.id));
  });

  for (const [provider, funktion] of FAELLE.map(([p, f]) => [p, f])) {
    await assert.rejects(
      () => sync[funktion](u.id),
      (err) => {
        // Der Name des Anbieters gross geschrieben — die Meldung landet in der
        // Sync-Spur auf /verbindungen, also vor den Augen des Athleten.
        assert.match(err.message, /nicht verbunden/i, `${provider}: ${err.message}`);
        assert.equal(/^[a-z]/.test(err.message), false, `${provider}: Meldung faengt klein an -> ${err.message}`);
        return true;
      },
    );
  }
  assert.equal(anfragen.length, 0, "es ging ein Abruf raus, obwohl nichts verbunden ist");
});
