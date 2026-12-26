// Kraft ueber den ECHTEN Push-Pfad (lib/garminWorkouts.ts) mit aufzeichnender
// SDK-Attrappe: was an Garmin geht, der Rueckfall ohne Katalog bei einer
// Ablehnung, und dass Laufen unveraendert bleibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GarminRequestError } from "garmin-connect-sdk";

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
const { todayIsoZurich } = await import("../lib/time.ts");
const { resetGarminSportTypeCache } = await import("../lib/garminSportTypes.ts");
const gw = await import("../lib/garminWorkouts.ts");

function attrappe(opts = {}) {
  const log = [];
  let naechsteId = 200;
  return {
    log,
    workouts: {
      async getTypes() {
        log.push(["getTypes"]);
        return { workoutSportTypes: [{ sportTypeId: 1, sportTypeKey: "running" }, { sportTypeId: 3, sportTypeKey: "other" }, { sportTypeId: 5, sportTypeKey: "strength_training" }] };
      },
      async create(input) {
        log.push(["create", input]);
        if (opts.create) return opts.create(input, log.filter((e) => e[0] === "create").length);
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
const ablehnung = () => new GarminRequestError({ message: "Garmin request failed (400 Bad Request).", statusCode: 400, endpoint: "/workout-service/workout" });
const hatKatalog = (payload) => JSON.stringify(payload).includes('"exerciseName"');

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

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `kraftpush-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Kraftpush" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  // Garmin verbunden — ohne Verbindung gibt es keinen Push (ohneGarminVerbindung).
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "test-zugang" });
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
const alsPush = (r) => ({ id: r.id, title: r.title, detail: r.detail, date: r.date, watchEligible: r.watchEligible, watchPlan: r.watchPlan, garminWorkoutId: r.garminWorkoutId, garminScheduleId: r.garminScheduleId });

test("Kraft ueber den Push-Pfad", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  t.beforeEach(() => resetGarminSportTypeCache());

  await t.test("Erichs Einheit geht mit Katalog, Wiederholungen und Gewicht an Garmin", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { title: "Krafttraining Maximalkraft", watchPlan: ERICH });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, true, JSON.stringify(erg));
    const [p] = creates(sdk);
    assert.equal(p.sportType.sportTypeKey, "strength_training");
    const satz = p.workoutSegments[0].workoutSteps[1].workoutSteps[0];
    assert.equal(satz.category, "SQUAT");
    assert.equal(satz.exerciseName, "SQUAT");
    assert.equal(satz.endCondition.conditionTypeKey, "reps");
    assert.equal(satz.endCondition.conditionTypeId, 10);
    assert.equal(satz.endConditionValue, 4);
    assert.equal(satz.weightValue, 55);
    assert.equal(p.workoutSegments[0].workoutSteps[1].skipLastRestStep, true);
    assert.equal(p.workoutSegments[0].workoutSteps[1].workoutSteps[1].stepType.stepTypeKey, "rest");
    // Der Marker mit Rueckbezug bleibt — daran haengt das Aufraeumen.
    assert.ok(gw.gehoertZurZeile(p.description, r.id));
    assert.equal((await lies(r.id)).watchStatus, "pushed");
    // Alle Uebungen im Katalog: kein "uebung"-Verlust. (Die Kuerzung des
    // 100-Zeichen-Plyometrie-Namens auf 80 ist ein anderer, bestehender
    // Verlust — lib/uhr/abbildung.ts — und bleibt.)
    assert.equal((erg.verluste ?? []).filter((v) => v.art === "uebung").length, 0, JSON.stringify(erg.verluste));
  });

  await t.test("lehnt Garmin die Kraft-Nutzlast ab (400), geht dieselbe Einheit einmal ohne Katalog — und der Athlet erfaehrt es", async () => {
    const sdk = attrappe({
      create: (input, n) => {
        if (hatKatalog(input)) throw ablehnung();
        return { workoutId: 300 + n };
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { title: "Kraft mit Rueckfall", watchPlan: ERICH });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, true, JSON.stringify(erg));
    const [erster, zweiter] = creates(sdk);
    assert.equal(hatKatalog(erster), true);
    assert.equal(hatKatalog(zweiter), false, "der zweite Versuch traegt keinen Katalog");
    const satz = zweiter.workoutSegments[0].workoutSteps[1].workoutSteps[0];
    assert.equal(satz.endCondition.conditionTypeKey, "time");
    assert.equal(satz.endConditionValue, 120);
    assert.ok(erg.verluste?.some((v) => v.art === "uebung" && /Übungskatalog abgelehnt/.test(v.text)), JSON.stringify(erg.verluste));
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "pushed");
    assert.equal(n.garminWorkoutId, "302");
  });

  await t.test("lehnt Garmin auch die Nutzlast ohne Katalog ab, scheitert der Push sichtbar — ohne dritten Versuch", async () => {
    const sdk = attrappe({
      create: () => {
        throw ablehnung();
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { title: "Kraft doppelt abgelehnt", watchPlan: ERICH });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, false);
    assert.equal(creates(sdk).length, 2);
    assert.equal((await lies(r.id)).watchStatus, "push_failed");
  });

  await t.test("ein Rate-Limit beim Kraft-Push loest KEINEN zweiten Versuch aus", async () => {
    const { GarminRateLimitError } = await import("garmin-connect-sdk");
    const sdk = attrappe({
      create: () => {
        throw new GarminRateLimitError({ message: "Garmin rate limit exceeded.", statusCode: 429, endpoint: "/test" });
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { title: "Kraft im Rate-Limit", watchPlan: ERICH });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, false);
    assert.equal(erg.rateLimited, true);
    assert.equal(creates(sdk).length, 1, "gegen eine Sperre wird nicht ein zweites Mal gehaemmert");
  });

  await t.test("Laufen bleibt, wie es war: kein Katalog, keine Wiederholungen, recovery bleibt recovery", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { title: "Intervalle", watchPlan: LAUF });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.deepEqual(erg, { ok: true });
    const [p] = creates(sdk);
    assert.equal(p.sport, "running", "der typisierte SDK-Weg");
    assert.equal(JSON.stringify(p).includes("exerciseName"), false);
    assert.equal(p.steps[1].steps[1].type, "recovery");
  });

  await t.test("Laufen: der zweite Versuch laesst nur den Ablauf in der Beschreibung weg, danach bleibt es ein Fehlschlag", async () => {
    const versuch = async (create) => {
      const sdk = attrappe({ create });
      globalThis.__garminSitzung = async () => ({ sdk });
      const r = await zeile(userId, { title: "Lauf abgelehnt", watchPlan: LAUF });
      return { r, erg: await gw.pushWorkoutToWatch(userId, alsPush(r)), log: creates(sdk) };
    };
    const am = await versuch((input, n) => {
      if (input.description.includes("\n")) throw ablehnung();
      return { workoutId: 400 + n };
    });
    assert.deepEqual(am.erg, { ok: true }, "es fehlt nichts, was der Athlet wissen muss");
    assert.deepEqual(am.log[1], { ...am.log[0], description: gw.workoutMarker(am.r.id) }, "Schritte und Ziele sind dieselben");
    const ganz = await versuch(() => {
      throw ablehnung();
    });
    assert.equal(ganz.erg.ok, false);
    assert.equal(ganz.log.length, 2);
  });
});
