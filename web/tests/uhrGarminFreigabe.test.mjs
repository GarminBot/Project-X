// Der Uhr-Lauf (lib/plan.ts syncPlanToWatch) fasst Garmin nur mit Verbindung
// UND Freigabe an — gegen die ECHTE lokale Datenbank.
//
// Die Route im Modus "watch" wird nicht nur fuer Garmin angestossen, sondern
// auch fuer den Kalender und fuer Intervals, Wahoo und COROS. Bis zum
// 29.10.2026 pushte sie trotzdem jedes Mal auf Garmin:
//  - ein Konto OHNE Garmin bekam seine Einheiten als „Garmin-Sitzung
//    abgelaufen — bitte neu verbinden“ markiert (belegt in Produktion, sechs
//    Einheiten seit dem 25.10., sichtbar auf /plan und im Coach-Kontext);
//  - ein Konto mit Garmin und AUSGESCHALTETEM Auto-Push haette Einheiten auf
//    die Uhr bekommen, sobald es Intervals verbindet.
//
// Woran man den Versuch erkennt, ohne ins Netz zu gehen: Garmin hat den Zugang
// beendet, der Push scheitert vor dem ersten Abruf und schreibt "push_failed" an
// die Einheit. Bleibt sie "pending_approval", wurde Garmin gar nicht angefasst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { garminVerbindung, testUmgebung } from "./garminServer.mjs";

testUmgebung();
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { syncPlanToWatch } = await import("../lib/plan.ts");
const { todayIsoIn } = await import("../lib/time.ts");

const PLAN = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 30 }] };

async function konto({ garmin, autoPush }) {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `garmin-freigabe-${id}@test.invalid`, name: "Freigabe-Test" });
  await db.insert(athleteProfiles).values({ userId: id, timezone: "Europe/Zurich" });
  if (garmin) {
    await db.insert(connections).values(await garminVerbindung(id, { meta: { autoPushWorkouts: autoPush, garminBeendetAm: "2026-12-20T08:00:00.000Z" } }));
  }
  const [w] = await db
    .insert(plannedWorkouts)
    .values({
      userId: id,
      day: "Mo",
      date: todayIsoIn("Europe/Zurich"),
      title: "Lockerer Lauf",
      detail: "30 Min locker",
      watchEligible: true,
      watchPlan: PLAN,
      watchStatus: "pending_approval",
    })
    .returning();
  return { id, workoutId: w.id };
}

const status = async (workoutId) =>
  (await db.select({ s: plannedWorkouts.watchStatus }).from(plannedWorkouts).where(eq(plannedWorkouts.id, workoutId)))[0].s;

test("Ohne Garmin-Verbindung fasst der Uhr-Lauf Garmin nicht an", async () => {
  const k = await konto({ garmin: false });
  await syncPlanToWatch(k.id);
  assert.equal(await status(k.workoutId), "pending_approval", "sonst steht „Garmin-Sitzung abgelaufen“ bei einem Konto ohne Garmin");
});

test("Auch eine ausdrueckliche Freigabe pusht nicht ohne Verbindung", async () => {
  const k = await konto({ garmin: false });
  await syncPlanToWatch(k.id, { garminFreigabe: true });
  assert.equal(await status(k.workoutId), "pending_approval");
});

test("Garmin verbunden, Auto-Push aus: kein Push — der Anstoss kam fuer Kalender oder Intervals", async () => {
  const k = await konto({ garmin: true, autoPush: false });
  await syncPlanToWatch(k.id);
  assert.equal(await status(k.workoutId), "pending_approval", "der Auto-Push-Schalter ist die Freigabe");
});

test("Garmin verbunden, Auto-Push an: der Push wird versucht", async () => {
  const k = await konto({ garmin: true, autoPush: true });
  await syncPlanToWatch(k.id);
  assert.equal(await status(k.workoutId), "push_failed", "versucht — und am beendeten Zugang gescheitert");
});

test("Garmin verbunden, Auto-Push aus, aber selbst angestossene Neuplanung: der Push wird versucht", async () => {
  const k = await konto({ garmin: true, autoPush: false });
  await syncPlanToWatch(k.id, { garminFreigabe: true });
  assert.equal(await status(k.workoutId), "push_failed");
});

test("Die Route reicht forcePush als Freigabe durch", () => {
  // Der einzige Weg, auf dem die ausdrueckliche Freigabe die Route erreicht.
  const route = readFileSync(new URL("../app/api/internal/plan-regenerate/route.ts", import.meta.url), "utf8");
  assert.match(route, /syncPlanToWatch\(body\.userId, \{ garminFreigabe: body\.forcePush === true \}\)/);
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /dispatchInternal\(userId, \{ mode: "watch", \.\.\.\(forcePush \? \{ forcePush: true \} : \{\}\) \}\)/);
});

test.after(async () => {
  const alle = await db.select({ id: users.id, email: users.email }).from(users);
  for (const u of alle) {
    if (u.email?.startsWith("garmin-freigabe-")) await db.delete(users).where(eq(users.id, u.id));
  }
  await db.$client.end?.();
});
