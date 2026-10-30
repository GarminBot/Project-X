// get_health_samples (lib/healthSamplesTool.ts) gegen die ECHTE lokale
// Datenbank: was der Coach aus dem Tresor lesen kann — und was nicht.
//
//   list          nennt nur Typen mit Daten, ohne Zyklus ohne Einwilligung
//   Hochfrequenz  aus den Stundenwerten, je Tag gewichtet (Mittel) bzw. summiert
//   Category      roh, mit Klartext fuer Schlafphasen und Dauer
//   Korrelation   Blutdruck mit beiden Bestandteilen
//   Zyklus        ohne Einwilligung abgelehnt, mit Einwilligung lesbar
//   Fremdkonto    nichts vom anderen Athleten
//   Typsuche      Kurzname, Mehrdeutigkeit, Unbekanntes
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthkitSamples, healthkitSeries, healthkitSyncState } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { setzeZyklusEinwilligung } = await import("../lib/repo.ts");
const { executeHealthSamplesTool, findeTyp } = await import("../lib/healthSamplesTool.ts");

const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `hks-${randomUUID()}@example.invalid`, name: "Tresor" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

const sample = (userId, type, family, start, end, over = {}) => ({
  userId,
  hkUuid: `S-${randomUUID()}`,
  family,
  type,
  startAt: new Date(start),
  endAt: new Date(end),
  tzOffsetMin: 120,
  sourceName: "Apple Watch",
  ...over,
});

test("get_health_samples: list, Tag/Stunde, Schlafphasen, Blutdruck, Zyklus, Fremdkonto", async () => {
  const userId = await konto();
  const fremd = await konto();
  try {
    // Stundenwerte: Puls am 02.09. (Zuerich) 08:00 und 09:00, Schritte 08:00
    await db.insert(healthkitSeries).values([
      { userId, type: Q + "HeartRate", hourStart: new Date("2026-09-02T06:00:00Z"), min: 52, max: 70, avg: 60, sum: null, count: 10, unit: "count/min" },
      { userId, type: Q + "HeartRate", hourStart: new Date("2026-09-02T07:00:00Z"), min: 58, max: 150, avg: 70, sum: null, count: 30, unit: "count/min" },
      { userId, type: Q + "StepCount", hourStart: new Date("2026-09-02T06:00:00Z"), min: 0, max: 500, avg: 250, sum: 1500, count: 6, unit: "count" },
      // Fremder Athlet am selben Tag — darf nicht auftauchen
      { userId: fremd, type: Q + "HeartRate", hourStart: new Date("2026-09-02T06:00:00Z"), min: 90, max: 99, avg: 95, sum: null, count: 5, unit: "count/min" },
    ]);
    await db.insert(healthkitSamples).values([
      sample(userId, C + "SleepAnalysis", "category", "2026-09-01T22:10:00Z", "2026-09-02T00:40:00Z", { categoryValue: 4 }),
      sample(userId, C + "SleepAnalysis", "category", "2026-09-02T00:40:00Z", "2026-09-02T02:00:00Z", { categoryValue: 5 }),
      sample(userId, "HKCorrelationTypeIdentifierBloodPressure", "correlation", "2026-09-02T06:30:00Z", "2026-09-02T06:30:00Z", {
        value: null,
        metadata: { objekte: [{ type: Q + "BloodPressureSystolic", value: 118, unit: "mmHg" }, { type: Q + "BloodPressureDiastolic", value: 76, unit: "mmHg" }] },
      }),
      sample(userId, Q + "AppleSleepingWristTemperature", "quantity", "2026-09-02T03:00:00Z", "2026-09-02T03:00:00Z", { value: 34.2, unit: "degC" }),
      sample(userId, C + "MenstrualFlow", "category", "2026-09-02T06:00:00Z", "2026-09-02T06:00:00Z", { categoryValue: 3 }),
    ]);
    await db.insert(healthkitSyncState).values([
      { userId, type: Q + "HeartRate", lastSeenAt: new Date("2026-09-02T07:59:00Z"), lastRunAt: new Date(), count: 40 },
      { userId, type: C + "SleepAnalysis", lastSeenAt: new Date("2026-09-02T02:00:00Z"), lastRunAt: new Date(), count: 2 },
      { userId, type: C + "MenstrualFlow", lastSeenAt: new Date("2026-09-02T06:00:00Z"), lastRunAt: new Date(), count: 1 },
      // Typ, der zwar angefordert wurde, aber nie kam — gehoert NICHT in die Liste
      { userId, type: Q + "UVExposure", lastSeenAt: null, lastRunAt: new Date(), count: 0 },
    ]);

    // list
    const liste = await executeHealthSamplesTool(userId, { action: "list" });
    assert.match(liste, /HeartRate — 40 Werte, zuletzt 02\.09\./);
    assert.match(liste, /SleepAnalysis — 2 Werte/);
    assert.equal(liste.includes("UVExposure"), false, "nie gesehen = nicht in der Liste");
    assert.equal(liste.includes("MenstrualFlow"), false, "Zyklus ohne Einwilligung bleibt weg");

    // Hochfrequenz je Tag: gewichtetes Mittel (60*10 + 70*30)/40 = 67.5, min 52, max 150
    const puls = await executeHealthSamplesTool(userId, { action: "query", type: "HeartRate", from: "2026-09-01", to: "2026-09-03" });
    assert.match(puls, /^HeartRate \(hochfrequenz, count\/min\), 01\.09\.–03\.09\./);
    assert.match(puls, /02\.09\.: Ø 67\.5 \(52–150\) · 40 Werte in 2 Stunden/);
    assert.equal(puls.includes("95"), false, "der fremde Athlet ist nicht dabei");

    // Summen-Typ
    const schritte = await executeHealthSamplesTool(userId, { action: "query", type: "StepCount", from: "2026-09-02", to: "2026-09-02" });
    assert.match(schritte, /02\.09\.: Summe 1500/);

    // je Stunde, in Ortszeit (06:00Z = 08:00 Zuerich)
    const stunden = await executeHealthSamplesTool(userId, { action: "query", type: "HeartRate", from: "2026-09-02", to: "2026-09-02", resolution: "stunde" });
    assert.match(stunden, /02\.09\. 08:00: Ø 60 \(52–70\) · 10 Werte/);
    assert.match(stunden, /02\.09\. 09:00: Ø 70/);

    // Category roh mit Klartext und Dauer
    const schlaf = await executeHealthSamplesTool(userId, { action: "query", type: "SleepAnalysis", from: "2026-09-01", to: "2026-09-02" });
    assert.match(schlaf, /Tiefschlaf \(2 h 30 min\)/);
    assert.match(schlaf, /REM \(1 h 20 min\)/);

    // Korrelation
    const bp = await executeHealthSamplesTool(userId, { action: "query", type: "BloodPressure", from: "2026-09-02", to: "2026-09-02" });
    assert.match(bp, /BloodPressureSystolic 118 mmHg, BloodPressureDiastolic 76 mmHg/);

    // Tageswert roh mit Einheit
    const temp = await executeHealthSamplesTool(userId, { action: "query", type: "WristTemperature", from: "2026-09-02", to: "2026-09-02" });
    assert.match(temp, /34\.2 degC \(Apple Watch\)/);

    // Zyklus: ohne Einwilligung abgelehnt, mit Einwilligung lesbar
    const zu = await executeHealthSamplesTool(userId, { action: "query", type: "MenstrualFlow", from: "2026-09-02", to: "2026-09-02" });
    assert.match(zu, /ohne ausdrückliche Einwilligung/);
    await setzeZyklusEinwilligung(userId, true);
    const auf = await executeHealthSamplesTool(userId, { action: "query", type: "MenstrualFlow", from: "2026-09-02", to: "2026-09-02" });
    assert.match(auf, /mittel/);
    const listeMit = await executeHealthSamplesTool(userId, { action: "list" });
    assert.match(listeMit, /MenstrualFlow/);

    // Leerer Zeitraum, falsche Reihenfolge, Unbekanntes, Mehrdeutiges
    const leer = await executeHealthSamplesTool(userId, { action: "query", type: "HeartRate", from: "2026-08-01", to: "2026-08-02" });
    assert.match(leer, /keine Werte in diesem Zeitraum/);
    assert.match(await executeHealthSamplesTool(userId, { action: "query", type: "HeartRate", from: "2026-09-05", to: "2026-09-01" }), /Zeitraum leer/);
    assert.match(await executeHealthSamplesTool(userId, { action: "query", type: "Quatsch" }), /kein bekannter HealthKit-Typ/);
    assert.match(await executeHealthSamplesTool(userId, { action: "query", type: "Distance" }), /mehrdeutig/);
    assert.match(await executeHealthSamplesTool(userId, { action: "query" }), /braucht einen Typ/);
    assert.match(await executeHealthSamplesTool(fremd, { action: "list" }), /noch nichts angekommen/);
  } finally {
    await weg(userId);
    await weg(fremd);
  }
});

test("findeTyp: voller Identifier, Kurzname, Teilstring, Mehrdeutigkeit", () => {
  assert.equal(findeTyp("HKQuantityTypeIdentifierStepCount").typ?.id, Q + "StepCount");
  assert.equal(findeTyp("stepcount").typ?.id, Q + "StepCount");
  assert.equal(findeTyp("wrist temperature").typ?.id, Q + "AppleSleepingWristTemperature");
  assert.equal(findeTyp("BloodPressure").typ?.id, "HKCorrelationTypeIdentifierBloodPressure");
  const mehr = findeTyp("Distance");
  assert.ok("kandidaten" in mehr && mehr.kandidaten.length > 3);
  const nix = findeTyp("Quatsch");
  assert.ok("kandidaten" in nix && nix.kandidaten.length === 0);
});

test("Prozent kommt als Anteil: Körperfett 0.089 ist 8.9 %, nicht 0.1 % (Erich, 19.10.2026)", async () => {
  // Die Hume-Waage schreibt ueber Apple Health 0.089; der Coach las "0.1 %"
  // und hielt die Waage fuer kaputt, waehrend health_metrics 8.9 % fuehrte.
  const userId = await konto();
  try {
    await db.insert(healthkitSamples).values([
      sample(userId, Q + "BodyFatPercentage", "quantity", "2026-10-18T05:00:00Z", "2026-10-18T05:00:00Z", { value: 0.089, unit: "%", sourceName: "Hume" }),
      sample(userId, Q + "OxygenSaturation", "quantity", "2026-10-18T03:00:00Z", "2026-10-18T03:00:00Z", { value: 0.97, unit: "%" }),
    ]);
    const fett = await executeHealthSamplesTool(userId, { action: "query", type: "BodyFatPercentage", from: "2026-10-18", to: "2026-10-18" });
    assert.match(fett, /: 8\.9 % \(Hume\)/, fett);
    assert.doesNotMatch(fett, /0\.1 %/);
    const spo2 = await executeHealthSamplesTool(userId, { action: "query", type: "OxygenSaturation", from: "2026-10-18", to: "2026-10-18" });
    assert.match(spo2, /: 97 %/, spo2);
  } finally {
    await weg(userId);
  }
});
