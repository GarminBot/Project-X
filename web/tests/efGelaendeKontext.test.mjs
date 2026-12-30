// R-80 im echten Athletenkontext (lokale Datenbank): was der Coach bei einem
// Trail-Athleten zur Oekonomie liest.
//
// Der reine Teil steht in efGelaende.test.mjs. Hier geht es um die
// Verdrahtung: buildAthleteContext muss die Reihe aus efReihe nehmen und, wenn
// das Gelaende sie leert, den Satz dazu schreiben — sonst las der Coach beim
// Trail-Athleten "Aerobe Oekonomie geht zurueck … Ermuedung, Hitze, Infekt".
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
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();

async function konto() {
  const [u] = await db.insert(users).values({ email: `r80-${randomUUID()}@example.invalid`, name: "R80" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

async function kontext(uid) {
  const profile = await repo.getAthleteProfile(uid);
  return buildAthleteContext({
    profile,
    memory: [],
    activities: await repo.getActivities(uid, 500),
    healthDays: [],
    zyklusTage: [],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

const lauf = (i, huegelig) => ({
  externalId: `r80-${i}`,
  date: shiftIsoDate(HEUTE, -(i * 4 + 1)),
  title: huegelig ? "Trail locker" : "Lockerer Lauf",
  type: "Lauf",
  distanceKm: 10,
  // Am Berg bei gleichem Puls langsamer — die neuesten (kleines i) sind die
  // huegeligen, wie beim Aufbau vor einem Bergrennen.
  durationMin: huegelig ? 72 : 60,
  avgHr: 150,
  avgPaceMinPerKm: huegelig ? 7.2 : 6.0,
  elevationGainM: huegelig ? 300 : 40,
  // Mit Brustgurt: ohne geprueften Puls gibt es keinen Trend (R-130, tests/pulsPruefung.test.mjs).
  garminDetail: { sensoren: ["Pulssensor"] },
  source: "Garmin",
});

test("Kontext: der Trail-Aufbau meldet keinen Oekonomie-Abfall, sondern warum es keinen Trend gibt", async (t) => {
  const uid = await konto();
  t.after(() => db.delete(users).where(eq(users.id, uid)));
  // Zwoelf lockere Laeufe: die aelteren acht flach, die neuesten vier huegelig —
  // ohne R-80 ergaebe das "geht zurueck".
  await repo.upsertActivities(uid, Array.from({ length: 12 }, (_, i) => lauf(i, i < 4)));
  const text = await kontext(uid);
  assert.doesNotMatch(text, /Aerobe Oekonomie beim Laufen geht zurueck/, "der Abfall kam nur vom Gelaende");
  // Acht flache bleiben, das ist ein Trend — und zwar ein stabiler, also ohne Satz.
  assert.doesNotMatch(text, /Oekonomie-Trend: keiner/);
});

test("Kontext: fast nur Berglaeufe — der Coach liest den Grund statt nichts", async (t) => {
  const uid = await konto();
  t.after(() => db.delete(users).where(eq(users.id, uid)));
  await repo.upsertActivities(uid, Array.from({ length: 10 }, (_, i) => lauf(i, i < 8)));
  const text = await kontext(uid);
  assert.match(text, /Oekonomie-Trend: keiner — zu wenig flache lockere Laeufe \(8 von 10 ab 10 Hm\/km\)/);
  assert.doesNotMatch(text, /Aerobe Oekonomie beim Laufen geht zurueck/);
});
