// Phase 2 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: eine Auflösung statt acht.
//
// Vorher baute jeder Aufrufer seine eigene Sicht zusammen, und die
// Wettkampf-Zuordnung lag ZWEIMAL unabhaengig im Code: app/plan/page.tsx
// filterte `races` beim Rendern, lib/coach.ts baute dieselbe Zuordnung nochmal
// als Map. Zwei Rechenwege fuer dieselbe Frage sind zwei Antworten, sobald
// einer sich aendert — und niemand merkt es, weil nirgends ein Fehler
// auftritt.
//
// Geprueft wird die Zusage von Weg A: aufgeloest, nicht dupliziert. `races`
// bleibt die Quelle, es entsteht keine Kopie in planned_workouts.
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
const { athleteProfiles, users, plannedWorkouts, races } = await import("../db/schema.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { sonntagDerWoche } = await import("../lib/planFenster.ts");

const HEUTE = todayIsoZurich();

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `sicht-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, name: "Sicht" })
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

const profilVon = async (userId) =>
  (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

test("Der Wettkampf steht am richtigen Tag — und nur einmal", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  const matchtag = shiftIsoDate(HEUTE, 3);
  await db.insert(races).values({
    userId,
    name: "FC Taegerig - FC Wohlen",
    date: matchtag,
    priority: "C",
    kind: "wettkampf",
    sport: "laufsport",
  });

  await t.test("er erscheint am Plantag", async () => {
    const sicht = await ladePlanSicht(userId, profile);
    const tag = sicht.tage.filter((p) => p.date === matchtag);
    assert.ok(tag.length > 0, "der Tag muss im Plan sein");
    assert.equal(tag[0].wettkaempfe.length, 1);
    assert.equal(tag[0].wettkaempfe[0].name, "FC Taegerig - FC Wohlen");
    assert.equal(tag[0].wettkaempfe[0].priority, "C");
  });

  await t.test("mit raceId — der Coach muss wissen, womit er ihn aendert", async () => {
    // Ein Wettkampf gehoert manage_races, nicht edit_planned_workouts. Ohne
    // die id koennte der Coach ihn nennen, aber nicht anfassen.
    const sicht = await ladePlanSicht(userId, profile);
    const wk = sicht.tage.find((p) => p.date === matchtag).wettkaempfe[0];
    assert.match(wk.raceId, /^[0-9a-f-]{36}$/);
  });

  await t.test("an allen anderen Tagen steht keiner", async () => {
    const sicht = await ladePlanSicht(userId, profile);
    for (const p of sicht.tage.filter((p) => p.date !== matchtag)) {
      assert.equal(p.wettkaempfe.length, 0, `${p.date} sollte keinen Wettkampf tragen`);
    }
  });

  await t.test("Weg A: es entsteht KEINE Kopie in planned_workouts", async () => {
    // Zwei Zeilen fuer dieselbe Sache muessten synchron gehalten werden — daran
    // sind schon einmal vierzehn doppelte Fussballmatches entstanden.
    const zeilen = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    assert.equal(
      zeilen.filter((z) => z.title.includes("Taegerig")).length,
      0,
      "der Wettkampf darf nur in races stehen",
    );
  });

  await t.test("bei einem Doppeltag traegt ihn nur ein Slot", async () => {
    // Sonst stuende der Match zweimal untereinander. Vorher entschied das
    // jeder Renderer selbst — /plan ueber plan[i-1], der Kontext gar nicht.
    await db.delete(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    for (const slot of ["am", "pm"]) {
      await db.insert(plannedWorkouts).values({
        userId,
        date: matchtag,
        day: "X",
        title: slot === "am" ? "Frueh: Match" : "Abends: locker",
        detail: "",
        status: "geplant",
        slot,
        sessionTyp: slot === "am" ? "wettkampf" : "z1z2",
        durationMin: 90,
      });
    }
    const sicht = await ladePlanSicht(userId, profile);
    const beide = sicht.tage.filter((p) => p.date === matchtag);
    assert.equal(beide.length, 2, "Voraussetzung: zwei Slots an dem Tag");
    assert.equal(
      beide.filter((p) => p.wettkaempfe.length > 0).length,
      1,
      "genau einer der beiden traegt den Wettkampf",
    );
  });
});

test("Alle Kanaele bekommen dieselbe Sicht", async (t) => {
  // Die Abnahme von Phase 2: Dashboard, /plan, Chat, Telegram, Morgengruss und
  // Ernaehrung riefen frueher getActivePlan (7 Tage) bzw. getExtendedPlan
  // (14) — die Essensanalyse sah als einzige die halbe Strecke.
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  const mitEigenenRaces = await ladePlanSicht(userId, profile, []);
  const ohne = await ladePlanSicht(userId, profile);

  // Seit dem 12.11.2026 in Kalenderwochen (lib/planFenster.ts): genau ist heute bis
  // Sonntag, danach kommt die Vorschau. Ein neues Konto hat noch keine Wochenplanung,
  // also endet der genaue Teil an DIESEM Sonntag — an jedem Wochentag.
  const sonntag = sonntagDerWoche(HEUTE);
  const tageBisSonntag = Math.round((Date.parse(`${sonntag}T00:00:00Z`) - Date.parse(`${HEUTE}T00:00:00Z`)) / 86_400_000) + 1;

  await t.test("der Horizont ist ueberall gleich", () => {
    assert.equal(mitEigenenRaces.tage.length, ohne.tage.length);
    assert.equal(mitEigenenRaces.plan.length, tageBisSonntag, "genau: heute bis Sonntag");
    assert.equal(mitEigenenRaces.plan.at(-1)?.date, sonntag);
    assert.equal(mitEigenenRaces.roughPlan[0]?.date, shiftIsoDate(sonntag, 1), "die Vorschau beginnt am Montag");
    // Die Saat reicht bis zum Sonntag der Vorschau-Woche (saatEnde in lib/plan.ts).
    assert.equal(mitEigenenRaces.roughPlan.length, 7, "die Vorschau ist genau die naechste Kalenderwoche");
    assert.equal(mitEigenenRaces.roughPlan.at(-1).date, shiftIsoDate(sonntag, 7));
    assert.equal(mitEigenenRaces.tage.length, tageBisSonntag + 7, "diese und die naechste Kalenderwoche — nicht mehr 7 Tage fuer die Essensanalyse");
  });

  await t.test("dieselben Einheiten, dieselbe Reihenfolge", () => {
    assert.deepEqual(
      mitEigenenRaces.tage.map((p) => `${p.date}|${p.slot}|${p.title}`),
      ohne.tage.map((p) => `${p.date}|${p.slot}|${p.title}`),
    );
  });

  await t.test("jede Zeile traegt ihre Herkunft", () => {
    // Ohne sie kann der Coach nicht unterscheiden, ob ein Tag eine Abmachung
    // ist oder nur der Rhythmus — und die Neuplanung bliebe aus.
    for (const p of ohne.tage) {
      assert.ok(["coach", "standard"].includes(p.herkunft), `${p.date}: herkunft="${p.herkunft}"`);
    }
  });

  await t.test("und weiss, ob sie genau oder grob ist", () => {
    assert.equal(ohne.tage.filter((p) => !p.grob).length, tageBisSonntag);
    assert.equal(ohne.tage.filter((p) => p.grob).length, 7);
    assert.ok(ohne.tage.filter((p) => !p.grob).every((p) => p.date <= sonntag), "genau ist nur, was bis Sonntag liegt");
    assert.ok(ohne.tage.filter((p) => p.grob).every((p) => p.date > sonntag), "grob ist nur, was nach dem Sonntag liegt");
  });
});
