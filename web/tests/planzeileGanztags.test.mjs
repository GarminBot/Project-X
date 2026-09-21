// setPlannedWorkout und der Doppeltag (8.4): eine "ganztags"-Zeile legt sich
// nie neben eine am/pm-Zeile.
//
// DER BEFUND (21.09.2026, echtes Konto): 26.09. mit ZWEI Zeilen — "am"
// (vereinbart, auf der Uhr) und "ganztags" (vom rollenden Planer, dessen
// Antwortschema keinen Slot kennt). Das bricht die Invariante "ein Tag hat
// EINE Einheit oder ein am/pm-Paar", und jede Stelle, die pro Tag denkt
// (Uhr, Kalender, Soll-Ist), sieht ploetzlich drei Faelle statt zwei.
//
// Dazu: nach dem Trennen von Garmin stehen uhr-taugliche Zeilen wieder auf
// "bereit" — sonst sah der proaktive Lauf sie nach dem Neu-Verbinden nie an.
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
const { athleteProfiles, plannedWorkouts, users } = await import("../db/schema.ts");
const { getPlannedWorkoutsByDate, setPlannedWorkout, setzeUhrFelderZurueck } = await import("../lib/repo.ts");

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `ganztags-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Ganztags" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}
const werte = (title, extra = {}) => ({ day: "Sa", title, detail: `${title} — Test`, watchPlan: { sport: "running", steps: [] }, ...extra });

test("setPlannedWorkout haelt die 8.4-Invariante", async (t) => {
  const userId = await testkonto();
  t.after(async () => db.delete(users).where(eq(users.id, userId)));

  await t.test("der Fall vom 26.09.: eine am-Zeile existiert, ein Aufrufer ohne Slot schreibt — sie wird fortgeschrieben", async () => {
    const datum = "2031-03-08";
    await setPlannedWorkout(userId, datum, werte("Lockere Einheit (LIT) + Kraft abends", { slot: "am", vereinbart: true }));
    await setPlannedWorkout(userId, datum, werte("Krafttraining In-Season-Erhalt", { watchPlan: { sport: "strength", steps: [] } }));
    const rows = await getPlannedWorkoutsByDate(userId, datum);
    assert.equal(rows.length, 1, "keine zweite Zeile");
    assert.equal(rows[0].slot, "am", "der Slot der Zeile bleibt");
    assert.equal(rows[0].title, "Krafttraining In-Season-Erhalt");
    assert.equal(rows[0].watchPlan?.sport, "strength");
    assert.equal(rows[0].pinned, true, "eine Vereinbarung ueberlebt die Fortschreibung");
  });

  await t.test("bei einem am/pm-Paar trifft ein Ganztags-Aufruf die fruehere, die Abendeinheit bleibt", async () => {
    const datum = "2031-03-09";
    await setPlannedWorkout(userId, datum, werte("Easy Run", { slot: "am" }));
    await setPlannedWorkout(userId, datum, werte("Kraft", { slot: "pm", watchPlan: { sport: "strength", steps: [] } }));
    await setPlannedWorkout(userId, datum, werte("Schwelleneinheit"));
    const rows = await getPlannedWorkoutsByDate(userId, datum);
    assert.deepEqual(
      rows.map((r) => [r.slot, r.title]),
      [
        ["am", "Schwelleneinheit"],
        ["pm", "Kraft"],
      ],
    );
  });

  await t.test("ohne Zeile am Tag entsteht wie bisher eine Ganztags-Zeile", async () => {
    const datum = "2031-03-10";
    await setPlannedWorkout(userId, datum, werte("Longrun"));
    const rows = await getPlannedWorkoutsByDate(userId, datum);
    assert.deepEqual(rows.map((r) => [r.slot, r.title]), [["ganztags", "Longrun"]]);
  });

  await t.test("REGRESSION: eine pm-Zeile neben eine am-Zeile zu setzen bleibt moeglich (das Paar)", async () => {
    const datum = "2031-03-11";
    await setPlannedWorkout(userId, datum, werte("Easy Run", { slot: "am" }));
    await setPlannedWorkout(userId, datum, werte("Kraft", { slot: "pm" }));
    const rows = await getPlannedWorkoutsByDate(userId, datum);
    assert.deepEqual(rows.map((r) => r.slot), ["am", "pm"]);
  });

  await t.test("REGRESSION: derselbe Slot wird fortgeschrieben, nicht verdoppelt", async () => {
    const datum = "2031-03-12";
    await setPlannedWorkout(userId, datum, werte("Erste", { slot: "pm" }));
    await setPlannedWorkout(userId, datum, werte("Zweite", { slot: "pm" }));
    const rows = await getPlannedWorkoutsByDate(userId, datum);
    assert.deepEqual(rows.map((r) => [r.slot, r.title]), [["pm", "Zweite"]]);
  });
});

test("nach dem Trennen von Garmin sind uhr-taugliche Zeilen wieder 'bereit', nicht 'none'", async (t) => {
  const userId = await testkonto();
  t.after(async () => db.delete(users).where(eq(users.id, userId)));
  const [a] = await db
    .insert(plannedWorkouts)
    .values({ userId, date: "2031-04-01", day: "Di", title: "Lauf", detail: "", watchEligible: true, watchPlan: { sport: "running", steps: [] }, watchStatus: "pushed", garminWorkoutId: "1", garminScheduleId: "2" })
    .returning();
  const [b] = await db
    .insert(plannedWorkouts)
    .values({ userId, date: "2031-04-02", day: "Mi", title: "Fussball (fix)", detail: "", watchEligible: false, watchStatus: "none" })
    .returning();
  await setzeUhrFelderZurueck(userId);
  const na = (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, a.id)))[0];
  const nb = (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, b.id)))[0];
  assert.equal(na.watchStatus, "pending_approval");
  assert.equal(na.garminWorkoutId, null);
  assert.equal(na.garminScheduleId, null);
  assert.equal(na.watchEligible, true, "die Uhr-Tauglichkeit ist eine Aussage ueber die Einheit, nicht ueber Garmin");
  assert.equal(nb.watchStatus, "none", "ein fixer Termin bleibt keiner Uhr versprochen");
});
