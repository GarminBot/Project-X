// Der Lese-Weg der Planbeschreibung (lib/nurAusfuehrung.ts, 23.11.2026): eine
// Zeile, die VOR der Regel mit Begruendungen und Bezuegen auf andere Tage
// gespeichert wurde, kommt ueber die eine Aufloesung (ladePlanSicht) ohne sie an —
// genau und in der Vorschau-Woche. Die Datenbank behaelt ihren Text (Entscheid Fynn:
// "Ja, sofort" bereinigt anzeigen, gespeichert wird neu erst mit der naechsten Planung).
import { test, after } from "node:test";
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
const { users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const ALT = "40 Min gleichmässig locker, 5:50–6:15/km. Volle Erholung vor der Schwelleneinheit morgen.";
const NEU = "40 Min gleichmässig locker, 5:50–6:15/km.";

test("alte Zeilen mit Bezug auf andere Tage kommen ueber ladePlanSicht ohne ihn an, die Datenbank bleibt", async () => {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `lesen-${id}@test.invalid`, name: "Lesen Test" });
  // Ein Plan des Coachs (planPhaseLabel), damit die Saat des Standardplans nichts dazulegt.
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, planPhaseLabel: "Aufbau" });
  const heute = todayIsoZurich();
  const tage = Array.from({ length: 14 }, (_, i) => shiftIsoDate(heute, i));
  // Direkt in die Tabelle, am Schreibfilter vorbei: so lagen die Zeilen vor dem 23.11.2026.
  await db.insert(plannedWorkouts).values(
    tage.map((date) => ({ userId: id, date, day: weekdayShortZurich(date), title: "Grundlage locker", detail: ALT, sessionTyp: "z1z2", durationMin: 40, herkunft: "coach" })),
  );
  const profil = await repo.getAthleteProfile(id);
  const sicht = await ladePlanSicht(id, profil, []);
  const mitDetail = sicht.tage.filter((t) => t.title === "Grundlage locker");
  assert.ok(mitDetail.length >= 7, `genau geplante Tage: ${mitDetail.length}`);
  for (const t of mitDetail) assert.equal(t.detail, NEU, t.date);
  // Die Vorschau-Woche (getExtendedPlan) ebenso, wo sie Tage traegt.
  for (const t of sicht.roughPlan) assert.doesNotMatch(t.detail, /morgen/, t.date);
  const gespeichert = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id));
  assert.ok(gespeichert.every((z) => z.detail === ALT), "die Datenbank behaelt den alten Text bis zur naechsten Planung");
});
