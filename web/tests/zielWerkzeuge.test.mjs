// Die Zielleiter in den Antworten der Werkzeuge (R-134, 26.12.2026): ein neues Ziel, ein Test und ein
// Wettkampf kommen mit gerechnetem Standort zurueck. Ganzer Weg gegen die lokale Datenbank, mit einem
// erfundenen Laeufer und dem heutigen Datum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= /DATABASE_URL="?([^"\n]+)/.exec(readFileSync(new URL("../.env.local", import.meta.url), "utf8"))[1];
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "x".repeat(40);

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, users } = await import("../db/schema.ts");
const { getAthleteProfile, getRaces } = await import("../lib/repo.ts");
const { executePerformanceTool } = await import("../lib/performanceTool.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { laeufe } = await import("./zielHilfe.mjs");
const { eq } = await import("drizzle-orm");

const HEUTE = todayIsoZurich();

async function mitLaeufer(fn, profil = {}) {
  const [u] = await db.insert(users).values({ email: `zielwerkzeug-${randomUUID()}@test.local`, name: "Ziel-Test" }).returning({ id: users.id });
  try {
    await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, birthYear: 1996, trainingAgeYears: 3, performanceSettings: { thresholdPaceMinPerKm: 4.21 }, ...profil });
    await db.insert(activities).values(
      laeufe().map((l, i) => ({ userId: u.id, date: shiftIsoDate(HEUTE, -2 - 3 * i), type: l.type, title: l.title, source: l.source, distanceKm: l.distanceKm, durationMin: l.durationMin, avgHr: l.avgHr, avgPaceMinPerKm: l.avgPaceMinPerKm, externalId: `${u.id}-${l.id}` })),
    );
    await fn(u.id);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
}

test("Ein neues Ziel kommt mit Standort und Stufen zurueck; dasselbe Ziel ohne Zahl bekommt eine vorgeschlagen", async () => {
  await mitLaeufer(async (id) => {
    const a = await executeSettingsTool(id, { goal: "10 km unter 35 Minuten", reasoning: "Sein neues Ziel" });
    assert.match(a, /^Einstellungen aktualisiert: Saisonziel aktualisiert\./);
    assert.match(a, /Gerechnet: Standort heute: 10 km in \d\d:\d\d bis \d\d:\d\d, /);
    assert.match(a, /Der Abstand ist gross: Sag es ihm jetzt einmal offen/);
    assert.equal((await getAthleteProfile(id)).goal, "10 km unter 35 Minuten");
    const b = await executeSettingsTool(id, { goal: "fitter werden", reasoning: "Doch kein Zeitziel" });
    assert.match(b, /Das Ziel hat keine Zahl: Schlag ihm diese Stufe als messbares Zwischenziel vor\./);
    // Eine andere Einstellung bringt die Rechnung nicht noch einmal.
    assert.doesNotMatch(await executeSettingsTool(id, { city: "Musterwil", reasoning: "Umzug" }), /Gerechnet:/);
  });
});

test("Ein Wettkampf in neun Tagen kommt mit der Einteilung zurueck, ohne Distanz mit der Frage danach", async () => {
  await mitLaeufer(async (id) => {
    const date = shiftIsoDate(HEUTE, 9);
    const a = await executeRaceTool(id, { action: "add", name: "Dorflauf Musterwil", date, priority: "C", note: "7.5 km, Zielzeit 31:00" });
    assert.match(a, /als C-Wettkampf eingetragen/);
    assert.match(a, /Gerechnet: 7\.5 km, flache Strecke angenommen: .* Einteilung: Die ersten 2 km nicht schneller als/);
    assert.doesNotMatch(a, /nicht erreichbar|unrealistisch/);
    const b = await executeRaceTool(id, { action: "add", name: "Quartierlauf", date: shiftIsoDate(HEUTE, 40), priority: "C" });
    assert.match(b, /Die Distanz habe ich nicht erkannt: Frag ihn einmal nach Distanz und Zielzeit/);
    const quartier = (await getRaces(id)).find((r) => r.name === "Quartierlauf");
    const c = await executeRaceTool(id, { action: "update", id: quartier.id, note: "10 km, Zielzeit 42:00" });
    assert.match(c, /Am Plan ändert sich nichts/);
    assert.match(c, /Gerechnet: Standort heute: 10 km in /);
    // Wer nur die Prioritaet aendert, bekommt keine Rechnung.
    assert.doesNotMatch(await executeRaceTool(id, { action: "update", id: quartier.id, priority: "B" }), /Gerechnet:/);
  });
});

test("Ein ausgewerteter Test verschiebt den Standort; solange eine Rueckfrage offen ist, nicht", async () => {
  await mitLaeufer(
    async (id) => {
      const a = await executePerformanceTool(id, { thresholdPaceMinPerKm: "4:00", testProtokoll: "20min_lauf", reasoning: "20-Minuten-Test" });
      assert.match(a, /^Leistungsschwellen aktualisiert: /);
      assert.match(a, /Gerechnet: Standort heute: 10 km in .* aus deinem Test vom /);
      assert.doesNotMatch(a, /Der Abstand ist gross/);
      const b = await executePerformanceTool(id, { thresholdPaceMinPerKm: "3:06", testProtokoll: "20min_lauf", reasoning: "Noch ein Test" });
      assert.match(b, /NICHT uebernommen/);
      assert.doesNotMatch(b, /Gerechnet:/);
    },
    { goal: "10 km unter 35 Minuten" },
  );
});
