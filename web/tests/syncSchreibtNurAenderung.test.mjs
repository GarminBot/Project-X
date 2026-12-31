// Der Sync schreibt nur, was sich aendert — und liest nicht mehr, als er braucht.
//
// Befund (05.09.2026, Produktion): 42'416 INSERTs am Tag fuer 846
// Aktivitaeten, jede Zeile ~50x taeglich neu geschrieben; 195'516 Vollabrufe
// von connections (Ø 1'605 Byte, davon 1'046 der Token) fuer Leser, die nur
// meta wollten; getAthleteProfile lud 55 Spalten (Ø 6'800 Byte) und nahm sechs
// davon nie ins Ergebnis. Dieser Test haelt die vier Zusagen fest, die daraus
// wurden:
//   1. upsertActivities: identischer Inhalt = 0 geschriebene Zeilen; die
//      Schutzregeln (Handkorrektur, coalesce, Grabstein) bleiben.
//   2. upsertConnection ist atomar und setzt nur, was uebergeben wurde.
//   3. merkeSyncSpur merged ohne Vorab-Lesung und ohne Geisterzeile.
//   4. Die schlanken Getter tragen die grossen Spalten nicht — und die
//      Profil-Felder, die der Coach braucht, sehr wohl.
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, deletedActivities } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `nur-aenderung-${id}@test.invalid`, name: "Aenderungs-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

const einheit = (n, extra = {}) => ({
  externalId: `ext-${n}`,
  date: `2026-09-0${n}`,
  title: `Lauf ${n}`,
  type: "Lauf",
  distanceKm: 10,
  durationMin: 55,
  avgHr: 148,
  avgPaceMinPerKm: 5.5,
  source: "Garmin",
  ...extra,
});

async function zeile(userId, externalId) {
  const [r] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId)));
  return r;
}

test("identischer zweiter Sync schreibt NICHTS — geaenderte Zeile schreibt genau eine", async () => {
  const id = await testkonto();
  try {
    const erst = await repo.upsertActivities(id, [einheit(1), einheit(2), einheit(3)]);
    assert.equal(erst, 3, "drei neue Zeilen");

    const zweit = await repo.upsertActivities(id, [einheit(1), einheit(2), einheit(3)]);
    assert.equal(zweit, 0, "nichts hat sich geaendert, nichts wird geschrieben");

    const dritt = await repo.upsertActivities(id, [einheit(1), einheit(2, { title: "Lauf 2 (umbenannt)" }), einheit(3)]);
    assert.equal(dritt, 1, "genau die geaenderte Zeile");
    assert.equal((await zeile(id, "ext-2")).title, "Lauf 2 (umbenannt)");
  } finally {
    await weg(id);
  }
});

test("Handkorrektur ueberlebt den Sync UND zaehlt nicht als Aenderung", async () => {
  const id = await testkonto();
  try {
    await repo.upsertActivities(id, [einheit(1)]);
    await db
      .update(activities)
      .set({ distanceKm: 14, manualFields: ["distanceKm"] })
      .where(and(eq(activities.userId, id), eq(activities.externalId, "ext-1")));

    const n = await repo.upsertActivities(id, [einheit(1)]); // Anbieter sagt weiter 10 km
    assert.equal(n, 0, "der Geraetewert fuer ein korrigiertes Feld ist keine Aenderung");
    assert.equal((await zeile(id, "ext-1")).distanceKm, 14, "die Korrektur steht");

    const m = await repo.upsertActivities(id, [einheit(1, { durationMin: 60 })]);
    assert.equal(m, 1, "ein NICHT korrigiertes Feld aendert sich weiterhin");
    const z = await zeile(id, "ext-1");
    assert.equal(z.durationMin, 60);
    assert.equal(z.distanceKm, 14, "und die Korrektur bleibt dabei stehen");
  } finally {
    await weg(id);
  }
});

test("ein NULL vom Anbieter loescht nichts — und zaehlt nicht als Aenderung", async () => {
  const id = await testkonto();
  try {
    await repo.upsertActivities(id, [einheit(1, { avgHr: 150, avgPaceMinPerKm: 5.2, startedAt: "2026-09-01 07:10:00", avgWatts: 210 })]);
    const n = await repo.upsertActivities(id, [einheit(1, { avgHr: null, avgPaceMinPerKm: null, startedAt: null, avgWatts: null })]);
    assert.equal(n, 0, "lauter NULLs sind keine Aenderung");
    const z = await zeile(id, "ext-1");
    assert.equal(z.avgHr, 150);
    assert.equal(z.avgPaceMinPerKm, 5.2);
    assert.equal(z.startedAt, "2026-09-01 07:10:00");
    assert.equal(z.avgWatts, 210);

    const m = await repo.upsertActivities(id, [einheit(1, { avgHr: 152 })]);
    assert.equal(m, 1, "ein echter neuer Wert schreibt");
    assert.equal((await zeile(id, "ext-1")).avgHr, 152);
  } finally {
    await weg(id);
  }
});

test("doppelte externalId in EINEM Batch: die letzte gewinnt, kein Postgres-Fehler", async () => {
  const id = await testkonto();
  try {
    const n = await repo.upsertActivities(id, [einheit(1, { title: "alt" }), einheit(1, { title: "neu" })]);
    assert.equal(n, 1);
    assert.equal((await zeile(id, "ext-1")).title, "neu");
  } finally {
    await weg(id);
  }
});

test("Grabstein bleibt: eine geloeschte Einheit kommt nicht zurueck", async () => {
  const id = await testkonto();
  try {
    await db.insert(deletedActivities).values({ userId: id, externalId: "ext-1", source: "Garmin" });
    const n = await repo.upsertActivities(id, [einheit(1), einheit(2)]);
    assert.equal(n, 1, "nur die nicht-geloeschte");
    assert.equal(await zeile(id, "ext-1"), undefined);
  } finally {
    await weg(id);
  }
});

test("ein grosser Batch (450 Zeilen) laeuft in Bloecken und zaehlt richtig", async () => {
  const id = await testkonto();
  try {
    const viele = Array.from({ length: 450 }, (_, i) => ({
      externalId: `bulk-${i}`,
      date: "2026-08-01",
      title: `Einheit ${i}`,
      type: "Lauf",
      distanceKm: 5,
      durationMin: 30,
      avgHr: null,
      avgPaceMinPerKm: null,
      source: "Polar",
    }));
    assert.equal(await repo.upsertActivities(id, viele), 450);
    assert.equal(await repo.upsertActivities(id, viele), 0);
  } finally {
    await weg(id);
  }
});

test("upsertConnection: Anlegen, dann nur die uebergebenen Felder aendern", async () => {
  const id = await testkonto();
  try {
    await repo.upsertConnection(id, "strava", { accessTokenEnc: "tok-1", externalId: "42", meta: { a: 1 } });
    let c = await repo.getConnection(id, "strava");
    assert.equal(c.accessTokenEnc, "tok-1");
    assert.equal(c.externalId, "42");

    await repo.upsertConnection(id, "strava", { meta: { b: 2 } });
    c = await repo.getConnection(id, "strava");
    assert.equal(c.accessTokenEnc, "tok-1", "Token bleibt, wenn nicht uebergeben");
    assert.equal(c.externalId, "42");
    assert.deepEqual(c.meta, { b: 2 }, "meta wird wie bisher ERSETZT, nicht gemergt");

    await repo.upsertConnection(id, "strava", { accessTokenEnc: null });
    c = await repo.getConnection(id, "strava");
    assert.equal(c.accessTokenEnc, null, "ein explizites null wird geschrieben");
    assert.deepEqual(c.meta, { b: 2 });

    const alle = await repo.getConnections(id);
    assert.equal(alle.filter((x) => x.provider === "strava").length, 1, "genau eine Zeile je Anbieter");
  } finally {
    await weg(id);
  }
});

test("merkeSyncSpur merged in meta, ohne chatId zu verlieren, und legt keine Geisterzeile an", async () => {
  const id = await testkonto();
  try {
    await repo.upsertConnection(id, "telegram", { externalId: "chat-1", meta: { chatId: "chat-1", autoPushWorkouts: true } });
    await repo.merkeSyncSpur(id, "telegram", [{ name: "Abruf", ergebnis: "2 Zeilen" }], 2);
    const c = await repo.getConnectionOhneToken(id, "telegram");
    assert.equal(c.meta.chatId, "chat-1", "fremder Schluessel ueberlebt den Merge");
    assert.equal(c.meta.autoPushWorkouts, true);
    assert.equal(repo.leseSyncSpur(c.meta)?.teile[0].ergebnis, "2 Zeilen");
    assert.equal(c.meta.letzteLieferung?.anzahl, 2);

    // Zweiter Lauf ohne Lieferung: Spur neu, Lieferung bleibt stehen.
    await repo.merkeSyncSpur(id, "telegram", [{ name: "Abruf", ergebnis: "keine" }]);
    const c2 = await repo.getConnectionOhneToken(id, "telegram");
    assert.equal(repo.leseSyncSpur(c2.meta)?.teile[0].ergebnis, "keine");
    assert.equal(c2.meta.letzteLieferung?.anzahl, 2, "die letzte Lieferung bleibt, bis wieder etwas kommt");

    // Nicht verbundener Anbieter: kein Insert.
    await repo.merkeSyncSpur(id, "polar", [{ name: "Abruf", ergebnis: "x" }]);
    assert.equal(await repo.getConnection(id, "polar"), undefined, "keine Geisterzeile fuer einen nie verbundenen Anbieter");
  } finally {
    await weg(id);
  }
});

test("die schlanken Getter tragen die grossen Spalten nicht — die gebrauchten sehr wohl", async () => {
  const id = await testkonto();
  try {
    await repo.upsertConnection(id, "garmin", { accessTokenEnc: "geheim", refreshTokenEnc: "geheim2", meta: { weg: "offiziell", autoPushWorkouts: true } });
    const schlank = await repo.getConnectionOhneToken(id, "garmin");
    assert.equal("accessTokenEnc" in schlank, false, "kein Token in der schlanken Zeile");
    assert.equal("refreshTokenEnc" in schlank, false);
    assert.equal(schlank.meta.autoPushWorkouts, true);
    assert.equal(schlank.provider, "garmin");
    assert.equal(await repo.getGarminAutoPush(id), true, "der Auto-Push-Leser laeuft ueber die schlanke Zeile");

    const voll = await repo.getConnection(id, "garmin");
    assert.equal(voll.accessTokenEnc, "geheim", "der volle Getter hat ihn weiterhin");

    await db
      .update(athleteProfiles)
      .set({
        coachLastTurn: { rounds: 1, calls: 1 },
        nutritionTargets: { kcal: 2600 },
        kiZweitmeinung: { risiko: "ok", datum: "2026-09-05" },
      })
      .where(eq(athleteProfiles.userId, id));
    const profil = await repo.getAthleteProfile(id);
    assert.equal("coachLastTurn" in profil, false, "das Diagnose-Protokoll gehoert nicht ins Profil");
    assert.equal("planBatch" in profil, false);
    assert.equal(profil.nutritionTargets?.kcal, 2600, "was der Coach liest, bleibt");
    assert.equal(profil.kiZweitmeinung?.risiko, "ok");
    assert.equal(profil.sport, "laufsport");
    assert.equal(typeof profil.memberSince, "object", "memberSince kommt weiter aus users.createdAt");
  } finally {
    await weg(id);
  }
});
