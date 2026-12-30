// Kraft ueber den ECHTEN Push-Pfad (lib/garminWorkouts.ts): was an Garmin geht, der
// Rueckfall ohne Uebungskatalog bei einer Ablehnung, und dass Laufen unveraendert
// bleibt. Garmin steht als garminServer.mjs hinter `fetch`.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { abgelehnt, angelegt, garminServer, garminVerbindung, testUmgebung, zuViele } from "./garminServer.mjs";

testUmgebung();
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { todayIsoZurich } = await import("../lib/time.ts");
const gw = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const ANLEGEN = "POST /workoutportal/workout/v2";
const hatKatalog = (training) => JSON.stringify(training).includes('"exerciseName"');

// Erich, 22.09.2026, pm — so gespeichert.
const ERICH = {
  sport: "strength",
  steps: [
    { kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "interval", durationMinutes: 12, description: "Plyometrie Stufe 1: Sprungseil / beidbeinige Sprünge mit sauberen Landungen, ca. 30 Bodenkontakte, Fokus auf Landetechnik" }] },
    {
      kind: "repeat",
      iterations: 5,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 2, description: "Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)" },
        { kind: "single", stepType: "rest", durationMinutes: 3, description: "Satzpause, volle Erholung" },
      ],
    },
  ],
};
const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 140, max: 148 } },
    { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", durationMinutes: 3, description: "3 Min zügig" }, { kind: "single", stepType: "recovery", durationMinutes: 2 }] },
  ],
};

async function testkonto(t) {
  const [u] = await db
    .insert(users)
    .values({ email: `kraftpush-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Kraftpush" })
    .returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await db.insert(athleteProfiles).values({ userId: u.id });
  await db.insert(connections).values(await garminVerbindung(u.id));
  return u.id;
}
async function zeile(userId, werte) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "Di", date: todayIsoZurich(), detail: "Testeinheit", watchEligible: true, watchStatus: "pending_approval", ...werte })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];

test("Erichs Einheit geht mit Katalog, Wiederholungen und Gewicht an Garmin", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const r = await zeile(userId, { title: "Krafttraining Maximalkraft", watchPlan: ERICH });
  const erg = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(erg.ok, true, JSON.stringify(erg));
  const [p] = angelegt(g);
  assert.equal(p.sport, "STRENGTH_TRAINING");
  const [sprung, block] = p.segments[0].steps;
  assert.deepEqual([sprung.type, sprung.durationType, sprung.durationValue], ["WorkoutStep", "TIME", 720], "ein Block mit einer Runde ist ein Schritt");
  const [satz, pause] = block.steps;
  assert.deepEqual([satz.exerciseCategory, satz.exerciseName, satz.durationType, satz.durationValue, satz.weightValue], ["SQUAT", "SQUAT", "REPS", 4, 55]);
  assert.deepEqual([block.repeatValue, block.skipLastRestStep, pause.intensity, pause.durationValue], [5, true, "REST", 180]);
  assert.ok(gw.gehoertZurZeile(p.description, r.id), "am Rueckbezug haengt das Aufraeumen");
  assert.equal((await lies(r.id)).watchStatus, "pushed");
  // Alle Uebungen im Katalog: kein "uebung"-Verlust. (Die Kuerzung des 100-Zeichen-Namens
  // auf 80 ist ein anderer, bestehender Verlust — lib/uhr/abbildung.ts — und bleibt.)
  assert.equal((erg.verluste ?? []).filter((v) => v.art === "uebung").length, 0, JSON.stringify(erg.verluste));
});

test("lehnt Garmin die Kraft-Nutzlast ab, geht dieselbe Einheit einmal ohne Katalog — und der Athlet erfaehrt es", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name, _mal, _tu, rumpf) => (name === ANLEGEN && hatKatalog(rumpf) ? abgelehnt() : null) });
  const r = await zeile(userId, { title: "Kraft mit Rueckfall", watchPlan: ERICH });
  const erg = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(erg.ok, true, JSON.stringify(erg));
  assert.deepEqual(angelegt(g).map(hatKatalog), [true, false], "der zweite Versuch traegt keinen Katalog");
  const satz = angelegt(g)[1].segments[0].steps[1].steps[0];
  assert.deepEqual([satz.durationType, satz.durationValue], ["TIME", 120]);
  assert.ok(erg.verluste?.some((v) => v.art === "uebung" && /Übungskatalog abgelehnt/.test(v.text)), JSON.stringify(erg.verluste));
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.garminWorkoutId], ["pushed", [...g.trainings.keys()][0]]);
});

test("lehnt Garmin auch die Nutzlast ohne Katalog ab, scheitert der Push sichtbar — ohne dritten Versuch", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name) => (name === ANLEGEN ? abgelehnt() : null) });
  const r = await zeile(userId, { title: "Kraft doppelt abgelehnt", watchPlan: ERICH });
  assert.equal((await gw.pushWorkoutToWatch(userId, r)).ok, false);
  assert.equal(angelegt(g).length, 2);
  assert.equal((await lies(r.id)).watchStatus, "push_failed");
});

test("bittet Garmin beim Kraft-Push um eine Pause, gibt es KEINEN zweiten Versuch", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name) => (name === ANLEGEN ? zuViele() : null) });
  const r = await zeile(userId, { title: "Kraft im Rate-Limit", watchPlan: ERICH });
  const erg = await gw.pushWorkoutToWatch(userId, r);
  assert.deepEqual([erg.ok, erg.rateLimited], [false, true]);
  assert.equal(angelegt(g).length, 1, "gegen eine Sperre wird nicht ein zweites Mal gehaemmert");
});

test("Laufen traegt nichts aus der Kraft; ohne Ziele laesst der zweite Versuch nur den Ablauf in der Beschreibung weg", async (t) => {
  const userId = await testkonto(t);
  let lehntAb = () => false;
  const g = garminServer(t, { stoere: (name, _mal, _tu, rumpf) => (name === ANLEGEN && lehntAb(rumpf) ? abgelehnt() : null) });
  const r = await zeile(userId, { title: "Intervalle", watchPlan: LAUF });
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true, geprueft: true });
  const [p] = angelegt(g);
  assert.equal(p.sport, "RUNNING");
  assert.doesNotMatch(JSON.stringify(p), /exercise|weight|REPS/);
  assert.equal(p.segments[0].steps[1].steps[1].intensity, "RECOVERY");

  const ohneZiele = { ...LAUF, steps: LAUF.steps.map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== "target"))) };
  const versuch = async (wann) => {
    lehntAb = wann;
    g.taten.length = 0;
    const zeile2 = await zeile(userId, { title: "Lauf abgelehnt", watchPlan: ohneZiele });
    return { id: zeile2.id, erg: await gw.pushWorkoutToWatch(userId, zeile2), log: angelegt(g) };
  };
  const am = await versuch((rumpf) => rumpf.description.includes("\n"));
  assert.deepEqual(am.erg, { ok: true, geprueft: true }, "es fehlt nichts, was der Athlet wissen muss");
  assert.equal(am.log.length, 2);
  assert.deepEqual(am.log[1], { ...am.log[0], description: gw.workoutMarker(am.id) }, "die Schritte sind dieselben");
  const ganz = await versuch(() => true);
  assert.equal(ganz.erg.ok, false);
  assert.equal(ganz.log.length, 2, "einen dritten Versuch gibt es nicht");
});
