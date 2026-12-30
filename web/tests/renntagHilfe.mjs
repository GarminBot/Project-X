// Fuer renntagUhr.test.mjs und renntagWerkzeug.test.mjs: ein Konto mit Rennen, Garmin kommt aus garminServer.mjs.
import { garminVerbindung, testUmgebung } from "./garminServer.mjs";

export { garminServer as garmin } from "./garminServer.mjs";
testUmgebung();
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, races, users } = await import("../db/schema.ts");
const { todayIsoZurich } = await import("../lib/time.ts");

export const NAME = "Gippingen Stauseelauf 7.53 km";
export const TEXT = "12 Min locker einlaufen, 2–3 Steigerungen. Ohne Verpflegung unterwegs.";

export const heute = todayIsoZurich();
let nr = 0;
/** Ein Konto mit offizieller Garmin-Verbindung und dem Rennen von heute im Kalender. */
export async function konto(t, renntag, rennwerte = {}, profil = {}, meta = {}) {
  const [u] = await db.insert(users).values({ email: `renntag-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "R" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, level: "amateur", sport: "laufsport", planLastRegeneratedAt: new Date(), ...profil });
  await db.insert(connections).values(await garminVerbindung(u.id, { meta }));
  const [r] = await db.insert(races).values({ userId: u.id, name: NAME, date: heute, priority: "A", sport: "laufsport", wettkampfDaten: renntag ? { renntag } : null, ...rennwerte }).returning();
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  return { userId: u.id, rennen: r };
}
const ALT = { sport: "running", quelle: "code", steps: [{ kind: "single", stepType: "warmup", durationMinutes: 12, description: "Locker einlaufen" }, { kind: "single", stepType: "interval", durationMinutes: 35, description: "Locker" }] };
export async function zeile(userId, werte = {}) {
  const [r] = await db.insert(plannedWorkouts).values({ userId, day: "Do", date: heute, title: NAME, detail: TEXT, sessionTyp: "wettkampf", durationMin: 50, watchEligible: true, watchPlan: ALT, watchStatus: "pending_approval", ...werte }).returning();
  return r;
}
export const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
/** Wie die Trainings im Garmin-Kalender heissen. */
export const aufDerUhr = (g) => [...g.termine.values()].map((x) => g.trainings.get(String(x.workoutId))?.workoutName);
