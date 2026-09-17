// Der Tresor der Sync-App gegen die ECHTE lokale Datenbank — ueber den
// tatsaechlichen Verarbeitungspfad (lib/healthkit/verarbeite.ts) und einmal
// durch den Route-Handler selbst.
//
// Was hier festgehalten wird (AUFTRAG-IOS-SYNC-APP.md, Phase 1):
//   Idempotenz   derselbe Batch zweimal = einmal (Tresor, Stundenwerte,
//                Tageswerte, Einheiten)
//   Loeschung    HKDeletedObject nimmt die Zeile UND rechnet die Stunde neu;
//                ein geloeschtes Workout verschwindet aus activities
//   Quellenfilter (D3) direkt verbundener Anbieter: gespeichert, markiert,
//                nicht abgebildet, nicht in der Stundensumme
//   Einwilligung Zyklus-Samples ohne Einwilligung: abgelehnt und NICHT im
//                Tresor; Widerruf loescht die Rohzeilen
//   Verfall      alte Hochfrequenz-Rohwerte gehen, ihre Stunde bleibt; Category
//                und junge Zeilen bleiben
//   Kaskade      Konto loeschen = 0 Restzeilen in allen drei Tabellen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import pg from "pg";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
// Ohne CRON_SECRET stoesst dispatchProactiveCheck nichts an — der Test soll
// keine Hintergrund-Laeufe ausloesen.
delete process.env.CRON_SECRET;

// Jede Abfrage mitschreiben, BEVOR db/index.ts seinen Pool baut — dieselbe
// pg-Instanz, also greift der Patch auch dort (Muster aus einmalLaden.test.mjs).
const gesehen = [];
const originalQuery = pg.Pool.prototype.query;
pg.Pool.prototype.query = function (q, ...rest) {
  gesehen.push(typeof q === "string" ? q : (q?.text ?? ""));
  return originalQuery.call(this, q, ...rest);
};

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, activities, meals, connections, healthkitSamples, healthkitSeries, healthkitSyncState } =
  await import("../db/schema.ts");
const { and, eq, sql } = await import("drizzle-orm");
const { setzeZyklusEinwilligung, upsertConnection } = await import("../lib/repo.ts");
const { parseSyncBatch } = await import("../lib/healthkit/batch.ts");
const { verarbeiteSyncBatch, getSyncAppSpur } = await import("../lib/healthkit/verarbeite.ts");
const { verfalleRohwerte, stundenBeginn, speichereSamples } = await import("../lib/healthkit/tresor.ts");
const { ROH_FRIST_HOCHFREQUENZ_TAGE } = await import("../lib/healthkit/typen.ts");
const { POST, GET } = await import("../app/api/connections/apple-health/sync/route.ts");

const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";
const TZ = 120;
const TOKEN = "test-token-" + randomUUID();

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `hk-${randomUUID()}@example.invalid`, name: "HealthKit" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await upsertConnection(u.id, "apple_health", { externalId: createHash("sha256").update(TOKEN).digest("hex") });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

let n = 0;
const s = (type, start, end, over = {}) => ({ uuid: `T-${randomUUID().slice(0, 8)}-${++n}`, type, start, end, sourceBundle: "com.apple.health.watch", sourceName: "Apple Watch", ...over });
const batch = (samples, over = {}) => {
  const r = parseSyncBatch({ app: { version: "0.1.0" }, device: { tzOffsetMin: TZ, model: "iPhone15,2" }, trigger: "test", samples, deleted: [], protokoll: [], ...over });
  assert.equal(r.ok, true, r.fehler);
  return r;
};

const zaehle = async (tabelle, userId) => (await db.select({ n: sql`count(*)::int` }).from(tabelle).where(eq(tabelle.userId, userId)))[0].n;

test("Idempotenz, Abbildung, Stundenwerte, Sync-Zustand — derselbe Batch zweimal ist einmal", async () => {
  const userId = await konto();
  try {
    const samples = [
      // Puls: sechs Werte in einer lokalen Stunde (08:xx Zuerich = 06:xx UTC)
      ...[60, 62, 64, 66, 68, 70].map((v, i) => s(Q + "HeartRate", `2026-09-04T06:0${i}:00Z`, `2026-09-04T06:0${i}:00Z`, { value: v, unit: "count/min" })),
      // Schritte: iPhone UND Watch fuer dieselbe Zeit
      s(Q + "StepCount", "2026-09-04T06:10:00Z", "2026-09-04T06:20:00Z", { value: 500, unit: "count" }),
      s(Q + "StepCount", "2026-09-04T06:10:00Z", "2026-09-04T06:20:00Z", { value: 480, unit: "count", sourceBundle: "com.apple.health.phone", sourceName: "iPhone" }),
      s(Q + "RestingHeartRate", "2026-09-04T05:00:00Z", "2026-09-04T05:00:00Z", { value: 47, unit: "count/min" }),
      s(Q + "HeartRateVariabilitySDNN", "2026-09-04T03:00:00Z", "2026-09-04T03:00:00Z", { value: 58, unit: "ms" }),
      s(C + "SleepAnalysis", "2026-09-03T21:30:00Z", "2026-09-04T01:00:00Z", { categoryValue: 3 }),
      s(C + "SleepAnalysis", "2026-09-04T01:00:00Z", "2026-09-04T02:30:00Z", { categoryValue: 4 }),
      s(C + "SleepAnalysis", "2026-09-04T02:30:00Z", "2026-09-04T04:30:00Z", { categoryValue: 5 }),
      s(Q + "DietaryEnergyConsumed", "2026-09-04T10:00:00Z", "2026-09-04T10:00:00Z", { value: 1900, unit: "kcal", sourceBundle: "com.cronometer.app", sourceName: "Cronometer" }),
      s(Q + "DietaryProtein", "2026-09-04T10:00:00Z", "2026-09-04T10:00:00Z", { value: 130, unit: "g", sourceBundle: "com.cronometer.app", sourceName: "Cronometer" }),
      s("HKWorkoutTypeIdentifier", "2026-09-04T06:30:00Z", "2026-09-04T07:30:00Z", {
        workout: { activityType: 37, name: "Morgenlauf", durationSec: 3600, distanceM: 11000, avgHr: 150, verlauf: { schrittSek: 10, startAt: "2026-09-04T06:30:00Z", reihen: { heartRate: [140, 150, 160] } } },
      }),
    ];
    const b = batch(samples);
    const a1 = await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(a1.neu, samples.length);
    assert.equal(a1.aktualisiert, 0);
    assert.equal(a1.rejected.length, 0);
    assert.equal(a1.abgebildet.tage, 1);
    assert.equal(a1.abgebildet.einheiten, 1);
    assert.equal(a1.abgebildet.bilanzen, 1);
    assert.ok(a1.typesWanted.includes(Q + "StepCount"));
    assert.ok(!a1.typesWanted.includes(C + "MenstrualFlow"), "ohne Einwilligung darf die App Zyklus-Typen nicht anfordern");
    assert.equal(a1.consent.cycle, false);

    // Tresor und Stundenwerte
    assert.equal(await zaehle(healthkitSamples, userId), samples.length);
    const reihen = await db.select().from(healthkitSeries).where(eq(healthkitSeries.userId, userId));
    const hr = reihen.find((r) => r.type === Q + "HeartRate");
    assert.ok(hr, "Puls-Stunde fehlt");
    assert.equal(hr.count, 6);
    assert.equal(hr.min, 60);
    assert.equal(hr.max, 70);
    assert.equal(Math.round(hr.avg), 65);
    assert.equal(hr.hourStart.toISOString(), stundenBeginn(new Date("2026-09-04T06:03:00Z"), TZ).toISOString());
    const st = reihen.find((r) => r.type === Q + "StepCount");
    assert.equal(st.sum, 500, "Schritte: groesste Quelle, nicht Summe ueber Quellen (waere 980)");
    assert.equal(st.count, 2);

    // Tageswerte
    const [hm] = await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Apple Health")));
    assert.equal(hm.date, "2026-09-04");
    assert.equal(hm.sleepHours, 7);
    assert.equal(hm.restingHr, 47);
    assert.equal(hm.hrv, 58);
    assert.equal(hm.steps, 500);
    assert.deepEqual(hm.sleepDetail, { tiefMin: 90, remMin: 120, leichtMin: 210, wachMin: 0 });
    assert.equal(hm.sleepEndAt.toISOString(), "2026-09-04T04:30:00.000Z");
    assert.equal(hm.origin, "Apple Watch");

    // Einheit mit Verlauf
    const [akt] = await db.select().from(activities).where(eq(activities.userId, userId));
    assert.equal(akt.type, "Lauf");
    assert.equal(akt.title, "Morgenlauf");
    assert.equal(akt.distanceKm, 11);
    assert.equal(akt.startedAt, "2026-09-04 08:30:00");
    assert.deepEqual(akt.workoutSeries.reihen.heartRate, [140, 150, 160]);
    assert.equal(akt.source, "Apple Health");

    // Tagesbilanz aus Cronometer
    const [m] = await db.select().from(meals).where(eq(meals.userId, userId));
    assert.equal(m.source, "Cronometer");
    assert.equal(m.calories, 1900);

    // Sync-Zustand: gesehene Typen mit Datum, angeforderte ohne
    const zustand = await db.select().from(healthkitSyncState).where(eq(healthkitSyncState.userId, userId));
    assert.equal(zustand.length, a1.typesWanted.length);
    assert.equal(zustand.find((z) => z.type === Q + "HeartRate").count, 6);
    assert.equal(zustand.find((z) => z.type === Q + "HeartRate").lastSeenAt.toISOString(), "2026-09-04T06:05:00.000Z");
    assert.equal(zustand.find((z) => z.type === Q + "VO2Max").lastSeenAt, null);

    // Zweiter Upload desselben Batches
    const a2 = await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(a2.neu, 0);
    assert.equal(a2.aktualisiert, samples.length);
    assert.equal(await zaehle(healthkitSamples, userId), samples.length);
    assert.equal(await zaehle(healthMetrics, userId), 1);
    assert.equal(await zaehle(activities, userId), 1);
    assert.equal(await zaehle(meals, userId), 1);
    const [hr2] = await db.select().from(healthkitSeries).where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, Q + "HeartRate")));
    assert.equal(hr2.count, 6, "Stundenwert nach doppeltem Upload unveraendert");
    const [zu] = await db.select().from(healthkitSyncState).where(and(eq(healthkitSyncState.userId, userId), eq(healthkitSyncState.type, Q + "HeartRate")));
    assert.equal(zu.count, 12, "der Zaehler summiert Lieferungen — das ist gewollt, er zaehlt Ankuenfte");

    // Lauf-Notiz an der Verbindung
    const spur = await getSyncAppSpur(userId);
    assert.equal(spur.letzterLauf.trigger, "test");
    assert.equal(spur.letzterLauf.samples, samples.length);
    assert.equal(spur.letzterLauf.geraet, "iPhone15,2");
  } finally {
    await weg(userId);
  }
});

test("Stundenwerte entstehen in EINER Anweisung je Batch, nicht drei je Stunde — 60 Stunden kosten keine 180 Abfragen", async () => {
  const userId = await konto();
  try {
    // 60 Stunden Puls, je drei Werte: zwei von der Watch, einer vom iPhone.
    const samples = [];
    for (let h = 0; h < 60; h++) {
      const tag = String(1 + Math.floor(h / 24)).padStart(2, "0");
      const std = String(h % 24).padStart(2, "0");
      samples.push(s(Q + "HeartRate", `2026-08-${tag}T${std}:05:00Z`, `2026-08-${tag}T${std}:05:00Z`, { value: 60 + h, unit: "count/min" }));
      samples.push(s(Q + "HeartRate", `2026-08-${tag}T${std}:25:00Z`, `2026-08-${tag}T${std}:25:00Z`, { value: 70 + h, unit: "count/min" }));
      samples.push(s(Q + "HeartRate", `2026-08-${tag}T${std}:45:00Z`, `2026-08-${tag}T${std}:45:00Z`, { value: 80 + h, unit: "count/min", sourceBundle: "com.apple.health.phone", sourceName: "iPhone" }));
    }
    const b = batch(samples);
    const vorher = gesehen.length;
    const out = await speichereSamples(userId, b.batch.samples, { tzOffsetMin: TZ, skipReasonFuer: () => null });
    const abfragen = gesehen.length - vorher;
    assert.equal(out.neu, 180);
    assert.equal(out.verdichtet, 60);
    assert.ok(abfragen <= 6, `${abfragen} Abfragen fuer 60 Stunden — vorher waren es 180 und mehr`);
    const reihen = await db.select().from(healthkitSeries).where(eq(healthkitSeries.userId, userId));
    assert.equal(reihen.length, 60);
    // Semantik einer Stunde (Zuerich-Stunde = UTC-Stunde, Offset ganzzahlig):
    // min/max/avg ueber alle drei, count 3, sum = Maximum der Quellensummen
    // (Watch 60+70 gegen iPhone 80) — nicht 210.
    const h0 = reihen.find((r) => r.hourStart.toISOString() === "2026-08-01T00:00:00.000Z");
    assert.ok(h0, "Stunde 0 vorhanden");
    assert.equal(h0.min, 60);
    assert.equal(h0.max, 80);
    assert.equal(h0.count, 3);
    assert.equal(Math.round(h0.avg * 100) / 100, 70);
    assert.equal(h0.sum, 130);
    assert.equal(h0.unit, "count/min");
    // Zweiter Lauf derselben Zeilen: Idempotenz, keine zweite Serienzeile.
    await speichereSamples(userId, b.batch.samples, { tzOffsetMin: TZ, skipReasonFuer: () => null });
    assert.equal(await zaehle(healthkitSeries, userId), 60);
  } finally {
    await weg(userId);
  }
});

test("Loeschung: die Stunde wird neu gerechnet, ein geloeschtes Workout verschwindet aus activities", async () => {
  const userId = await konto();
  try {
    const puls = [60, 80, 100].map((v, i) => s(Q + "HeartRate", `2026-09-04T06:1${i}:00Z`, `2026-09-04T06:1${i}:00Z`, { value: v, unit: "count/min" }));
    const wo = s("HKWorkoutTypeIdentifier", "2026-09-04T06:30:00Z", "2026-09-04T07:00:00Z", { workout: { activityType: 13, durationSec: 1800, distanceM: 15000 } });
    const b = batch([...puls, wo]);
    await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(await zaehle(activities, userId), 1);

    const d = batch([], { deleted: [puls[2].uuid, wo.uuid] });
    const a = await verarbeiteSyncBatch(userId, d.batch, d.abgelehnt);
    assert.equal(a.deleted, 2);
    assert.equal(await zaehle(healthkitSamples, userId), 2);
    const [hr] = await db.select().from(healthkitSeries).where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, Q + "HeartRate")));
    assert.equal(hr.count, 2);
    assert.equal(hr.max, 80, "der geloeschte 100er darf nicht mehr im Maximum stehen");
    assert.equal(await zaehle(activities, userId), 0, "Workout geloescht");

    // Alle Pulswerte weg -> Stundenwert weg, nicht eine Nullzeile.
    const d2 = batch([], { deleted: [puls[0].uuid, puls[1].uuid] });
    await verarbeiteSyncBatch(userId, d2.batch, d2.abgelehnt);
    assert.equal((await db.select().from(healthkitSeries).where(eq(healthkitSeries.userId, userId))).length, 0);
  } finally {
    await weg(userId);
  }
});

test("Quellenfilter (D3): Garmin-Samples werden gespeichert, markiert und weder abgebildet noch verdichtet", async () => {
  const userId = await konto();
  try {
    await upsertConnection(userId, "garmin", { externalId: "garmin-test" });
    const b = batch([
      s(Q + "HeartRate", "2026-09-04T06:00:00Z", "2026-09-04T06:00:00Z", { value: 200, unit: "count/min", sourceBundle: "com.garmin.connect.mobile", sourceName: "Connect" }),
      s(Q + "HeartRate", "2026-09-04T06:01:00Z", "2026-09-04T06:01:00Z", { value: 60, unit: "count/min" }),
      s(Q + "RestingHeartRate", "2026-09-04T05:00:00Z", "2026-09-04T05:00:00Z", { value: 99, unit: "count/min", sourceBundle: "com.garmin.connect.mobile" }),
      s(Q + "RestingHeartRate", "2026-09-04T05:00:00Z", "2026-09-04T05:00:00Z", { value: 45, unit: "count/min", sourceBundle: "com.ouraring.oura", sourceName: "Oura" }),
    ]);
    const a = await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(a.neu, 4);
    assert.equal(a.uebersprungen, 2);
    const zeilen = await db.select().from(healthkitSamples).where(eq(healthkitSamples.userId, userId));
    assert.equal(zeilen.filter((z) => z.skipReason === "garmin-direkt").length, 2);
    const [hr] = await db.select().from(healthkitSeries).where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, Q + "HeartRate")));
    assert.equal(hr.count, 1);
    assert.equal(hr.max, 60, "Garmins 200 darf nicht in der Stunde stehen");
    const [hm] = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    assert.equal(hm.restingHr, 45, "Ruhepuls kommt von Oura (nicht verbunden), nicht von Garmin (verbunden)");
    assert.equal(hm.origin, "Oura");
  } finally {
    await weg(userId);
  }
});

test("Einwilligung: Zyklus-Samples ohne sie werden abgelehnt und NICHT gespeichert; der Widerruf loescht die Rohzeilen", async () => {
  const userId = await konto();
  try {
    const fluss = () => s(C + "MenstrualFlow", "2026-09-04T00:00:00Z", "2026-09-04T00:00:00Z", { categoryValue: 3, sourceBundle: "com.helloclue.clue", sourceName: "Clue" });
    const b1 = batch([fluss(), s(Q + "BasalBodyTemperature", "2026-09-04T05:00:00Z", "2026-09-04T05:00:00Z", { value: 36.4, unit: "degC" })]);
    const a1 = await verarbeiteSyncBatch(userId, b1.batch, b1.abgelehnt);
    assert.equal(a1.rejected.length, 2);
    assert.match(a1.rejected[0].grund, /Einwilligung/);
    assert.equal(await zaehle(healthkitSamples, userId), 0, "ohne Einwilligung darf NICHTS davon im Tresor liegen");

    await setzeZyklusEinwilligung(userId, true);
    const b2 = batch([fluss()]);
    const a2 = await verarbeiteSyncBatch(userId, b2.batch, b2.abgelehnt);
    assert.equal(a2.rejected.length, 0);
    assert.equal(a2.consent.cycle, true);
    assert.ok(a2.typesWanted.includes(C + "MenstrualFlow"));
    assert.equal(await zaehle(healthkitSamples, userId), 1);
    const [hm] = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    assert.equal(hm.menstrualFlow, "mittel");

    await setzeZyklusEinwilligung(userId, false);
    assert.equal(await zaehle(healthkitSamples, userId), 0, "Widerruf: Rohzeilen im Tresor weg");
    const [hm2] = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    assert.equal(hm2.menstrualFlow, null);
  } finally {
    await weg(userId);
  }
});

test("Verfall: alte Hochfrequenz-Rohwerte gehen, ihre Stunde bleibt; Category und junge Zeilen bleiben", async () => {
  const userId = await konto();
  try {
    const jetzt = new Date();
    // Auf den Stundenbeginn normalisiert, sonst haengt der Test an der Uhrzeit:
    // 40 Tage sind exakt 40x24h, "alt" behaelt also die Minute von jetzt — und
    // in der 59. Minute faellt die zweite Zeile (alt + 60s) in die FOLGESTUNDE.
    // Dann hat die gepruefte Stunde nur einen Eintrag statt zwei. Einmal pro
    // Stunde war die Suite damit rot, ohne dass etwas kaputt war (gemessen am
    // 09.09.2026, 17:59).
    const alt = new Date(Math.floor((jetzt.getTime() - 40 * 86_400_000) / 3_600_000) * 3_600_000);
    const jung = new Date(jetzt.getTime() - 2 * 86_400_000);
    const iso = (d) => d.toISOString();
    const b = batch([
      s(Q + "HeartRate", iso(alt), iso(alt), { value: 55, unit: "count/min" }),
      s(Q + "HeartRate", iso(new Date(alt.getTime() + 60_000)), iso(new Date(alt.getTime() + 60_000)), { value: 65, unit: "count/min" }),
      s(Q + "HeartRate", iso(jung), iso(jung), { value: 70, unit: "count/min" }),
      s(C + "SleepAnalysis", iso(new Date(alt.getTime() - 3600_000)), iso(alt), { categoryValue: 4 }),
      s(Q + "RestingHeartRate", iso(alt), iso(alt), { value: 48, unit: "count/min" }),
    ]);
    await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(await zaehle(healthkitSamples, userId), 5);
    // Die alte Stunde absichtlich aus der Verdichtung nehmen — der Verfall muss
    // sie VOR dem Loeschen nachholen (der Abbruch-Fall zwischen Einfuegen und
    // Verdichten).
    await db.delete(healthkitSeries).where(eq(healthkitSeries.userId, userId));

    const e = await verfalleRohwerte({ jetzt });
    assert.equal(e.geloescht[Q + "HeartRate"] >= 2, true);
    const rest = await db.select().from(healthkitSamples).where(eq(healthkitSamples.userId, userId));
    assert.deepEqual(
      rest.map((r) => r.type).sort(),
      [C + "SleepAnalysis", Q + "HeartRate", Q + "RestingHeartRate"].sort(),
      "Category, Tageswert und die junge Pulszeile bleiben",
    );
    const reihen = await db.select().from(healthkitSeries).where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, Q + "HeartRate")));
    const alteStunde = reihen.find((r) => r.hourStart.getTime() <= alt.getTime());
    assert.ok(alteStunde, "die verfallene Stunde muss als Stundenwert weiterleben");
    assert.equal(alteStunde.count, 2);
    assert.equal(alteStunde.min, 55);
    assert.equal(alteStunde.max, 65);
  } finally {
    await weg(userId);
  }
});

// Der Test darueber arbeitet mit 40 Tage alten Zeilen — die verfallen bei JEDER
// Frist unter 40 und halten die Zahl damit nicht fest. Dieser hier prueft die
// Zusage, um die es seit dem 17.09.2026 geht: Hochfrequenz-Rohwerte liegen
// hoechstens gut eine Woche im Tresor, nicht einen Monat. Mit der alten Frist
// von 30 Tagen ist er rot.
test("Rohfrist: eine 10 Tage alte Pulszeile ist weg, ihre Stunde bleibt — 5 Tage alt bleibt roh", async () => {
  const userId = await konto();
  try {
    assert.ok(
      ROH_FRIST_HOCHFREQUENZ_TAGE <= 10,
      `Rohfrist ist ${ROH_FRIST_HOCHFREQUENZ_TAGE} Tage — Hochfrequenz-Rohwerte sollen nicht wochenlang liegen`,
    );
    const jetzt = new Date();
    const stunde = (tage) => new Date(Math.floor((jetzt.getTime() - tage * 86_400_000) / 3_600_000) * 3_600_000);
    const zehn = stunde(10);
    const fuenf = stunde(5);
    const iso = (d) => d.toISOString();
    const b = batch([
      s(Q + "HeartRate", iso(zehn), iso(zehn), { value: 52, unit: "count/min" }),
      s(Q + "HeartRate", iso(fuenf), iso(fuenf), { value: 61, unit: "count/min" }),
    ]);
    await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
    assert.equal(await zaehle(healthkitSamples, userId), 2);

    await verfalleRohwerte({ jetzt });

    const rest = await db.select().from(healthkitSamples).where(eq(healthkitSamples.userId, userId));
    assert.equal(rest.length, 1, "nur die 5 Tage alte Zeile darf roh bleiben");
    assert.equal(Math.round(Number(rest[0].value)), 61);

    // Und der Wert der geloeschten Zeile lebt als Stundenwert weiter — sonst
    // waere die kuerzere Frist ein Datenverlust statt einer Aufraeumung.
    const reihen = await db
      .select()
      .from(healthkitSeries)
      .where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, Q + "HeartRate")));
    const zehnStunde = reihen.find((r) => r.hourStart.getTime() === zehn.getTime());
    assert.ok(zehnStunde, "die Stunde der verfallenen Zeile muss als Stundenwert existieren");
    assert.equal(zehnStunde.avg, 52);
  } finally {
    await weg(userId);
  }
});

test("Route: Bearer-Token oeffnet, falsches Token 401, GET 405, kaputtes JSON 400", async () => {
  const userId = await konto();
  try {
    const rumpf = { app: { version: "0.1.0" }, device: { tzOffsetMin: TZ }, trigger: "vordergrund", samples: [s(Q + "StepCount", "2026-09-04T06:00:00Z", "2026-09-04T06:05:00Z", { value: 100, unit: "count" })], deleted: [] };
    const req = (token, body) =>
      new Request("http://localhost/api/connections/apple-health/sync", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
    const ok = await POST(req(TOKEN, rumpf));
    assert.equal(ok.status, 200);
    const j = await ok.json();
    assert.equal(j.ok, true);
    assert.equal(j.accepted, 1);
    assert.ok(Array.isArray(j.typesWanted) && j.typesWanted.length > 100);
    assert.equal(j.typeLookbackDays?.[Q + "StepCount"], 90, "Hochfrequenz-Fenster kommt mit der Antwort");
    assert.equal(j.typeLookbackDays?.[Q + "RestingHeartRate"], undefined, "Tageswerte bleiben ohne Fenster");

    // Gepackt, wie die App es seit dem 07.09. schickt — erkannt an den Magic
    // Bytes; hier absichtlich OHNE Content-Encoding-Header.
    const gz = await POST(
      new Request("http://localhost/api/connections/apple-health/sync", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
        body: gzipSync(JSON.stringify(rumpf)),
      }),
    );
    assert.equal(gz.status, 200);
    assert.equal((await gz.json()).accepted, 1);

    assert.equal((await POST(req("falsch", rumpf))).status, 401);
    assert.equal((await POST(req(null, rumpf))).status, 401);
    // Token im Rumpf statt im Header — der Kurzbefehl-Weg kennt das auch.
    assert.equal((await POST(req(null, { ...rumpf, token: TOKEN }))).status, 200);
    assert.equal((await POST(req(TOKEN, "{kaputt"))).status, 400);
    assert.equal((await POST(req(TOKEN, { app: {}, device: {} }))).status, 400);
    assert.equal(GET().status, 405);
  } finally {
    await weg(userId);
  }
});

test("Kaskade: Konto loeschen laesst in keiner der drei Tabellen etwas zurueck", async () => {
  const userId = await konto();
  const b = batch([s(Q + "HeartRate", "2026-09-04T06:00:00Z", "2026-09-04T06:00:00Z", { value: 61, unit: "count/min" })]);
  await verarbeiteSyncBatch(userId, b.batch, b.abgelehnt);
  assert.equal(await zaehle(healthkitSamples, userId), 1);
  await weg(userId);
  for (const t of [healthkitSamples, healthkitSeries, healthkitSyncState, connections]) {
    assert.equal(await zaehle(t, userId), 0);
  }
});

test("Workout: Kalorien in der Spalte, Detailansicht mit Herkunft und Runden — und die Anstrengung aus einem SPAETEREN Stueck wird RPE", async () => {
  const userId = await konto();
  try {
    // Ein Lauf mit Verlauf (5 km bei 5:00/km, Puls steigend) und den vier
    // Feldern, die bis zum 08.09. verworfen wurden.
    const n = 300;
    const verlauf = {
      schrittSek: 5,
      startAt: "2026-09-05T06:00:00Z",
      reihen: { distance: Array.from({ length: n }, () => 1000 / 60), heartRate: Array.from({ length: n }, (_, i) => (i < 150 ? 140 : 150)) },
    };
    const wo = s("HKWorkoutTypeIdentifier", "2026-09-05T06:00:00Z", "2026-09-05T06:25:00Z", {
      workout: { activityType: 37, durationSec: 1500, distanceM: 5000, energyKcal: 410, avgHr: 145, maxHr: 168, elevationM: 62, verlauf },
    });
    const b1 = batch([wo]);
    await verarbeiteSyncBatch(userId, b1.batch, b1.abgelehnt);
    let [akt] = await db.select().from(activities).where(eq(activities.userId, userId));
    assert.equal(akt.calories, 410, "activities.calories aus energyKcal");
    assert.equal(akt.garminDetail.quelle, "Apple Health");
    assert.equal(akt.garminDetail.maxHr, 168);
    assert.equal(akt.garminDetail.hoehenmeter, 62);
    assert.equal(akt.garminDetail.kalorien, 410);
    assert.equal(akt.garminDetail.runden.length, 5, "Kilometer-Runden aus dem Verlauf");
    assert.ok(akt.garminDetail.runden[0].puls < akt.garminDetail.runden[4].puls);
    assert.ok(akt.garminDetailAt instanceof Date, "erledigt — kein Abrufpfad holt hier nach");
    assert.equal(akt.rpe, null);

    // Naechster Lauf der App, eigenes Stueck: die in Fitness eingegebene
    // Anstrengung und Apples Schaetzung, mit dem Workout-Intervall als Zeit.
    const b2 = batch([
      s(Q + "WorkoutEffortScore", "2026-09-05T06:00:00Z", "2026-09-05T06:25:00Z", { value: 7, unit: "count", sourceBundle: "com.apple.Fitness", sourceName: "Fitness" }),
      s(Q + "EstimatedWorkoutEffortScore", "2026-09-05T06:00:00Z", "2026-09-05T06:25:00Z", { value: 6.2, unit: "count" }),
      s(Q + "RunningGroundContactTime", "2026-09-05T06:10:00Z", "2026-09-05T06:10:05Z", { value: 248, unit: "ms" }),
    ]);
    await verarbeiteSyncBatch(userId, b2.batch, b2.abgelehnt);
    [akt] = await db.select().from(activities).where(eq(activities.userId, userId));
    assert.equal(akt.rpe, 7, "die eingegebene Anstrengung ist das RPE");
    assert.equal(akt.garminDetail.anstrengungGeschaetzt, 6.2);
    assert.equal(akt.garminDetail.bodenkontaktMs, 248);
    assert.equal(akt.garminDetail.runden.length, 5, "das bestehende Detail bleibt beim Verknuepfen erhalten");
    assert.equal(akt.calories, 410);

    // Eine Chat-Antwort schlaegt die Uhr: rpe 8 gesetzt, ein erneuter Upload
    // desselben Effort-Samples ueberschreibt sie nicht.
    await db.update(activities).set({ rpe: 8 }).where(eq(activities.id, akt.id));
    await verarbeiteSyncBatch(userId, b2.batch, b2.abgelehnt);
    [akt] = await db.select().from(activities).where(eq(activities.userId, userId));
    assert.equal(akt.rpe, 8);
  } finally {
    await weg(userId);
  }
});
