// Abschnitt 19 im echten Pfad (lokale Datenbank): Spur → Start-Ziel-Abstand →
// Abstieg beim Rundlauf → Block "## Gelaende-Regeln" im Athletenkontext, dazu
// R-81 unter "## Trainingslast" und der Nachtrag fuer alte Spuren.
//
// Der reine Teil steht in gelaendeRegeln.test.mjs; hier geht es darum, dass
// die Zahlen dort ankommen, wo Coach und Planung sie lesen.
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
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq, and, sql } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const gpx = await import("../lib/gpx.ts");
const { baueRoute } = await import("../lib/route.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { beschreibeKontext } = await import("../lib/kontextBausteine.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const inTagen = (n) => shiftIsoDate(HEUTE, n);

/** Punkte alle 10 m nach Norden; Abschnitte als [km, Steigung in %]. */
function hoehenPunkte(abschnitte, start = 500) {
  const dLat = 10 / 111_195;
  const liste = [{ lat: 46, lon: 8, ele: start }];
  let ele = start;
  for (const [km, prozent] of abschnitte) {
    for (let s = 0; s < Math.round(km * 100); s++) {
      ele += prozent / 10;
      liste.push({ lat: 46 + liste.length * dLat, lon: 8, ele });
    }
  }
  return liste;
}
/** Eine Spur: `km` nach Norden, und beim Rundlauf wieder zurueck. */
function spur(km, rundlauf) {
  const dLat = 10 / 111_195;
  const hin = Array.from({ length: km * 100 + 1 }, (_, i) => ({ lat: 46 + i * dLat, lon: 8 }));
  return rundlauf ? [...hin, ...[...hin].reverse().slice(1)] : hin;
}

async function konto() {
  const [u] = await db.insert(users).values({ email: `gel-${randomUUID()}@example.invalid`, name: "Gelaende" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

async function mitSpur(uid, externalId, route) {
  await db.update(activities).set({ route }).where(and(eq(activities.userId, uid), eq(activities.externalId, externalId)));
}

test("Spur → Rundlauf → Abstieg: der Kontext rechnet mit, was keine Quelle als Zahl liefert", async (t) => {
  const uid = await konto();
  t.after(() => db.delete(users).where(eq(users.id, uid)));
  const e = (n, id, extra = {}) => ({
    externalId: id,
    date: inTagen(-n),
    title: `Trail ${id}`,
    type: "Lauf",
    distanceKm: 12,
    durationMin: 80,
    avgHr: 145,
    avgPaceMinPerKm: 6.7,
    source: "Garmin",
    ...extra,
  });
  await repo.upsertActivities(uid, [
    e(45, "a", { elevationGainM: 200 }),
    e(30, "b", { elevationGainM: 350 }),
    e(16, "c", { elevationGainM: 420 }),
    e(9, "d", { elevationGainM: 480 }),
    e(3, "e", { elevationGainM: 600, distanceKm: 14 }),
  ]);
  // b, c und e sind Rundlaeufe, d ein Punkt-zu-Punkt; a hat keine Spur.
  await mitSpur(uid, "b", baueRoute(spur(3, true), "garmin"));
  await mitSpur(uid, "c", baueRoute(spur(3, true), "garmin"));
  await mitSpur(uid, "d", baueRoute(spur(6, false), "garmin"));
  await mitSpur(uid, "e", baueRoute(spur(4, true), "garmin"));

  const geladen = await repo.getActivities(uid, 50);
  const nachId = new Map(geladen.map((a) => [a.externalId, a]));
  assert.ok(nachId.get("b").routeStartZielM <= 5, `Rundlauf: ${nachId.get("b").routeStartZielM} m`);
  assert.ok(nachId.get("d").routeStartZielM > 5000, "Punkt-zu-Punkt: Start und Ziel 6 km auseinander");
  assert.equal(nachId.get("a").hatSpur, false);
  assert.equal(nachId.get("e").hatSpur, true);

  // Rennen in 8 Wochen: 360 m Abfahrt am Stueck.
  const course = gpx.baueStreckenprofil(hoehenPunkte([[1, 0], [3, 12], [1, 0], [3, -12], [1, 0]]), { dateiname: "t.gpx", quelle: "trkpt" });
  const race = { id: "r", name: "Bergtrail", date: inTagen(56), priority: "A", kind: "wettkampf", sport: "laufsport", course, eckdaten: null };
  const text = buildAthleteContext({
    profile: await repo.getAthleteProfile(uid),
    memory: [],
    activities: geladen,
    healthDays: [],
    zyklusTage: [],
    races: [race],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
  const block = text.slice(text.indexOf("## Gelaende-Regeln"));
  assert.ok(text.includes("## Gelaende-Regeln (Abschnitt 19, gerechnet fuer Bergtrail in 56 Tagen)"), "Block fehlt");
  // In den 6 Wochen: b, c, e (Rundlauf) bekannt, d Punkt-zu-Punkt unbekannt; a liegt 45 Tage zurueck.
  assert.match(block, /Abstieg \(R-74\): bekannt bei 3 von 4 Fuss-Einheiten in 6 Wochen \(3 Rundlauf\), 75 % der Minuten/);
  assert.match(block, /Abstieg einer Einheit \(R-72c\): groesster bekannter der 30 Tage 600 m/);
  assert.match(block, /naechste Spitze hoechstens 700 m/);
  // Das Ziel (halbe Rennabfahrt, 180 m) ist erreicht — mit dem Vorbehalt "am Stueck".
  assert.match(block, /halbe Rennabfahrt = 180 m am Stueck, .* — die 6 Wochen zeigen 600 m in einer Einheit/);
  // R-81 unter der Trainingslast.
  assert.match(text, /## Trainingslast[\s\S]*Einheiten-Spitze \(R-81\): laengster Lauf der 30 Tage 14 km/);
  assert.ok(beschreibeKontext(text).abschnitte.some((x) => x.name.startsWith("Gelaende-Regeln")), "der Block ist ein eigener Abschnitt im Protokoll");
});

test("Radfahrer mit einem Lauf: kein Gelaende-Block — flacher Laeufer: nur die eine Zeile", async (t) => {
  // Beide Faelle aus der Produktionsmessung vom 24.09.2026.
  const uid = await konto();
  t.after(() => db.delete(users).where(eq(users.id, uid)));
  const e = (n, id, extra = {}) => ({
    externalId: id,
    date: inTagen(-n),
    title: `Einheit ${id}`,
    type: "Lauf",
    distanceKm: 10,
    durationMin: 60,
    avgHr: 140,
    avgPaceMinPerKm: 6,
    source: "Garmin",
    elevationGainM: 40,
    ...extra,
  });
  const rad = (n) => e(n, `rad${n}`, { type: "Radfahren", distanceKm: 50, durationMin: 120, elevationGainM: 800, avgPaceMinPerKm: null });
  await repo.upsertActivities(uid, [rad(45), rad(30), rad(15), rad(5), e(2, "lauf", { elevationGainM: 209 })]);
  const profil = await repo.getAthleteProfile(uid);
  const kontext = async (sport) =>
    buildAthleteContext({
      profile: { ...profil, sport },
      memory: [],
      activities: await repo.getActivities(uid, 50),
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: [],
      compact: true,
      mahlzeitenFenster: [],
    });
  const radText = await kontext("radsport");
  assert.ok(!radText.includes("## Gelaende-Regeln"), "Radfahrer bekommt Regeln fuer Einheiten zu Fuss");

  const flach = await konto();
  t.after(() => db.delete(users).where(eq(users.id, flach)));
  await repo.upsertActivities(flach, [e(20, "a"), e(12, "b", { elevationGainM: 80 }), e(3, "c")]);
  const flachText = buildAthleteContext({
    profile: await repo.getAthleteProfile(flach),
    memory: [],
    activities: await repo.getActivities(flach, 50),
    healthDays: [],
    zyklusTage: [],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
  const block = flachText.slice(flachText.indexOf("## Gelaende-Regeln")).split("\n## ")[0];
  assert.match(block, /^## Gelaende-Regeln \(Abschnitt 19\)\n- Flach unterwegs \(R-69a, R-72c\): in 30 Tagen hoechstens 80 Hm bergauf in einer Einheit\./);
  assert.doesNotMatch(block, /Abstieg \(R-74\)|Aufstieg einer Einheit/, "flacher Laeufer bekommt den ganzen Block");
});

test("Nachtrag: alte Spuren bekommen den Start-Ziel-Abstand, danach findet die Abfrage nichts mehr", async (t) => {
  const uid = await konto();
  t.after(() => db.delete(users).where(eq(users.id, uid)));
  await repo.upsertActivities(uid, [
    { externalId: "alt", date: inTagen(-5), title: "Alt", type: "Lauf", distanceKm: 6, durationMin: 40, avgHr: 140, avgPaceMinPerKm: 6.6, source: "Garmin", elevationGainM: 150 },
  ]);
  const route = baueRoute(spur(3, true), "garmin");
  delete route.startZielM; // eine Spur von vor dem 24.09.2026
  await mitSpur(uid, "alt", route);
  assert.equal((await repo.getActivities(uid, 5))[0].routeStartZielM, null);
  assert.equal(await repo.ergaenzeStartZiel(uid), 1);
  assert.ok((await repo.getActivities(uid, 5))[0].routeStartZielM <= 5);
  assert.equal(await repo.ergaenzeStartZiel(uid), 0, "zweiter Durchgang: nichts mehr zu tun");
  // Der Rest der Spur bleibt unberuehrt.
  const [roh] = await db.select({ r: activities.route }).from(activities).where(sql`${activities.userId} = ${uid}`);
  assert.equal(roh.r.polyline, route.polyline);
});
