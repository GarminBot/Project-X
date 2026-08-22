// Zwei gleichzeitige Neuplanungen schrieben denselben Plan.
//
// In lib/plan.ts stand eine Sperre als Set im Prozessspeicher, mit der
// Begruendung: "die Neuplanung laeuft ueber eine eigene interne Route, also
// genau EINE Invocation pro Anstoss."
//
// An den Abrechnungsdaten ist das widerlegt. Am 19.08. um 12:11 stehen ZWEI
// Plan-Zeilen mit identischer Eingangsgroesse (91'597 Tokens) und identischen
// Kosten (0.2138 $) eine Sekunde auseinander; ueber 30 Tage sind es 11
// Mehrfachlaeufe fuer rund 1 $.
//
// Geld ist dabei der kleinere Teil. replacePlannedWorkouts ersetzt den GESAMTEN
// Zeitraum ab heute — zwei gleichzeitige Laeufe schreiben also denselben Plan,
// und welcher gewinnt, entscheidet die Reihenfolge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Lokale Datenbank, und zwar nachweislich — dieser Test legt Zeilen an.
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
const { athleteProfiles, users } = await import("../db/schema.ts");
const { beanspruchePlanNeuplanung, gibPlanNeuplanungFrei } = await import("../lib/repo.ts");

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `plansperre-${Date.now()}@example.invalid`, passwordHash: "x", name: "Plansperre" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}

test("Plan-Reservierung", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  const setzeReservierung = (at) =>
    db.update(athleteProfiles).set({ planRegenClaimedAt: at }).where(eq(athleteProfiles.userId, userId));

  await t.test("fuenf gleichzeitige Laeufe ergeben GENAU EINEN Gewinner", async () => {
    await gibPlanNeuplanungFrei(userId);
    // Der eigentliche Fall: mehrere Vercel-Invocations, jede mit eigenem
    // Prozessspeicher. Das Set in lib/plan.ts kann sie nicht sehen.
    const ergebnisse = await Promise.all(
      Array.from({ length: 5 }, () => beanspruchePlanNeuplanung(userId)),
    );
    assert.equal(
      ergebnisse.filter(Boolean).length,
      1,
      `${ergebnisse.filter(Boolean).length} Gewinner statt einem: ${JSON.stringify(ergebnisse)}`,
    );
  });

  await t.test("solange sie steht, kommt keiner mehr durch", async () => {
    assert.equal(await beanspruchePlanNeuplanung(userId), false);
  });

  await t.test("nach der Freigabe wieder", async () => {
    await gibPlanNeuplanungFrei(userId);
    assert.equal(await beanspruchePlanNeuplanung(userId), true);
  });

  await t.test("eine abgelaufene Reservierung wird uebernommen", async () => {
    // Ein harter Vercel-Abbruch umgeht jedes finally. Ohne Verfall bliebe der
    // Athlet dauerhaft gesperrt — schlimmer als ein doppelter Lauf.
    await setzeReservierung(new Date(Date.now() - 11 * 60 * 1000));
    assert.equal(await beanspruchePlanNeuplanung(userId), true);
  });

  await t.test("eine frische dagegen nicht", async () => {
    await setzeReservierung(new Date(Date.now() - 60 * 1000));
    assert.equal(await beanspruchePlanNeuplanung(userId), false);
  });

  await t.test("die Freigabe raeumt wirklich ab", async () => {
    await gibPlanNeuplanungFrei(userId);
    const [p] = await db
      .select({ at: athleteProfiles.planRegenClaimedAt })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId));
    assert.equal(p.at, null);
  });
});

test("der Ausfuehrungspfad benutzt die Reservierung", async (t) => {
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  const i = s.indexOf("export async function regeneratePlanFromFullContext");
  assert.ok(i > 0, "regeneratePlanFromFullContext ist weg");
  const block = s.slice(i, s.indexOf("\nasync function neuplanungAusfuehren", i));

  await t.test("reserviert wird vor dem teuren Aufruf", () => {
    const claim = block.indexOf("beanspruchePlanNeuplanung(");
    const lauf = block.indexOf("neuplanungAusfuehren(");
    assert.ok(claim > 0, "keine Reservierung");
    assert.ok(lauf > claim, "die Neuplanung startet vor der Reservierung");
  });

  await t.test("und im finally wieder freigegeben", () => {
    // Ohne das bliebe der Athlet nach jedem Lauf bis zum Ablauf der Frist
    // gesperrt — auch nach einem erfolgreichen.
    assert.match(block, /finally \{[\s\S]*gibPlanNeuplanungFrei\(userId\)/);
  });

  await t.test("die billige Vorpruefung bleibt", () => {
    // Sie faengt den haeufigsten Fall ohne Datenbankrunde ab.
    assert.match(block, /laufendeNeuplanungen\.has\(userId\)/);
  });
});
