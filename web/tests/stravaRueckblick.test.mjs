// Strava holte bei JEDEM Sync 90 Tage.
//
// WHOOP und Suunto tun das laengst nur beim ersten Mal — Strava nicht. Eine
// Seite fasst 50 Eintraege; bei sechs Einheiten pro Woche sind 90 Tage rund
// 77 Aktivitaeten, also zwei Seitenabrufe bei jedem Tick. Das Kontingent gilt
// dabei fuer die GANZE Anwendung, nicht pro Athlet (siehe StravaLimitError in
// lib/strava.ts): ein 429 heisst "alle warten bis zum naechsten Fenster".
//
// Der Webhook meldet jede neue Einheit sofort, der Cron laeuft alle 10
// Minuten — nach dem Erst-Sync reicht ein schmales Fenster.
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { hasActivitiesFromSource, upsertActivities } = await import("../lib/repo.ts");

test("hasActivitiesFromSource unterscheidet Erst-Sync von Folge-Sync", async (t) => {
  const email = `strava-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Strava-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });

  try {
    await t.test("ohne Aktivitaet ist es der Erst-Sync", async () => {
      assert.equal(await hasActivitiesFromSource(u.id, "Strava"), false);
    });

    await upsertActivities(u.id, [
      {
        externalId: `s-${randomUUID()}`,
        source: "Strava",
        date: "2026-08-20",
        title: "Lauf am Morgen",
        type: "Laufen",
        durationMin: 45,
        distanceKm: 8.2,
        avgHr: 148,
      },
    ]);

    await t.test("danach nicht mehr", async () => {
      assert.equal(await hasActivitiesFromSource(u.id, "Strava"), true);
    });

    await t.test("und eine ANDERE Quelle zaehlt nicht mit", async () => {
      // Sonst haette ein Athlet mit Garmin beim Verbinden von Strava sofort
      // nur noch 14 Tage geholt — und seine Strava-Historie fehlte dauerhaft.
      assert.equal(await hasActivitiesFromSource(u.id, "Whoop"), false);
      assert.equal(await hasActivitiesFromSource(u.id, "Garmin"), false);
    });

    await t.test("und ein anderer Athlet auch nicht", async () => {
      const zweite = `strava2-${randomUUID()}@example.invalid`;
      const [u2] = await db.insert(users).values({ email: zweite, name: "Zweiter" }).returning({ id: users.id });
      try {
        assert.equal(await hasActivitiesFromSource(u2.id, "Strava"), false);
      } finally {
        await db.delete(users).where(eq(users.id, u2.id));
      }
    });
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

test("der Sync-Code nutzt die Unterscheidung", async (t) => {
  const s = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
  const i = s.indexOf("const afterUnix");
  assert.ok(i > 0, "Strava-Rueckblick nicht gefunden");
  const umgebung = s.slice(Math.max(0, i - 1200), i + 300);

  await t.test("Erst-Sync tief, der einmalige Hoehenmeter-Nachtrag tief, danach schmal", () => {
    assert.match(umgebung, /hasActivitiesFromSource\(userId, "Strava"\)/);
    // Seit 23.09.2026 (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 1) geht auch
    // der einmalige Nachtrag der Hoehenmeter tief — aber nur, solange der
    // Vermerk fehlt. Das Verhalten selbst (90 Tage, dann 14) prueft
    // tests/hoehenmeter.test.mjs ueber den echten Sync-Pfad.
    // Seit dem 17.11.2026 ebenso der einmalige Nachtrag der Gesamtzeit (activities.gesamt_min).
    assert.match(umgebung, /erstSync \|\| hoehenmeterNachtrag \|\| gesamtzeitNachtrag \? STRAVA_SYNC_LOOKBACK_DAYS : 14/);
    assert.match(umgebung, /meta\?\.hoehenmeterNachtrag/);
    assert.match(umgebung, /meta\?\.gesamtzeitNachtrag/);
  });

  await t.test("die Quellen-Zeichenkette passt zu der, die geschrieben wird", () => {
    // Ein Tippfehler hier waere unsichtbar: hasActivitiesFromSource faende
    // nie etwas, und der tiefe Rueckblick bliebe fuer immer aktiv.
    const strava = readFileSync(new URL("../lib/strava.ts", import.meta.url), "utf8");
    assert.match(strava, /source: "Strava" as const/);
  });

  await t.test("Regression: WHOOP und Suunto haben ihre Unterscheidung noch", () => {
    assert.match(s, /hasActivitiesFromSource\(userId, "Whoop"\)/);
    assert.match(s, /hasActivitiesFromSource\(userId, SUUNTO_SOURCE\)/);
  });
});
