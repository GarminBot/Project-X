// Das Live-Werkzeug des Coachs bei einer offiziellen Garmin-Verbindung
// (lib/garminLesen.ts): Antworten aus dem, was Garmin geschickt hat — ohne
// einen einzigen Abruf, und mit klaren Worten fuer das, was es dort nicht gibt.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, connections, garminMetrics, healthMetrics, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { leererSnapshot } = await import("../lib/garminMetrics.ts");
const { LIVE_GARMIN_TOOL, executeLiveGarminTool } = await import("../lib/liveGarminTool.ts");
const { getConnectionOhneToken, leseLieferung } = await import("../lib/repo.ts");
const { nimmPushAn, verarbeiteEingang } = await import("../lib/garminPush.ts");
after(() => db.$client.end?.());

const heute = todayIsoZurich();
const gestern = shiftIsoDate(heute, -1);
const echtesFetch = globalThis.fetch;
let nr = 0;

async function konto(t, { leer = false } = {}) {
  const [u] = await db.insert(users).values({ email: `gle-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "L" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), externalId: `gle-${process.pid}-${nr}`, meta: { weg: "offiziell" }, expiresAt: new Date(Date.now() + 86_400_000) });
  // Kein Abruf, weder alt noch neu: was hier hinausgeht, ist ein Fehler.
  globalThis.fetch = async (url) => {
    throw new Error(`unerwarteter Abruf: ${url}`);
  };
  globalThis.__garminSitzung = async () => {
    throw new Error("alter Weg benutzt");
  };
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, u.id));
  });
  if (leer) return u.id;
  await db.insert(garminMetrics).values({ userId: u.id, date: heute, payload: { ...leererSnapshot(heute), vo2maxRunning: 52, ftpWatts: 260, lactateThresholdHr: 171, steps: 8123, averageStress: 31, spo2Avg: 96 } });
  await db.insert(healthMetrics).values([
    { userId: u.id, date: heute, source: "Garmin", sleepHours: 7.4, sleepDetail: { tiefMin: 80, leichtMin: 240, remMin: 95, wachMin: 12, score: 82 }, hrv: 61, restingHr: 47, bodyBattery: 78, stressScore: 31 },
    { userId: u.id, date: gestern, source: "Garmin", restingHr: 49 },
  ]);
  await db.insert(activities).values([
    {
      userId: u.id, date: heute, title: "Intervalle", type: "Lauf", source: "Garmin", externalId: "garmin-7001", distanceKm: 10, durationMin: 50, avgHr: 158, avgPaceMinPerKm: 5, garminDetailAt: new Date(),
      garminDetail: { zonenMinuten: [{ zone: 2, minuten: 20 }, { zone: 4, minuten: 25 }], runden: [{ distanzM: 1000, sekunden: 240, paceMinProKm: 4, puls: 170 }, { distanzM: 500, sekunden: 200, paceMinProKm: 6.67, puls: 140 }] },
      // 100 Punkte zu 30 s, 100 m je Punkt: durchgehend 5:00/km.
      workoutSeries: { schrittSek: 30, startAt: new Date().toISOString(), reihen: { heartRate: Array.from({ length: 100 }, (_, i) => 140 + Math.floor(i / 10)), distance: Array.from({ length: 100 }, (_, i) => i * 100) } },
    },
    { userId: u.id, date: gestern, title: "Dauerlauf", type: "Lauf", source: "Garmin", externalId: "garmin-7000", distanceKm: 8, durationMin: 45 },
    { userId: u.id, date: gestern, title: "Von Strava", type: "Rad", source: "Strava", externalId: "99", distanceKm: 40, durationMin: 90 },
  ]);
  return u.id;
}

test("jede Kategorie antwortet ohne Abruf und ohne den alten Weg", async (t) => {
  const userId = await konto(t);
  const frage = (category, mehr = {}) => executeLiveGarminTool(userId, { category, ...mehr });
  const erwartet = {
    training_status: [/VO2max Lauf 52/, /Trainingsstatus, Readiness, Prognosen und Bestleistungen gibt Garmin .* nicht weiter/],
    all: [/VO2max Lauf 52/, /FTP 260 W/, /8123 Schritte/],
    thresholds: [/Schwellenpuls Lauf 171 bpm/, /FTP 260 W/],
    readiness: [/Training Readiness .* nicht weiter/, /kein Fehler/],
    race_predictions: [/Wettkampfprognosen .* nicht weiter/],
    records: [/Bestleistungen .* nicht weiter/],
    nutrition_log: [/nicht weiter/],
    blood_pressure: [/nicht weiter/],
    profile_settings: [/nicht weiter/],
    sleep: [/Schlaf .*: 7\.4 h/, /80/],
    hrv: [/61 ms/],
    resting_heart_rate: [/47 bpm/],
    stress: [/31\/100/],
    body_battery: [/nach der Nacht: 78\/100/],
    day_detail: [/8123 Schritte/, /SpO2 96%/],
    activity_splits: [/"Intervalle"/, /4:00/],
    activity_extra: [/"Intervalle"/],
    activity_zones: [/Z2 20, Z4 25/],
    activity_stream: [/in 10 Abschnitten/, /0-10%: 140 bpm, 5:00/, /90-100%: 149 bpm/],
    recent_activities: [/Intervalle .*\[activityId 7001\]/, /Dauerlauf/],
    history: [/Einheiten 1–2/, /start=20/],
    progress: [/Lauf: 2 Einheiten, 1\.6 h, 18 km/],
    garmin_plan: [/garmin_plan und date/],
  };
  const alle = LIVE_GARMIN_TOOL.input_schema.properties.category.enum;
  assert.deepEqual(Object.keys(erwartet).sort(), [...alle].sort(), "eine Kategorie ist ohne Antwort");
  for (const [kategorie, muster] of Object.entries(erwartet)) {
    const text = await frage(kategorie);
    for (const m of muster) assert.match(text, m, kategorie);
    assert.doesNotMatch(text, /Strava|Live-Abfrage|undefined|NaN|null/, kategorie);
  }
  assert.match(await frage("resting_heart_rate", { days: 7 }), /\(2 Tage\): Ø 48 bpm, tiefster 47, höchster 49/);
  assert.match(await frage("activity_splits", { activityId: 7000 }), /"Dauerlauf".*Aufzeichnung dazu noch nicht/);
  assert.match(await frage("activity_splits", { activityId: 1 }), /Keine passende/);
});

test("ohne Daten: es kommt von selbst, kein Rat zur Fehlersuche", async (t) => {
  const userId = await konto(t, { leer: true });
  for (const category of ["all", "sleep", "hrv", "stress", "body_battery", "day_detail"]) {
    assert.match(await executeLiveGarminTool(userId, { category }), /kommen von selbst/, category);
  }
  assert.match(await executeLiveGarminTool(userId, { category: "thresholds", date: gestern }), /kommen von selbst/);
});

test("ein sofort verarbeiteter Push gilt als Lieferung auf der Verbindungsseite", async (t) => {
  const userId = await konto(t, { leer: true });
  const conn = await getConnectionOhneToken(userId, "garmin");
  assert.equal(leseLieferung(conn.meta), null);
  await nimmPushAn({ dailies: [{ userId: conn.externalId, summaryId: "d1", calendarDate: heute, steps: 4000, restingHeartRateInBeatsPerMinute: 48 }] });
  const { gespeichert } = await verarbeiteEingang({ userId });
  assert.ok(gespeichert > 0);
  const meta = (await getConnectionOhneToken(userId, "garmin")).meta;
  assert.ok(Date.now() - Date.parse(leseLieferung(meta).at) < 60_000);
  assert.equal(meta.weg, "offiziell");
});
