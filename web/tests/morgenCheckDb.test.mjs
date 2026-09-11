// R-59 end-to-end: vom Werkzeug-Aufruf bis zur Wirkung in der
// Ueberlastungs-Pruefung — gegen die echte lokale Datenbank, ueber den
// tatsaechlichen Schreibpfad.
//
// Die drei Stellen, an denen dieser Weg lautlos reissen kann:
//   1. healthMerge fuehrt das Feld nicht mit — der Check kommt IMMER von der
//      Quelle "Manuell", und die steht in jeder Prioritaetsreihenfolge
//      hinten. Genau so ist der Zykluswert schon einmal verschwunden.
//   2. Der Stress landet nicht in seiner eigenen Spalte, sondern als
//      zweite Wahrheit im jsonb.
//   3. Der Upsert ERSETZT statt zu mergen — dann loescht ein nachgereichtes
//      Item die drei uebrigen.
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");
const { getHealthMetrics } = await import("../lib/repo.ts");
const { detectOverload } = await import("../lib/overload.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const GESTERN = shiftIsoDate(HEUTE, -1);

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `morgen-${id}@test.invalid`, name: "Morgen-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const zeile = (id, datum, quelle) =>
  db
    .select()
    .from(healthMetrics)
    .where(
      and(eq(healthMetrics.userId, id), eq(healthMetrics.date, datum), eq(healthMetrics.source, quelle)),
    );

test("die vier Items landen dort, wo sie hingehoeren", async () => {
  const id = await testkonto();
  try {
    const antwort = await executeHealthLogTool(id, {
      action: "add",
      morgenCheck: { muedigkeit: 4, muskelkater: 2, stress: 4, motivation: 3 },
    });

    const [r] = await zeile(id, HEUTE, "Manuell");
    assert.ok(r, "keine Zeile geschrieben");
    // Die drei Items im jsonb …
    assert.deepEqual(r.morgenCheck, { muedigkeit: 4, muskelkater: 2, motivation: 3 });
    // … der Stress dagegen in seiner eigenen Spalte, auf 1-10 gestreckt.
    assert.equal(r.stressScore, 8, "Stress 4/5 muss als 8/10 in der Spalte stehen");
    assert.equal("stress" in (r.morgenCheck ?? {}), false, "kein zweiter Stress im jsonb");

    assert.match(antwort, /Muedigkeit 4\/5/);
    assert.match(antwort, /Stress 8\/10/);
  } finally {
    await weg(id);
  }
});

test("ein nachgereichtes Item loescht die uebrigen nicht", async () => {
  const id = await testkonto();
  try {
    await executeHealthLogTool(id, { action: "add", morgenCheck: { muedigkeit: 4, muskelkater: 2 } });
    await executeHealthLogTool(id, { action: "add", morgenCheck: { motivation: 5 } });

    const [r] = await zeile(id, HEUTE, "Manuell");
    assert.deepEqual(
      r.morgenCheck,
      { muedigkeit: 4, muskelkater: 2, motivation: 5 },
      "der zweite Aufruf hat die ersten beiden Items geloescht — der Upsert ersetzt statt zu mergen",
    );
  } finally {
    await weg(id);
  }
});

test("ein neuer Wert fuer dasselbe Item gewinnt", async () => {
  const id = await testkonto();
  try {
    await executeHealthLogTool(id, { action: "add", morgenCheck: { muedigkeit: 2 } });
    await executeHealthLogTool(id, { action: "add", morgenCheck: { muedigkeit: 5 } });
    const [r] = await zeile(id, HEUTE, "Manuell");
    assert.equal(r.morgenCheck.muedigkeit, 5);
  } finally {
    await weg(id);
  }
});

test("ein unplausibles Item wird abgelehnt — und die anderen NICHT gespeichert", async () => {
  const id = await testkonto();
  try {
    const antwort = await executeHealthLogTool(id, {
      action: "add",
      morgenCheck: { muedigkeit: 3, muskelkater: 9 },
    });
    assert.match(antwort, /Muskelkater/);
    assert.match(antwort, /1 bis 5/);

    const rows = await zeile(id, HEUTE, "Manuell");
    assert.equal(rows.length, 0, "ein halber Check darf nicht entstehen");
  } finally {
    await weg(id);
  }
});

test("der Check ueberlebt den Merge, auch wenn ein Geraet den Tag fuehrt", async () => {
  const id = await testkonto();
  try {
    // Die Uhr fuehrt den Tag (Garmin steht in der Vorgabe vor "Manuell").
    await db.insert(healthMetrics).values({
      userId: id, date: HEUTE, source: "Garmin", sleepHours: 7.5, restingHr: 48, hrv: 62,
    });
    await executeHealthLogTool(id, { action: "add", morgenCheck: { muedigkeit: 5, motivation: 1 } });

    const tage = await getHealthMetrics(id, 3);
    const heute = tage.find((t) => t.date === HEUTE);
    assert.ok(heute, "kein Tag geliefert");
    // Genau hier ist der Zykluswert schon einmal verschwunden.
    assert.equal(heute.morgenCheck?.muedigkeit, 5, "Morgen-Check vom Merge verschluckt");
    assert.equal(heute.morgenCheck?.motivation, 1);
    // Die Geraetewerte bleiben, wo sie sind.
    assert.equal(heute.sleepHours, 7.5);
    assert.equal(heute.restingHr, 48);
  } finally {
    await weg(id);
  }
});

test("zwei auffaellige Tage werden zum Erholungs-Kriterium — einer nicht", async () => {
  const ruhigeTage = Array.from({ length: 10 }, (_, i) => ({
    date: shiftIsoDate(HEUTE, -i),
    hrv: 60,
    restingHr: 48,
    sleepHours: 7.5,
  }));
  const basis = {
    days: ruhigeTage,
    acwr: null,
    tsbSeries: [],
    weeklyVolumeJumpPct: null,
  };

  const einTag = detectOverload({
    ...basis,
    morgenTage: [{ date: HEUTE, check: { muedigkeit: 5 } }],
  });
  assert.equal(einTag.level, "ok", "ein einzelner Tag darf noch nichts ausloesen");

  const zweiTage = detectOverload({
    ...basis,
    morgenTage: [
      { date: HEUTE, check: { muedigkeit: 5 } },
      { date: GESTERN, check: { muedigkeit: 4 } },
    ],
  });
  assert.equal(zweiTage.level, "beobachten", "zwei Tage in Folge sind ein Erholungs-Kriterium");
  const s = zweiTage.signals.find((x) => x.key === "subjektiv");
  assert.ok(s, "kein Signal 'subjektiv' in der Liste");
  assert.equal(s.active, true);
  assert.match(s.detail, /Muedigkeit/);
});

test("ohne Angaben sagt das Signal das auch — und loest nichts aus", () => {
  const v = detectOverload({
    days: Array.from({ length: 10 }, (_, i) => ({
      date: shiftIsoDate(HEUTE, -i),
      hrv: 60,
      restingHr: 48,
      sleepHours: 7.5,
    })),
    acwr: null,
    tsbSeries: [],
    weeklyVolumeJumpPct: null,
  });
  const s = v.signals.find((x) => x.key === "subjektiv");
  assert.ok(s);
  assert.equal(s.active, false);
  assert.match(s.detail, /nicht erfasst/);
  assert.equal(v.level, "ok");
});
