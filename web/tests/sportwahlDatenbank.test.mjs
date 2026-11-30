// Die Klicks vom 30.11.2026 ueber den einzigen Schreibweg (lib/repo.ts updateAthleteProfile) —
// gegen die lokale Datenbank: Tausch der Hauptsportart, Netto-Ereignis, Skelett zurueck, und
// Ganzzahl-Spalten, die keine Lieferung mehr ablehnen (Zwift, 25.-28.11.2026).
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
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const MISCHUNG = {
  eintraege: [
    { tag: "Sa", rolle: "grundlage", sport: "radsport", hinweis: "Lange Ausfahrt" },
    { tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true },
  ],
  wochenregeln: [{ typ: "sport", sport: "radsport", min: 2, grund: "schoene Mischung" }],
  gesetztAm: "2026-11-26T08:00:00.000Z",
  quelle: "chat",
};

async function konto(werte) {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `sportwahl-${id}@test.invalid`, name: "Sportwahl" });
  await db.insert(athleteProfiles).values({ userId: id, level: "amateur", coachIntroCompleted: true, ...werte });
  return id;
}
async function weg(id) {
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  await db.delete(users).where(eq(users.id, id));
}

test("Hauptsportart wechseln nach der Einrichtung: die alte rueckt nach, kein Ereignis, das Skelett bleibt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const id = await konto({ sport: "radsport", secondarySports: ["laufsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: MISCHUNG });
  try {
    const r = await updateAthleteProfile(id, { sport: "laufsport" });
    assert.deepEqual(
      { getauscht: r.getauscht, hauptsportGeaendert: r.hauptsportGeaendert, sportartenGeaendert: r.sportartenGeaendert, sportwechsel: r.sportwechsel, nachEinrichtung: r.nachEinrichtung },
      { getauscht: true, hauptsportGeaendert: true, sportartenGeaendert: true, sportwechsel: null, nachEinrichtung: true },
    );
    const p = await getAthleteProfile(id);
    assert.equal(p.sport, "laufsport");
    assert.deepEqual(p.secondarySports, ["radsport"]);
    assert.equal(p.letzterSportwechsel, null, "die Menge blieb: kein Wechsel");
    assert.deepEqual(normalisiereSkelett(p.trainingSkeleton), normalisiereSkelett(MISCHUNG), "nichts aufgeraeumt");
    assert.ok(p.settingsChangedAt, "die Hauptsportart ist planungsrelevant");
  } finally {
    await weg(id);
  }
});

test("Radsport ab und 9 Sekunden spaeter wieder an: kein Ereignis, das Skelett steht wieder wie vorher", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const id = await konto({ sport: "laufsport", secondarySports: ["radsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: MISCHUNG });
  try {
    const ab = await updateAthleteProfile(id, { secondarySports: [] });
    assert.deepEqual(ab.sportwechsel?.abgelegt.map((s) => s.id), ["radsport"]);
    let p = await getAthleteProfile(id);
    assert.deepEqual(p.letzterSportwechsel.abgelegt.map((s) => s.id), ["radsport"]);
    assert.equal((p.trainingSkeleton.wochenregeln ?? []).length, 0, "die Rad-Wochenzahl ist weg, solange Radsport fehlt");

    await updateAthleteProfile(id, { secondarySports: ["radsport"] });
    p = await getAthleteProfile(id);
    assert.equal(p.letzterSportwechsel, null, "netto kein Wechsel — kein «Neu dazu: Radsport» fuer 28 Tage");
    assert.deepEqual(normalisiereSkelett(p.trainingSkeleton), normalisiereSkelett(MISCHUNG), "Wochenzahl und Sportart des Samstags zurueck");
  } finally {
    await weg(id);
  }
});

test("in der Einrichtung tauscht nichts und es entsteht kein Ereignis", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const id = await konto({ sport: "laufsport", secondarySports: ["radsport"], coachIntroCompleted: false });
  try {
    const r = await updateAthleteProfile(id, { sport: "radsport" });
    assert.equal(r.getauscht, false);
    assert.equal(r.nachEinrichtung, false);
    const p = await getAthleteProfile(id);
    assert.equal(p.sport, "radsport");
    assert.deepEqual(p.secondarySports, []);
    assert.equal(p.letzterSportwechsel, null);
  } finally {
    await weg(id);
  }
});

test("Ganzzahl-Spalten: Zwifts 133.263 Watt landen als 133, statt die ganze Lieferung abzulehnen", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { activities, healthMetrics } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { upsertActivities, upsertHealthMetrics } = await import("../lib/repo.ts");
  const id = await konto({ sport: "radsport" });
  try {
    const n = await upsertActivities(id, [
      {
        externalId: `zwift-${id}`,
        date: "2026-11-25",
        title: "Zwift - Watopia",
        type: "Rad",
        distanceKm: 31.27,
        durationMin: 61.4,
        avgHr: 142.6,
        avgPaceMinPerKm: null,
        avgWatts: 133.263,
        normalizedWatts: null,
        maxWatts: 401.5,
        deviceWatts: true,
        source: "zwift",
      },
    ]);
    assert.equal(n, 1);
    const [z] = await db.select().from(activities).where(eq(activities.userId, id));
    assert.deepEqual({ avgWatts: z.avgWatts, maxWatts: z.maxWatts, avgHr: z.avgHr, durationMin: z.durationMin }, { avgWatts: 133, maxWatts: 402, avgHr: 143, durationMin: 61 });

    await upsertHealthMetrics(id, "apple", [{ date: "2026-11-25", restingHr: 52.4, steps: 8123.6, activeKcal: 512.3 }]);
    const [h] = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, id));
    assert.deepEqual({ restingHr: h.restingHr, steps: h.steps, activeKcal: h.activeKcal }, { restingHr: 52, steps: 8124, activeKcal: 512 });
  } finally {
    await weg(id);
  }
});

test("der Nachlauf liest Sperre, Anker und Einstellungen — und der Vermerk verwirft nichts", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { ladeAnstossLage, vermerkePlanAnstoss, beanspruchePlanNeuplanung, gibPlanNeuplanungFrei } = await import("../lib/repo.ts");
  const id = await konto({ sport: "laufsport" });
  try {
    await vermerkePlanAnstoss(id);
    await vermerkePlanAnstoss(id);
    let l = await ladeAnstossLage(id);
    assert.deepEqual(l, { sperreSeit: null, anker: null, einstellungenAm: null });
    assert.equal(await beanspruchePlanNeuplanung(id), true);
    l = await ladeAnstossLage(id);
    assert.ok(l.sperreSeit instanceof Date && Date.now() - l.sperreSeit.getTime() < 10_000);
    await gibPlanNeuplanungFrei(id);
    assert.equal((await ladeAnstossLage(id)).sperreSeit, null);
    assert.equal(await ladeAnstossLage(randomUUID()), null);
  } finally {
    await weg(id);
  }
});

test("ein Skelett aus nur «Rad 2x pro Woche»: verschwindet mit Radsport und kommt mit ihm zurueck", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const nurZahl = { eintraege: [], wochenregeln: [{ typ: "sport", sport: "radsport", min: 2, grund: "Mischung" }], gesetztAm: "2026-11-26T08:00:00.000Z", quelle: "chat" };
  const id = await konto({ sport: "laufsport", secondarySports: ["radsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: nurZahl });
  try {
    await updateAthleteProfile(id, { secondarySports: [] });
    let p = await getAthleteProfile(id);
    assert.equal(p.trainingSkeleton, null, "ohne Radsport bleibt vom Skelett nichts");
    assert.deepEqual(normalisiereSkelett(p.letzterSportwechsel.skelettVorher), normalisiereSkelett(nurZahl), "der Stand faehrt im Ereignis mit");

    await updateAthleteProfile(id, { secondarySports: ["radsport"] });
    p = await getAthleteProfile(id);
    assert.deepEqual(normalisiereSkelett(p.trainingSkeleton), normalisiereSkelett(nurZahl), "die Abmachung ist zurueck");
    assert.equal(p.letzterSportwechsel, null);
  } finally {
    await weg(id);
  }
});

test("das Werkzeug des Coachs: Laufen zur Hauptsportart — Radsport bleibt und die Rueckmeldung sagt es", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const id = await konto({ sport: "radsport", secondarySports: ["laufsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z") });
  try {
    const antwort = await executeSettingsTool(id, { sport: "laufsport" });
    const p = await getAthleteProfile(id);
    assert.equal(p.sport, "laufsport");
    assert.deepEqual(p.secondarySports, ["radsport"]);
    assert.match(antwort, /Hybrid-Sportarten → radsport \(die bisherige Hauptsportart bleibt als Zweitsportart/);
  } finally {
    await weg(id);
  }
});
