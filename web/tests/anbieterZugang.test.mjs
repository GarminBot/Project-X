// Die Token-Beschaffung ist zusammengelegt — hier steht, was dabei gleich
// bleiben MUSS.
//
// Sie stand fuenfmal fast wortgleich in lib/sync.ts (einmal je Anbieter) und
// ein sechstes Mal fuer die Live-Werkzeuge. Sechs Kopien heisst: ein Fehler
// wird fuenfmal nicht mitkorrigiert — und genau das war schon passiert (die
// Live-Kopie wartete 15 s im 500-ms-Takt, sync.ts 30 s im 250-ms-Takt, mit
// dokumentiertem Grund fuer die laengere Frist).
//
// DIE WICHTIGSTE EIGENSCHAFT IST DIE SPERRE. WHOOPs Refresh-Token ist einweg:
// erneuern zwei Laeufe gleichzeitig, gewinnt einer und der andere haelt
// danach ein ungueltiges — der Athlet muesste neu verbinden.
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

const { eq, and } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, connections } = await import("../db/schema.ts");
const { encrypt, decrypt } = await import("../lib/vault.ts");
const { frischesToken, NichtVerbundenError } = await import("../lib/anbieterZugang.ts");
const { getConnection } = await import("../lib/repo.ts");

const echtesFetch = globalThis.fetch;
let erneuerungen = 0;

/** Ein Token-Endpunkt, der jedes Mal ein NEUES Token ausgibt. */
function stubbeTokenEndpunkt() {
  erneuerungen = 0;
  globalThis.fetch = async () => {
    erneuerungen++;
    const n = erneuerungen;
    return new Response(
      JSON.stringify({
        access_token: `neu-${n}`,
        refresh_token: `refresh-${n}`,
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
}

async function konto(provider, { access = "alt", refresh = "refresh-alt", abgelaufen = false, ohneRefresh = false } = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `zug-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "Z" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values({
    userId: u.id,
    provider,
    accessTokenEnc: encrypt(access),
    ...(ohneRefresh ? {} : { refreshTokenEnc: encrypt(refresh) }),
    expiresAt: new Date(Date.now() + (abgelaufen ? -60_000 : 86_400_000)),
  });
  return u.id;
}

test("Ein gueltiges Token wird unveraendert durchgereicht", async (t) => {
  stubbeTokenEndpunkt();
  const userId = await konto("strava");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  assert.equal(await frischesToken(userId, "strava"), "alt");
  assert.equal(erneuerungen, 0, "es wurde erneuert, obwohl das Token noch gilt");
});

test("Ein abgelaufenes Token wird erneuert und gespeichert", async (t) => {
  stubbeTokenEndpunkt();
  const userId = await konto("whoop", { abgelaufen: true });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  const token = await frischesToken(userId, "whoop");
  assert.equal(token, "neu-1");
  assert.equal(erneuerungen, 1);

  const conn = await getConnection(userId, "whoop");
  assert.equal(decrypt(conn.accessTokenEnc), "neu-1");
  // Einweg-Token: das NEUE muss sofort liegen, sonst ist die Verbindung beim
  // uebernaechsten Ablauf tot.
  assert.equal(decrypt(conn.refreshTokenEnc), "refresh-1");
  assert.ok(new Date(conn.expiresAt).getTime() > Date.now() + 3_000_000);

  // Und der zweite Aufruf nutzt das frische Token, statt erneut zu erneuern.
  assert.equal(await frischesToken(userId, "whoop"), "neu-1");
  assert.equal(erneuerungen, 1);
});

test("SPERRE: zwei gleichzeitige Laeufe erneuern nur EINMAL", async (t) => {
  stubbeTokenEndpunkt();
  const userId = await konto("whoop", { abgelaufen: true });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  const [a, b] = await Promise.all([frischesToken(userId, "whoop"), frischesToken(userId, "whoop")]);
  assert.equal(erneuerungen, 1, `${erneuerungen} Erneuerungen — die zweite entwertet die erste`);
  assert.equal(a, b, "die beiden Laeufe haben verschiedene Tokens bekommen");
  assert.equal(a, "neu-1");
});

test("Abgelaufen ohne Erneuerungs-Token: klare Ansage statt 401", async (t) => {
  stubbeTokenEndpunkt();
  const userId = await konto("suunto", { abgelaufen: true, ohneRefresh: true });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  await assert.rejects(
    () => frischesToken(userId, "suunto"),
    (err) => {
      assert.match(err.message, /Suunto/);
      assert.match(err.message, /neu verbinden/i);
      assert.equal(err instanceof NichtVerbundenError, false, "das ist kein Nicht-verbunden-Fall");
      return true;
    },
  );
  assert.equal(erneuerungen, 0);
});

test("Polar hat keine Erneuerung — und braucht auch keine", async (t) => {
  stubbeTokenEndpunkt();
  // Selbst mit gesetztem Ablauf: es gibt bei Polar nichts zu erneuern, also
  // wird das Token durchgereicht statt eine Erfindung zu versuchen.
  const userId = await konto("polar", { abgelaufen: true, ohneRefresh: true });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  assert.equal(await frischesToken(userId, "polar"), "alt");
  assert.equal(erneuerungen, 0);
});

test("Nicht verbunden ist ein eigener Fehlertyp mit lesbarem Namen", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `zug2-${Date.now()}@example.invalid`, passwordHash: "x", name: "Z" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, u.id));
  });

  for (const [provider, name] of [["strava", "Strava"], ["whoop", "WHOOP"], ["oura", "Oura"], ["polar", "Polar"], ["suunto", "Suunto"]]) {
    await assert.rejects(
      () => frischesToken(u.id, provider),
      (err) => {
        assert.ok(err instanceof NichtVerbundenError, `${provider}: falscher Fehlertyp`);
        // Diese Meldung landet in der Sync-Spur auf /verbindungen, also vor
        // den Augen des Athleten. "whoop ist nicht verbunden" liest sich wie
        // ein Programmierfehler.
        assert.match(err.message, new RegExp(`^${name} `), `${provider}: ${err.message}`);
        return true;
      },
    );
  }
});

test("Ein fehlendes Erneuerungs-Token ist folgenlos, solange das Token gilt", async (t) => {
  stubbeTokenEndpunkt();
  // Bis zum Zusammenlegen meldeten Strava, WHOOP und Oura hier "nicht
  // verbunden" — obwohl das Token noch tagelang gueltig war. Suunto machte es
  // schon richtig; jetzt alle.
  const userId = await konto("strava", { ohneRefresh: true });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  assert.equal(await frischesToken(userId, "strava"), "alt");
  assert.equal(erneuerungen, 0);
});

test("Die Reservierung wird auch bei einem Fehler wieder freigegeben", async (t) => {
  const userId = await konto("oura", { abgelaufen: true });
  globalThis.fetch = async () => new Response("kaputt", { status: 500 });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  await assert.rejects(() => frischesToken(userId, "oura"));

  // Bliebe die Reservierung stehen, liefe jeder weitere Lauf in die
  // Warteschleife statt es selbst zu versuchen — und nach der Frist in einen
  // Fehler, der nach einem fremden Lauf aussieht.
  const [row] = await db
    .select({ meta: connections.meta })
    .from(connections)
    .where(and(eq(connections.userId, userId), eq(connections.provider, "oura")));
  assert.equal(row.meta?.tokenRefreshSeit ?? null, null, "die Reservierung haengt fest");
});
