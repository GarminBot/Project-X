// Fuer renntagUhr.test.mjs und renntagWerkzeug.test.mjs: ein Konto mit Rennen und ein nachgestelltes Garmin.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, races, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich } = await import("../lib/time.ts");

export const NAME = "Gippingen Stauseelauf 7.53 km";
export const TEXT = "12 Min locker einlaufen, 2–3 Steigerungen. Ohne Verpflegung unterwegs.";

const echtesFetch = globalThis.fetch;
/** Garmin, nachgestellt: merkt sich Trainings und Termine. */
export function garmin(t) {
  const g = { trainings: new Map(), termine: new Map(), naechste: 1000 };
  t.after(() => {
    globalThis.fetch = echtesFetch;
  });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    assert.equal(u.origin, "https://apis.garmin.com");
    const methode = init.method ?? "GET";
    const rumpf = init.body ? JSON.parse(init.body) : null;
    const id = u.pathname.split("/").pop();
    if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"] });
    if (methode === "POST" && u.pathname === "/workoutportal/workout/v2") {
      const neu = ++g.naechste;
      g.trainings.set(String(neu), rumpf);
      return Response.json({ ...rumpf, workoutId: neu });
    }
    if (methode === "POST" && u.pathname === "/training-api/schedule/") {
      const neu = ++g.naechste;
      g.termine.set(String(neu), { scheduleId: neu, workoutId: rumpf.workoutId, date: rumpf.date });
      return Response.json(neu);
    }
    if (u.pathname === "/training-api/schedule") return Response.json([...g.termine.values()].filter((x) => x.date >= u.searchParams.get("startDate") && x.date <= u.searchParams.get("endDate")));
    const wo = u.pathname.includes("/schedule/") ? g.termine : g.trainings;
    if (!wo.has(id)) return Response.json({ errorMessage: "not yours" }, { status: 404 });
    if (methode === "DELETE") return wo.delete(id), new Response(null, { status: 204 });
    return Response.json(wo.get(id));
  };
  return g;
}

export const heute = todayIsoZurich();
let nr = 0;
/** Ein Konto mit offizieller Garmin-Verbindung und dem Rennen von heute im Kalender. */
export async function konto(t, renntag, rennwerte = {}, profil = {}, meta = {}) {
  const [u] = await db.insert(users).values({ email: `renntag-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "R" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, level: "amateur", sport: "laufsport", planLastRegeneratedAt: new Date(), ...profil });
  await db.insert(connections).values({
    userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"), expiresAt: new Date(Date.now() + 86_400_000),
    externalId: `rt-${process.pid}-${nr}`, meta: { weg: "offiziell", garminRechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"], ...meta },
  });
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
