// Selbsteinschaetzung von der Uhr (RPE + Gefuehl) — lib/garminActivityDetail.ts.
//
// Der gemeldete Fall (30.08.): "wird das RPE ausgewertet, das nach dem
// Training auf der Uhr festgelegt wurde?" Antwort war NEIN — die Werte
// stehen in der Vollansicht, die wir laengst abrufen, wurden aber nie
// gelesen; activities.rpe kam ausschliesslich aus dem Chat. Dabei ist genau
// dieser Wert das dritte Injury-Risk-Kriterium (5.3) und speist den
// RPE-Trend in lib/overload.ts.
//
// Diese Tests halten fest: (1) die Skalen-Uebersetzung (directWorkoutRpe
// 10-100 -> 1-10, directWorkoutFeel 0-100 -> fuenf Stufen) inkl. der
// Ablehnung fremder Werte; (2) in der Datenbank gewinnt IMMER die bewusste
// Chat-Antwort gegen die beilaeufige Uhr-Eingabe — nie umgekehrt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Env ZUERST, alles Fachliche danach dynamisch: ein statischer Import von
// garminActivityDetail zieht repo -> db mit, und der Pool entstuende dann
// OHNE DATABASE_URL (mit SSL gegen localhost — genau daran ist die erste
// Fassung dieses Tests gescheitert).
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

const { leseSelbstEinschaetzung } = await import("../lib/garminActivityDetail.ts");

// ── Skalen-Uebersetzung (reine Funktion, echte Antwortform) ────────────────

test("Garmins x10-Skala in summaryDTO: RPE 70 -> 7, Feel 75 -> 'stark'", () => {
  const antwort = {
    activityId: 123,
    summaryDTO: { averageHR: 148, directWorkoutRpe: 70, directWorkoutFeel: 75 },
  };
  assert.deepEqual(leseSelbstEinschaetzung(antwort), { rpe: 7, gefuehl: "stark" });
});

test("eine bereits unskalierte 1-9-Angabe wird unveraendert uebernommen", () => {
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 7 }).rpe, 7);
});

test("Garmins Rohwert 10 ist RPE 1, nicht RPE 10 — und 100 ist RPE 10", () => {
  // 15.11.2026: acht lockere Einheiten (Puls 95–142) standen mit RPE 10 in der
  // Datenbank, weil die Zeile erst UEBER 10 teilte. Der Athlet hatte "1" getippt.
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 10 }).rpe, 1);
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 20 }).rpe, 2);
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 100 }).rpe, 10);
});

test("0 heisst 'keine Angabe', und ein fremder Wert (150) wird verworfen statt geraten", () => {
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 0 }).rpe, null);
  assert.equal(leseSelbstEinschaetzung({ directWorkoutRpe: 150 }).rpe, null);
});

test("alle fuenf Gefuehls-Stufen, und ausserhalb 0-100 kein Wert", () => {
  const stufe = (v) => leseSelbstEinschaetzung({ directWorkoutFeel: v }).gefuehl;
  assert.equal(stufe(0), "sehr schwach");
  assert.equal(stufe(25), "schwach");
  assert.equal(stufe(50), "normal");
  assert.equal(stufe(75), "stark");
  assert.equal(stufe(100), "sehr stark");
  assert.equal(stufe(150), null);
});

test("ohne Eingabe beide null — und die gefuehlte Temperatur verwirrt nichts", () => {
  // apparentTemp/feelsLikeTemperature sind andere Schluessel; die
  // Kandidatenliste trifft nur exakte Feldnamen.
  const r = leseSelbstEinschaetzung({ summaryDTO: { averageHR: 140 }, apparentTemp: 31, feelsLikeTemperature: 31 });
  assert.deepEqual(r, { rpe: null, gefuehl: null });
  assert.deepEqual(leseSelbstEinschaetzung(null), { rpe: null, gefuehl: null });
});

// ── Datenbank: die Chat-Antwort gewinnt gegen die Uhr ──────────────────────

const { db } = await import("../db/index.ts");
const { users, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { setActivityGarminDetail, upsertActivities } = await import("../lib/repo.ts");

test("Uhr-RPE fuellt eine leere Zeile — ueberschreibt aber NIE die Chat-Antwort", async () => {
  const [user] = await db
    .insert(users)
    .values({ email: `selbst-${randomUUID()}@test.local`, name: "Test" })
    .returning();
  try {
    await upsertActivities(user.id, [
      { externalId: "garmin-111", source: "Garmin", date: "2026-08-30", type: "running", title: "Leer", distanceKm: 10, durationMin: 55 },
      { externalId: "garmin-222", source: "Garmin", date: "2026-08-30", type: "running", title: "MitChatRpe", distanceKm: 8, durationMin: 40 },
    ]);
    // Zweite Zeile: der Athlet hat im Chat schon geantwortet (RPE 8, "muede").
    await db.update(activities).set({ rpe: 8, feeling: "muede" }).where(eq(activities.externalId, "garmin-222"));

    await setActivityGarminDetail(user.id, "garmin-111", { maxHr: 172 }, { selbst: { rpe: 6, gefuehl: "stark" } });
    await setActivityGarminDetail(user.id, "garmin-222", { maxHr: 165 }, { selbst: { rpe: 3, gefuehl: "sehr stark" } });

    const rows = await db.select().from(activities).where(eq(activities.userId, user.id));
    const leer = rows.find((r) => r.externalId === "garmin-111");
    const belegt = rows.find((r) => r.externalId === "garmin-222");
    assert.equal(leer.rpe, 6, "die leere Zeile bekommt den Uhr-Wert");
    assert.equal(leer.feeling, "stark");
    assert.equal(belegt.rpe, 8, "die Chat-Antwort wurde von der Uhr ueberschrieben");
    assert.equal(belegt.feeling, "muede");
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});
