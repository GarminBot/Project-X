// Vier Einstiegspunkte, viermal Lesen-dann-Handeln.
//
// syncAllProviders las die Verbindungen, entschied anhand von last_synced_at,
// ob ein Sync faellig ist, und startete ihn — geschrieben wurde der Zeitstempel
// aber erst vom Syncer ganz am Ende. Zwei gleichzeitige Laeufe sahen also beide
// "veraltet" und synchronisierten beide. Dazu drei Wege, die syncAllProviders
// gar nicht erst benutzen: die sechs Knoepfe auf /verbindungen, der
// Strava-Webhook und der WHOOP-Webhook.
//
// Zwei davon gleichzeitig ist ein Alltagsfall — der Webhook feuert gerade dann,
// wenn auch der Takt laeuft, weil beide durch dieselbe neue Aktivitaet
// ausgeloest werden.
//
// Die Folgen sind anbieterabhaengig und teils dauerhaft: WHOOP hat ein
// EINWEG-Refresh-Token, Garmin laeuft ueber eine inoffizielle Schnittstelle mit
// Anti-Bot-Systemen, und Strava zaehlt sein Limit pro ANWENDUNG.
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

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { connections, users } = await import("../db/schema.ts");
const { SYNC_CLAIM_TTL_MS, beanspruecheSync, gibSyncFrei, laeuftSync } = await import("../lib/repo.ts");

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `syncsperre-${Date.now()}@example.invalid`, name: "Syncsperre" })
    .returning({ id: users.id });
  await db.insert(connections).values({ userId: u.id, provider: "strava", accessTokenEnc: "x" });
  await db.insert(connections).values({ userId: u.id, provider: "whoop", accessTokenEnc: "x" });
  return u.id;
}

test("Sync-Reservierung", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  const setzeSync = (provider, at) =>
    db
      .update(connections)
      .set({ lastSyncedAt: at })
      .where(and(eq(connections.userId, userId), eq(connections.provider, provider)));

  const setzeMeta = (provider, meta) =>
    db
      .update(connections)
      .set({ meta })
      .where(and(eq(connections.userId, userId), eq(connections.provider, provider)));

  await t.test("von fuenf gleichzeitigen Anlaeufen gewinnt genau einer", async () => {
    // Der Kernfall: heute haetten alle fuenf synchronisiert.
    const ergebnisse = await Promise.all([
      beanspruecheSync(userId, "strava"),
      beanspruecheSync(userId, "strava"),
      beanspruecheSync(userId, "strava"),
      beanspruecheSync(userId, "strava"),
      beanspruecheSync(userId, "strava"),
    ]);
    assert.equal(
      ergebnisse.filter(Boolean).length,
      1,
      `${ergebnisse.filter(Boolean).length} Laeufe haetten denselben Anbieter parallel abgerufen`,
    );
  });

  await t.test("solange sie laeuft, ist sie sichtbar", async () => {
    assert.equal(await laeuftSync(userId, "strava"), true);
  });

  await t.test("nach der Freigabe ist wieder einer dran", async () => {
    await gibSyncFrei(userId, "strava");
    assert.equal(await laeuftSync(userId, "strava"), false);
    assert.equal(await beanspruecheSync(userId, "strava"), true);
    await gibSyncFrei(userId, "strava");
  });

  await t.test("ein ANDERER Anbieter wird nicht mitgesperrt", async () => {
    // Sonst wuerde ein haengender Garmin-Sync Strava blockieren.
    assert.equal(await beanspruecheSync(userId, "strava"), true);
    assert.equal(await beanspruecheSync(userId, "whoop"), true);
    await gibSyncFrei(userId, "strava");
    await gibSyncFrei(userId, "whoop");
  });

  await t.test("der Mindestabstand ist TEIL derselben Bedingung", async () => {
    // Das ersetzt die alte isStale-Pruefung, die vor dem Handeln entschied und
    // danach ueberholt war.
    await setzeSync("strava", new Date(Date.now() - 60_000));
    assert.equal(await beanspruecheSync(userId, "strava", 4 * 60_000), false, "zu frueh, trotzdem reserviert");
    await setzeSync("strava", new Date(Date.now() - 10 * 60_000));
    assert.equal(await beanspruecheSync(userId, "strava", 4 * 60_000), true, "faellig, aber nicht reserviert");
    await gibSyncFrei(userId, "strava");
  });

  await t.test("ohne Mindestabstand gilt nur der gegenseitige Ausschluss", async () => {
    // Fuer Knoepfe und Webhooks: ein ausdruecklicher Klick soll auch kurz nach
    // dem letzten Sync wirken.
    await setzeSync("strava", new Date());
    assert.equal(await beanspruecheSync(userId, "strava", 0), true);
    assert.equal(await beanspruecheSync(userId, "strava", 0), false, "der zweite haette warten muessen");
    await gibSyncFrei(userId, "strava");
  });

  await t.test("noch nie synchronisiert gilt als faellig (Regression)", async () => {
    await setzeSync("strava", null);
    assert.equal(await beanspruecheSync(userId, "strava", 4 * 60_000), true);
    await gibSyncFrei(userId, "strava");
  });

  await t.test("eine verfallene Reservierung wird uebernommen", async () => {
    // Ein hart abgeschnittener Lauf darf nicht dauerhaft blockieren.
    await setzeMeta("strava", { syncSeit: new Date(Date.now() - SYNC_CLAIM_TTL_MS - 60_000).toISOString() });
    assert.equal(await laeuftSync(userId, "strava"), false, "eine verfallene Reservierung gilt noch als laufend");
    assert.equal(await beanspruecheSync(userId, "strava"), true, "eine verfallene Reservierung blockiert weiter");
    await gibSyncFrei(userId, "strava");
  });

  await t.test("eine FRISCHE Reservierung wird nicht uebernommen (Regression)", async () => {
    await setzeMeta("strava", { syncSeit: new Date().toISOString() });
    assert.equal(await beanspruecheSync(userId, "strava"), false);
    await gibSyncFrei(userId, "strava");
  });

  await t.test("die Freigabe laesst andere meta-Schluessel stehen", async () => {
    // connections.meta traegt auch chatId (Telegram) und autoPushWorkouts
    // (Garmin) — ein Full-Replace waere hier Datenverlust.
    await setzeMeta("strava", { autoPushWorkouts: true, syncSeit: new Date().toISOString() });
    await gibSyncFrei(userId, "strava");
    const [row] = await db
      .select()
      .from(connections)
      .where(and(eq(connections.userId, userId), eq(connections.provider, "strava")));
    assert.equal(row.meta?.autoPushWorkouts, true, "ein fremder meta-Schluessel wurde mitgeloescht");
    assert.equal(row.meta?.syncSeit, undefined, "die Reservierung steht noch");
  });
});

test("alle vier Einstiegspunkte gehen ueber die Sperre", async (t) => {
  const ohne = (p) =>
    readFileSync(new URL(p, import.meta.url), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
      .join("\n");

  await t.test("syncAllProviders — und ohne die alte isStale-Pruefung", () => {
    const code = ohne("../lib/sync.ts");
    assert.ok(/mitSyncSperre\(userId, provider/.test(code), "die Schleife laeuft nicht unter der Sperre");
    assert.ok(!/function isStale/.test(code), "die alte Vorab-Pruefung ist zurueck");
    assert.ok(!/isStale\(conn\.lastSyncedAt\)/.test(code), "es wird wieder vor dem Handeln entschieden");
  });

  await t.test("die Knoepfe auf /verbindungen warten, statt zu ueberspringen", () => {
    const code = ohne("../lib/actions.ts");
    assert.ok(/mitSyncSperre\(user\.sub, provider,[\s\S]*?warten: true/.test(code), "der Knopf laeuft ohne Sperre");
  });

  await t.test("beide Webhooks warten ebenfalls — und Strava stoesst Garmin nicht mehr an", () => {
    const strava = ohne("../app/api/webhooks/strava/route.ts");
    assert.ok(/mitSyncSperre\(userId, "strava"/.test(strava), "Strava laeuft ohne Sperre");
    // Bis zum 23.12.2026 zog das Strava-Ereignis Garmin nach und loeste die Rueckmeldung aus (lib/stravaGrenze.ts).
    assert.ok(!/garmin|sendPostWorkoutFeedback/i.test(strava), "das Strava-Ereignis loest wieder mehr aus als seinen eigenen Abruf");
    const whoop = ohne("../app/api/webhooks/whoop/route.ts");
    assert.ok(/mitSyncSperre\(userId, "whoop"/.test(whoop), "WHOOP laeuft ohne Sperre");
  });
});
