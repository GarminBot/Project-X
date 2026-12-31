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

test("nach «Von vorne beginnen» (Einrichtung laeuft wieder): kein Tausch, die Liste der Einrichtung gilt", async (t) => {
  // Review 30.11.2026: setup_completed_at bleibt beim Neustart stehen (Anker der Probezeit), die
  // Einrichtung laeuft aber ab dem Sport-Schritt, und ihre Liste «Dazu noch» fuehrt ihren eigenen Stand.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const id = await konto({ sport: "mx", secondarySports: ["radsport"], setupCompletedAt: new Date("2026-09-01T09:00:00Z"), setupSchritt: "koerper" });
  try {
    const r = await updateAthleteProfile(id, { sport: "radsport" });
    assert.equal(r.getauscht, false);
    const p = await getAthleteProfile(id);
    assert.equal(p.sport, "radsport");
    assert.deepEqual(p.secondarySports, [], "MX rueckt nicht ungefragt nach");
  } finally {
    await weg(id);
  }
});

test("ein Skelett aus nur der Blockphase: der Tausch leert es, der Tausch zurueck bringt sie wieder", async (t) => {
  // Review 30.11.2026: ein reiner Tausch ist kein Wechsel (die Menge bleibt), trotzdem darf der
  // Stand nicht verloren gehen — er faehrt in einem Ereignis ohne Kern mit, das niemand als Wechsel liest.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const { sportwechselLaeuft } = await import("../lib/sportwechsel.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const nurBlock = { eintraege: [], wochenregeln: [{ typ: "block", ab: "2026-11-30", bis: "2027-01-24", grund: "Vorbereitung" }], gesetztAm: "2026-11-26T08:00:00.000Z", quelle: "chat" };
  const id = await konto({ sport: "radsport", secondarySports: ["laufsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: nurBlock });
  try {
    const r = await updateAthleteProfile(id, { sport: "laufsport" });
    assert.equal(r.getauscht, true);
    let p = await getAthleteProfile(id);
    assert.equal(p.trainingSkeleton, null, "die Blockphase gilt nur mit Rad als Hauptsportart");
    assert.deepEqual(p.letzterSportwechsel.abgelegt, []);
    assert.deepEqual(p.letzterSportwechsel.neu, []);
    assert.deepEqual(normalisiereSkelett(p.letzterSportwechsel.skelettFolge.vorher), normalisiereSkelett(nurBlock));
    assert.equal(sportwechselLaeuft(p.letzterSportwechsel, todayIsoZurich()), false, "fuer Kontext, Auftrag und /profil kein Wechsel");

    await updateAthleteProfile(id, { sport: "radsport" });
    p = await getAthleteProfile(id);
    assert.deepEqual(normalisiereSkelett(p.trainingSkeleton), normalisiereSkelett(nurBlock), "die Blockphase ist zurueck");
    assert.equal(p.letzterSportwechsel, null, "nichts bleibt zurueck");
  } finally {
    await weg(id);
  }
});

test("wer das Skelett dazwischen selbst setzt, beantwortet den gemerkten Stand: nichts kehrt zurueck", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const nurBlock = { eintraege: [], wochenregeln: [{ typ: "block", ab: "2026-11-30", bis: "2027-01-24", grund: "Vorbereitung" }], gesetztAm: "2026-11-26T08:00:00.000Z", quelle: "chat" };
  const id = await konto({ sport: "radsport", secondarySports: ["laufsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: nurBlock });
  try {
    await updateAthleteProfile(id, { sport: "laufsport" });
    // Der Athlet loescht das (leere) Skelett auf /profil ausdruecklich — ein eigener Schreibweg.
    await updateAthleteProfile(id, { trainingSkeleton: null });
    let p = await getAthleteProfile(id);
    assert.equal(p.letzterSportwechsel?.skelettFolge, undefined, "der gemerkte Stand ist weg");
    await updateAthleteProfile(id, { sport: "radsport" });
    p = await getAthleteProfile(id);
    assert.equal(p.trainingSkeleton, null, "die Blockphase kommt nicht ungefragt zurueck");
  } finally {
    await weg(id);
  }
});

test("«Von vorne beginnen» nimmt den gemerkten Stand eines geleerten Skeletts mit", async (t) => {
  // Der Neustart leert das Skelett absichtlich (der alte MX-Dienstag, 26.10.2026) — der naechste
  // Sportwechsel darf es nicht aus dem Ereignis zurueckholen.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { getAthleteProfile, updateAthleteProfile, resetCoachKnowledge } = await import("../lib/repo.ts");
  const nurBlock = { eintraege: [], wochenregeln: [{ typ: "block", ab: "2026-11-30", bis: "2027-01-24", grund: "Vorbereitung" }], gesetztAm: "2026-11-26T08:00:00.000Z", quelle: "chat" };
  const id = await konto({ sport: "radsport", secondarySports: ["laufsport"], setupCompletedAt: new Date("2026-11-25T09:59:00Z"), trainingSkeleton: nurBlock });
  try {
    await updateAthleteProfile(id, { sport: "laufsport" });
    assert.ok((await getAthleteProfile(id)).letzterSportwechsel?.skelettFolge, "der Stand ist gemerkt");
    await resetCoachKnowledge(id);
    const p = await getAthleteProfile(id);
    assert.equal(p.letzterSportwechsel?.skelettFolge, undefined, "der Neustart nimmt ihn mit");
    assert.equal(p.trainingSkeleton, null);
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

test("Ganzzahl-Spalten: eine von Hand erfasste Einheit und geplante Minuten mit Nachkommastellen", async (t) => {
  // Review 30.11.2026: addManualActivity (log_training 'add') schrieb Dauer, Puls und RPE ungerundet,
  // die Planschreiber ebenso die Dauer — eine Zahl mit Komma liess Postgres die Zeile (oder den
  // ganzen Plan-Block) ablehnen.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { activities, plannedWorkouts } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { addManualActivity, replacePlannedWorkouts, setPlannedWorkout } = await import("../lib/repo.ts");
  const id = await konto({ sport: "laufsport" });
  try {
    await addManualActivity(id, { date: "2026-11-29", title: "Lauf am See", type: "Laufen", durationMin: 45.5, distanceKm: 10, avgHr: 140.6, rpe: 6.5, feeling: null });
    const [a] = await db.select().from(activities).where(eq(activities.userId, id));
    assert.deepEqual({ durationMin: a.durationMin, avgHr: a.avgHr, rpe: a.rpe }, { durationMin: 46, avgHr: 141, rpe: 7 });
    assert.equal(a.avgPaceMinPerKm, 4.6, "die Pace passt zur gespeicherten Dauer");

    await replacePlannedWorkouts(id, [{ date: "2026-12-07", day: "Mo", title: "Lauf locker", detail: "37.5 Min locker", durationMin: 37.5 }], "2026-12-07");
    await setPlannedWorkout(id, "2026-12-08", { day: "Di", title: "Lauf Schwelle", detail: "3x8 Min Schwelle", durationMin: 52.5 });
    await setPlannedWorkout(id, "2026-12-08", { day: "Di", title: "Lauf Schwelle", detail: "3x8 Min Schwelle", durationMin: 58.4 });
    const zeilen = await db.select({ date: plannedWorkouts.date, durationMin: plannedWorkouts.durationMin }).from(plannedWorkouts).where(eq(plannedWorkouts.userId, id));
    assert.deepEqual(zeilen.sort((x, y) => x.date.localeCompare(y.date)), [
      { date: "2026-12-07", durationMin: 38 },
      { date: "2026-12-08", durationMin: 58 },
    ]);
  } finally {
    await weg(id);
  }
});

test("log_training 'add' mit 45.5 Minuten: gespeichert 46, und die Rueckmeldung nennt dieselbe Zahl", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { activities } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
  const id = await konto({ sport: "laufsport" });
  try {
    const antwort = await executeTrainingLogTool(id, { action: "add", date: "2026-11-28", title: "Lauf mit Freunden", type: "Laufen", durationMin: 45.5, rpe: 5 });
    assert.match(antwort, /\(46 Min/, antwort);
    const [a] = await db.select({ durationMin: activities.durationMin }).from(activities).where(eq(activities.userId, id));
    assert.equal(a.durationMin, 46);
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
    assert.ok(l.versuchAm instanceof Date && Date.now() - l.versuchAm.getTime() < 10_000, "der Vermerk ist der Versuch");
    assert.deepEqual({ ...l, versuchAm: null }, { sperreSeit: null, anker: null, umgeplantAm: null, einstellungenAm: null, fehlerAm: null, versuchAm: null });
    assert.equal(await beanspruchePlanNeuplanung(id), true);
    l = await ladeAnstossLage(id);
    assert.ok(l.sperreSeit instanceof Date && Date.now() - l.sperreSeit.getTime() < 10_000);
    await gibPlanNeuplanungFrei(id);
    assert.equal((await ladeAnstossLage(id)).sperreSeit, null);
    assert.equal(await ladeAnstossLage(randomUUID()), null);
    // Der Zeitpunkt des letzten Fehlers (Review 30.11.2026): nur mit Fehler, und der Vermerk loescht ihn.
    const { updateAthleteProfile } = await import("../lib/repo.ts");
    const gescheitert = new Date("2026-11-30T17:40:00Z");
    await updateAthleteProfile(id, { planLastAttemptAt: gescheitert, planLastRegenerationError: "Modell nicht erreichbar" });
    assert.equal((await ladeAnstossLage(id)).fehlerAm?.toISOString(), gescheitert.toISOString());
    await vermerkePlanAnstoss(id);
    assert.equal((await ladeAnstossLage(id)).fehlerAm, null);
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
    assert.deepEqual(normalisiereSkelett(p.letzterSportwechsel.skelettFolge.vorher), normalisiereSkelett(nurZahl), "der Stand faehrt im Ereignis mit");
    assert.deepEqual(p.letzterSportwechsel.skelettFolge.basis, ["laufsport", "radsport"]);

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
