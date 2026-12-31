// Der Ablauf des Garmin-Pushs (lib/garminWorkouts.ts): Reservierung, erst raeumen dann
// anlegen, Zustand der Zeile, Sammel-Push, Waisen. Die Nutzlast und die Eigenheiten von
// Garmins Antworten prueft uhrTraining.test.mjs.
//
// Echt ist alles bis zum Netz: Datenbank (lokal), Zeilen, Reservierung, Token, Nutzlast.
// Garmin steht als garminServer.mjs hinter `fetch`.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { abgelehnt, angelegt, aufDerUhr, garminServer, garminVerbindung, reihenfolge, testUmgebung, zuViele } from "./garminServer.mjs";

testUmgebung();
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { sonntagDerWoche, wochenplanungAb } = await import("../lib/planFenster.ts");
const gw = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const heute = todayIsoZurich();
const LAUF_PLAN = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 4,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 5 },
  ],
};

let nr = 0;
/** `profil`: Werte fuer das Profil, `meta`: fuer die Garmin-Zeile. */
async function testkonto(t, { profil = {}, meta = {} } = {}) {
  const [u] = await db.insert(users).values({ email: `uhrpush-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "Uhrtest" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await db.insert(athleteProfiles).values({ userId: u.id, ...profil });
  await db.insert(connections).values(await garminVerbindung(u.id, { meta }));
  return u.id;
}
async function zeile(userId, werte) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "Mo", date: heute, detail: "Testeinheit", watchEligible: true, watchPlan: LAUF_PLAN, watchStatus: "pending_approval", ...werte })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
const waisen = async (userId) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0].watchOrphans ?? [];
/** Der Zugang, den Garmin beendet hat: jeder Push scheitert mit diesem Grund, ohne eine Anfrage. */
const BEENDET = { garminBeendetAm: "2026-12-20T08:00:00.000Z" };
const GARMIN_BEENDET = "Garmin hat den Zugang beendet — bitte unter Verbindungen neu mit Garmin verbinden.";

/** Gesendet und zurueckgelesen: nur dann darf jemand «liegt auf der Uhr» sagen. */
const GEPRUEFT = { ok: true, geprueft: true };

test("der Marker zeigt zurueck auf die Planzeile", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  assert.equal(gw.gehoertZurZeile(gw.workoutMarker(id), id), true);
  assert.equal(gw.gehoertZurZeile("irgendein Text", id), false);
  assert.equal(gw.gehoertZurZeile(null, id), false);
});

test("erster Push: anlegen, dann auf den Kalendertag legen; die Zeile ist danach frei und ohne Fehler", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const r = await zeile(userId, { title: "Lauf A" });
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
  assert.deepEqual(reihenfolge(g), ["create", "schedule"]);
  assert.equal(g.taten[1][1].date, heute, "der Kalendertag der Zeile (YYYY-MM-DD, keine Zeitzone)");
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.watchPushError, n.watchPushAttempts, n.watchPushClaimedAt], ["pushed", null, 0, null]);
  assert.deepEqual([[...g.trainings.keys()], [...g.termine.keys()]], [[n.garminWorkoutId], [n.garminScheduleId]]);
  // Ohne den Rueckbezug waere ein Training, dessen Kennung verlorenging, fuer immer eine Leiche (17.09.2026).
  const { description } = angelegt(g)[0];
  assert.ok(gw.gehoertZurZeile(description, r.id), description);
  assert.ok(gw.istVonUns(description), "daran erkennen wir es auch, wenn die Zeile geloescht wurde");
});

test("beim Rahmen (Motocross) schickt der echte Push den Text der Einheit mit", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const detail = "10 Min einfahren, dann 4×12 Min auf der Strecke. Griffe locker halten.";
  const r = await zeile(userId, { title: "Motocross-Training", detail, watchPlan: { sport: "other", nurRahmen: true, steps: [{ kind: "single", stepType: "interval", durationMinutes: 80, description: "Motocross-Training" }] } });
  await gw.pushWorkoutToWatch(userId, r);
  const [{ description }] = angelegt(g);
  assert.ok(description.startsWith(detail), description);
  assert.ok(gw.gehoertZurZeile(description, r.id));
});

test("zweiter Push derselben Zeile: ERST raeumen, DANN neu anlegen — auch wenn Garmin das alte nicht mehr kennt", async (t) => {
  const userId = await testkonto(t);
  for (const kennt of [true, false]) {
    const g = garminServer(t);
    if (kennt) {
      g.trainings.set("77", { workoutName: "alt" });
      g.termine.set("78", { scheduleId: 78, workoutId: 77, date: heute });
    }
    const r = await zeile(userId, { title: "Lauf B", watchStatus: "pushed", garminWorkoutId: "77", garminScheduleId: "78" });
    assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
    assert.deepEqual(reihenfolge(g), ["unschedule:78", "delete:77", "create", "schedule"]);
    assert.deepEqual(aufDerUhr(g), [[heute, "Lauf B"]]);
  }
});

test("die Kennungen kommen aus der Reservierung, nicht vom Aufrufer", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const r = await zeile(userId, { title: "Lauf C", watchStatus: "pushed", garminWorkoutId: "500", garminScheduleId: "501" });
  // Der Aufrufer bringt einen ALTEN Stand mit — geraeumt wird trotzdem, was in der Zeile steht.
  await gw.pushWorkoutToWatch(userId, { ...r, garminWorkoutId: "11", garminScheduleId: "12" });
  assert.deepEqual(reihenfolge(g).slice(0, 2), ["unschedule:501", "delete:500"]);
});

test("laesst sich das alte nicht loeschen, wird nichts angelegt, und die Zeile behaelt seine Kennung", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name) => (name === "DELETE /training-api/workout/v2/#" ? abgelehnt() : null) });
  g.trainings.set("70", { workoutName: "alt" });
  const r = await zeile(userId, { title: "Lauf E", watchStatus: "pushed", garminWorkoutId: "70", garminScheduleId: "71" });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, false);
  assert.match(e.error, /kein zweiter angelegt/);
  assert.deepEqual(reihenfolge(g), ["unschedule:71", "delete:70"], "kein Anlegen nach gescheitertem Raeumen");
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.garminWorkoutId, n.watchPushAttempts], ["push_failed", "70", 1]);
});

test("zu viele Anfragen beim Einplanen: die Zeile scheitert, die halb angelegte Kennung bleibt haengen", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name) => (name === "POST /training-api/schedule/" ? zuViele() : null) });
  const r = await zeile(userId, { title: "Lauf F" });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.deepEqual([e.ok, e.rateLimited], [false, true]);
  assert.match(e.error, /zu viele Anfragen/);
  const n = await lies(r.id);
  assert.equal(n.watchStatus, "push_failed");
  assert.deepEqual([...g.trainings.keys()], [n.garminWorkoutId], "das angelegte Training ist bekannt — der naechste Versuch raeumt es");
  assert.deepEqual([n.garminScheduleId, n.watchPushAttempts], [null, 1]);
});

test("beendeter Zugang: Klartext an der Zeile, keine Anfrage an Garmin", async (t) => {
  const userId = await testkonto(t, { meta: BEENDET });
  const g = garminServer(t);
  const r = await zeile(userId, { title: "Lauf G" });
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: false, error: GARMIN_BEENDET });
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.watchPushError, n.watchPushAttempts], ["push_failed", GARMIN_BEENDET, 1]);
  // Im Sammel-Push ebenso: jede faellige Zeile bekommt den Grund.
  const zweite = await zeile(userId, { title: "Erste" });
  await gw.pushEligibleWorkoutsToWatch(userId);
  const z = await lies(zweite.id);
  assert.deepEqual([z.watchStatus, z.watchPushError], ["push_failed", GARMIN_BEENDET]);
  // Entfernen geht nicht: der Eintrag liegt vermutlich noch auf der Uhr, also bleibt der Status ehrlich.
  const liegt = await zeile(userId, { title: "Lauf J", watchStatus: "pushed", garminWorkoutId: "95", garminScheduleId: "96" });
  assert.equal((await gw.removeWorkoutFromWatch(userId, liegt)).ok, false);
  const j = await lies(liegt.id);
  assert.deepEqual([j.watchStatus, j.garminWorkoutId, j.watchPushError], ["pushed", "95", GARMIN_BEENDET]);
  assert.deepEqual(g.log, []);
});

test("nicht uhr-tauglich: Absage ohne eine Anfrage, Zeile auf push_failed", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const r = await zeile(userId, { title: "Fussball (fix)", watchEligible: false, watchPlan: null, watchStatus: "none" });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, false);
  assert.match(e.error, /nicht für die Uhr vorgesehen/);
  assert.deepEqual(g.log, []);
  assert.equal((await lies(r.id)).watchStatus, "push_failed");
});

test("von der Uhr entfernen: erst der Termin, dann das Training — auch wenn Garmin beides nicht mehr kennt", async (t) => {
  const userId = await testkonto(t);
  for (const kennt of [true, false]) {
    const g = garminServer(t);
    if (kennt) {
      g.trainings.set("80", { workoutName: "alt" });
      g.termine.set("81", { scheduleId: 81, workoutId: 80, date: heute });
    }
    const r = await zeile(userId, { title: "Lauf H", watchStatus: "pushed", garminWorkoutId: "80", garminScheduleId: "81" });
    assert.deepEqual(await gw.removeWorkoutFromWatch(userId, r), { ok: true });
    assert.deepEqual(reihenfolge(g), ["unschedule:81", "delete:80"]);
    const n = await lies(r.id);
    assert.deepEqual([n.watchStatus, n.garminWorkoutId, n.garminScheduleId, n.watchPushError], ["pending_approval", null, null, null]);
  }
});

test("zwei gleichzeitige Pushes derselben Zeile legen genau EIN Training an", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t, { stoere: (name) => (name === "POST /workoutportal/workout/v2" ? new Promise((r) => setTimeout(r, 300)) : null) });
  const r = await zeile(userId, { title: "Lauf K" });
  const beide = await Promise.all([gw.pushWorkoutToWatch(userId, r), gw.pushWorkoutToWatch(userId, r)]);
  // DIE INVARIANTE ist "genau ein Training", nicht "genau ein Verlierer". Ueberholen sich die
  // beiden nicht (unter Last liegen mehr als die 300 ms dazwischen), sieht der zweite die Zeile
  // schon auf "pushed" und meldet ok, OHNE anzulegen — auch das ist richtig.
  assert.equal(angelegt(g).length, 1);
  for (const e of beide) if (!e.ok) assert.match(e.error, /gerade schon auf die Uhr/);
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.garminWorkoutId], ["pushed", [...g.trainings.keys()][0]]);
});

test("Sammel-Push: nur das 7-Tage-Fenster, 'pushed' ueberspringen, Fehlversuche bis zur Grenze wiederholen", async (t) => {
  const g = garminServer(t);
  // Seit dem 12.11.2026 endet das Fenster auch am genau geplanten Teil (lib/planFenster.ts). Hier
  // reicht der bis zum naechsten Sonntag — der Anker liegt nach Sonntag 18 Uhr, wie nach der
  // Wochenplanung —, damit an jedem Wochentag die sieben Tage die Grenze sind.
  const konto = await testkonto(t, { profil: { planLastRegeneratedAt: wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1)) } });
  const f = (d) => shiftIsoDate(heute, d);
  const a = await zeile(konto, { date: f(0), title: "Tag0" });
  const b = await zeile(konto, { date: f(1), title: "Tag1 schon oben", watchStatus: "pushed", garminWorkoutId: "10", garminScheduleId: "20" });
  const c = await zeile(konto, { date: f(2), title: "Tag2 ausgeschoepft", watchStatus: "push_failed", watchPushAttempts: 5 });
  const d = await zeile(konto, { date: f(3), title: "Tag3 nochmal", watchStatus: "push_failed", watchPushAttempts: 1, garminWorkoutId: "33", garminScheduleId: null });
  const e = await zeile(konto, { date: f(6), title: "Tag6 Rand" });
  const draussen = [await zeile(konto, { date: f(7), title: "Tag7 draussen" }), await zeile(konto, { date: f(-1), title: "gestern" })];
  await gw.pushEligibleWorkoutsToWatch(konto);
  assert.deepEqual(aufDerUhr(g).sort(), [[f(0), "Tag0"], [f(3), "Tag3 nochmal"], [f(6), "Tag6 Rand"]]);
  assert.ok(reihenfolge(g).includes("delete:33"), "die alte Kennung von Tag3 wurde nicht abgeraeumt");
  for (const z of [a, d, e]) assert.equal((await lies(z.id)).watchStatus, "pushed", `${z.title} nicht gepusht`);
  assert.equal((await lies(b.id)).garminWorkoutId, "10", "eine gepushte Zeile wird nicht angefasst");
  const n = await lies(c.id);
  assert.deepEqual([n.watchStatus, n.watchPushAttempts], ["push_failed", 5]);
  for (const z of draussen) assert.equal((await lies(z.id)).watchStatus, "pending_approval", `${z.title} liegt ausserhalb des Fensters`);
});

test("Sammel-Push: die Vorschau-Woche geht nie auf die Uhr, auch innerhalb der sieben Tage", async (t) => {
  // Ohne Wochenplanung (kein Anker) ist der Plan genau bis zu DIESEM Sonntag; ab Montag steht nur
  // die Vorschau, die am Sonntagabend neu geplant wird.
  const g = garminServer(t);
  const konto = await testkonto(t);
  const sonntag = sonntagDerWoche(heute);
  await zeile(konto, { title: "Heute" });
  if (sonntag !== heute) await zeile(konto, { date: sonntag, title: "Sonntag" });
  const montag = await zeile(konto, { date: shiftIsoDate(sonntag, 1), title: "Vorschau Montag" });
  await gw.pushEligibleWorkoutsToWatch(konto);
  assert.deepEqual(aufDerUhr(g).sort(), [[heute, "Heute"], ...(sonntag !== heute ? [[sonntag, "Sonntag"]] : [])]);
  assert.equal((await lies(montag.id)).watchStatus, "pending_approval", "die Vorschau liegt auf der Uhr");
});

test("Sammel-Push hoert auf, sobald Garmin um eine Pause bittet", async (t) => {
  const g = garminServer(t, { stoere: (name) => (name === "POST /training-api/schedule/" ? zuViele() : null) });
  const konto = await testkonto(t, { profil: { planLastRegeneratedAt: wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1)) } });
  await zeile(konto, { title: "Erste" });
  await zeile(konto, { date: shiftIsoDate(heute, 1), title: "Zweite" });
  await gw.pushEligibleWorkoutsToWatch(konto);
  assert.equal(angelegt(g).length, 1, "nach einem 429 darf kein weiteres Training angelegt werden");
});

test("Aufraeumen vor der Neuplanung: jede Zeile mit Kennungen wird abgeraeumt", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  await gw.removeStaleWatchEntries(userId, [
    { garminWorkoutId: "10", garminScheduleId: "11" },
    { garminWorkoutId: null, garminScheduleId: null },
    { garminWorkoutId: "12", garminScheduleId: null },
  ]);
  assert.deepEqual(reihenfolge(g), ["unschedule:11", "delete:10", "delete:12"]);
  assert.deepEqual(await waisen(userId), []);
});

test("Aufraeumen ohne Zugang: die Kennungen warten, bis Garmin wieder verbunden ist", async (t) => {
  const userId = await testkonto(t, { meta: BEENDET });
  const g = garminServer(t);
  await gw.removeStaleWatchEntries(userId, [{ garminWorkoutId: "20", garminScheduleId: "21" }]);
  assert.deepEqual(await waisen(userId), [{ workoutId: "20", scheduleId: "21" }]);
  assert.equal(await gw.raeumeWatchWaisen(userId), 0);
  assert.equal((await waisen(userId)).length, 1);
  // Neu verbunden: was Garmin nicht mehr kennt, zaehlt als erledigt.
  await db.delete(connections).where(eq(connections.userId, userId));
  await db.insert(connections).values(await garminVerbindung(userId));
  assert.equal(await gw.raeumeWatchWaisen(userId), 1);
  assert.deepEqual(reihenfolge(g), ["unschedule:21", "delete:20"]);
  assert.deepEqual(await waisen(userId), []);
});
