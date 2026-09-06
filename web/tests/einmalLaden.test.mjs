// Eine Ladung je Phase — der Tresor-Zustand traegt alles, die Kanaele laden nicht nach.
//
// Befund (05.09.2026, Produktion): dieselben 500 Aktivitaeten, 60
// Gesundheitstage und dasselbe Profil gingen je Athleten-Tick drei- bis
// fuenfmal ueber die Leitung. Post-Workout lud sie selbst und rief danach
// loadAthleteState (lud nochmals); der Morgengruss lud sie trotz uebergebenem
// Zustand nochmals; der Naehrstoff-Check bekam gar keinen Zustand. Nach dem
// Aktivitaeten-Cut war das der groesste verbliebene Egress-Posten.
//
// Zwei Arten von Zusagen:
//   1. GEZAEHLT gegen die echte Datenbank: loadAthleteState holt jede Tabelle
//      genau einmal, und ein weitergereichtes Profil spart die Profil-Abfrage.
//   2. VERDRAHTUNG als Quelltext-Waechter (dasselbe Muster wie
//      proaktivParitaet): kein Kanal laedt selbst, was der Zustand traegt.
//      Ein Modellaufruf laesst sich hier nicht ausfuehren, die Verdrahtung
//      schon pruefen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

// Jede Abfrage mitschreiben, BEVOR db/index.ts seinen Pool baut: derselbe
// pg-Modul-Instanz, also greift der Patch auch dort.
const gesehen = [];
const originalQuery = pg.Pool.prototype.query;
pg.Pool.prototype.query = function (q, ...rest) {
  gesehen.push(typeof q === "string" ? q : (q?.text ?? ""));
  return originalQuery.call(this, q, ...rest);
};

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { loadAthleteState } = await import("../lib/engines/state.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");

const zaehle = (muster) => gesehen.filter((t) => muster.test(t)).length;
const LISTE = /from "activities"[\s\S]*limit/; // die grosse Liste (getActivities)
// Die Spaltenliste steht VOR dem from — der Regex muss also "goal" zuerst sehen.
const PROFIL = /select[\s\S]*"goal"[\s\S]*from "athlete_profiles"/; // das Voll-Profil
const GARMIN = /from "garmin_metrics"/;
const GESUNDHEIT = /from "health_metrics"/;

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `einmal-${id}@test.invalid`, name: "Einmal-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  await db.insert(activities).values([
    { userId: id, date: "2026-09-01", title: "Lauf", type: "Lauf", distanceKm: 8, durationMin: 45, avgHr: 145, source: "Garmin", externalId: "g-1" },
    { userId: id, date: "2026-09-01", title: "Lauf", type: "Lauf", distanceKm: 8, durationMin: 45, avgHr: 146, source: "Strava", externalId: "s-1" },
  ]);
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

test("loadAthleteState holt jede Tabelle genau einmal und traegt die rohe Liste", async () => {
  const id = await testkonto();
  try {
    gesehen.length = 0;
    const state = await loadAthleteState(id);
    assert.equal(zaehle(LISTE), 1, "die Aktivitaetenliste genau einmal");
    assert.equal(zaehle(PROFIL), 1, "das Profil genau einmal");
    assert.equal(zaehle(GARMIN), 1, "der Garmin-Schnappschuss genau einmal — er gehoert jetzt zum Zustand");
    assert.ok(zaehle(GESUNDHEIT) >= 1, "Gesundheitsdaten geladen");

    assert.equal(state.rawActivities.length, 2, "die ROHE Liste hat beide Quellen");
    assert.equal(state.activities.length, 1, "die gemergte Liste hat eine Einheit");
    assert.equal(state.garmin, null, "kein Schnappschuss fuer das Testkonto");
    assert.ok(Array.isArray(state.quellenReihenfolge));
    assert.ok(Array.isArray(state.sicht.plan), "das ganze ladePlanSicht-Ergebnis haengt am Zustand");
    assert.deepEqual(state.sicht.plan, state.plan, "die Plan-Felder sind daraus abgeleitet");
  } finally {
    await weg(id);
  }
});

test("ein weitergereichtes Profil spart die Profil-Abfrage — sonst identischer Zustand", async () => {
  const id = await testkonto();
  try {
    const profile = await getAthleteProfile(id);
    gesehen.length = 0;
    const mit = await loadAthleteState(id, { profile });
    assert.equal(zaehle(PROFIL), 0, "kein zweites Voll-Profil");
    assert.equal(zaehle(LISTE), 1);
    const abfragenMit = gesehen.length;

    gesehen.length = 0;
    const ohne = await loadAthleteState(id);
    assert.equal(zaehle(PROFIL), 1);
    assert.ok(gesehen.length > abfragenMit, "ohne Profil eine Abfrage mehr");

    assert.deepEqual(mit.rawActivities.map((a) => a.id), ohne.rawActivities.map((a) => a.id));
    assert.equal(mit.profile.sport, ohne.profile.sport);
    assert.deepEqual(mit.load, ohne.load);
  } finally {
    await weg(id);
  }
});

// ── Verdrahtung ────────────────────────────────────────────────────────────
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const funktion = (quelle, name) => {
  const a = quelle.indexOf(`export async function ${name}`);
  assert.ok(a >= 0, `${name} nicht gefunden`);
  const e = quelle.indexOf("\nexport ", a + 1);
  return quelle.slice(a, e < 0 ? quelle.length : e);
};
const zaehleText = (s, teil) => s.split(teil).length - 1;

test("Post-Workout laedt den Zustand EINMAL und nichts davon selbst", () => {
  const f = funktion(lies("lib/sync.ts"), "sendPostWorkoutFeedback");
  assert.equal(zaehleText(f, "loadAthleteState("), 1, "genau eine Zustandsladung");
  for (const verboten of ["getActivities(userId, LAST_ZEILEN)", "getLatestGarminSnapshot(", "ladeEngineSettings(", "ladeMahlzeitenFenster(", "getMemoryEntries(userId)"]) {
    assert.equal(zaehleText(f, verboten), 0, `Post-Workout laedt "${verboten}" selbst — das traegt der Zustand`);
  }
  assert.ok(f.includes("rawActivities: activities"), "die ROHE Liste geht in den Kontext, nicht die gemergte");
  assert.ok(f.includes("engineState.sicht"), "die Plan-Felder kommen aus dem Zustand");
  assert.ok(f.includes("getPlanAdherence(userId, activities)"), "das Soll-Ist bleibt aus der rohen Liste gerechnet");
});

test("Morgengruss und Naehrstoff-Check nehmen den uebergebenen Zustand statt nachzuladen", () => {
  const b = funktion(lies("lib/briefing.ts"), "sendMorningBriefing");
  assert.ok(b.includes("vorhandenerState?.profile ??"), "Morgengruss: Profil aus dem Zustand");
  assert.ok(b.includes("[s.rawActivities, s.healthDays, s.races, s.memory, s.garmin]"), "Morgengruss: die fuenf Bausteine aus dem Zustand");
  assert.ok(b.includes("s ? s.sicht : await ladePlanSicht("), "Morgengruss: Plan aus dem Zustand");
  assert.ok(b.includes("getPlanAdherence(userId, activities)"), "Morgengruss: Soll-Ist weiterhin aus der rohen Liste");

  const n = lies("lib/nutrition.ts");
  assert.ok(/checkNutritionSufficiency\(userId: string, state\?: AthleteState\)/.test(n), "Naehrstoff-Check nimmt den Zustand entgegen");
  assert.ok(n.includes("[s.profile, s.rawActivities, s.healthDays, s.races, s.memory, s.garmin]"));

  const h = lies("lib/healthAlert.ts");
  assert.equal(zaehleText(h, "getLatestGarminSnapshot("), 0, "Alarm: Schnappschuss kommt aus dem Zustand");
  assert.ok(h.includes("const garmin = s.garmin;"));

  const p = lies("lib/proactive.ts");
  assert.ok(p.includes("loadAthleteState(userId, { profile })"), "proaktiver Lauf reicht das Profil weiter");
  assert.ok(p.includes("checkNutritionSufficiency(userId, state)"), "proaktiver Lauf gibt den Zustand an den Naehrstoff-Check");
});

test("die Paritaets-Zutaten bleiben in allen vier Pfaden (Regression)", () => {
  for (const [datei, fn] of [
    ["lib/briefing.ts", "sendMorningBriefing"],
    ["lib/sync.ts", "sendPostWorkoutFeedback"],
    ["lib/healthAlert.ts", "checkHealthAlerts"],
    ["lib/nutrition.ts", "checkNutritionSufficiency"],
  ]) {
    const f = funktion(lies(datei), fn);
    for (const z of ["garmin", "adherence", "weather", "kalender", "mealsToday"]) {
      assert.ok(new RegExp(`buildAthleteContext\\(\\{[\\s\\S]{0,2500}?[,{\\s]${z}[,:\\s]`).test(f), `${fn}: "${z}" fehlt im Kontext`);
    }
  }
});
