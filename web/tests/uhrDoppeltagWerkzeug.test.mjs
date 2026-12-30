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
// Der Garmin-SDK ist eine aufzeichnende Attrappe (globalThis.__garminSitzung,
// tests/hook.mjs); Datenbank, Zeilen, Reservierung und Payload-Bau sind echt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { resetGarminSportTypeCache } = await import("../lib/garminSportTypes.ts");
const { executeWatchPushTool, WATCH_PUSH_TOOL } = await import("../lib/watchPushTool.ts");
const gw = await import("../lib/garminWorkouts.ts");

function attrappe() {
  const log = [];
  let naechsteId = 100;
  return {
    log,
    workouts: {
      async getTypes() {
        log.push(["getTypes"]);
        return {
          workoutSportTypes: [
            { sportTypeId: 1, sportTypeKey: "running" },
            { sportTypeId: 3, sportTypeKey: "other" },
            { sportTypeId: 5, sportTypeKey: "strength_training" },
          ],
        };
      },
      async create(input) {
        log.push(["create", input]);
        naechsteId++;
        return { workoutId: naechsteId };
      },
      async schedule(o) {
        log.push(["schedule", o]);
        return { workoutScheduleId: 9000 + Number(o.workoutId) };
      },
      async unschedule(id) {
        log.push(["unschedule", String(id)]);
      },
      async delete(id) {
        log.push(["delete", String(id)]);
      },
    },
  };
}
const creates = (sdk) => sdk.log.filter((e) => e[0] === "create").map((e) => e[1]);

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

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `doppeltag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Doppeltag" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  // Garmin verbunden — ohne Verbindung gibt es keinen Push (ohneGarminVerbindung).
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "test-zugang" });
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
  const userId = await testkonto();
  const datum = shiftIsoDate(todayIsoZurich(), 1);
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  t.beforeEach(() => resetGarminSportTypeCache());

  const am = await zeile(userId, { date: datum, slot: "am", title: "Easy Run Z1/Z2", watchPlan: LAUF });
  const pm = await zeile(userId, { date: datum, slot: "pm", title: "Krafttraining Maximalkraft", watchPlan: KRAFT });

  await t.test("ohne slot gehen BEIDE Einheiten auf die Uhr, und die Antwort nennt beide", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const antwort = await executeWatchPushTool(userId, { action: "push", date: datum });
    assert.deepEqual(
      creates(sdk).map((c) => c.name ?? c.workoutName),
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
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const antwort = await executeWatchPushTool(userId, { action: "push", date: datum, slot: "pm" });
    const [kraft] = creates(sdk);
    assert.equal(kraft.sportType.sportTypeKey, "strength_training");
    const roh = JSON.stringify(kraft);
    assert.doesNotMatch(roh, /heart\.rate\.zone/, "kein Pulsziel darf an Garmin gehen");
    assert.match(roh, /"Kniebeuge 5 Wdh\."/, "die Uebungsnamen bleiben");
    // Zwei Schritte tragen ein Ziel (Warmup und der Satz im Block) — gezaehlt
    // wird je Schritt, nicht je Durchgang.
    assert.match(antwort, /Hinweis: .*2 Zielwerte entfernt — Krafttraining steuert die Uhr nicht über Puls, Watt oder Pace/);
    // Der Lauf blieb unangetastet: genau EIN create, und das war die Kraft.
    assert.equal(creates(sdk).length, 1);
  });

  await t.test("mit slot wird die eine ersetzt — erst raeumen, dann anlegen", async () => {
    const vorher = await lies(pm.id);
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    await executeWatchPushTool(userId, { action: "push", date: datum, slot: "pm" });
    assert.deepEqual(
      sdk.log.filter((e) => e[0] !== "getTypes").map((e) => (e[0] === "create" ? "create" : e[0] === "schedule" ? "schedule" : `${e[0]}:${e[1]}`)),
      [`unschedule:${vorher.garminScheduleId}`, `delete:${vorher.garminWorkoutId}`, "create", "schedule"],
    );
    assert.equal((await lies(am.id)).garminWorkoutId, "101", "die Morgeneinheit behaelt ihren Eintrag");
  });

  await t.test("ein Slot, den es nicht gibt: die Antwort sagt, was da steht", async () => {
    globalThis.__garminSitzung = async () => ({ sdk: attrappe() });
    const [einzel] = [await zeile(userId, { date: shiftIsoDate(datum, 1), slot: "ganztags", title: "Longrun", watchPlan: LAUF })];
    const antwort = await executeWatchPushTool(userId, { action: "push", date: einzel.date, slot: "pm" });
    assert.match(antwort, /keine abends-Einheit — dort steht: "Longrun" \(ganztags\)/);
    assert.equal((await lies(einzel.id)).watchStatus, "pending_approval", "nichts gepusht");
  });

  await t.test("ein Tag mit EINER Einheit antwortet wie bisher, ohne Tagesabschnitt", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const tag = shiftIsoDate(datum, 2);
    await zeile(userId, { date: tag, slot: "ganztags", title: "Lockere Grundlage", watchPlan: LAUF });
    const antwort = await executeWatchPushTool(userId, { action: "push", date: tag });
    // Der alte Weg liest nicht zurueck, also behauptet er es auch nicht (R-135).
    assert.equal(antwort, `"Lockere Grundlage" (${tag}) wurde an Garmin gesendet. Zurücklesen war nicht möglich, also sag «gesendet» und nicht «liegt auf der Uhr».`);
  });

  await t.test("remove ohne slot nimmt beide von der Uhr", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const antwort = await executeWatchPushTool(userId, { action: "remove", date: datum });
    assert.equal(sdk.log.filter((e) => e[0] === "delete").length, 2);
    assert.equal((await lies(am.id)).watchStatus, "pending_approval");
    assert.equal((await lies(pm.id)).watchStatus, "pending_approval");
    assert.match(antwort, /morgens\) wurde von der Uhr entfernt.*abends\) wurde von der Uhr entfernt/);
  });
});

// ── Der gescheiterte Push vom 08.09.2026, ueber den echten Pfad ─────────────
test("power 0-0 laesst den Push nicht mehr scheitern: Schritt ohne Ziel, Verlust gemeldet", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  const sdk = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk });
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
  const [input] = creates(sdk);
  assert.deepEqual(input.steps[0].target, { type: "no_target" }, "der Aufwaerm-Schritt geht ohne Ziel");
  assert.deepEqual(input.steps[1].target, { type: "heart_rate", min: 140, max: 150 }, "das plausible Ziel bleibt");
  assert.ok(
    erg.verluste?.some((v) => v.art === "ziel-entfaellt" && /Watt 0-0/.test(v.text)),
    `der Verlust muss gemeldet sein: ${JSON.stringify(erg.verluste)}`,
  );
  assert.equal((await lies(r.id)).watchStatus, "pushed");
});
