// Zwift und MyWhoosh gegen die echte Datenbank — die Zusagen, die zaehlen.
//
// Die Parser sind in tests/indoorPlattformen.test.mjs geprueft. Hier geht es um
// die drei Aussagen, die eine Anbindung erst nuetzlich machen und die man nur
// an echten Zeilen belegen kann:
//
//   1. Die Einheit ist SICHTBAR — auch neben Garmin und Strava.
//   2. Sie wird NIE die geltende Quelle, sonst verschwaenden alle Laeufe.
//   3. Trennen loescht sie wirklich. Sonst ueberlebt sie ihre Verbindung, und
//      das ist ein Bruch eines Datenschutz-Versprechens, kein Schoenheitsfehler.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── NUR GEGEN DIE LOKALE DATENBANK ─────────────────────────────────────────
// In diesem Projekt hat ein Test schon einmal in die PRODUKTIONS-Datenbank
// geschrieben. Diese Pruefung legt Konten an und wieder ab.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");

async function konto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `indoor-${id}@test.local`, passwordHash: "x", name: "Indoor-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "rad", level: "amateur" });
  return id;
}
async function weg(id) {
  await db.delete(users).where(eq(users.id, id));
}

/** Eine Zwift-Fahrt und ihre Strava-Kopie — so, wie die Syncer sie schreiben. */
function fahrt(datum) {
  return [
    {
      externalId: `zwift-${randomUUID()}`,
      date: datum,
      title: "Zwift - Watopia Figure 8",
      type: "Rad",
      distanceKm: 30.78,
      durationMin: 60,
      avgHr: null,
      avgPaceMinPerKm: null,
      avgWatts: 121,
      normalizedWatts: null,
      maxWatts: 185,
      deviceWatts: true,
      source: "Zwift",
    },
    {
      externalId: `strava-${randomUUID()}`,
      date: datum,
      title: "Zwift - Watopia Figure 8",
      type: "Rad",
      distanceKm: 30.78,
      durationMin: 60,
      avgHr: 99,
      avgPaceMinPerKm: null,
      avgWatts: 121,
      normalizedWatts: 124,
      maxWatts: 185,
      deviceWatts: true,
      source: "Strava",
    },
  ];
}

test("eine Zwift-Fahrt ist neben Garmin und Strava sichtbar", async () => {
  const userId = await konto();
  try {
    await repo.upsertActivities(userId, [
      ...fahrt("2026-08-30"),
      {
        externalId: `garmin-${randomUUID()}`,
        date: "2026-08-29",
        title: "Longrun",
        type: "Lauf",
        distanceKm: 21.1,
        durationMin: 105,
        avgHr: 148,
        avgPaceMinPerKm: 4.98,
        source: "Garmin",
      },
    ]);

    const alle = await repo.getActivities(userId, 50);
    const quellen = new Set(alle.map((a) => a.source));
    assert.ok(quellen.has("Zwift"), "die Zwift-Zeile fehlt");
    assert.ok(quellen.has("Garmin"));
    assert.ok(quellen.has("Strava"));

    // Und mit ausdruecklich gewaehlter Geraetequelle ebenfalls: Zusatzquellen
    // werden IMMER mitgelesen (IMMER_MITLESEN). Ohne das waere die Anbindung
    // gebaut und unsichtbar.
    const nurGarmin = await repo.getActivities(userId, 50, "Garmin");
    const q2 = new Set(nurGarmin.map((a) => a.source));
    assert.ok(q2.has("Zwift"), "Zusatzquelle faellt bei gewaehlter Geraetequelle raus");
    assert.ok(q2.has("Garmin"));
    assert.ok(!q2.has("Strava"), "Strava ist eine gewoehnliche Quelle und bleibt gefiltert");
  } finally {
    await weg(userId);
  }
});

test("Zwift wird nie die geltende Quelle — sonst verschwaenden alle Laeufe", async () => {
  const userId = await konto();
  try {
    await repo.upsertActivities(userId, [
      ...fahrt("2026-08-30"),
      {
        externalId: `garmin-${randomUUID()}`,
        date: "2026-08-29",
        title: "Longrun",
        type: "Lauf",
        distanceKm: 21.1,
        durationMin: 105,
        avgHr: 148,
        avgPaceMinPerKm: 4.98,
        source: "Garmin",
      },
    ]);
    const primaer = await repo.getPrimaryActivitySource(userId);
    assert.equal(primaer, "Garmin", `Primaerquelle war ${primaer}`);
  } finally {
    await weg(userId);
  }
});

test("Zwift und Strava zaehlen zusammen als EINE Einheit, nicht als zwei", async () => {
  const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
  const userId = await konto();
  try {
    await repo.upsertActivities(userId, fahrt("2026-08-30"));
    const alle = await repo.getActivities(userId, 50);
    assert.equal(alle.length, 2, "zwei Rohzeilen erwartet");
    const gruppen = groupLikelyDuplicateActivities(alle);
    assert.equal(gruppen.length, 1, "sie muessen zu einer Gruppe verschmelzen");
    assert.deepEqual(gruppen[0].sources.sort(), ["Strava", "Zwift"]);
  } finally {
    await weg(userId);
  }
});

test("Trennen loescht die Zwift-Zeilen und laesst die anderen Quellen stehen", async () => {
  const userId = await konto();
  try {
    await repo.upsertConnection(userId, "zwift", { accessTokenEnc: "x", externalId: "42" });
    await repo.upsertActivities(userId, fahrt("2026-08-30"));

    await trenneVerbindung(userId, "zwift");

    const alle = await repo.getActivities(userId, 50);
    assert.equal(alle.filter((a) => a.source === "Zwift").length, 0, "Zwift-Zeilen ueberleben das Trennen");
    assert.equal(alle.filter((a) => a.source === "Strava").length, 1, "Strava wurde faelschlich mitgeloescht");
    assert.equal(await repo.getConnection(userId, "zwift"), undefined);
  } finally {
    await weg(userId);
  }
});

test("dasselbe fuer MyWhoosh — die zweite Quelle darf nicht vergessen worden sein", async () => {
  const userId = await konto();
  try {
    await repo.upsertConnection(userId, "mywhoosh", { accessTokenEnc: "x" });
    await repo.upsertActivities(userId, [
      {
        externalId: `mywhoosh-${randomUUID()}`,
        date: "2026-08-30",
        title: "MyWhoosh - Ras Al Khaimah",
        type: "Rad",
        distanceKm: 22.4,
        durationMin: 45,
        avgHr: 132,
        avgPaceMinPerKm: null,
        avgWatts: 180,
        deviceWatts: true,
        source: "MyWhoosh",
      },
    ]);
    const vorher = await repo.getActivities(userId, 50, "Garmin");
    assert.equal(vorher.filter((a) => a.source === "MyWhoosh").length, 1, "MyWhoosh ist nicht sichtbar");

    await trenneVerbindung(userId, "mywhoosh");
    const nachher = await repo.getActivities(userId, 50);
    assert.equal(nachher.filter((a) => a.source === "MyWhoosh").length, 0);
  } finally {
    await weg(userId);
  }
});
