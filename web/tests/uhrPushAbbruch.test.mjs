// Was passiert, wenn ein Uhr-Push mittendrin stirbt oder der Athlet die Einheit
// waehrenddessen aendert (lib/garminWorkouts.ts, 22.12.2026).
//
// Vercel beendet eine Function ohne Vorwarnung: kein catch, kein finally. Hier
// ist das ein Garmin-Aufruf, der nie zurueckkommt — alles danach laeuft nicht.
// Gezaehlt wird, was am Ende auf der Uhr LIEGT, nicht was gerufen wurde.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { wochenplanungAb, sonntagDerWoche } = await import("../lib/planFenster.ts");
const repo = await import("../lib/repo.ts");
const gw = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const heute = todayIsoZurich();
const morgen = shiftIsoDate(heute, 1);
const uebermorgen = shiftIsoDate(heute, 2);
const PLAN = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 40 }] };

/** Eine Uhr mit Gedaechtnis. `bei` laeuft, NACHDEM Garmin den Aufruf ausgefuehrt hat. */
function uhr(t, bei = {}) {
  const u = { trainings: new Map(), termine: new Map(), log: [], naechste: 100 };
  const danach = async (name, ...args) => {
    u.log.push(name);
    await bei[name]?.(...args);
  };
  const sdk = {
    workouts: {
      getTypes: async () => ({ workoutSportTypes: [{ sportTypeId: 1, sportTypeKey: "running" }] }),
      create: async (rumpf) => {
        const id = String(++u.naechste);
        u.trainings.set(id, rumpf.name ?? rumpf.workoutName);
        await danach("create", id);
        return { workoutId: Number(id) };
      },
      schedule: async ({ workoutId, date }) => {
        const id = String(++u.naechste);
        u.termine.set(id, { workoutId: String(workoutId), date });
        await danach("schedule", id);
        return { workoutScheduleId: Number(id) };
      },
      unschedule: async (id) => {
        if (!u.termine.delete(String(id))) throw new Error("Garmin request failed (404 Not Found)");
        await danach("unschedule", id);
      },
      delete: async (id) => {
        if (!u.trainings.delete(String(id))) throw new Error("Garmin request failed (404 Not Found)");
        for (const [k, x] of u.termine) if (x.workoutId === String(id)) u.termine.delete(k);
        await danach("delete", id);
      },
    },
  };
  globalThis.__garminSitzung = async () => ({ sdk });
  t.after(() => delete globalThis.__garminSitzung);
  u.liegt = () => [...u.termine.values()].map((x) => [x.date, u.trainings.get(x.workoutId)]).sort();
  return u;
}

let nr = 0;
async function konto(t) {
  const [u] = await db.insert(users).values({ email: `uab-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "U" }).returning({ id: users.id });
  // Genau geplant bis zum naechsten Sonntag: an jedem Wochentag sind die sieben Tage die Grenze.
  await db.insert(athleteProfiles).values({ userId: u.id, planLastRegeneratedAt: wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1)) });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "test-zugang" });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  return u.id;
}
async function zeile(userId, werte = {}) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "Mo", date: morgen, title: "Lauf", detail: "40 Min locker", durationMin: 40, watchEligible: true, watchPlan: PLAN, watchStatus: "pending_approval", ...werte })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
const setze = (id, werte) => db.update(plannedWorkouts).set(werte).where(eq(plannedWorkouts.id, id));
/** Die Reservierung des toten Laufs verfaellt nach zehn Minuten. */
const zehnMinutenSpaeter = (id) => setze(id, { watchPushClaimedAt: new Date(Date.now() - 11 * 60_000) });

/** Startet den Push und kehrt zurueck, sobald er an `name` haengenbleibt. */
async function stirbtBei(t, name, starte) {
  let erreicht;
  const da = new Promise((r) => (erreicht = r));
  const u = uhr(t, {
    [name]: () => {
      erreicht();
      return new Promise(() => {});
    },
  });
  const lauf = starte(u);
  lauf.catch(() => {});
  await da;
  return u;
}
/** Dieselbe Uhr, neuer Lauf: ab hier antwortet Garmin wieder. */
function weiter(t, alt) {
  const neu = uhr(t);
  neu.trainings = alt.trainings;
  neu.termine = alt.termine;
  neu.naechste = alt.naechste + 100;
  return neu;
}

// ── Der Lauf stirbt ─────────────────────────────────────────────────────────

test("stirbt der Lauf nach dem Einplanen, liegt danach trotzdem nur EIN Training auf der Uhr", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId);
  const alt = await stirbtBei(t, "schedule", () => gw.pushEligibleWorkoutsToWatch(userId));
  assert.deepEqual(alt.liegt(), [[morgen, "Lauf"]], "Garmin hat es ausgefuehrt");
  const halb = await lies(r.id);
  assert.equal(halb.garminWorkoutId, "101", "die Kennung ist schon gespeichert");
  assert.equal(halb.watchStatus, "pending_approval", "und niemand behauptet, es sei fertig");

  await zehnMinutenSpaeter(r.id);
  const neu = weiter(t, alt);
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(neu.liegt(), [[morgen, "Lauf"]]);
  assert.equal(neu.trainings.size, 1);
  assert.equal((await lies(r.id)).watchStatus, "pushed");
});

test("stirbt der Lauf nach dem Loeschen des alten Trainings, kommt das neue beim naechsten Mal", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId);
  uhr(t);
  const erste = uhr(t);
  await gw.pushWorkoutToWatch(userId, r);
  assert.equal((await lies(r.id)).watchStatus, "pushed");
  // Eine Nachbesserung ersetzt eine Einheit, die schon auf der Uhr liegt.
  const tot = await stirbtBei(t, "delete", (u) => {
    u.trainings = erste.trainings;
    u.termine = erste.termine;
    return lies(r.id).then((n) => gw.pushWorkoutToWatch(userId, n));
  });
  assert.deepEqual(tot.liegt(), [], "die Uhr ist in diesem Moment leer");
  assert.equal((await lies(r.id)).watchStatus, "pending_approval", "'Auf der Uhr' waere jetzt falsch, und der Sammel-Push uebersprange die Einheit fuer immer");

  await zehnMinutenSpaeter(r.id);
  const neu = weiter(t, tot);
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(neu.liegt(), [[morgen, "Lauf"]]);
});

// ── Der Athlet aendert waehrenddessen ───────────────────────────────────────

test("verschoben, waehrend der Sammel-Push noch bei der Einheit davor ist: der alte Tag bleibt leer", async (t) => {
  const userId = await konto(t);
  await zeile(userId, { date: heute, title: "Zuerst" });
  const r = await zeile(userId, { title: "Verschoben" });
  let einmal = true;
  const u = uhr(t, {
    create: async () => {
      if (!einmal) return;
      einmal = false;
      await setze(r.id, { date: uebermorgen });
    },
  });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(u.liegt(), [[heute, "Zuerst"]]);
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.watchPushAttempts, n.watchPushError], ["pending_approval", 0, null], "kein Fehlschlag, der naechste Lauf nimmt sie");
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(u.liegt(), [[heute, "Zuerst"], [uebermorgen, "Verschoben"]]);
});

for (const [wann, titel] of [["create", "zwischen Anlegen und Einplanen"], ["schedule", "waehrend des Einplanens"]]) {
  test(`umgeschrieben ${titel}: die alte Fassung wird zurueckgenommen, die neue kommt nach`, async (t) => {
    const userId = await konto(t);
    const r = await zeile(userId);
    let einmal = true;
    const u = uhr(t, {
      [wann]: async () => {
        if (!einmal) return;
        einmal = false;
        await setze(r.id, { title: "Neu gedacht", detail: "30 Min", watchPlan: { ...PLAN, steps: [{ ...PLAN.steps[0], durationMinutes: 30 }] }, durationMin: 30 });
      },
    });
    const e = await gw.pushWorkoutToWatch(userId, r);
    assert.deepEqual([e.ok, e.veraltet], [false, true]);
    assert.deepEqual([u.liegt(), u.trainings.size], [[], 0]);
    const n = await lies(r.id);
    assert.deepEqual([n.watchStatus, n.garminWorkoutId, n.garminScheduleId], ["pending_approval", null, null]);
    await gw.pushEligibleWorkoutsToWatch(userId);
    assert.deepEqual(u.liegt(), [[morgen, "Neu gedacht"]]);
  });
}

test("geloescht waehrend des Pushs: es bleibt nichts auf der Uhr — und was nicht weggeht, ist gemerkt", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId);
  const loesche = () => db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r.id));
  const u = uhr(t, { create: loesche });
  assert.equal((await gw.pushWorkoutToWatch(userId, r)).ok, false);
  assert.deepEqual([u.termine.size, u.trainings.size], [0, 0]);

  const r2 = await zeile(userId);
  const v = uhr(t, {
    schedule: () => db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r2.id)),
    unschedule: () => {
      throw new Error("Garmin request failed (500)");
    },
  });
  await gw.pushWorkoutToWatch(userId, r2);
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
  assert.equal(p.watchOrphans.length, 1, "sonst kennt es niemand mehr");
  assert.ok(v.trainings.has(p.watchOrphans[0].workoutId));
});

test("ruht die Einheit inzwischen, wird sie nicht mehr geschickt", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId);
  const u = uhr(t);
  await setze(r.id, { title: "Ruhetag", watchEligible: false, watchPlan: null });
  assert.equal((await gw.pushWorkoutToWatch(userId, r)).veraltet, true);
  assert.equal(u.log.length, 0);
});

// ── Kennungen gehoeren dem, der sie angelegt hat ────────────────────────────

test("Bearbeiten schreibt keine alte Kennung zurueck, Entfernen loescht keine fremde", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId, { garminWorkoutId: "11", garminScheduleId: "12", watchStatus: "pushed" });
  await repo.setPlannedWorkout(userId, r.date, { day: "Mo", title: "Lauf lang", detail: "60 Min", watchPlan: PLAN, durationMin: 60 });
  const n = await lies(r.id);
  assert.deepEqual([n.garminWorkoutId, n.garminScheduleId, n.watchStatus], ["11", "12", "pending_approval"], "der naechste Push muss das alte finden und ersetzen");

  await repo.vergissUhrTraining(r.id, "99");
  assert.equal((await lies(r.id)).garminWorkoutId, "11", "die Einheit traegt inzwischen ein anderes Training");
  await repo.vergissUhrTraining(r.id, "11");
  assert.equal((await lies(r.id)).garminWorkoutId, null);
});

test("eine Schrittfolge zur alten Fassung ueberschreibt die neue nicht", async (t) => {
  const userId = await konto(t);
  const r = await zeile(userId);
  await setze(r.id, { detail: "ganz anders", watchPlan: null });
  assert.equal(await repo.saveWatchPlan(r.id, PLAN, { title: r.title, detail: r.detail }), false);
  assert.equal((await lies(r.id)).watchPlan, null);
  assert.equal(await repo.saveWatchPlan(r.id, PLAN, { title: r.title, detail: "ganz anders" }), true);
});

test("derselbe Plan in anderer Schreibweise gilt nicht als Aenderung", async (t) => {
  // Falscher Alarm hiesse: die Einheit kaeme NIE auf die Uhr.
  const userId = await konto(t);
  const plan = { steps: [{ target: undefined, durationMinutes: 40.0, stepType: "interval", kind: "single", description: "Müheloser Dauerlauf – «ruhig»" }], sport: "running" };
  const r = await zeile(userId, { title: "Lauf | «Zürich»", detail: "Zeile 1\nZeile 2 | 100 %", watchPlan: plan });
  const u = uhr(t);
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal((await lies(r.id)).watchStatus, "pushed");
  assert.equal(u.liegt().length, 1);
});
