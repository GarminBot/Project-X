// Doppeltag (8.4) und Uhr: das Coach-Werkzeug push_workout_to_watch erreicht
// BEIDE Einheiten eines Tages — und Kraft geht ohne Zielband auf die Uhr.
//
// DER BEFUND (21.09.2026, echtes Konto): an fuenf Doppeltagen in Folge lag
// die Morgeneinheit auf der Uhr, die Abend-Krafteinheit war NIE versucht
// (0 Versuche, kein Fehler). Der Handler las `slot`, das Werkzeug-Schema
// kannte es nicht — unter additionalProperties:false konnte das Modell es
// nie mitgeben. Jeder Aufruf traf die erste Einheit und bat um einen Slot,
// den es nicht gab.
//
// Garmin steht als garminServer.mjs hinter `fetch`; Datenbank, Zeilen,
// Reservierung und Nutzlast sind echt.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { angelegt, garminServer, garminVerbindung, reihenfolge, testUmgebung } from "./garminServer.mjs";

testUmgebung();
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
after(() => db.$client.end?.());
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { executeWatchPushTool, WATCH_PUSH_TOOL } = await import("../lib/watchPushTool.ts");
const gw = await import("../lib/garminWorkouts.ts");

const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 140, max: 148 } },
    { kind: "single", stepType: "interval", durationMinutes: 40, target: { type: "heart_rate", min: 145, max: 155 } },
  ],
};
// Fynn, 14.09.2026: Kraft mit "Puls 80-90" (die % 1RM aus dem Text) an jedem Schritt.
const KRAFT = {
  sport: "strength",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 8, target: { type: "heart_rate", min: 55, max: 65 } },
    {
      kind: "repeat",
      iterations: 3,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 1, description: "Kniebeuge 5 Wdh.", target: { type: "heart_rate", min: 80, max: 90 } },
        { kind: "single", stepType: "rest", durationMinutes: 2.5, description: "Pause" },
      ],
    },
  ],
};

async function testkonto(t) {
  const [u] = await db
    .insert(users)
    .values({ email: `doppeltag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Doppeltag" })
    .returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await db.insert(athleteProfiles).values({ userId: u.id });
  // Garmin verbunden — ohne Verbindung gibt es keinen Push (ohneGarminVerbindung).
  await db.insert(connections).values(await garminVerbindung(u.id));
  return u.id;
}
async function zeile(userId, werte) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "Mi", detail: "Testeinheit", watchEligible: true, watchStatus: "pending_approval", ...werte })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];

test("das Werkzeug-Schema kennt slot — sonst kann das Modell die zweite Einheit nie meinen", () => {
  const slot = WATCH_PUSH_TOOL.input_schema.properties.slot;
  assert.ok(slot, "slot fehlt im Schema");
  assert.deepEqual(slot.enum, ["am", "pm"]);
  assert.equal(WATCH_PUSH_TOOL.input_schema.additionalProperties, false, "die Pruefung gilt nur, weil unbekannte Felder verboten sind");
});

test("Doppeltag ueber das Werkzeug", async (t) => {
  const userId = await testkonto(t);
  const datum = shiftIsoDate(todayIsoZurich(), 1);
  const g = garminServer(t);
  t.beforeEach(() => {
    g.taten.length = 0;
  });

  const am = await zeile(userId, { date: datum, slot: "am", title: "Easy Run Z1/Z2", watchPlan: LAUF });
  const pm = await zeile(userId, { date: datum, slot: "pm", title: "Krafttraining Maximalkraft", watchPlan: KRAFT });

  await t.test("ohne slot gehen BEIDE Einheiten auf die Uhr, und die Antwort nennt beide", async () => {
    const antwort = await executeWatchPushTool(userId, { action: "push", date: datum });
    assert.deepEqual(
      angelegt(g).map((c) => c.workoutName),
      ["Easy Run Z1/Z2", "Krafttraining Maximalkraft"],
      "morgens zuerst, dann abends",
    );
    assert.equal((await lies(am.id)).watchStatus, "pushed");
    assert.equal((await lies(pm.id)).watchStatus, "pushed");
    assert.match(antwort, /"Easy Run Z1\/Z2" \(.*, morgens\) wurde an Garmin gesendet/);
    assert.match(antwort, /"Krafttraining Maximalkraft" \(.*, abends\) wurde an Garmin gesendet/);
    assert.doesNotMatch(antwort, /Sag "slot" mit/, "die alte Bitte um einen Slot, den es nicht gab");
  });

  await t.test("Kraft geht OHNE Zielband auf die Uhr, und der Coach erfaehrt es", async () => {
    const antwort = await executeWatchPushTool(userId, { action: "push", date: datum, slot: "pm" });
    const [kraft] = angelegt(g);
    assert.equal(kraft.sport, "STRENGTH_TRAINING");
    const roh = JSON.stringify(kraft);
    assert.doesNotMatch(roh, /HEART_RATE/, "kein Pulsziel darf an Garmin gehen");
    assert.match(roh, /"Kniebeuge 5 Wdh\."/, "die Uebungsnamen bleiben");
    // Zwei Schritte tragen ein Ziel (Warmup und der Satz im Block) — gezaehlt
    // wird je Schritt, nicht je Durchgang.
    assert.match(antwort, /Hinweis: .*2 Zielwerte entfernt — Krafttraining steuert die Uhr nicht über Puls, Watt oder Pace/);
    // Der Lauf blieb unangetastet: genau EIN Training, und das war die Kraft.
    assert.equal(angelegt(g).length, 1);
  });

  await t.test("mit slot wird die eine ersetzt — erst raeumen, dann anlegen", async () => {
    const [morgens, abends] = [await lies(am.id), await lies(pm.id)];
    await executeWatchPushTool(userId, { action: "push", date: datum, slot: "pm" });
    assert.deepEqual(reihenfolge(g), [`unschedule:${abends.garminScheduleId}`, `delete:${abends.garminWorkoutId}`, "create", "schedule"]);
    assert.equal((await lies(am.id)).garminWorkoutId, morgens.garminWorkoutId, "die Morgeneinheit behaelt ihren Eintrag");
    assert.ok(g.trainings.has(morgens.garminWorkoutId));
  });

  await t.test("ein Slot, den es nicht gibt: die Antwort sagt, was da steht", async () => {
    const [einzel] = [await zeile(userId, { date: shiftIsoDate(datum, 1), slot: "ganztags", title: "Longrun", watchPlan: LAUF })];
    const antwort = await executeWatchPushTool(userId, { action: "push", date: einzel.date, slot: "pm" });
    assert.match(antwort, /keine abends-Einheit — dort steht: "Longrun" \(ganztags\)/);
    assert.equal((await lies(einzel.id)).watchStatus, "pending_approval", "nichts gepusht");
  });

  await t.test("ein Tag mit EINER Einheit antwortet wie bisher, ohne Tagesabschnitt", async () => {
    const tag = shiftIsoDate(datum, 2);
    await zeile(userId, { date: tag, slot: "ganztags", title: "Lockere Grundlage", watchPlan: LAUF });
    const antwort = await executeWatchPushTool(userId, { action: "push", date: tag });
    // Der alte Weg liest nicht zurueck, also behauptet er es auch nicht (R-135).
    assert.equal(antwort, `"Lockere Grundlage" (${tag}) wurde an Garmin gesendet. Zurücklesen war nicht möglich, also sag «gesendet» und nicht «liegt auf der Uhr».`);
  });

  await t.test("remove ohne slot nimmt beide von der Uhr", async () => {
    const [morgens, abends] = [await lies(am.id), await lies(pm.id)];
    const antwort = await executeWatchPushTool(userId, { action: "remove", date: datum });
    assert.deepEqual(reihenfolge(g).filter((x) => x.startsWith("delete")), [`delete:${morgens.garminWorkoutId}`, `delete:${abends.garminWorkoutId}`]);
    assert.deepEqual([...g.trainings.values()].map((x) => x.workoutName), ["Lockere Grundlage"], "nur die Einheit des anderen Tages liegt noch da");
    assert.equal((await lies(am.id)).watchStatus, "pending_approval");
    assert.equal((await lies(pm.id)).watchStatus, "pending_approval");
    assert.match(antwort, /morgens\) wurde von der Uhr entfernt.*abends\) wurde von der Uhr entfernt/);
  });
});

// ── Der gescheiterte Push vom 08.09.2026, ueber den echten Pfad ─────────────
test("power 0-0 laesst den Push nicht mehr scheitern: Schritt ohne Ziel, Verlust gemeldet", async (t) => {
  const userId = await testkonto(t);
  const g = garminServer(t);
  const r = await zeile(userId, {
    date: todayIsoZurich(),
    title: "Krafttraining Maximalkraft",
    watchPlan: {
      sport: "running",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 5, description: "Aufwärmen", target: { type: "power", min: 0, max: 0 } },
        { kind: "single", stepType: "interval", durationMinutes: 15, description: "Squat", target: { type: "heart_rate", min: 140, max: 150 } },
      ],
    },
  });
  const erg = await gw.pushWorkoutToWatch(userId, {
    id: r.id,
    title: r.title,
    detail: r.detail,
    date: r.date,
    watchEligible: true,
    watchPlan: r.watchPlan,
    garminWorkoutId: null,
    garminScheduleId: null,
  });
  assert.equal(erg.ok, true, `Push muss gelingen, war: ${JSON.stringify(erg)}`);
  const [auf, squat] = angelegt(g)[0].segments[0].steps;
  assert.equal(auf.targetType, "OPEN", "der Aufwaerm-Schritt geht ohne Ziel");
  assert.deepEqual([squat.targetType, squat.targetValueLow, squat.targetValueHigh], ["HEART_RATE", 140, 150], "das plausible Ziel bleibt");
  assert.ok(
    erg.verluste?.some((v) => v.art === "ziel-entfaellt" && /Watt 0-0/.test(v.text)),
    `der Verlust muss gemeldet sein: ${JSON.stringify(erg.verluste)}`,
  );
  assert.equal((await lies(r.id)).watchStatus, "pushed");
});
