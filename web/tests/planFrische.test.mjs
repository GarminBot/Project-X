// Phase 4 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: der Coach sieht seine eigene
// Aenderung im selben Zug.
//
// Der Athletenkontext wird EINMAL gebaut, bevor die Werkzeug-Schleife laeuft.
// Aendert der Coach danach den Plan, zeigt der "## Trainingsplan"-Block noch
// den alten Stand — und er traegt die Ueberschrift "der einzige gueltige".
// Ohne Gegengewicht antwortet das Modell aus dem veralteten Block und nennt
// Einheiten, die es gerade selbst verschoben hat.
//
// Den ganzen Kontext neu zu bauen waere der teure Weg: der gecachte Prefix
// (rund 8'500 Tokens) muesste neu geschrieben werden, zum doppelten Preis, bei
// JEDEM Zug mit Plan-Aenderung. Stattdessen kommt der frische Stand als
// eigener, klar markierter Abschnitt NACH dem alten — juenger und
// spezifischer, und ohne den Cache zu brechen.
//
// Geprueft wird: der frische Stand ist da, er ist vollstaendig, und er kommt
// aus DEMSELBEN Renderer wie der Kontext.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, plannedWorkouts } = await import("../db/schema.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { FRISCHER_STAND_KOPF, planZeileText } = await import("../lib/planRender.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `frisch-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "Frisch" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    memberSince: new Date("2026-08-03T00:00:00Z"),
  });
  return u.id;
}

test("Nach einer Aenderung steht der neue Stand im Zug", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

  const ziel = shiftIsoDate(HEUTE, 2);
  await db.insert(plannedWorkouts).values({
    userId,
    date: ziel,
    day: "X",
    title: "Longrun Zone 1-2",
    detail: "90 Min ruhig.",
    status: "geplant",
    sessionTyp: "z1z2",
    durationMin: 90,
  });

  // Der Kontext, wie er VOR der Aenderung gebaut wird — genau das, was in der
  // Werkzeug-Runde im Prompt steht.
  const vorher = await ladePlanSicht(userId, profile);
  const kontextVorher = buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: [],
    races: [],
    plan: vorher.plan,
    roughPlan: vorher.roughPlan,
    macroOutlook: vorher.macroOutlook,
    planIsCustom: vorher.isCustom,
    planSource: vorher.source,
    planRoughIsCustom: vorher.roughIsCustom,
    planCoverageUntil: vorher.customCoverageUntil,
    currentPhase: vorher.currentPhase,
    compact: true,
  });
  assert.ok(kontextVorher.includes("Longrun Zone 1-2"), "Voraussetzung: der alte Stand steht im Kontext");

  // Genau das, was der Coach im Gespraech tut.
  const ergebnis = await executePlanEditTool(userId, {
    operations: [
      { action: "set", date: ziel, title: "Radausfahrt locker", detail: "120 Min flach.", sessionTyp: "z1z2", durationMin: 120 },
    ],
  });

  await t.test("das Werkzeug meldet den neuen Stand mit eigener Ueberschrift", () => {
    assert.ok(ergebnis.includes(FRISCHER_STAND_KOPF), "die Ueberschrift fehlt");
    assert.ok(ergebnis.includes("Radausfahrt locker"), "der neue Titel fehlt");
  });

  await t.test("mit allen Fakten, die auch der Kontext nennt", () => {
    // Vorher stand hier eine eigene Fassung ohne Uhr-Status und Wettkampf, die
    // ihre Kennzahlen selbst baute.
    const teil = ergebnis.slice(ergebnis.indexOf(FRISCHER_STAND_KOPF));
    assert.ok(teil.includes("120 Min"), "Dauer fehlt");
    assert.ok(teil.includes("z1z2"), "Session-Typ fehlt");
    assert.ok(teil.includes(ziel), "Datum fehlt");
  });

  await t.test("und zwar aus DEMSELBEN Renderer wie der Kontext", async () => {
    // Der Beweis, dass es kein zweiter Rechenweg ist: die Zeile aus dem
    // Werkzeug-Ergebnis muss Zeichen fuer Zeichen der entsprechen, die
    // planZeileText aus der frischen Sicht baut.
    const nachher = await ladePlanSicht(userId, profile);
    const tag = nachher.tage.find((p) => p.date === ziel);
    const erwartet = planZeileText(tag, false);
    const teil = ergebnis.slice(ergebnis.indexOf(FRISCHER_STAND_KOPF));
    assert.ok(
      teil.includes(erwartet),
      `Zeile weicht ab.\n  erwartet: ${JSON.stringify(erwartet)}\n  im Ergebnis: ${JSON.stringify(teil)}`,
    );
  });

  await t.test("der alte Stand bleibt stehen — er wird ueberschrieben, nicht geloescht", () => {
    // Bewusst so: den Kontext neu zu bauen wuerde den gecachten Prefix
    // entwerten (rund 8'500 Tokens zum doppelten Preis, bei JEDEM Zug mit
    // Aenderung). Die Regel im System-Prompt ist deshalb eine ueber die
    // REIHENFOLGE — der spaetere Block gilt — und keine Bitte um Vertrauen.
    assert.ok(kontextVorher.includes("Longrun Zone 1-2"));
    assert.equal(kontextVorher.includes(FRISCHER_STAND_KOPF), false, "der Kontext selbst traegt sie nicht");
  });

  await t.test("die Datenbank hat wirklich den neuen Stand", async () => {
    const zeilen = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    const amZiel = zeilen.filter((z) => z.date === ziel);
    assert.equal(amZiel.length, 1, "keine zweite Zeile");
    assert.equal(amZiel[0].title, "Radausfahrt locker");
    assert.equal(amZiel[0].durationMin, 120);
  });
});

test("Die Prompt-Regel nennt dieselbe Ueberschrift wie das Werkzeug", async () => {
  // Zwei getippte Zeichenketten laufen auseinander. Der System-Prompt und das
  // Werkzeug-Ergebnis muessen aber WORTGLEICH dieselbe Ueberschrift nennen,
  // sonst sucht das Modell nach etwas, das nicht da steht.
  const { coachSystemBlocks } = await import("../lib/coach.ts");
  const prompt = coachSystemBlocks()
    .map((b) => b.text)
    .join("\n");
  assert.ok(prompt.includes(FRISCHER_STAND_KOPF), "die Regel im System-Prompt nennt eine andere Ueberschrift");
});
