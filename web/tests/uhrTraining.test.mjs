// Trainings auf die Uhr ueber Garmins offizielle Training API:
// die Nutzlast (lib/uhr/garminTraining.ts) und der ganze Weg von der Planzeile
// bis zum Termin (lib/garminWorkouts.ts, lib/garminTraining.ts).
//
// Garmin ist hier ein kleiner nachgestellter Server hinter `fetch`, der Buch
// fuehrt: am Ende zaehlt, was auf der Uhr LIEGT, nicht was wir gerufen haben.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { baueTraining, einfacherVerlust, findeUebungOffiziell, MAX_SCHRITTE, trainingVerluste } = await import("../lib/uhr/garminTraining.ts");
const { holeKalenderTag } = await import("../lib/garminKalender.ts");
const gw = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const ID = "11111111-1111-4111-8111-111111111111";
const schritte = (t) => t.segments[0].steps;

const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat", iterations: 4, description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 0.5, target: { type: "power", min: 200, max: 250 } },
  ],
};
const KRAFT = {
  sport: "strength",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 5, description: "Armkreisen" },
    {
      kind: "repeat", iterations: 3,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 1, description: "Bankdrücken 8 Wdh.", reps: 8, gewichtKg: 60 },
        { kind: "single", stepType: "recovery", durationMinutes: 1.5 },
      ],
    },
    {
      kind: "repeat", iterations: 2,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 0.75, description: "Plank" },
        { kind: "single", stepType: "rest", durationMinutes: 1 },
      ],
    },
  ],
};
const SCHWIMMEN = {
  sport: "swimming",
  steps: [
    { kind: "single", stepType: "warmup", distanceMeters: 300, description: "Einschwimmen locker", target: { type: "heart_rate", min: 110, max: 130 } },
    {
      kind: "repeat", iterations: 6,
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 100, description: "Kraul zügig", target: { type: "pace", min: 18, max: 20 } },
        { kind: "single", stepType: "rest", durationMinutes: 0.5 },
      ],
    },
    { kind: "single", stepType: "interval", durationMinutes: 0.5, description: "Sprint" },
    { kind: "single", stepType: "cooldown", distanceMeters: 200, description: "Rücken" },
  ],
};

// ── Die Nutzlast ────────────────────────────────────────────────────────────

test("Laufen: Schritte durchnummeriert, Ziele in Garmins Einheiten, Marker auf die Planzeile", () => {
  const t = baueTraining("Intervalle 4x800", LAUF, ID);
  assert.deepEqual(
    { ...t, segments: undefined },
    {
      workoutName: "Intervalle 4x800", description: `Von deinem AI-Coach geplant. [ref:${ID}]`, sport: "RUNNING", poolLength: null, poolLengthUnit: null,
      workoutProvider: "Sniixx Coach", workoutSourceId: "Sniixx Coach", isSessionTransitionEnabled: false, segments: undefined,
    },
  );
  assert.ok(t.workoutProvider.length <= 20);
  assert.equal(t.segments.length, 1);
  assert.equal(t.segments[0].sport, "RUNNING");
  const [auf, block, aus] = schritte(t);
  assert.deepEqual(auf, { type: "WorkoutStep", stepOrder: 1, intensity: "WARMUP", description: null, durationType: "TIME", durationValue: 600, targetType: "HEART_RATE", targetValueLow: 120, targetValueHigh: 140 });
  assert.deepEqual({ ...block, steps: undefined }, { type: "WorkoutRepeatStep", stepOrder: 2, description: "Hauptsatz", repeatType: "REPEAT_UNTIL_STEPS_CMPLT", repeatValue: 4, skipLastRestStep: false, steps: undefined });
  assert.deepEqual(block.steps, [
    // 4:30/km ist die langsamere Pace und damit der UNTERE Wert in m/s.
    { type: "WorkoutStep", stepOrder: 3, intensity: "INTERVAL", description: null, durationType: "DISTANCE", durationValue: 800, durationValueType: "METER", targetType: "PACE", targetValueLow: 3.7037, targetValueHigh: 4.1667 },
    { type: "WorkoutStep", stepOrder: 4, intensity: "RECOVERY", description: null, durationType: "TIME", durationValue: 120, targetType: "OPEN" },
  ]);
  assert.equal(aus.stepOrder, 5);
  assert.deepEqual([aus.targetType, aus.targetValueLow, aus.targetValueHigh, aus.durationValue], ["POWER", 200, 250, 30]);
  assert.deepEqual(trainingVerluste(LAUF), []);
});

test("Kraft: Uebung, Wiederholungen und Gewicht; die Pause zwischen zwei Uebungen bleibt", () => {
  const [auf, bank, plank] = schritte(baueTraining("Kraft", KRAFT, ID));
  assert.equal(auf.exerciseCategory, undefined, "Armkreisen fuehrt die Training API nicht — der Name steht in der Notiz");
  assert.equal(auf.description, "Armkreisen");
  assert.deepEqual(bank.steps[0], {
    type: "WorkoutStep", stepOrder: 3, intensity: "ACTIVE", description: "Bankdrücken 8 Wdh.", durationType: "REPS", durationValue: 8, targetType: "OPEN",
    exerciseCategory: "BENCH_PRESS", exerciseName: "BARBELL_BENCH_PRESS", weightValue: 60, weightDisplayUnit: "KILOGRAM",
  });
  assert.deepEqual([bank.steps[1].intensity, bank.steps[1].durationValue], ["REST", 90]);
  assert.equal(bank.skipLastRestStep, false, "danach kommt noch eine Uebung");
  assert.equal(plank.skipLastRestStep, true, "danach kommt nichts mehr");
  assert.deepEqual([plank.steps[0].durationType, plank.steps[0].durationValue, plank.steps[0].exerciseName], ["TIME", 45, "PLANK"]);
  // Zweiter Versuch: dieselben Schritte als Zeit, ohne alles, was Garmin stoeren koennte.
  const einfach = JSON.stringify(baueTraining("Kraft", KRAFT, ID, { einfach: true }));
  assert.doesNotMatch(einfach, /exercise|weight|REPS/);
  assert.match(einfach, /Bankdrücken 8 Wdh\./);
  assert.equal(einfacherVerlust(KRAFT).art, "uebung");
});

test("die Uebungsnamen, die Garmins Liste nicht kennt, sind ersetzt", () => {
  assert.deepEqual(findeUebungOffiziell("Kreuzheben"), { category: "DEADLIFT", exerciseName: "BARBELL_DEADLIFT" });
  assert.deepEqual(findeUebungOffiziell("Bird Dog"), { category: "HIP_STABILITY", exerciseName: "QUADRUPED" });
  assert.equal(findeUebungOffiziell("Beinschwingen"), null);
  assert.deepEqual(findeUebungOffiziell("Kniebeuge"), { category: "SQUAT", exerciseName: "SQUAT" });
  assert.match(trainingVerluste({ sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description: "Armkreisen" }] })[0].text, /Armkreisen/);
});

test("Schwimmen: Pace als zweites Ziel, Pausen im Becken, keine Pause geht verloren", () => {
  const t = baueTraining("Schwimmen", SCHWIMMEN, ID);
  assert.deepEqual([t.sport, t.poolLength, t.poolLengthUnit], ["LAP_SWIMMING", null, "METER"]);
  const [ein, block, pause, sprint, aus] = schritte(t);
  assert.deepEqual([ein.targetType, ein.targetValueLow, ein.strokeType], [null, undefined, null], "Puls kennt das Becken nicht");
  assert.equal(block.skipLastRestStep, true);
  assert.deepEqual([block.steps[0].secondaryTargetType, block.steps[0].secondaryTargetValueLow, block.steps[0].strokeType], ["PACE_ZONE", 0.8772, "FREESTYLE"]);
  assert.deepEqual([block.steps[1].durationType, block.steps[1].durationValue, block.steps[1].intensity], ["FIXED_REST", 30, "REST"]);
  assert.deepEqual([pause.durationType, pause.durationValue, pause.stepOrder], ["FIXED_REST", 30, 5], "die letzte Pause laesst die Uhr im Block weg, deshalb steht sie danach");
  assert.deepEqual([sprint.durationType, sprint.description], ["OPEN", "30 s Sprint"], "unter einer Minute gibt es keinen Zeitschritt");
  assert.equal(aus.strokeType, "BACKSTROKE");
  // Dieselbe Pace, vom Modell je 100 m geschrieben.
  const je100 = baueTraining("S", { sport: "swimming", steps: [{ kind: "single", stepType: "interval", distanceMeters: 100, target: { type: "pace", min: 1.8, max: 2 } }] }, ID);
  assert.equal(schritte(je100)[0].secondaryTargetValueLow, 0.8772);
  assert.equal(baueTraining("S", SCHWIMMEN, ID, { einfach: true }).poolLengthUnit, null, "ohne Pace keine Laengeneinheit");
  assert.match(trainingVerluste(SCHWIMMEN)[0].text, /keine Puls-Vorgabe/);
});

test("Schwimmen: eine geschwommene Pause am Ende des Blocks steht nicht ein zweites Mal danach", () => {
  const plan = (pause) => ({
    sport: "swimming",
    steps: [
      { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", distanceMeters: 100 }, { kind: "single", ...pause }] },
      { kind: "single", stepType: "interval", distanceMeters: 200 },
    ],
  });
  for (const stepType of ["recovery", "rest"]) {
    const s = schritte(baueTraining("S", plan({ stepType, distanceMeters: 50, description: "locker" }), ID));
    assert.deepEqual(s.map((x) => x.type), ["WorkoutRepeatStep", "WorkoutStep"], stepType);
    assert.deepEqual([s[0].steps[1].durationType, s[0].steps[1].durationValue, s[0].steps[1].intensity], ["DISTANCE", 50, "RECOVERY"], "als Ruhe liesse die Uhr sie weg");
  }
  // Die Pause auf Zeit laesst die Uhr weg, also steht sie danach.
  assert.equal(schritte(baueTraining("S", plan({ stepType: "rest", durationMinutes: 0.5 }), ID)).length, 3);
});

test("Arten, die Garmin nicht fuehrt, gehen unter der naechsten — und das steht dabei", () => {
  const plan = (sport) => ({ sport, steps: [{ kind: "single", stepType: "interval", durationMinutes: 60, target: { type: "heart_rate", min: 110, max: 130 } }] });
  for (const [sport, art, statt] of [["hiking", "RUNNING", "Laufen"], ["rowing", "CARDIO_TRAINING", "Cardio"], ["yoga", "YOGA", null], ["cycling", "CYCLING", null]]) {
    const t = baueTraining("X", plan(sport), ID);
    assert.equal(t.sport, art, sport);
    assert.equal(schritte(t)[0].intensity, "ACTIVE", "eine einzelne Belastung ist kein Intervall");
    assert.equal(schritte(t)[0].targetType, "HEART_RATE");
    assert.equal(trainingVerluste(plan(sport))[0]?.text.includes(`«${statt}»`) ?? false, statt != null, sport);
  }
});

test("Grenzfaelle: ein Block mit einer Runde, zu viele Schritte, keine Schritte, lange Texte, kaputte Ziele", () => {
  const s = (mehr = {}) => ({ kind: "single", stepType: "interval", durationMinutes: 1, ...mehr });
  assert.deepEqual(schritte(baueTraining("X", { sport: "running", steps: [{ kind: "repeat", iterations: 1, steps: [s(), s()] }] }, ID)).map((x) => [x.type, x.stepOrder]), [["WorkoutStep", 1], ["WorkoutStep", 2]]);
  assert.equal(schritte(baueTraining("X", { sport: "running", steps: Array(MAX_SCHRITTE).fill(s()) }, ID)).length, MAX_SCHRITTE);
  assert.throws(() => baueTraining("X", { sport: "running", steps: Array(MAX_SCHRITTE + 1).fill(s()) }, ID), /höchstens 100/);
  assert.throws(() => baueTraining("X", { sport: "running", steps: [] }, ID), /keine Schritte/);
  assert.throws(() => baueTraining("X", { sport: "running", steps: [{ kind: "single", stepType: "interval" }] }, ID), /Schritt 1/);
  const lang = baueTraining("t".repeat(200), { sport: "running", steps: [s({ description: "d".repeat(900), target: { type: "power", min: 0, max: 200 } })] }, ID);
  assert.equal(lang.workoutName.length, 80);
  assert.equal(schritte(lang)[0].description.length, 512);
  assert.equal(schritte(lang)[0].targetType, "OPEN", "ein Ziel mit 0 laesst den Schritt nicht scheitern");
  assert.equal(einfacherVerlust({ sport: "running", steps: [s()] }), null, "ohne Ziele gibt es nichts wegzulassen");
});

// ── Der ganze Weg ───────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
/** Garmin, nachgestellt: eine Bibliothek und ein Kalender. `stoere` greift vor jeder Antwort ein. */
function garmin(t, { rechte = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"], stoere = () => null, terminAntwort = (id) => id } = {}) {
  const g = { trainings: new Map(), termine: new Map(), log: [], naechste: 1000 };
  t.after(() => {
    globalThis.fetch = echtesFetch;
    delete globalThis.__garminSitzung;
  });
  // Die Sitzung des alten Wegs darf bei einer offiziellen Verbindung nie gebraucht werden.
  globalThis.__garminSitzung = async () => {
    throw new Error("alter Weg benutzt");
  };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    assert.equal(u.origin, "https://apis.garmin.com");
    assert.equal(init.headers.Authorization, "Bearer zugang");
    const methode = init.method ?? "GET";
    const name = `${methode} ${u.pathname.replace(/\d{3,}/, "#")}`;
    g.log.push(name);
    const rumpf = init.body ? JSON.parse(init.body) : null;
    const id = u.pathname.split("/").pop();
    const tu = () => {
      if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: rechte });
      if (name === "POST /workoutportal/workout/v2") {
        const neu = ++g.naechste;
        g.trainings.set(String(neu), rumpf);
        return Response.json({ ...rumpf, workoutId: neu });
      }
      if (name === "POST /training-api/schedule/") {
        assert.equal(typeof rumpf.workoutId, "number");
        const neu = ++g.naechste;
        g.termine.set(String(neu), { scheduleId: neu, workoutId: rumpf.workoutId, date: rumpf.date });
        return Response.json(terminAntwort(neu));
      }
      if (u.pathname === "/training-api/schedule") return Response.json([...g.termine.values()].filter((x) => x.date >= u.searchParams.get("startDate") && x.date <= u.searchParams.get("endDate")));
      const wo = u.pathname.includes("/schedule/") ? g.termine : g.trainings;
      if (!wo.has(id)) return Response.json({ errorMessage: "not yours" }, { status: g.wegStatus ?? 404 });
      if (methode === "DELETE") return wo.delete(id), new Response(null, { status: 204 });
      return Response.json(wo.get(id));
    };
    return (await stoere(name, g.log.filter((x) => x === name).length, tu, rumpf)) ?? tu();
  };
  return g;
}
let nr = 0;
async function konto(t, { meta = {} } = {}) {
  const [u] = await db.insert(users).values({ email: `utr-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "U" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  await db.insert(connections).values({
    userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"), expiresAt: new Date(Date.now() + 86_400_000),
    externalId: `g-${nr}`, meta: { weg: "offiziell", garminRechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"], ...meta },
  });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  return u.id;
}
const heute = todayIsoZurich();
async function zeile(userId, werte = {}) {
  const [r] = await db.insert(plannedWorkouts).values({ userId, day: "Mo", date: heute, title: "Lauf", detail: "Test", watchEligible: true, watchPlan: LAUF, watchStatus: "pending_approval", ...werte }).returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
const aufDerUhr = (g) => [...g.termine.values()].map((x) => [x.date, g.trainings.get(String(x.workoutId))?.workoutName]);

test("schicken, neu schicken, entfernen: auf der Uhr liegt immer genau eines, am Ende keines", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true });
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  let n = await lies(r.id);
  assert.equal(n.watchStatus, "pushed");
  assert.equal(g.termine.get(n.garminScheduleId).workoutId, Number(n.garminWorkoutId));
  assert.equal(gw.markerRef(g.trainings.get(n.garminWorkoutId).description), r.id);

  // Der Push haelt einen alten Stand in der Hand: er legt nichts an, das Bisherige bleibt.
  await db.update(plannedWorkouts).set({ title: "Lauf neu", watchStatus: "pending_approval" }).where(eq(plannedWorkouts.id, r.id));
  assert.equal((await gw.pushWorkoutToWatch(userId, n)).veraltet, true);
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, await lies(r.id)), { ok: true });
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf neu"]]);
  assert.equal(g.trainings.size, 1, "auch in der Bibliothek bleibt nichts liegen");

  n = await lies(r.id);
  assert.deepEqual(await gw.removeWorkoutFromWatch(userId, n), { ok: true });
  assert.deepEqual([g.termine.size, g.trainings.size], [0, 0]);
  assert.equal((await lies(r.id)).watchStatus, "pending_approval");
});

test("Garmin faellt kurz aus: der Athlet merkt nichts", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, { stoere: (name, mal) => (mal === 1 && name.startsWith("POST") ? new Response("", { status: 503 }) : null) });
  const r = await zeile(userId);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true });
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
});

test("die Antwort aufs Einplanen geht verloren: kein zweites Training am selben Tag", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, {
    // Garmin fuehrt es aus, aber die Leitung reisst vor der Antwort ab.
    stoere: (name, mal, tu) => {
      if (name !== "POST /training-api/schedule/" || mal > 1) return null;
      tu();
      throw new TypeError("fetch failed");
    },
  });
  const r = await zeile(userId);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true });
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  assert.equal(g.log.filter((x) => x === "POST /training-api/schedule/").length, 1);
  assert.ok((await lies(r.id)).garminScheduleId, "die Termin-Kennung wurde nachgesehen");
});

test("Garmin nennt die Termin-Kennung nicht: sie wird im Kalender nachgesehen", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, { terminAntwort: () => ({}) });
  const r = await zeile(userId);
  await gw.pushWorkoutToWatch(userId, r);
  assert.ok(g.termine.has((await lies(r.id)).garminScheduleId));
});

test("der Athlet hat das Training selbst geloescht: das naechste kommt trotzdem — egal, wie Garmin absagt", async (t) => {
  for (const status of [400, 403, 404]) {
    const userId = await konto(t);
    const g = garmin(t);
    g.wegStatus = status;
    const r = await zeile(userId, { watchStatus: "pushed", garminWorkoutId: "501", garminScheduleId: "502" });
    assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true }, `Status ${status}`);
    assert.equal(aufDerUhr(g).length, 1);
  }
});

test("laesst sich das alte nicht loeschen, obwohl es noch da ist, kommt kein zweites dazu", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, { stoere: (name) => (name === "DELETE /training-api/workout/v2/#" ? Response.json({ errorMessage: "locked" }, { status: 400 }) : null) });
  g.trainings.set("601", { workoutName: "alt" });
  const r = await zeile(userId, { watchStatus: "pushed", garminWorkoutId: "601", garminScheduleId: null });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, false);
  assert.match(e.error, /kein zweiter angelegt/);
  assert.equal(g.trainings.size, 1);
});

test("lehnt Garmin gerade ALLES ab, gilt das alte Training nicht als geloescht", async (t) => {
  const userId = await konto(t);
  let gesperrt = true;
  const g = garmin(t, { stoere: (name) => (gesperrt && !name.endsWith("/user/permissions") ? new Response("", { status: 403 }) : null) });
  g.trainings.set("611", { workoutName: "alt" });
  g.termine.set("612", { scheduleId: 612, workoutId: 611, date: heute });
  const r = await zeile(userId, { watchStatus: "pushed", garminWorkoutId: "611", garminScheduleId: "612" });
  assert.equal((await gw.pushWorkoutToWatch(userId, r)).ok, false);
  const n = await lies(r.id);
  assert.deepEqual([n.garminWorkoutId, n.garminScheduleId], ["611", "612"], "ohne die Kennungen laege es fuer immer auf der Uhr");
  // Beim Entfernen und Aufraeumen ist es am schlimmsten: danach kennt sie niemand mehr.
  assert.equal((await gw.removeWorkoutFromWatch(userId, n)).ok, false);
  assert.equal((await lies(r.id)).garminWorkoutId, "611");
  await gw.removeStaleWatchEntries(userId, [n]);
  assert.equal(await gw.raeumeWatchWaisen(userId), 0);
  const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
  assert.equal(p.watchOrphans.length, 1);
  gesperrt = false;
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, n), { ok: true });
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
});

test("lehnt Garmin die Ziele ab, kommt die Einheit ohne sie — und der Athlet erfaehrt es", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, {
    stoere: (name, _mal, _tu, rumpf) =>
      name === "POST /workoutportal/workout/v2" && JSON.stringify(rumpf).includes('"HEART_RATE"') ? Response.json({ errorMessage: "invalid target" }, { status: 400 }) : null,
  });
  const r = await zeile(userId);
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, true);
  assert.match(e.verluste[0].text, /ohne Puls-, Watt- und Pace-Vorgabe/);
  assert.equal(aufDerUhr(g).length, 1);
});

test("eine unbrauchbare Struktur loescht das bisherige Training nicht", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  g.trainings.set("701", { workoutName: "alt" });
  g.termine.set("702", { scheduleId: 702, workoutId: 701, date: heute });
  const r = await zeile(userId, { watchPlan: { sport: "running", steps: Array(120).fill({ kind: "single", stepType: "interval", durationMinutes: 1 }) }, watchStatus: "pushed", garminWorkoutId: "701", garminScheduleId: "702" });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, false);
  assert.match(e.error, /höchstens 100/);
  assert.deepEqual(aufDerUhr(g), [[heute, "alt"]]);
});

test("Freigabe ausgeschaltet: klare Antwort, und nach dem Einschalten geht es von selbst", async (t) => {
  const userId = await konto(t, { meta: { garminRechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT"] } });
  garmin(t, { rechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT"] });
  const r = await zeile(userId);
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, false);
  assert.match(e.error, /Garmin Connect bei den verbundenen Apps/);
  assert.equal((await lies(r.id)).watchStatus, "push_failed");
  // Der gemerkte Stand ist alt: der Athlet hat sie inzwischen eingeschaltet.
  const g = garmin(t);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, await lies(r.id)), { ok: true });
  assert.equal(aufDerUhr(g).length, 1);
});

test("Garmins eigene Absage 412 sagt dasselbe, 401 schickt zum Neuverbinden", async (t) => {
  const userId = await konto(t);
  let status = 412;
  garmin(t, { stoere: (name) => (name.startsWith("POST") ? new Response("", { status }) : null) });
  const r = await zeile(userId);
  assert.match((await gw.pushWorkoutToWatch(userId, r)).error, /Empfang von Trainings ausgeschaltet/);
  status = 401;
  assert.match((await gw.pushWorkoutToWatch(userId, r)).error, /neu mit Garmin verbinden/);
});

test("zu viele Anfragen: kurz warten und weiter; bei langer Pause aufhoeren", async (t) => {
  const userId = await konto(t);
  let warten = "1";
  const g = garmin(t, { stoere: (name, mal) => (name === "POST /workoutportal/workout/v2" && (mal === 1 || warten === "600") ? new Response("", { status: 429, headers: { "retry-after": warten } }) : null) });
  const r = await zeile(userId);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true });
  warten = "600";
  const r2 = await zeile(userId, { title: "Zweite", date: shiftIsoDate(heute, 1) });
  const vorher = Date.now();
  const e = await gw.pushWorkoutToWatch(userId, r2);
  assert.deepEqual([e.ok, e.rateLimited], [false, true]);
  assert.ok(Date.now() - vorher < 3000);
  assert.equal(aufDerUhr(g).length, 1);
});

test("Waisen: was beim Umplanen nicht geloescht werden konnte, wird nachgeholt", async (t) => {
  const userId = await konto(t);
  let kaputt = true;
  const g = garmin(t, { stoere: (name) => (kaputt && name.startsWith("DELETE") ? new Response("", { status: 429, headers: { "retry-after": "600" } }) : null) });
  g.trainings.set("801", { workoutName: "alt" });
  g.termine.set("802", { scheduleId: 802, workoutId: 801, date: heute });
  await gw.removeStaleWatchEntries(userId, [{ garminWorkoutId: "801", garminScheduleId: "802" }]);
  assert.equal(g.termine.size, 1);
  kaputt = false;
  assert.equal(await gw.raeumeWatchWaisen(userId), 1);
  assert.deepEqual([g.termine.size, g.trainings.size], [0, 0]);
});

test("der Uhr-Kalender eines Tages: eigenes, Altlast und Fremdes auseinandergehalten", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  await gw.pushWorkoutToWatch(userId, r);
  g.trainings.set("901", { workoutName: "Vergessen", description: gw.WORKOUT_MARKER, sport: "RUNNING" });
  g.termine.set("902", { scheduleId: 902, workoutId: 901, date: heute });
  g.trainings.set("903", { workoutName: "Vom Verein", sport: "CYCLING" });
  g.termine.set("904", { scheduleId: 904, workoutId: 903, date: heute });
  g.termine.set("905", { scheduleId: 905, workoutId: 903, date: shiftIsoDate(heute, 1) });
  const tag = await holeKalenderTag(userId, heute);
  assert.deepEqual(tag.map((e) => [e.titel, e.herkunft]).sort(), [["Lauf", "unser"], ["Vergessen", "altlast"], ["Vom Verein", "fremd"]]);
  const alt = tag.find((e) => e.herkunft === "altlast");
  assert.deepEqual([alt.workoutId, alt.scheduleId, alt.sportart], ["901", "902", "running"]);
  assert.deepEqual(await gw.entferneAusKalender(userId, alt.scheduleId), { ok: true });
  assert.deepEqual(await gw.deleteGarminWorkoutById(userId, "901", "902"), { ok: true }, "schon ausgeplant ist kein Fehler");
  assert.equal(g.trainings.has("901"), false);
});
