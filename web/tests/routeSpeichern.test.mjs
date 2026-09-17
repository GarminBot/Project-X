// Die Streckenspur speichern — gegen die echte lokale Datenbank.
//
// Der Test existiert wegen eines Fehlers, der beim Bauen fast stehengeblieben
// waere: der Nachlauf rief zuerst setActivityGarminDetail(…, null, { route }),
// um "nur die Route" zu setzen. Diese Funktion schreibt garminDetail aber
// bedingungslos aus ihrem Parameter — der Aufruf haette also bei jeder
// nachgeholten Strecke Zonen, Runden, Wetter und Trainingseffekt geloescht.
// Lautlos, weil niemand den Rueckgabewert prueft.

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

for (const z of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  if (!z.includes("=") || z.trimStart().startsWith("#")) continue;
  const i = z.indexOf("=");
  const k = z.slice(0, i).trim();
  if (!process.env[k]) process.env[k] = z.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}

const { db } = await import("../db/index.ts");
const { activities, users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { setActivityRoute, getActivitiesOhneRoute } = await import("../lib/repo.ts");
const { baueRoute } = await import("../lib/route.ts");

const SPUR = baueRoute(
  [
    { lat: 47.0, lon: 8.0 },
    { lat: 47.01, lon: 8.01 },
    { lat: 47.02, lon: 8.005 },
  ],
  "garmin",
);

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `route-${randomUUID()}@example.invalid`, name: "Route" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

async function einheit(userId, extra = {}) {
  const externalId = `garmin-${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await db.insert(activities).values({
    userId,
    date: new Date().toISOString().slice(0, 10),
    title: "Testlauf",
    type: "Lauf",
    distanceKm: 10,
    durationMin: 50,
    source: "Garmin",
    externalId,
    ...extra,
  });
  return externalId;
}

const weg = async (userId) => db.delete(users).where(eq(users.id, userId));

test("setActivityRoute laesst das bestehende Garmin-Detail unangetastet", async () => {
  const userId = await konto();
  try {
    const detail = { kalorien: 640, maxHr: 178, zonenMinuten: [{ zone: 2, minuten: 30 }] };
    const externalId = await einheit(userId, { garminDetail: detail, garminDetailAt: new Date() });

    assert.equal(await setActivityRoute(userId, externalId, SPUR), true);

    const [zeile] = await db.select().from(activities).where(eq(activities.externalId, externalId));
    assert.deepEqual(zeile.garminDetail, detail, "das Detail darf durch das Setzen der Route nicht verschwinden");
    assert.equal(zeile.route.punkte, SPUR.punkte);
    assert.ok(zeile.garminDetailAt, "der Erledigt-Vermerk bleibt stehen");
  } finally {
    await weg(userId);
  }
});

test("Eine bereits gespeicherte Spur wird nicht ueberschrieben", async () => {
  const userId = await konto();
  try {
    const externalId = await einheit(userId);
    await setActivityRoute(userId, externalId, SPUR);

    const andere = baueRoute(
      [
        { lat: 40.0, lon: 2.0 },
        { lat: 40.5, lon: 2.5 },
      ],
      "garmin",
    );
    await setActivityRoute(userId, externalId, andere);

    const [zeile] = await db.select().from(activities).where(eq(activities.externalId, externalId));
    assert.equal(zeile.route.minLat, SPUR.minLat, "die erste Spur gewinnt");
  } finally {
    await weg(userId);
  }
});

test("Der Nachlauf waehlt nur bearbeitete Einheiten mit Distanz und ohne Spur", async () => {
  const userId = await konto();
  try {
    const jetzt = new Date();
    const mitDetailOhneRoute = await einheit(userId, { garminDetailAt: jetzt });
    const ohneDetail = await einheit(userId, { garminDetailAt: null });
    const kraft = await einheit(userId, { garminDetailAt: jetzt, distanceKm: 0 });
    const schonMitRoute = await einheit(userId, { garminDetailAt: jetzt, route: SPUR });

    const treffer = await getActivitiesOhneRoute(userId, 10, 120);
    const ids = treffer.map((t) => t.externalId);

    assert.ok(ids.includes(mitDetailOhneRoute), "die Einheit ohne Spur muss drin sein");
    assert.ok(!ids.includes(ohneDetail), "die noch unbearbeitete holt der normale Durchlauf");
    assert.ok(!ids.includes(kraft), "ohne Distanz gibt es keine Spur — der Abruf waere eine Anfrage ins Nichts");
    assert.ok(!ids.includes(schonMitRoute), "eine vorhandene Spur wird nicht erneut geholt");
  } finally {
    await weg(userId);
  }
});

test("Eine leere Spur zaehlt als geprueft — die Einheit steht nicht in jedem Durchlauf wieder an", async () => {
  const userId = await konto();
  try {
    const externalId = await einheit(userId, { garminDetailAt: new Date() });
    const leer = { version: 1, polyline: "", punkte: 0, minLat: 0, maxLat: 0, minLon: 0, maxLon: 0, laengeM: 0, quelle: "garmin" };
    await setActivityRoute(userId, externalId, leer);

    const treffer = await getActivitiesOhneRoute(userId, 10, 120);
    assert.ok(
      !treffer.map((t) => t.externalId).includes(externalId),
      "ohne diesen Vermerk verbraucht jede Indoor-Einheit in jedem Lauf erneut eine Anfrage",
    );
  } finally {
    await weg(userId);
  }
});
