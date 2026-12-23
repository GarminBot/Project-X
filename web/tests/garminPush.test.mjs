// Vom Push bis zur Zeile in der Datenbank (lib/garminPush.ts und die Route).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baueLauf, baueTriathlon, T0 } from "./garminFitBau.mjs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";
process.env.GARMIN_PUSH_SECRET = "adresse-geheim";

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, connections, deletedActivities, garminMetrics, garminPushEingang, healthMetrics, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { nimmPushAn, verarbeiteEingang } = await import("../lib/garminPush.ts");
const { MAX_VERSUCHE } = await import("../lib/garminEingang.ts");
const { wartetAufAufzeichnung } = await import("../lib/sync.ts");
const { POST } = await import("../app/api/webhooks/garmin/[geheimnis]/route.ts");

// Der Verbindungspool hielte den Testlauf sonst eine halbe Minute offen.
after(() => db.$client.end?.());

const echtesFetch = globalThis.fetch;
const START = T0.getTime() / 1000;
let nr = 0;
const eindeutig = () => `${Date.now()}-${process.pid}-${++nr}`;

async function konto(t, garminId, { meta = {}, profil = {} } = {}) {
  const [u] = await db.insert(users).values({ email: `gpush-${eindeutig()}@example.invalid`, name: "G" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, ...profil });
  await db.insert(connections).values({
    userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"),
    expiresAt: new Date(Date.now() + 86_400_000), externalId: garminId, meta: { weg: "offiziell", ...meta },
  });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, u.id));
  });
  return u.id;
}
const einheiten = (userId) => db.select().from(activities).where(eq(activities.userId, userId)).orderBy(activities.externalId);
const wartend = (userId) => db.select().from(garminPushEingang).where(eq(garminPushEingang.userId, userId));
/** Alles Vertagte jetzt faellig machen — sonst wartete der Test Minuten. */
const jetztFaellig = (userId) => db.update(garminPushEingang).set({ naechsterVersuchAm: new Date(Date.now() - 1000) }).where(eq(garminPushEingang.userId, userId));

const lauf = (g, id, mehr = {}) => ({
  userId: g, summaryId: String(id), activityId: id, activityName: "Lauf", activityType: "RUNNING", startTimeInSeconds: START,
  startTimeOffsetInSeconds: 3600, durationInSeconds: 600, distanceInMeters: 1800, averageHeartRateInBeatsPerMinute: 148, ...mehr,
});
const datei = (g, id, mehr = {}) => ({
  userId: g, summaryId: `${id}-file`, fileType: "FIT", callbackURL: `https://apis.garmin.com/wellness-api/rest/activityFile?id=${id}&token=t`,
  activityType: "RUNNING", startTimeInSeconds: START, activityId: id, manual: false, ...mehr,
});
/** Garmin gibt jede Datei genau einmal heraus, und nur gegen das Token des Athleten. */
function garminDateien(bytes) {
  const geholt = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (!u.includes("/activityFile")) throw new Error(`Unerwarteter Abruf: ${u}`);
    if (init?.headers?.Authorization !== "Bearer zugang") return Response.json({ errorMessage: "kein Token" }, { status: 400 });
    if (geholt.includes(u)) return new Response("", { status: 410 });
    geholt.push(u);
    return new Response(bytes, { status: 200 });
  };
  return geholt;
}

test("Einheit und Aufzeichnung: gespeichert, ausgewertet, der Eingang ist danach leer", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const geholt = garminDateien(baueLauf());
  // Die Datei steht VOR der Einheit — Garmin verspricht keine Reihenfolge.
  assert.deepEqual(await nimmPushAn({ activityFiles: [datei(g, 501)], activities: [lauf(g, 501)], activityDetails: [{ userId: g }] }), [userId]);
  assert.equal((await wartend(userId)).length, 2, "nicht genutzte Arten werden nicht gespeichert");

  const erg = await verarbeiteEingang({ userId });
  assert.equal(erg.gespeichert, 2);
  const [a] = await einheiten(userId);
  assert.equal(a.externalId, "garmin-501");
  assert.equal(a.type, "running");
  assert.equal(a.startedAt, "2026-12-20 08:00:00");
  assert.equal(a.avgHr, 148);
  assert.equal(a.rpe, 7);
  assert.equal(a.feeling, "stark");
  assert.equal(a.garminDetail.trainingseffektAerob, 3.2);
  assert.equal(a.garminDetail.startZeit, "2026-12-20 08:00:00");
  assert.ok(a.garminDetailAt);
  assert.ok(a.route.punkte > 10);
  assert.equal(a.workoutSeries.reihen.heartRate.length, 600);
  assert.equal((await wartend(userId)).length, 0);
  assert.equal(geholt.length, 1);

  // Der Schwellenpuls der Uhr steht im Profil, mit der Notiz "von Garmin".
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
  assert.equal(p.performanceSettings.lthrRun, 168);
  assert.equal(p.performanceSettings.__garmin.lthrRun, 168);
  assert.equal(p.performanceSettings.ftpWatts, undefined, "Laufleistung ist keine FTP");
});

test("ein aelterer Lauf aus dem Verlauf ueberschreibt die neuere Schwelle nicht", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const { ergaenzeSchnappschuss } = await import("../lib/garminSchnappschuss.ts");
  await ergaenzeSchnappschuss(userId, "2026-12-21", { lactateThresholdHr: 172, steps: 100 });
  garminDateien(baueLauf());
  await nimmPushAn({ activities: [lauf(g, 502)], activityFiles: [datei(g, 502)] });
  await verarbeiteEingang({ userId });
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
  assert.equal(p.performanceSettings?.lthrRun, undefined);
  const zeilen = await db.select().from(garminMetrics).where(eq(garminMetrics.userId, userId)).orderBy(garminMetrics.date);
  assert.deepEqual(zeilen.map((z) => [z.date, z.payload.lactateThresholdHr]), [["2026-12-20", 168], ["2026-12-21", 172]]);
});

test("fehlt die Einheit noch, wird die Datei nicht verbraucht — und spaeter geholt", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const geholt = garminDateien(baueLauf());
  await nimmPushAn({ activityFiles: [datei(g, 503)] });
  const erg = await verarbeiteEingang({ userId });
  assert.deepEqual([erg.gespeichert, geholt.length], [0, 0]);
  const [z] = await wartend(userId);
  assert.equal(z.versuche, 1);
  assert.equal(z.beanspruchtAm, null);
  // `warten`: die Einheit kommt Sekunden spaeter, derselbe Lauf nimmt beide mit.
  setTimeout(() => nimmPushAn({ activities: [lauf(g, 503)] }), 500);
  const spaeter = await verarbeiteEingang({ userId, fristMs: 20_000, warten: true });
  assert.equal(spaeter.gespeichert, 2, "Einheit und Datei");
  assert.equal(geholt.length, 1);
  assert.ok((await einheiten(userId))[0]?.garminDetailAt);
});

test("dieselbe Uhr an zwei Konten: eine Datei, beide bekommen sie", async (t) => {
  const g = `g-${eindeutig()}`;
  const a = await konto(t, g);
  const b = await konto(t, g);
  const geholt = garminDateien(baueLauf());
  const konten = await nimmPushAn({ activities: [lauf(g, 504)], activityFiles: [datei(g, 504)] });
  assert.deepEqual([...konten].sort(), [a, b].sort());
  await verarbeiteEingang({ userId: a });
  await verarbeiteEingang({ userId: b });
  assert.equal(geholt.length, 1);
  assert.equal((await einheiten(a))[0].garminDetail.maxHr, 171);
  assert.equal((await einheiten(b))[0].garminDetail.maxHr, 171);
});

test("Triathlon: drei Einheiten mit eigenen Werten, das Ganze und die Wechsel nicht", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  garminDateien(baueTriathlon());
  const teil = (id, activityType, ab, dauer) => lauf(g, id, { activityType, startTimeInSeconds: START + ab, durationInSeconds: dauer, parentSummaryId: "600", averageHeartRateInBeatsPerMinute: undefined });
  await nimmPushAn({
    activities: [
      lauf(g, 600, { activityType: "MULTI_SPORT", isParent: true }),
      teil(601, "OPEN_WATER_SWIMMING", 0, 1200), teil(602, "TRANSITION_V2", 1200, 100), teil(603, "ROAD_BIKING", 1300, 1920),
      teil(604, "TRANSITION_V2", 3220, 100), teil(605, "RUNNING", 3320, 900),
    ],
    activityFiles: [datei(g, 600, { activityType: "MULTI_SPORT" })],
  });
  await verarbeiteEingang({ userId });
  const z = await einheiten(userId);
  assert.deepEqual(z.map((x) => [x.externalId, x.avgHr]), [["garmin-601", 140], ["garmin-603", 150], ["garmin-605", 165]]);
  assert.equal((await wartend(userId)).length, 0);
});

test("den Triathlon des alten Wegs gibt es nicht ein zweites Mal in Teilen", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await db.insert(activities).values({ userId, externalId: "garmin-700", source: "Garmin", date: "2026-12-20", title: "Triathlon", type: "multi_sport", distanceKm: 51, durationMin: 150 });
  await nimmPushAn({ activities: [lauf(g, 701, { parentSummaryId: 700 })], activityFiles: [datei(g, 700, { activityType: "MULTI_SPORT" })] });
  await verarbeiteEingang({ userId });
  assert.deepEqual((await einheiten(userId)).map((x) => x.externalId), ["garmin-700"]);
  assert.equal((await wartend(userId)).length, 0);
});

test("was der Athlet geloescht hat, kommt nicht zurueck, und seine Datei wartet nicht ewig", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const geholt = garminDateien(baueLauf());
  await db.insert(deletedActivities).values({ userId, externalId: "garmin-505", source: "Garmin" });
  await nimmPushAn({ activities: [lauf(g, 505)], activityFiles: [datei(g, 505)] });
  await verarbeiteEingang({ userId });
  assert.equal((await einheiten(userId)).length, 0);
  assert.equal((await wartend(userId)).length, 0);
  assert.equal(geholt.length, 0);
});

test("Dateien: weg heisst abgeschlossen, zu viele heisst warten, Ausfall heisst nochmal", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  let status = 429;
  globalThis.fetch = async () => new Response("", { status });
  await nimmPushAn({ activities: [lauf(g, 506)], activityFiles: [datei(g, 506)] });
  await verarbeiteEingang({ userId });
  assert.equal((await wartend(userId))[0].versuche, 0, "eine Pause ist kein Fehlversuch");
  status = 503;
  await jetztFaellig(userId);
  await verarbeiteEingang({ userId });
  const [z] = await wartend(userId);
  assert.equal(z.versuche, 1);
  assert.match(z.fehler, /503/);
  status = 410;
  await jetztFaellig(userId);
  await verarbeiteEingang({ userId });
  assert.equal((await wartend(userId)).length, 0);
  const [a] = await einheiten(userId);
  assert.ok(a.garminDetailAt, "nachgesehen und abgeschlossen");
  assert.equal(a.garminDetail, null);
});

test("lehnt Garmin unsere Anfrage ab, ist die Datei nicht verloren: der naechste Versuch holt sie", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  globalThis.fetch = async () => Response.json({ errorMessage: "so nicht" }, { status: 400 });
  await nimmPushAn({ activities: [lauf(g, 508)], activityFiles: [datei(g, 508)] });
  await verarbeiteEingang({ userId });
  const [z] = await wartend(userId);
  assert.match(z.fehler, /400: so nicht/);
  assert.equal((await einheiten(userId))[0].garminDetailAt, null, "noch nicht abgeschlossen");
  garminDateien(baueLauf());
  await jetztFaellig(userId);
  await verarbeiteEingang({ userId });
  assert.ok((await einheiten(userId))[0].garminDetailAt);
  assert.equal((await wartend(userId)).length, 0);
});

test("nach acht Fehlschlaegen bleibt die Zeile liegen, statt den Lauf zu blockieren", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await nimmPushAn({ activityFiles: [datei(g, 507)] });
  for (let i = 0; i < MAX_VERSUCHE + 2; i++) {
    await jetztFaellig(userId);
    await verarbeiteEingang({ userId });
  }
  assert.equal((await wartend(userId))[0].versuche, MAX_VERSUCHE);
});

test("zwei Laeufe zugleich verarbeiten nichts doppelt", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  for (let i = 0; i < 6; i++) await nimmPushAn({ activities: [lauf(g, 520 + i, { startTimeInSeconds: START + i * 3600 })] });
  const [x, y] = await Promise.all([verarbeiteEingang({ userId }), verarbeiteEingang({ userId })]);
  assert.equal(x.gespeichert + y.gespeichert, 6);
  assert.equal((await einheiten(userId)).length, 6);
});

test("Gesundheit: jede Meldung ergaenzt den Tag, keine loescht einen Wert der anderen", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const tag = { userId: g, calendarDate: "2026-12-20" };
  await nimmPushAn({ sleeps: [{ ...tag, startTimeInSeconds: START - 30_000, durationInSeconds: 27_000, deepSleepDurationInSeconds: 5000, validation: "ENHANCED_FINAL" }] });
  await nimmPushAn({ dailies: [{ ...tag, steps: 4000, restingHeartRateInBeatsPerMinute: 48 }], hrv: [{ ...tag, lastNightAvg: 61 }] });
  await nimmPushAn({ userMetrics: [{ ...tag, vo2Max: 52 }], bodyComps: [{ userId: g, measurementTimeInSeconds: START, measurementTimeOffsetInSeconds: 3600, weightInGrams: 71_500 }] });
  // Spaeter am Tag dieselbe Meldung mit mehr Schritten.
  await nimmPushAn({ dailies: [{ ...tag, steps: 9000, restingHeartRateInBeatsPerMinute: 47 }] });
  // Eine kuerzere, unfertige Fassung der Nacht von einem zweiten Geraet.
  await nimmPushAn({ sleeps: [{ ...tag, startTimeInSeconds: START - 30_000, durationInSeconds: 14_000, validation: "ENHANCED_TENTATIVE" }] });
  await verarbeiteEingang({ userId });
  const [h] = await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Garmin")));
  assert.deepEqual([h.date, h.sleepHours, h.sleepStatus, h.restingHr, h.hrv, h.weightKg], ["2026-12-20", 7.5, "enhanced_confirmed_final", 47, 61, 71.5]);
  const [m] = await db.select().from(garminMetrics).where(eq(garminMetrics.userId, userId));
  assert.deepEqual([m.payload.steps, m.payload.vo2maxRunning, m.payload.weightKg, m.payload.restingHr], [9000, 52, 71.5, 47]);

  // Am naechsten Tag gilt der VO2max weiter, die Schritte fangen neu an.
  await nimmPushAn({ dailies: [{ userId: g, calendarDate: "2026-12-21", restingHeartRateInBeatsPerMinute: 46 }] });
  await verarbeiteEingang({ userId });
  const { getLatestGarminSnapshot } = await import("../lib/repo.ts");
  const neu = (await getLatestGarminSnapshot(userId)).payload;
  assert.deepEqual([neu.date, neu.vo2maxRunning, neu.steps, neu.langsamSeit.vo2maxRunning], ["2026-12-21", 52, null, "2026-12-20"]);
  // Nachgelieferter aelterer Wert aendert ihn nicht, ein neuerer schon.
  await nimmPushAn({ userMetrics: [{ userId: g, calendarDate: "2026-12-01", vo2Max: 49 }] });
  await verarbeiteEingang({ userId });
  assert.equal((await getLatestGarminSnapshot(userId)).payload.vo2maxRunning, 52);
  await nimmPushAn({ userMetrics: [{ userId: g, calendarDate: "2026-12-21", vo2Max: 53 }] });
  await verarbeiteEingang({ userId });
  assert.equal((await getLatestGarminSnapshot(userId)).payload.vo2maxRunning, 53);
});

test("eine wiederholte aeltere Lieferung ueberschreibt nichts Neueres", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const tag = (steps, stunden, puls) => ({ userId: g, calendarDate: "2026-12-20", steps, restingHeartRateInBeatsPerMinute: puls, durationInSeconds: stunden * 3600 });
  const stand = async () => {
    const [m] = await db.select().from(garminMetrics).where(eq(garminMetrics.userId, userId));
    const [h] = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    return [m.payload.steps, m.payload.restingHr, h.restingHr];
  };
  await nimmPushAn({ dailies: [tag(9000, 20, 47)] });
  await verarbeiteEingang({ userId });
  await nimmPushAn({ dailies: [tag(4000, 12, 52)] });
  await verarbeiteEingang({ userId });
  assert.deepEqual(await stand(), [9000, 47, 47], "der Mittag kommt nach dem Abend");
  // Auch innerhalb EINER Lieferung zaehlt, wie weit der Tag reicht.
  await nimmPushAn({ dailies: [tag(11_000, 24, 46), tag(9500, 21, 48)] });
  await verarbeiteEingang({ userId });
  assert.deepEqual(await stand(), [11_000, 46, 46]);
  // Eine berichtigte Fassung desselben ganzen Tages gilt.
  await nimmPushAn({ dailies: [tag(11_200, 24, 45)] });
  await verarbeiteEingang({ userId });
  assert.deepEqual(await stand(), [11_200, 45, 45]);
});

test("in Garmin Connect bearbeitet: die urspruengliche Fassung kommt nicht mehr dagegen an", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const titel = async () => (await einheiten(userId)).map((a) => a.title);
  await nimmPushAn({ activities: [lauf(g, 530)] });
  await verarbeiteEingang({ userId });
  await nimmPushAn({ manuallyUpdatedActivities: [lauf(g, 530, { activityName: "Hausrunde" })] });
  await verarbeiteEingang({ userId });
  await nimmPushAn({ activities: [lauf(g, 530)] });
  await verarbeiteEingang({ userId });
  assert.deepEqual(await titel(), ["Hausrunde"]);
  // Der Merker traegt keine Werte des Athleten mehr und haelt keinen Lauf auf.
  const [m] = await wartend(userId);
  assert.deepEqual([m.inhalt, m.versuche], [[], MAX_VERSUCHE]);
  // Eine zweite Bearbeitung gilt wieder.
  await nimmPushAn({ manuallyUpdatedActivities: [lauf(g, 530, { activityName: "Seerunde" })] });
  await verarbeiteEingang({ userId });
  assert.deepEqual(await titel(), ["Seerunde"]);
});

test("scheiterte die Bearbeitung endgueltig, fehlt die Einheit trotzdem nicht", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await db.insert(garminPushEingang).values({ userId, art: "manuallyUpdatedActivities", kennung: "531", inhalt: [lauf(g, 531)], versuche: MAX_VERSUCHE, fehler: "kaputt" });
  await nimmPushAn({ activities: [lauf(g, 531)] });
  await verarbeiteEingang({ userId });
  assert.equal((await einheiten(userId)).length, 1);
});

test("von Hand erfasst und ohne activityId: die Einheit kommt an und wartet auf keine Datei", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await nimmPushAn({ manuallyUpdatedActivities: [lauf(g, undefined, { summaryId: "532", manual: true })] });
  await verarbeiteEingang({ userId });
  const [a] = await einheiten(userId);
  assert.equal(a.externalId, "garmin-532");
  assert.ok(a.garminDetailAt);
});

test("die Datenbank setzt beim Sichern der Aufzeichnung aus: ausgewertet wird sie trotzdem", async (t) => {
  // Garmin gibt jede Datei genau einmal heraus; ein zweiter Abruf bekommt nichts.
  const echt = db.update;
  t.after(() => (db.update = echt));
  for (const [ausfaelle, id] of [[1, 533], [99, 534]]) {
    const g = `g-${eindeutig()}`;
    const userId = await konto(t, g);
    const geholt = garminDateien(baueLauf());
    await nimmPushAn({ activities: [lauf(g, id)], activityFiles: [datei(g, id)] });
    let nochmal = ausfaelle;
    db.update = function (tabelle) {
      const u = echt.call(db, tabelle);
      if (tabelle !== garminPushEingang) return u;
      const set = u.set.bind(u);
      u.set = (werte) => {
        if (werte.datei && nochmal-- > 0) throw new Error("connection terminated");
        return set(werte);
      };
      return u;
    };
    await verarbeiteEingang({ userId });
    db.update = echt;
    assert.ok(nochmal < ausfaelle, "der Ausfall hat stattgefunden");
    assert.equal(geholt.length, 1);
    assert.equal((await einheiten(userId))[0].garminDetail?.trainingseffektAerob, 3.2, `${ausfaelle} Ausfaelle`);
    assert.equal((await wartend(userId)).length, 0);
  }
});

test("Abmeldung: geglaubt wird sie erst, wenn Garmin unser Token abweist, und geloescht wird nichts", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await nimmPushAn({ activities: [lauf(g, 508)] });
  let status = 200;
  globalThis.fetch = async () => (status === 200 ? Response.json({ userId: g }) : new Response("", { status }));
  await nimmPushAn({ deregistrations: [{ userId: g }] });
  await verarbeiteEingang({ userId });
  const conn = async () => (await db.select().from(connections).where(eq(connections.userId, userId)))[0];
  assert.equal((await conn()).meta.garminBeendetAm, undefined, "noch angemeldet: die Meldung ist ueberholt");

  status = 500;
  await nimmPushAn({ deregistrations: [{ userId: g }] });
  await verarbeiteEingang({ userId });
  assert.equal((await conn()).meta.garminBeendetAm, undefined, "ein Ausfall ist keine Abmeldung");
  status = 403;
  await jetztFaellig(userId);
  await verarbeiteEingang({ userId });
  assert.ok((await conn()).meta.garminBeendetAm);
  assert.equal((await einheiten(userId)).length, 1);
  const { syncGarminOffiziell } = await import("../lib/garminOffiziell.ts");
  await assert.rejects(() => syncGarminOffiziell(userId), /neu mit Garmin verbinden/);
});

test("nach dem Trennen legt ein liegengebliebener Push nichts mehr an", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await nimmPushAn({ activities: [lauf(g, 509)] });
  await db.delete(connections).where(eq(connections.userId, userId));
  await verarbeiteEingang({ userId });
  assert.equal((await einheiten(userId)).length, 0);
  assert.equal((await wartend(userId)).length, 0);
  assert.deepEqual(await nimmPushAn({ activities: [lauf(g, 510)] }), []);
});

test("die Rueckmeldung wartet auf die Aufzeichnung, aber nur kurz und nur offiziell", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const e = (mehr) => ({ source: "Garmin", garminDetailAt: null, createdAt: new Date(), ...mehr });
  assert.equal(await wartetAufAufzeichnung(userId, [e({})]), true);
  assert.equal(await wartetAufAufzeichnung(userId, [e({ garminDetailAt: new Date() })]), false);
  assert.equal(await wartetAufAufzeichnung(userId, [e({ createdAt: new Date(Date.now() - 16 * 60_000) })]), false);
  assert.equal(await wartetAufAufzeichnung(userId, [e({ source: "Strava" })]), false);
  await db.update(connections).set({ meta: {} }).where(eq(connections.userId, userId));
  assert.equal(await wartetAufAufzeichnung(userId, [e({})]), false, "der alte Weg holt das Detail im selben Lauf");
});

// ── Die Adresse ─────────────────────────────────────────────────────────────

const push = (rumpf, { geheimnis = "adresse-geheim", kopf = {} } = {}) =>
  POST(new Request("https://x.invalid/api/webhooks/garmin/x", { method: "POST", headers: kopf, body: typeof rumpf === "string" ? rumpf : JSON.stringify(rumpf) }), {
    params: Promise.resolve({ geheimnis }),
  });

test("die Adresse nimmt nur an, was von Garmin kommt, und antwortet vor dem Rechnen", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  globalThis.__nachAntwort = [];
  t.after(() => delete globalThis.__nachAntwort);
  const rumpf = { activities: [lauf(g, 511)] };
  assert.equal((await push(rumpf, { geheimnis: "geraten" })).status, 404);
  assert.equal((await push(rumpf, { kopf: { "garmin-client-id": "fremd" } })).status, 403);
  assert.equal((await push("{kaputt")).status, 400);
  assert.equal((await wartend(userId)).length, 0, "nichts davon wurde gespeichert");

  assert.equal((await push(rumpf, { kopf: { "garmin-client-id": "unsere-id" } })).status, 200);
  assert.equal((await wartend(userId)).length, 1);
  assert.equal((await einheiten(userId)).length, 0, "gerechnet wird erst nach der Antwort");
  assert.equal(globalThis.__nachAntwort.length, 1);
  await globalThis.__nachAntwort[0]();
  assert.equal((await einheiten(userId)).length, 1);
  const [c] = await db.select().from(connections).where(eq(connections.userId, userId));
  assert.equal(c.meta.letzteLieferung.anzahl, 1);

  assert.equal((await push({ activities: [lauf("unbekannt", 1)] })).status, 200, "ein getrennter Nutzer ist kein Fehler");
  const vorher = process.env.GARMIN_PUSH_SECRET;
  delete process.env.GARMIN_PUSH_SECRET;
  assert.equal((await push(rumpf)).status, 503);
  process.env.GARMIN_PUSH_SECRET = vorher;
});

// ── Alles, was Garmin sonst noch schickt ────────────────────────────────────

/** Mitternacht am 20.12. in Zuerich, in Weltzeit. */
const MITTERNACHT = Date.parse("2026-12-19T23:00:00Z") / 1000;
const schnappschuss = async (userId, date = "2026-12-20") =>
  (await db.select().from(garminMetrics).where(and(eq(garminMetrics.userId, userId), eq(garminMetrics.date, date))))[0]?.payload;
const senden = async (userId, push) => {
  await nimmPushAn(push);
  return verarbeiteEingang({ userId, fristMs: 30_000 });
};

test("Geraet, Hoechstpuls und Kalorien stehen vor der Aufzeichnung da, und die behaelt danach recht", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const mehr = { deviceName: "Garmin Testuhr 1", maxHeartRateInBeatsPerMinute: 169, averageRunCadenceInStepsPerMinute: 168, activeKilocalories: 150 };
  await senden(userId, { activities: [lauf(g, 540, mehr)] });
  let [a] = await einheiten(userId);
  assert.deepEqual(a.garminDetail, { geraet: "Garmin Testuhr 1", maxHr: 169, trittfrequenz: 168, kalorien: 150, nurZusammenfassung: true });
  assert.deepEqual([a.calories, a.garminDetailAt], [150, null], "die Aufzeichnung steht noch aus");

  garminDateien(baueLauf());
  await senden(userId, { activityFiles: [datei(g, 540)] });
  const werte = (d) => [d.geraet, d.maxHr, d.nurZusammenfassung, d.trainingseffektAerob, d.runden.length];
  [a] = await einheiten(userId);
  assert.deepEqual(werte(a.garminDetail), ["Garmin Testuhr 1", 171, undefined, 3.2, 2]);
  // Dieselbe Meldung kommt noch einmal, etwa weil er die Einheit umbenannt hat.
  await senden(userId, { manuallyUpdatedActivities: [lauf(g, 540, { ...mehr, maxHeartRateInBeatsPerMinute: 200, activityName: "Neu" })] });
  [a] = await einheiten(userId);
  assert.equal(a.title, "Neu");
  assert.deepEqual(werte(a.garminDetail), ["Garmin Testuhr 1", 171, undefined, 3.2, 2]);
});

test("TCX und GPX werden gelesen wie die Datei der Uhr, ein fremdes Format wird gar nicht erst geholt", async (t) => {
  const punkte = Array.from({ length: 601 }, (_, i) => ({ zeit: new Date(T0.getTime() + i * 1000).toISOString(), lat: 47.37 + i * 0.00003, m: i * 3, puls: 130 + Math.round((40 * i) / 600) }));
  const tcx = `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap StartTime="${T0.toISOString()}"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>1800</DistanceMeters><Track>${punkte
    .map((p) => `<Trackpoint><Time>${p.zeit}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>8.54</LongitudeDegrees></Position><DistanceMeters>${p.m}</DistanceMeters><HeartRateBpm><Value>${p.puls}</Value></HeartRateBpm></Trackpoint>`)
    .join("")}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
  const gpx = `<?xml version="1.0"?><gpx><trk><type>running</type><trkseg>${punkte
    .map((p) => `<trkpt lat="${p.lat}" lon="8.54"><ele>400</ele><time>${p.zeit}</time><extensions><TrackPointExtension><hr>${p.puls}</hr></TrackPointExtension></extensions></trkpt>`)
    .join("")}</trkseg></trk></gpx>`;
  for (const [id, fileType, inhalt] of [[541, "TCX", tcx], [542, "GPX", gpx]]) {
    const g = `g-${eindeutig()}`;
    const userId = await konto(t, g, { profil: { performanceSettings: { lthrRun: 168 } } });
    garminDateien(new TextEncoder().encode(inhalt));
    await senden(userId, { activities: [lauf(g, id)], activityFiles: [datei(g, id, { fileType })] });
    const [a] = await einheiten(userId);
    assert.ok(a.garminDetailAt && a.route.punkte > 10, `${fileType}: Strecke`);
    assert.ok(a.garminDetail.zonenMinuten.reduce((s, z) => s + z.minuten, 0) >= 9, `${fileType}: Zonen`);
    assert.ok(a.workoutSeries.reihen.heartRate.length >= 600, `${fileType}: Verlauf`);
    assert.equal(a.garminDetail.maxHr, 170, fileType);
  }
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const geholt = garminDateien(new Uint8Array([1]));
  await senden(userId, { activities: [lauf(g, 543)], activityFiles: [datei(g, 543, { fileType: "XYZ" })] });
  assert.equal(geholt.length, 0);
  assert.ok((await einheiten(userId))[0].garminDetailAt, "es kommt nichts mehr, auf das jemand wartet");
});

test("jede Gesundheitsart kommt an und verdraengt keine andere", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const ort = { userId: g, startTimeInSeconds: MITTERNACHT, startTimeOffsetInSeconds: 3600 };
  const tag = { ...ort, calendarDate: "2026-12-20" };
  const gemessen = { userId: g, measurementTimeInSeconds: MITTERNACHT + 8 * 3600, measurementTimeOffsetInSeconds: 3600 };
  const viertel = (wert) => Object.fromEntries(Array.from({ length: 96 }, (_, i) => [i * 900, wert]));
  const jeArt = {
    sleeps: [{ ...tag, durationInSeconds: 27_000, deepSleepDurationInSeconds: 5000, validation: "ENHANCED_FINAL", naps: [{ napStartTimeInSeconds: MITTERNACHT + 13 * 3600, napOffsetInSeconds: 3600, napDurationInSeconds: 1500 }] }],
    dailies: [{ ...tag, durationInSeconds: 86_400, steps: 9000, stepsGoal: 8000, activeKilocalories: 800, timeOffsetHeartRateSamples: viertel(60) }],
    hrv: [{ ...tag, lastNightAvg: 61, lastNight5MinHigh: 90, hrvValues: { 0: 60 } }],
    stressDetails: [{ ...tag, timeOffsetStressLevelValues: viertel(30), timeOffsetBodyBatteryValues: { 0: 50, 25_200: 88, 54_000: 44 } }],
    userMetrics: [{ ...tag, vo2Max: 52 }],
    bodyComps: [{ ...gemessen, weightInGrams: 71_500, muscleMassInGrams: 33_000 }],
    epochs: [{ ...ort, startTimeInSeconds: MITTERNACHT + 8 * 3600, activityType: "WALKING", steps: 900, activeTimeInSeconds: 600 }],
    pulseox: [{ ...tag, onDemand: true, timeOffsetSpo2Values: { 36_000: 97 } }],
    allDayRespiration: [{ ...ort, timeOffsetEpochToBreaths: viertel(14) }],
    healthSnapshot: [{ ...tag, summaries: [{ summaryType: "heart_rate", avgValue: 58 }] }],
    skinTemp: [{ ...tag, avgDeviationCelsius: 0.4 }],
    breathingVariations: [{ ...tag, variation: "FEW" }],
    bloodPressures: [{ ...gemessen, systolic: 128, diastolic: 79, pulse: 60 }, { ...gemessen, measurementTimeInSeconds: MITTERNACHT + 20 * 3600, systolic: 124, diastolic: 76 }],
    hydration: [{ ...tag, fluidIntakeInML: 1500 }],
    nutrition: [{ ...tag, dailyNutritionIntake: { kiloCalories: 2100, proteinInGrams: 120, carbsInGrams: 260, fatInGrams: 60 } }],
    moveIQActivities: [{ ...tag, startTimeInSeconds: MITTERNACHT + 12 * 3600, offsetInSeconds: 3600, durationInSeconds: 1200, activityType: "Walking" }],
  };
  const { GENUTZTE_ARTEN } = await import("../lib/garminPush.ts");
  const andere = ["activities", "manuallyUpdatedActivities", "activityFiles", "mct", "deregistrations", "userPermissionsChange"];
  assert.deepEqual(Object.keys(jeArt).sort(), [...GENUTZTE_ARTEN].filter((a) => !andere.includes(a)).sort(), "eine genutzte Art hat hier kein Beispiel");
  // Einzeln und in dieser Reihenfolge, wie Garmin sie schickt: nie alles auf einmal.
  for (const [art, liste] of Object.entries(jeArt)) assert.equal((await senden(userId, { [art]: liste })).gespeichert, 1, art);
  assert.equal((await wartend(userId)).length, 0);
  assert.equal((await einheiten(userId)).length, 0, "nichts davon ist ein Training");

  const p = await schnappschuss(userId);
  assert.deepEqual([p.steps, p.vo2maxRunning, p.weightKg, p.muskelKg, p.hydrationMl], [9000, 52, 71.5, 33, 1500]);
  assert.deepEqual(
    { ...p.tag, momentaufnahmen: p.tag.momentaufnahmen.length, blutdruck: p.tag.blutdruck.length },
    {
      schrittziel: 8000, aktivKcal: 800, hrvHoechst: 90, batterieJetzt: { um: "15:00", wert: 44 }, spo2Einzeln: [{ um: "10:00", wert: 97 }], hautAbweichungC: 0.4, atemVariation: "few",
      nickerchen: [{ um: "13:00", minuten: 25 }], nacht: p.tag.nacht, erkannt: [{ um: "12:00", minuten: 20, art: "Walking" }], essen: { kcal: 2100, kh: 260, eiweiss: 120, fett: 60, mahlzeiten: [] }, momentaufnahmen: 1, blutdruck: 2,
    },
  );
  assert.deepEqual(Object.keys(p.verlauf).sort(), ["aktiveMin", "atmung", "bodyBattery", "hrv", "puls", "schritte", "stress"]);

  const [h] = await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Garmin")));
  assert.deepEqual([h.sleepHours, h.hrv, h.bodyBattery, h.weightKg, h.activeKcal], [7.5, 61, 88, 71.5, 800]);
  assert.deepEqual(h.tagesDetail.blutdruck, { sys: 124, dia: 76 }, "die letzte Messung des Tages");
  assert.equal(h.stressScore, null, "Garmins Stress ist nicht die Antwort auf „wie gestresst fuehlst du dich“");

  // Der Verlauf ist gross und wird nur gelesen, wenn jemand nach dem Tag fragt.
  const { getGarminSnapshots } = await import("../lib/repo.ts");
  const [zeile] = await getGarminSnapshots(userId, 30, "2026-12-21");
  assert.equal(zeile.payload.verlauf, undefined);
  assert.equal(zeile.payload.tag.schrittziel, 8000);
});

test("Essen und Trinken aus Garmin Connect: eine Bilanz je Tag, und geloescht ist geloescht", async (t) => {
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const { meals: mealsTable } = await import("../db/schema.ts");
  const mahlzeiten = () => db.select().from(mealsTable).where(eq(mealsTable.userId, userId));
  const essen = (kiloCalories) => ({ userId: g, calendarDate: "2026-12-20", dailyNutritionIntake: { kiloCalories, proteinInGrams: kiloCalories / 20 } });
  await senden(userId, { nutrition: [essen(600)] });
  await senden(userId, { nutrition: [essen(1900)] });
  assert.deepEqual((await mahlzeiten()).map((m) => [m.source, m.calories]), [["Garmin", 1900]]);
  await senden(userId, { nutrition: [essen(0)], hydration: [{ userId: g, calendarDate: "2026-12-20", fluidIntakeInML: 0 }] });
  assert.equal((await mahlzeiten()).length, 0);
  const p = await schnappschuss(userId);
  assert.deepEqual([p.tag.essen, p.hydrationMl], [undefined, 0]);
});

test("Zyklus: ohne Einwilligung liegt er nirgends, auch nicht im Eingang", async (t) => {
  const { getZyklusMarker, getZyklusTage, setzeZyklusEinwilligung, upsertHealthMetrics } = await import("../lib/repo.ts");
  const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  const beginn = shiftIsoDate(todayIsoZurich(), -6);
  const z = (mehr = {}) => ({ userId: g, summaryId: "z", periodStartDate: beginn, dayInCycle: 7, currentPhaseType: "FOLLICULAR", isPredictedCycle: false, fertileWindowStart: 11, pregnancySnapshot: {}, ...mehr });
  assert.deepEqual(await nimmPushAn({ mct: [z()] }), []);
  assert.equal((await wartend(userId)).length, 0);

  // Widerrufen, waehrend noch etwas wartet.
  await setzeZyklusEinwilligung(userId, true);
  await nimmPushAn({ mct: [z()] });
  assert.equal((await wartend(userId)).length, 1);
  await setzeZyklusEinwilligung(userId, false);
  assert.equal((await wartend(userId)).length, 0);

  await setzeZyklusEinwilligung(userId, true);
  await senden(userId, { mct: [z()] });
  assert.deepEqual(await getZyklusTage(userId), [{ date: beginn, fluss: "unbekannt" }]);
  // Sie verschiebt den Beginn um einen Tag: es bleibt EINE Periode.
  const frueher = shiftIsoDate(beginn, -1);
  await senden(userId, { mct: [z({ periodStartDate: frueher, dayInCycle: 8 })] });
  assert.deepEqual(await getZyklusTage(userId), [{ date: frueher, fluss: "unbekannt" }]);
  // Eine Vorhersage ist keine Blutung.
  await senden(userId, { mct: [z({ periodStartDate: beginn, isPredictedCycle: true })] });
  assert.deepEqual(await getZyklusTage(userId), [{ date: frueher, fluss: "unbekannt" }]);
  // Wer die Staerke anderswo eintraegt, behaelt sie.
  await upsertHealthMetrics(userId, "Apple Health", [{ date: frueher, menstrualFlow: "stark" }]);
  assert.deepEqual(await getZyklusTage(userId), [{ date: frueher, fluss: "stark" }]);

  await senden(userId, { mct: [z({ currentPhaseType: "FIRST_TRIMESTER", pregnancySnapshot: { dueDate: shiftIsoDate(beginn, 270), bloodGlucoseList: [{ wert: 5 }] } })] });
  const marker = await getZyklusMarker(userId);
  assert.deepEqual([marker.schwanger, marker.quellen], [true, ["Garmin"]]);
  await senden(userId, { mct: [z({ periodStartDate: beginn, isPredictedCycle: true })] });
  const danach = await getZyklusMarker(userId);
  assert.deepEqual([danach.schwanger, danach.schwangerBis < todayIsoZurich()], [false, true], "vorbei, und der Coach weiss noch davon");

  await setzeZyklusEinwilligung(userId, false);
  const { healthkitSamples } = await import("../db/schema.ts");
  assert.equal((await db.select().from(healthkitSamples).where(eq(healthkitSamples.userId, userId))).length, 0);
  assert.deepEqual(await getZyklusTage(userId), []);
});

test("Trennen nimmt mit, was von Garmin ausserhalb der Einheiten und Tageswerte liegt, und nur das", async (t) => {
  const { setzeZyklusEinwilligung } = await import("../lib/repo.ts");
  const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");
  const { healthkitSamples, meals: mealsTable } = await import("../db/schema.ts");
  const g = `g-${eindeutig()}`;
  const userId = await konto(t, g);
  await setzeZyklusEinwilligung(userId, true);
  await senden(userId, {
    nutrition: [{ userId: g, calendarDate: "2026-12-20", dailyNutritionIntake: { kiloCalories: 1900 } }],
    mct: [{ userId: g, periodStartDate: "2026-11-01", dayInCycle: 50, currentPhaseType: "FIRST_TRIMESTER", pregnancySnapshot: { dueDate: "2027-08-08" } }],
  });
  await db.insert(healthkitSamples).values({ userId, hkUuid: `apple-${eindeutig()}`, family: "category", type: "HKCategoryTypeIdentifierLactation", startAt: new Date(), endAt: new Date(), sourceName: "Health" });
  await db.insert(mealsTable).values({ userId, dish: "Znacht", calories: 700, protein: 30, carbs: 80, fat: 20, source: "Telegram", verdict: "passt", tip: "" });
  const abgemeldet = [];
  globalThis.fetch = async (url, init) => (abgemeldet.push(`${init?.method ?? "GET"} ${new URL(String(url)).pathname}`), new Response(null, { status: 204 }));
  await trenneVerbindung(userId, "garmin");
  assert.ok(abgemeldet.includes("DELETE /partner-gateway/rest/user/registration"));
  assert.deepEqual((await db.select().from(healthkitSamples).where(eq(healthkitSamples.userId, userId))).map((s) => s.sourceName), ["Health"]);
  assert.deepEqual((await db.select().from(mealsTable).where(eq(mealsTable.userId, userId))).map((m) => m.source), ["Telegram"]);
  assert.equal((await db.select().from(garminMetrics).where(eq(garminMetrics.userId, userId))).length, 0);
});
