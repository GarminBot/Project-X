// Die Schreibwege gegen die lokale Datenbank: was ein Athlet liest, kommt
// ohne Regel- und Abschnittsnummern an (lib/internesWissen.ts). Der Filter
// selbst ist in tests/internesWissen.test.mjs geprueft — hier geht es darum,
// dass JEDER Schreibweg ihn auch benutzt: Coach-Nachricht, die drei Wege in
// planned_workouts, Phase/Vorschau/Ernaehrung im Profil, die Notiz zur
// Aktivitaet. Die Worte des Athleten bleiben, wie er sie geschrieben hat.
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
const { users, athleteProfiles, coachMessages, plannedWorkouts, activities } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { enthaeltDokumentVerweis } = await import("../lib/internesWissen.ts");

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `intern-${id}@test.invalid`, name: "Intern Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

test("Coach-Nachricht: der Coach ohne Nummern, der Athlet Wort fuer Wort", async () => {
  const id = await konto();
  await repo.addCoachMessage(id, "user", "Was steht in R-52 und im Referenzdokument?");
  await repo.addCoachMessage(id, "assistant", "Das Framework sagt (Abschnitt 4.1): der Reiz rotiert (R-52).");
  const zeilen = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
  const athlet = zeilen.find((z) => z.role === "user");
  const coach = zeilen.find((z) => z.role === "assistant");
  assert.equal(athlet.content, "Was steht in R-52 und im Referenzdokument?");
  assert.equal(coach.content, "Die Trainingslehre sagt: der Reiz rotiert.");
});

test("Planeinheit: alle drei Schreibwege filtern Titel, Beschreibung und Notiz", async () => {
  const id = await konto();
  // 1. Der Coach setzt einen Tag (edit_planned_workouts).
  await repo.setPlannedWorkout(id, "2030-01-07", {
    day: "Mo",
    title: "Schwelle (R-52)",
    detail: "Format nach R-52-Rotation: längere Intervalle (Abschnitt 4.1).",
    note: "laut Framework angepasst",
  });
  // 2. Die volle Neuplanung.
  await repo.replacePlannedWorkouts(
    id,
    [{ date: "2030-01-08", day: "Di", title: "Ruhetag", detail: "Carb-Loading beginnt morgen. Heute 8-12 g/kg Kohlenhydrate (R-13).", note: "automatische Planpflege (R-61)" }],
    "2030-01-08",
  );
  // 3. Die Saat des Standardplans.
  await repo.saeeStandardZeilen(id, [{ date: "2030-01-09", day: "Mi", title: "Lockerer Lauf", detail: "Diese Woche locker: die harte Einheit liegt woanders. 40 Min ruhig (Abschnitt 1)." }]);

  const zeilen = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id));
  assert.equal(zeilen.length, 3);
  const nach = Object.fromEntries(zeilen.map((z) => [z.date, z]));
  assert.equal(nach["2030-01-07"].title, "Schwelle");
  assert.equal(nach["2030-01-07"].detail, "Format nach Rotation: längere Intervalle.");
  // Dieselben drei Wege streichen auch Bezuege auf andere Tage (lib/nurAusfuehrung.ts, 23.11.2026).
  assert.equal(nach["2030-01-08"].detail, "Heute 8-12 g/kg Kohlenhydrate.");
  assert.equal(nach["2030-01-08"].note, "automatische Planpflege");
  assert.equal(nach["2030-01-09"].detail, "40 Min ruhig.");
  for (const z of zeilen) {
    for (const feld of [z.title, z.detail, z.note ?? ""]) assert.equal(enthaeltDokumentVerweis(feld), false, feld);
  }
});

test("Profil: Phase, Vorschau und Ernaehrungs-Begruendung", async () => {
  const id = await konto();
  await repo.updateAthleteProfile(id, {
    planPhaseLabel: "Entlastung (R-05)",
    planPhaseFocus: "Kein Block-Zyklus — stetige Steigerung nach Abschnitt 3.1",
    planMacroOutlook: [{ weekOffset: 1, label: "Woche 2 (R-05)", focus: "Sub-Schwellen-Format rotiert (R-52)." }],
    nutritionTargets: {
      calories: 2400,
      rationale: "Die g/kg-Spannen aus dem Referenzdokument (13/14).",
      day: { date: "2030-01-07", calories: 2600, carbs: 320, protein: 120, fat: 70, trainingSummary: "Longrun (R-81) erledigt.", rationale: "Gerechnet (Abschnitt 6.5).", trainingKey: "x" },
    },
  });
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id));
  assert.equal(p.planPhaseLabel, "Entlastung");
  assert.equal(p.planPhaseFocus, "Kein Block-Zyklus — stetige Steigerung");
  assert.deepEqual(p.planMacroOutlook, [{ weekOffset: 1, label: "Woche 2", focus: "Sub-Schwellen-Format rotiert." }]);
  assert.equal(p.nutritionTargets.rationale, "Die g/kg-Spannen aus der Trainingslehre.");
  assert.equal(p.nutritionTargets.day.trainingSummary, "Longrun erledigt.");
  assert.equal(p.nutritionTargets.day.rationale, "Gerechnet.");
  // Was nicht im Patch stand, bleibt unberuehrt — die Zahlen sowieso.
  assert.equal(p.nutritionTargets.calories, 2400);
  assert.equal(p.nutritionTargets.day.carbs, 320);
});

test("kein Name aus dem Code im Plan, im Profil und in der Notiz (Pruefpunkt 32)", async () => {
  const id = await konto();
  // «Lauf z1z2» und «arbeitMin null» standen so in echten Planzeilen (25.12.2026).
  await repo.setPlannedWorkout(id, "2030-02-04", { day: "Mo", title: "Lockerer Lauf z1z2", detail: "30 Min locker z1z2, Puls unter 140.", note: "vom Coach gesetzt (sessionTyp: z1z2)" });
  await repo.replacePlannedWorkouts(id, [{ date: "2030-02-05", day: "Di", title: "Lockerer Lauf", detail: "40 Min locker, arbeitMin: 0. Puls unter 140.", note: "automatische Planpflege" }], "2030-02-05");
  await repo.saeeStandardZeilen(id, [{ date: "2030-02-06", day: "Mi", title: "Rad locker", detail: '60 Min locker. push_workout_to_watch({"date": "2030-02-06"}) Puls unter 130.' }]);
  await repo.updateAthleteProfile(id, {
    planPhaseLabel: "Grundlage z1z2",
    planPhaseFocus: "Viel Zeit in z1z2, weeklyGoalHours: 6",
    planMacroOutlook: [{ weekOffset: 1, label: "Woche 2", focus: "Zwei lockere Läufe z1z2." }],
    nutritionTargets: { calories: 2400, rationale: "Gerechnet mit weightKg: 72.", day: { date: "2030-02-04", calories: 2600, carbs: 320, protein: 120, fat: 70, trainingSummary: "Lauf z1z2, durationMin: 45", rationale: "Lockerer Tag z1z2.", trainingKey: "x" } },
  });
  const zeilen = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id));
  const nach = Object.fromEntries(zeilen.map((z) => [z.date, z]));
  assert.equal(nach["2030-02-04"].title, "Lockerer Lauf in Zone 1–2");
  assert.equal(nach["2030-02-04"].detail, "30 Min locker in Zone 1–2, Puls unter 140.");
  assert.doesNotMatch(nach["2030-02-04"].note, /z1z2|sessionTyp/);
  assert.equal(nach["2030-02-05"].detail, "40 Min locker, Arbeitszeit: 0 Min. Puls unter 140.");
  assert.equal(nach["2030-02-06"].detail, "60 Min locker. Puls unter 130.");
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id));
  assert.equal(p.planPhaseLabel, "Grundlage in Zone 1–2");
  assert.equal(p.planPhaseFocus, "Viel Zeit in Zone 1–2, Wochenziel: 6 h");
  assert.equal(p.planMacroOutlook[0].focus, "Zwei lockere Läufe in Zone 1–2.");
  assert.equal(p.nutritionTargets.rationale, "Gerechnet mit Gewicht: 72 kg.");
  assert.equal(p.nutritionTargets.day.trainingSummary, "Lauf in Zone 1–2, Dauer: 45 Min");
  assert.equal(p.nutritionTargets.day.rationale, "Lockerer Tag in Zone 1–2.");
});

test("Notiz zur Aktivitaet", async () => {
  const id = await konto();
  const [a] = await db
    .insert(activities)
    .values({ userId: id, date: "2030-01-07", title: "Lauf", type: "Lauf", source: "Strava" })
    .returning({ id: activities.id });
  await repo.markActivityCoached(a.id, "Ruhetag wegen der 614 m Abfahrt von Mittwoch (R-74b).");
  const [z] = await db.select().from(activities).where(and(eq(activities.userId, id), eq(activities.id, a.id)));
  assert.equal(z.coachNote, "Ruhetag wegen der 614 m Abfahrt von Mittwoch.");
});
