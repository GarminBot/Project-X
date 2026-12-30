// Garmin wurde bis Ende 2026 auch mit Benutzername und Passwort verbunden. Der Zugang
// aus dieser Zeit gilt nichts mehr und bleibt nicht liegen: der Stundenlauf leert ihn.
// Zeile und Daten bleiben, bis der Athlet neu verbindet; "getrennt" hiesse, seine
// Garmin-Daten zu loeschen (lib/verbindungTrennen.ts).
//
// Andere Testdateien legen gleichzeitig alte Zeilen an, darum zaehlt hier nur, was mit
// den eigenen geschieht, nie die gemeldete Anzahl.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { alteGarminVerbindung, garminVerbindung, testUmgebung } from "./garminServer.mjs";

testUmgebung();
const { eq, inArray } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, connections, users } = await import("../db/schema.ts");
const { getGarminAutoPush, loescheAlteGarminZugaenge } = await import("../lib/repo.ts");
const { frischesToken, NichtVerbundenError } = await import("../lib/anbieterZugang.ts");
const { GARMIN_NEU_VERBINDEN } = await import("../lib/garminWeg.ts");
const { pruefeQuellenAusfall } = await import("../lib/quellenAusfall.ts");
const { syncAllProviders } = await import("../lib/sync.ts");
const { verbindungsStatusFuer, verbundeneQuellen } = await import("../lib/verbindungsStatus.ts");
const { profilText } = await import("../lib/mcp/lesen.ts");

const konten = [];
after(async () => {
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
  await db.$client.end?.();
});

async function konto(zeile) {
  const [u] = await db.insert(users).values({ email: `alter-zugang-${randomUUID()}@example.invalid`, name: "Alter Zugang" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(connections).values(await zeile(u.id));
  return u.id;
}
const lies = async (userId) => (await db.select().from(connections).where(eq(connections.userId, userId)))[0];

test("der alte Zugang ist weg, die Zeile bleibt mit allem anderen", async () => {
  const seit = new Date("2026-08-02T10:00:00Z");
  const userId = await konto((id) => alteGarminVerbindung(id, { refreshTokenEnc: "alt", lastSyncedAt: seit, meta: { autoPushWorkouts: true } }));
  await db.insert(activities).values({ userId, source: "Garmin", externalId: `garmin-${userId}`, date: "2026-12-20", type: "Laufen", title: "Lauf", durationMin: 40 });
  const vorher = await lies(userId);
  assert.ok(vorher.accessTokenEnc && vorher.refreshTokenEnc);

  await loescheAlteGarminZugaenge();

  const nachher = await lies(userId);
  assert.deepEqual(nachher, { ...vorher, accessTokenEnc: null, refreshTokenEnc: null });
  assert.equal((await db.select().from(activities).where(eq(activities.userId, userId))).length, 1, "die Einheiten bleiben");
});

test("auch eine Zeile ganz ohne Angaben gilt als alt", async () => {
  const userId = await konto((id) => alteGarminVerbindung(id, { meta: null }));
  await loescheAlteGarminZugaenge();
  assert.equal((await lies(userId)).accessTokenEnc, null);
});

// Der alte Zugang verhaelt sich wie jeder abgelaufene: der Grund steht in der Spur, und
// nach einem Tag kommt eine Meldung. Vor und nach dem Leeren gleich.
test("der Sync sagt, dass neu verbunden werden muss, und nach einem Tag erfaehrt es der Athlet einmal", async (t) => {
  const echt = globalThis.fetch;
  t.after(() => (globalThis.fetch = echt));
  const netz = [];
  globalThis.fetch = async (url) => {
    netz.push(String(url));
    throw new Error("Netz ist in diesem Test gesperrt");
  };
  const userId = await konto((id) => alteGarminVerbindung(id));
  await db.insert(athleteProfiles).values({ userId, sport: "laufsport", level: "amateur", coachIntroCompleted: true });

  for (const geleert of [false, true]) {
    if (geleert) await loescheAlteGarminZugaenge();
    const r = await syncAllProviders(userId, { force: true });
    assert.deepEqual(r.errors, [`garmin: ${GARMIN_NEU_VERBINDEN}`]);
    const { meta } = await lies(userId);
    assert.deepEqual(meta.letzterSync.teile, [{ name: "Abruf", ergebnis: GARMIN_NEU_VERBINDEN, fehler: true }]);
  }
  assert.deepEqual(netz, [], "mit dem alten Zugang geht nichts hinaus");

  const seit = Date.parse((await lies(userId)).meta.fehlerSeit);
  const pruefe = (stunden) => pruefeQuellenAusfall({ userId, stunde: 10, einrichtungFertig: true, jetzt: seit + stunden * 3_600_000, probezeit: { lage: null, env: {} } });
  assert.deepEqual(await pruefe(2), []);
  assert.equal((await pruefe(25)).length, 1);
  assert.deepEqual(await pruefe(26), []);
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, userId));
  assert.equal(chat.length, 1);
  assert.match(chat[0].content, /kommt von \*\*Garmin\*\* nichts mehr an/);
  assert.ok(chat[0].content.includes(GARMIN_NEU_VERBINDEN));
  assert.match(chat[0].content, /\/verbindungen/);
});

test("wer Garmin nie verbunden hatte, liest nichts von einer alten Verbindung", async () => {
  // So legte der Schalter fuer die Uhr frueher eine Zeile an: ohne Kennung und Zugang.
  const userId = await konto((id) => ({ userId: id, provider: "garmin", meta: { autoPushWorkouts: true } }));
  await assert.rejects(() => frischesToken(userId, "garmin"), (e) => e instanceof NichtVerbundenError && e.message === "Garmin ist nicht verbunden.");
});

test("ein geltender Garmin-Zugang und andere Anbieter bleiben unberuehrt", async () => {
  const garmin = await konto((id) => garminVerbindung(id));
  const zwift = await konto(async (id) => ({ ...(await alteGarminVerbindung(id)), provider: "zwift" }));
  const vorher = [await lies(garmin), await lies(zwift)];
  assert.ok(vorher.every((z) => z.accessTokenEnc));
  await loescheAlteGarminZugaenge();
  assert.deepEqual([await lies(garmin), await lies(zwift)], vorher);
});

test("«verbunden» heisst die alte Zeile nirgends: Karte im Chat, Einrichtung, KI-Apps, Schalter fuer die Uhr", async () => {
  const alt = await konto((id) => alteGarminVerbindung(id, { meta: { autoPushWorkouts: true } }));
  const neu = await konto((id) => garminVerbindung(id, { meta: { autoPushWorkouts: true } }));
  assert.deepEqual([await getGarminAutoPush(alt), await getGarminAutoPush(neu)], [false, true]);
  const beendet = await konto((id) => garminVerbindung(id, { meta: { garminBeendetAm: "2027-02-01T08:00:00.000Z" } }));
  for (const [userId, verbunden] of [[alt, false], [neu, true], [beendet, false]]) {
    const status = await verbindungsStatusFuer(userId);
    assert.equal(status.garmin.verbunden, verbunden);
    assert.equal(status.garmin.verfuegbar && status.garmin.konfiguriert, true, "der Weg zum Verbinden steht in jedem Fall da");
    assert.deepEqual(verbundeneQuellen(status), verbunden ? ["garmin"] : []);
    assert.match(await profilText(userId), verbunden ? /^- Verbundene Quellen: garmin$/m : /^- Verbundene Quellen: keine$/m);
  }
});

test("der Stundenlauf ruft es", () => {
  const s = readFileSync(new URL("../app/api/cron/watchdog/route.ts", import.meta.url), "utf8");
  assert.match(s, /garminZugaenge: await loescheAlteGarminZugaenge\(\)/);
});
