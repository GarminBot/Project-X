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
const { activities, athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { baueTraining, einfacherVerlust, findeHaltung, findeUebungOffiziell, MAX_SCHRITTE, trainingVerluste } = await import("../lib/uhr/garminTraining.ts");
const { holeKalenderTag } = await import("../lib/garminKalender.ts");
const { executeWatchPushTool } = await import("../lib/watchPushTool.ts");
const { uhrText } = await import("../lib/planRender.ts");
const { uhrMarke } = await import("../lib/uhr/zuruecklesen.ts");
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

const ABLAUF = `10 Min Einlaufen · Puls 120–140
4 × 800 m · Pace 4:00–4:30 / 2 Min Erholung
30 Sek Auslaufen · Watt 200–250`;
/** So sah der Marker bis zum 26.12.2026 aus. */
const alterMarker = (id) => `Von deinem AI-Coach geplant. [ref:${id}]`;

test("Laufen: Schritte durchnummeriert, Ziele in Garmins Einheiten, Ablauf und Marker in der Beschreibung", () => {
  const t = baueTraining("Intervalle 4x800", LAUF, ID);
  assert.deepEqual(
    { ...t, segments: undefined },
    {
      workoutName: "Intervalle 4x800", description: `${ABLAUF}\n\nSniixx Coach · 11111111`, sport: "RUNNING", poolLength: null, poolLengthUnit: null,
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
    { type: "WorkoutStep", stepOrder: 3, intensity: "INTERVAL", description: "Belastung", durationType: "DISTANCE", durationValue: 800, durationValueType: "METER", targetType: "PACE", targetValueLow: 3.7037, targetValueHigh: 4.1667 },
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

test("der Abschnitt traegt Name und Ausfuehrung, aber aus dem Hinweis wird nie eine Vorgabe", () => {
  const kraft = (mehr) => schritte(baueTraining("K", { sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, ...mehr }] }, ID))[0];
  const satz = kraft({ description: "Kniebeuge 55 kg", uebung: "Kniebeuge", hinweis: "2 Wdh. in Reserve" });
  assert.equal(satz.description, "Kniebeuge 55 kg - 2 Wdh. in Reserve");
  assert.deepEqual([satz.durationType, satz.durationValue, satz.weightValue], ["TIME", 60, 55]);
  const rad = (mehr) => schritte(baueTraining("R", { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 5, target: { type: "power", min: 200, max: 220 }, ...mehr }] }, ID))[0];
  assert.equal(rad({ uebung: "Antritt 30-95 U/min" }).description, "Antritt 30-95 U/min");
  assert.equal(rad({ uebung: "Antritt 30-95 U/min" }).secondaryTargetType, undefined, "30-95 waere als Vorgabe ein Dauerpiepton");
  assert.equal(schritte(baueTraining("S", { sport: "swimming", steps: [{ kind: "single", stepType: "interval", durationMinutes: 0.5, uebung: "Sprint" }] }, ID))[0].description, "30 s Sprint");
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

/** Ein einzelner Schritt im Becken, wie er bei Garmin ankommt. */
const bahn = (description, mehr = {}, opts = {}) =>
  schritte(baueTraining("S", { sport: "swimming", steps: [{ kind: "single", stepType: "interval", distanceMeters: 100, description, ...mehr }] }, ID, opts))[0];

test("Schwimmen: Stil und Hilfsmittel aus dem Schrittnamen — nur, was eindeutig dasteht", () => {
  // [Name, Stil, Hilfsmittel]
  const faelle = [
    ["50 m Kraulbeine mit Brett", "FREESTYLE", "SWIM_KICKBOARD"],
    ["50 m Beinschlag mit Brett, Arme gestreckt", null, "SWIM_KICKBOARD"],
    ["Technik: Beine, Brett vor dem Körper", null],
    ["Rückenbeine mit Kurzflossen", "BACKSTROKE", "SWIM_FINS"],
    ["Kraul-Armzug mit Pull-Buoy", "FREESTYLE", "SWIM_PULL_BUOY"],
    ["nur Arme mit Paddles", null, "SWIM_PADDLES"],
    ["Delfin-Welle mit Flossen", "BUTTERFLY", "SWIM_FINS"],
    ["Kraul mit Frontschnorchel", "FREESTYLE", "SWIM_SNORKEL"],
    ["Kraul ohne Brett, mit Flossen", "FREESTYLE", "SWIM_FINS"],
    ["Rücken statt Kraul", "BACKSTROKE"],
    ["Brustkraul", "FREESTYLE"],
    ["Rückenkraul", "BACKSTROKE"],
    ["100 m Lagen", "IM"],
    ["100 m IM", "IM"],
    ["Lagen gemischt", "MIXED"],
    ["Kraul und Rücken im Wechsel", "MIXED"],
    ["Stil nach Wahl", null],
    // Hinweise zur Ausfuehrung sind weder Stil noch Hilfsmittel.
    ["Kraul, ruhiger 2er-Beinschlag", "FREESTYLE"],
    ["Kraul, Beine locker lassen", "FREESTYLE"],
    ["3 Delfinkicks", null],
    ["Kraul, 3 Delfinkicks nach jeder Wende", "FREESTYLE"],
    ["Kraul, Delfinkicks ab der Wand", "FREESTYLE"],
    ["50 m Delfinkicks", "BUTTERFLY"],
    ["Kraul, Körper lang wie ein Brett", "FREESTYLE"],
    ["Brett halten", null],
    ["Paddeln", null],
    ["Hundepaddeln", null],
    ["Kraul", "FREESTYLE"],
    ["Kraul ohne Flossen", "FREESTYLE"],
    ["Kraul, wer mag mit Flossen", "FREESTYLE"],
    // Zwei Geraete, zwei Stile, Arme und Beine: nichts davon ist DER Schritt.
    ["Kraul mit Paddles und Pullbuoy", "FREESTYLE"],
    ["Kraul und Brust", null],
    ["Arme und Beine im Wechsel", null],
    ["50 m Kraulbeine mit Brett, 50 m Kraul", "FREESTYLE"],
    // "im" ist ein Wort, und "IM" kann der Ironman sein.
    ["200 m im GA1-Bereich", null],
    ["800 m IM-Tempo", null],
    ["Hände vor der Brust schliessen", null],
    ["Technik", null],
  ];
  for (const [name, stil, geraet] of faelle) {
    const s = bahn(name);
    assert.deepEqual([s.strokeType, s.equipmentType], [stil, geraet], name);
    assert.equal(s.description, name, "der ganze Name bleibt in der Notiz");
  }
});

test("Schwimmen: was das Uhrenformat nicht kennt, steht nur in der Notiz", async () => {
  // Sonst kommt das ganze Training auf manchen Uhren nicht an, und wir erfahren es nicht.
  const { Profile } = await import("@garmin/fitsdk");
  const kennt = (typ) => new Set(Object.values(Profile.types[typ]).map((w) => w.replace(/([A-Z])/g, "_$1").toUpperCase()));
  const [stile, geraete, arten, zeiten] = ["swimStroke", "workoutEquipment", "intensity", "wktStepDuration"].map(kennt);
  for (const name of ["Kraul sehr locker", "Kraul zügig", "Sprint maximal", "Hauptteil: Kraul hart", "Kraulbeine mit Brett", "nur Arme mit Paddles", "Delfin-Welle", "Technik: einarmig", "Stil nach Wahl", "Lagen gemischt", "100 m Lagen"]) {
    for (const stepType of ["warmup", "interval", "recovery", "cooldown"]) {
      const s = bahn(name, { stepType });
      assert.ok(s.strokeType === null || stile.has(s.strokeType), `${name}: ${s.strokeType}`);
      assert.ok(s.equipmentType === undefined || geraete.has(s.equipmentType), `${name}: ${s.equipmentType}`);
      assert.ok(arten.has(s.intensity), `${name}: ${s.intensity}`);
      assert.ok(zeiten.has(s.durationType), `${name}: ${s.durationType}`);
      assert.equal(s.drillType, undefined, name);
      assert.equal(s.secondaryTargetType, undefined, name);
      assert.equal(s.description, name);
    }
  }
  assert.equal(bahn("Kraul locker", { target: { type: "pace", min: 18, max: 20 } }).secondaryTargetType, "PACE_ZONE", "eine Pace aus dem Plan geht mit");
  // Eine Pause auf Zeit ist kein geschwommener Schritt.
  const pause = bahn("locker am Beckenrand", { stepType: "rest", distanceMeters: undefined, durationMinutes: 1 });
  assert.deepEqual([pause.durationType, pause.secondaryTargetType, pause.strokeType], ["FIXED_REST", undefined, undefined]);
});

test("Schwimmen: eine Abgangszeit ersetzt die Pause im Block, wenn sie zum Plan passt", () => {
  const plan = ({ block, name = "Kraul", pauseName, meter = 100, pause = 15 / 60, ziel, mehr = [] } = {}) => ({
    sport: "swimming",
    steps: [
      { kind: "repeat", iterations: 8, ...(block ? { description: block } : {}), steps: [
        { kind: "single", stepType: "interval", distanceMeters: meter, description: name, ...(ziel ? { target: ziel } : {}) },
        ...mehr,
        { kind: "single", stepType: "rest", durationMinutes: pause, ...(pauseName ? { description: pauseName } : {}) },
      ] },
      { kind: "single", stepType: "interval", distanceMeters: 200 },
    ],
  });
  const ruhe = (p, opts) => {
    const t = baueTraining("S", p, ID, opts);
    const r = schritte(t)[0].steps.at(-1);
    return [r.durationType, r.durationValue, t.poolLengthUnit];
  };
  for (const [name, p, sek] of [
    ["im Blocknamen", { block: "8x100 m, Abgang 2:00" }, 120],
    ["im Schritt", { name: "100 m Kraul, Abgangszeit 1:50 min" }, 110],
    ["an der Pause", { pauseName: "Abgang alle 2 min" }, 120],
    ["in Sekunden", { meter: 50, name: "50 m, Start alle 60 s" }, 60],
    ["zweimal dieselbe", { block: "8x100 m Abgang 2:00", pauseName: "Abgang 2:00" }, 120],
    ["mit passender Pace", { block: "Abgang 2:00", ziel: { type: "pace", min: 17, max: 18 } }, 120],
  ]) assert.deepEqual(ruhe(plan(p)), ["FIXED_REPETITION", sek, "METER"], name);

  const geplant = ["FIXED_REST", 15, null];
  for (const [name, p] of [
    ["keine Abgangszeit", {}],
    ["eine Dauer ohne das Wort", { block: "8x100 m in 2:00" }],
    ["zwei verschiedene", { block: "Abgang 2:00", name: "Kraul, Abgang 1:50" }],
    ["eine Spanne", { block: "Abgang 2:00-2:10" }],
    ["kuerzer als irgendwer schwimmt", { block: "Abgang 0:45" }],
    ["laenger, als der Plan meint", { block: "Abgang 10:00" }],
  ]) assert.deepEqual(ruhe(plan(p)), geplant, name);
  assert.equal(ruhe(plan({ block: "Abgang 2:00", ziel: { type: "pace", min: 21, max: 22 } }))[0], "FIXED_REST", "2:09 je 100 m geht nicht in zwei Minuten");
  const dazu = { kind: "single", stepType: "recovery", distanceMeters: 50, description: "locker" };
  const zwischen = { kind: "single", stepType: "rest", durationMinutes: 0.25 };
  for (const mehr of [[dazu], [zwischen, dazu]]) {
    const p = plan({ block: "Abgang 2:00", mehr });
    assert.doesNotMatch(JSON.stringify(baueTraining("S", p, ID)), /FIXED_REPETITION/, "bei zwei Strecken ist offen, wofuer sie gilt");
  }
  assert.deepEqual(ruhe(plan({ block: "Abgang 2:00" }), { einfach: true }), geplant);

  // Die Pause nach dem Block ist wieder eine Pause: dort wartet niemand auf den naechsten Start.
  const [, danach] = schritte(baueTraining("S", plan({ block: "Abgang 2:00" }), ID));
  assert.deepEqual([danach.durationType, danach.durationValue, danach.stepOrder], ["FIXED_REST", 15, 4]);
});

test("Schwimmen: der zweite Versuch laesst alles weg, was nur aus dem Namen gelesen ist", () => {
  const plan = {
    sport: "swimming",
    steps: [
      { kind: "single", stepType: "warmup", distanceMeters: 200, description: "Kraul locker" },
      { kind: "repeat", iterations: 8, description: "Abgang 1:30", steps: [
        { kind: "single", stepType: "interval", distanceMeters: 50, description: "Kraulbeine mit Brett, zügig" },
        { kind: "single", stepType: "rest", durationMinutes: 0.25 },
      ] },
      { kind: "single", stepType: "interval", distanceMeters: 400, description: "Kraul", target: { type: "pace", min: 18, max: 20 } },
    ],
  };
  const voll = JSON.stringify(baueTraining("S", plan, ID));
  for (const wort of ["FREESTYLE", "SWIM_KICKBOARD", "PACE_ZONE", "FIXED_REPETITION"]) assert.ok(voll.includes(`"${wort}"`), wort);
  const t = baueTraining("S", plan, ID, { einfach: true });
  assert.doesNotMatch(JSON.stringify(t), /secondaryTarget|strokeType|equipmentType|FIXED_REPETITION/);
  assert.equal(t.poolLengthUnit, null);
  assert.deepEqual(schritte(t).map((s) => s.type), ["WorkoutStep", "WorkoutRepeatStep", "WorkoutStep", "WorkoutStep"], "dieselben Schritte");
  assert.match(JSON.stringify(t), /Kraulbeine mit Brett, zügig/, "die Notiz bleibt");
  assert.match(einfacherVerlust(plan).text, /Schwimmstil und Hilfsmittel/);
});

test("Rad: die Trittfrequenz geht neben Watt oder Puls mit — sonst bleibt sie in der Notiz", () => {
  const watt = { type: "power", min: 180, max: 200 };
  const eins = (description, target = watt, sport = "cycling", opts = {}) => {
    const s = schritte(baueTraining("R", { sport, steps: [{ kind: "single", stepType: "interval", durationMinutes: 10, description, ...(target ? { target } : {}) }] }, ID, opts))[0];
    return s.secondaryTargetType ? [s.targetType, s.secondaryTargetType, s.secondaryTargetValueLow, s.secondaryTargetValueHigh] : null;
  };
  assert.deepEqual(eins("Locker rollen, 85-95 U/min"), ["POWER", "CADENCE", 85, 95]);
  assert.deepEqual(eins("90–95 rpm", { type: "heart_rate", min: 120, max: 140 }), ["HEART_RATE", "CADENCE", 90, 95]);
  assert.deepEqual(eins("Trittfrequenz: 50 bis 60"), ["POWER", "CADENCE", 50, 60]);
  assert.equal(eins("85-95 U/min", null), null, "allein bleibt sie in der Notiz");
  assert.equal(eins("85-95 U/min", { type: "power", min: 0, max: 0 }), null);
  assert.equal(eins("85-95 U/min, dann 100-110 U/min"), null, "zwei Baender");
  for (const name of ["um 90 U/min", "85-95", "10-20 U/min", "170-180 Schritte/min", "hohe Trittfrequenz"]) assert.equal(eins(name), null, name);
  for (const name of ["170-180 Schritte/min", "85-95 U/min"]) assert.equal(eins(name, { type: "heart_rate", min: 130, max: 145 }, "running"), null, "beim Laufen bleibt sie in der Notiz");
  assert.equal(eins("85-95 U/min", watt, "cycling", { einfach: true }), null);
});

test("Yoga und Pilates: die Uhr zeigt die Haltung und laesst die Zeit laufen", () => {
  const plan = (description, mehr = {}, sport = "yoga") => ({ sport, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description, ...mehr }] });
  const eins = (...p) => schritte(baueTraining("Y", plan(...p), ID))[0];
  assert.deepEqual(eins("Krieger 2 rechts"), {
    type: "WorkoutStep", stepOrder: 1, intensity: "ACTIVE", description: "Krieger 2 rechts", durationType: "TIME", durationValue: 60, targetType: "OPEN",
    exerciseCategory: "POSE", exerciseName: "WARRIOR_TWO",
  });
  const hundert = eins("The Hundred, 10 Wdh.", { reps: 10 }, "pilates");
  assert.deepEqual([hundert.exerciseName, hundert.durationType, hundert.durationValue], ["THE_HUNDRED", "TIME", 60], "gezaehlt wird hier nichts");
  assert.equal(eins("Baum", { stepType: "rest" }).exerciseName, undefined, "eine Pause ist keine Haltung");
  assert.equal(eins("Brücke", {}, "running").exerciseName, undefined);

  const name = (t) => findeHaltung(t)?.exerciseName ?? null;
  for (const [t, soll] of [
    ["Herabschauender Hund", "DOWNWARD_FACING_DOG"], ["Dreibeiniger Hund links", "DOWN_DOG_SPLIT"], ["Katze-Kuh im Vierfüsslerstand", "CAT_COW"], ["Kindeshaltung", "CHILDS"],
    ["Babykobra", "BABY_COBRA"], ["Kobra", "COBRA"], ["Krieger I", "WARRIOR_ONE"], ["Krieger 3, 1 Min je Seite", "WARRIOR_THREE"], ["Seitliches Brett", "SIDE_PLANK"], ["Brett", "PLANK"],
    ["Schulterbrücke, Wirbel für Wirbel abrollen", "BRIDGE"], ["Taube, Piriformis dehnen", "ONE_LEGGED_PIGEON"], ["Vorbeuge im Sitzen", "SEATED_LONG_LEG_FORWARD_BEND"], ["Vorbeuge im Stehen", "STANDING_FORWARD_BEND"],
    ["Drehung im Liegen", "SUPINE_SPINAL_TWIST"], ["Shavasana", "CORPSE"], ["Schneidersitz, Bauchatmung", "BELLY_BREATHING"], ["Schneidersitz", "EASY_SEATED"], ["Hüftbeuger dehnen", "PSOAS_LUNGE_STRETCH"],
    // Was unsere Tabelle nicht fuehrt, was keine Nummer traegt, was nur ein Bild ist, was eine Folge ist.
    ["Krähe", null], ["Kopfstand", null], ["Krieger", null], ["Krieger 1 Min halten", null], ["Krieger 1 und 2", null], ["Stehen wie ein Baum", null], ["Liegender Schmetterling", null],
    ["Radfahren locker", null], ["Kobra und herabschauender Hund im Wechsel", null], ["Sonnengruss", null], ["", null], [undefined, null],
  ]) assert.equal(name(t), soll, String(t));

  // Abgelehnt: dieselbe Zeit ohne Haltung, und der Athlet erfaehrt es.
  assert.doesNotMatch(JSON.stringify(baueTraining("Y", plan("Baum"), ID, { einfach: true })), /exercise/);
  assert.equal(einfacherVerlust(plan("Baum")).art, "uebung");
  assert.equal(einfacherVerlust(plan("Ankommen")), null, "ohne Haltung gibt es nichts wegzulassen");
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
  assert.equal(schritte(lang)[0].description, `${"d".repeat(196)} ...`);
  assert.equal(schritte(lang)[0].targetType, "OPEN", "ein Ziel mit 0 laesst den Schritt nicht scheitern");
  assert.equal(einfacherVerlust({ sport: "running", steps: [s()] }), null, "ohne Ziele gibt es nichts wegzulassen");
  // Ein Emoji genau auf der Grenze faellt ganz weg, nicht halb.
  const emoji = baueTraining("t".repeat(79) + "🏊", { sport: "running", steps: [s({ description: "d".repeat(195) + "🏊".repeat(5) })] }, ID);
  assert.equal(emoji.workoutName, "t".repeat(79));
  assert.equal(schritte(emoji)[0].description, `${"d".repeat(195)} ...`);
  // Die Pause, die nach einem Block im Becken einzeln steht, zaehlt mit: 25 Bloecke zu drei, 24 Pausen, einmal Ausschwimmen.
  const block = { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", distanceMeters: 50 }, { kind: "single", stepType: "rest", durationMinutes: 0.25 }] };
  const becken = (n) => baueTraining("X", { sport: "swimming", steps: [...Array(n).fill(block), { kind: "single", stepType: "cooldown", distanceMeters: 100 }] }, ID);
  assert.equal(schritte(becken(25)).at(-1).stepOrder, MAX_SCHRITTE);
  assert.throws(() => becken(26), /104 Schritte/);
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
/** Gesendet und zurueckgelesen: nur dann darf jemand «liegt auf der Uhr» sagen. */
const GEPRUEFT = { ok: true, geprueft: true };
const aufDerUhr = (g) => [...g.termine.values()].map((x) => [x.date, g.trainings.get(String(x.workoutId))?.workoutName]);

test("schicken, neu schicken, entfernen: auf der Uhr liegt immer genau eines, am Ende keines", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  let n = await lies(r.id);
  assert.equal(n.watchStatus, "pushed");
  assert.equal(g.termine.get(n.garminScheduleId).workoutId, Number(n.garminWorkoutId));
  assert.ok(gw.gehoertZurZeile(g.trainings.get(n.garminWorkoutId).description, r.id));

  // Der Push haelt einen alten Stand in der Hand: er legt nichts an, das Bisherige bleibt.
  await db.update(plannedWorkouts).set({ title: "Lauf neu", watchStatus: "pending_approval" }).where(eq(plannedWorkouts.id, r.id));
  assert.equal((await gw.pushWorkoutToWatch(userId, n)).veraltet, true);
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, await lies(r.id)), GEPRUEFT);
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
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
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
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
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
    assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT, `Status ${status}`);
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
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, n), GEPRUEFT);
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
});

test("am Ablauf in der Beschreibung scheitert kein Training: lehnt Garmin ihn ab, geht die Einheit ohne ihn", async (t) => {
  const userId = await konto(t);
  const g = garmin(t, {
    stoere: (name, _mal, _tu, rumpf) =>
      name === "POST /workoutportal/workout/v2" && rumpf.description.includes("\n") ? Response.json({ errorMessage: "invalid description" }, { status: 400 }) : null,
  });
  // Ohne Ziele gibt es sonst nichts wegzulassen: frueher blieb es hier bei einem Versuch.
  const r = await zeile(userId, { watchPlan: { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 30, uebung: "Dauerlauf" }] } });
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
  assert.deepEqual(aufDerUhr(g), [[heute, "Lauf"]]);
  const [w] = g.trainings.values();
  assert.equal(w.description, gw.workoutMarker(r.id));
  assert.equal(w.segments[0].steps[0].description, "Dauerlauf", "der Text im Abschnitt bleibt");
  assert.equal(g.log.filter((x) => x === "POST /workoutportal/workout/v2").length, 2);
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

// ── Zuruecklesen (R-135; F-15 und S-28) ────────────────────────────────────

const LESEN = "GET /training-api/workout/v2/#";
/** Garmin speichert das Aufwaermen mit 25 statt 10 Minuten. */
const kuerztUm = async (tu) => {
  const x = await (await tu()).json();
  x.segments[0].steps[0].durationValue = 1500;
  return Response.json(x);
};

test("F-15, S-28: Garmin zeigt eine andere Dauer — niemand bestaetigt sie, neu gesendet stimmt es", async (t) => {
  const userId = await konto(t);
  let falsch = true;
  const g = garmin(t, { stoere: (name, _mal, tu) => (falsch && name === LESEN ? kuerztUm(tu) : null) });
  const r = await zeile(userId);
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.deepEqual([e.ok, e.geprueft], [true, undefined]);
  assert.match(e.abweichung.join(" "), /41:30 Min|33:30 Min|statt/);
  assert.match(e.abweichung.join(" "), /25:00 Min statt 10:00 Min/);

  // Der Coach, die Startseite und das Werkzeug sagen es, keiner sagt «liegt auf der Uhr».
  const n = await lies(r.id);
  assert.match(uhrText(n), /auf der Uhr mit ANDEREN Werten als im Plan: .*25:00 Min statt 10:00 Min/);
  assert.equal(uhrMarke(n), "Andere Werte auf der Uhr");
  const antwort = await executeWatchPushTool(userId, { action: "push", date: heute });
  assert.match(antwort, /mit anderen Werten als im Plan: .*Bestätige es so nicht/);
  assert.doesNotMatch(antwort, /liegt auf der Uhr/);

  falsch = false;
  assert.match(await executeWatchPushTool(userId, { action: "push", date: heute }), /liegt auf der Uhr\. Zurückgelesen: Schritte, Dauer und Zielwerte stimmen\./);
  const danach = await lies(r.id);
  assert.deepEqual([danach.watchPushError, uhrText(danach), uhrMarke(danach)], [null, " [auf der Uhr]", "Liegt auf der Uhr"]);
  assert.deepEqual([aufDerUhr(g).length, g.trainings.size], [1, 1], "die abweichende Fassung ist weg");
});

test("laesst sich das Training nicht lesen, ist es gesendet, aber nicht bestaetigt", async (t) => {
  for (const antwort of [() => new Response("", { status: 500 }), () => Response.json({ ganz: "anders" })]) {
    const userId = await konto(t);
    garmin(t, { stoere: (name) => (name === LESEN ? antwort() : null) });
    const r = await zeile(userId);
    assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), { ok: true });
    assert.deepEqual([(await lies(r.id)).watchStatus, (await lies(r.id)).watchPushError], ["pushed", null]);
    assert.match(await executeWatchPushTool(userId, { action: "push", date: heute }), /an Garmin gesendet\. Zurücklesen war nicht möglich, also sag «gesendet»/);
  }
});

test("F-15: eine alte Fassung derselben Einheit, deren Kennung verloren ging, ist nach dem Senden weg — Fremdes bleibt", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  const andere = await zeile(userId, { title: "Kraft am Abend", slot: "abends" });
  const lege = (id, name, description, date = heute) => {
    g.trainings.set(String(id), { workoutName: name, description });
    g.termine.set(String(id + 1), { scheduleId: id + 1, workoutId: id, date });
  };
  // Beide Formen des Markers: die alte liegt noch auf Uhren.
  lege(801, "Lauf (ganz alt)", `A  Hauptteil — 30 Min\n\n${alterMarker(r.id)}`);
  lege(806, "Lauf (alt)", `30 Min Hauptteil\n\n${gw.workoutMarker(r.id)}`);
  lege(811, "Kraft am Abend", gw.workoutMarker(andere.id));
  lege(816, "Kraft am Abend (ganz alt)", alterMarker(andere.id));
  lege(821, "Eigenes Training", "Bergauf mit Ruben");
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.deepEqual(e, { ...GEPRUEFT, alteEntfernt: 2 });
  assert.deepEqual(aufDerUhr(g).map((x) => x[1]).sort(), ["Eigenes Training", "Kraft am Abend", "Kraft am Abend (ganz alt)", "Lauf"]);
  assert.deepEqual([g.trainings.has("801"), g.trainings.has("806")], [false, false]);
});

// ── Koppeltraining: zwei Sportarten in einer Einheit (lib/uhr/koppel.ts) ──────

const PULS = { type: "heart_rate", min: 125, max: 140 };
const RAD_UND_KRAFT = {
  sport: "cycling",
  steps: [
    { kind: "single", stepType: "interval", durationMinutes: 40, target: PULS },
    { kind: "repeat", iterations: 3, steps: [
      { kind: "single", sport: "strength", stepType: "interval", durationMinutes: 0.75, description: "Kniebeuge", uebung: "Kniebeuge", reps: 5, gewichtKg: 60 },
      { kind: "single", sport: "strength", stepType: "rest", durationMinutes: 2 },
    ] },
  ],
};
/** Der Athlet hat vor `tage` Tagen mit diesem Geraet aufgezeichnet. */
const aufgezeichnet = (userId, geraet, tage = 3, source = "Garmin") =>
  db.insert(activities).values({ userId, source, externalId: `${source}-${userId}-${geraet}-${tage}`, date: shiftIsoDate(heute, -tage), title: "Rad", type: "Rad", garminDetail: geraet ? { geraet } : null });
const segmente = (g) => [...g.trainings.values()].map((x) => [x.sport, x.segments.map((s) => s.sport)]);

test("Koppeltraining: auf einer Uhr, die es kennt, kommen beide Sportarten an", async (t) => {
  const userId = await konto(t);
  await aufgezeichnet(userId, "fenix 8");
  await aufgezeichnet(userId, null, 5);
  await aufgezeichnet(userId, "Forerunner 265", 90); // die alte Uhr, lange her
  const g = garmin(t);
  const r = await zeile(userId, { title: "Rad + Kraft", watchPlan: RAD_UND_KRAFT });
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
  assert.deepEqual(segmente(g), [["MULTI_SPORT", ["CYCLING", "STRENGTH_TRAINING"]]]);
  assert.deepEqual(aufDerUhr(g), [[heute, "Rad + Kraft"]]);
});

test("Koppeltraining: kennt eine Uhr es nicht oder ist keine bekannt, steht alles unter einer Sportart", async (t) => {
  for (const [geraet, quelle] of [["Forerunner 265", "Garmin"], [null, "Garmin"], ["fenix 8", "Strava"]]) {
    const userId = await konto(t);
    await aufgezeichnet(userId, geraet, 3, quelle);
    const g = garmin(t);
    const r = await zeile(userId, { title: "Rad + Kraft", watchPlan: RAD_UND_KRAFT });
    const e = await gw.pushWorkoutToWatch(userId, r);
    assert.equal(e.ok, true);
    assert.deepEqual(segmente(g), [["CYCLING", ["CYCLING"]]], `${geraet} (${quelle})`);
    assert.match(e.verluste[0].text, /Mit zwei Sportarten kommt diese Einheit nicht auf deine Garmin-Uhr/);
    assert.match(JSON.stringify([...g.trainings.values()]), /Kraft: Kniebeuge, 5 Wdh\., 60 kg/);
    // Die Planzeile selbst behaelt beide Sportarten: der naechste Push versucht es wieder.
    assert.equal((await lies(r.id)).watchPlan.steps[1].steps[0].sport, "strength");
  }
});

test("Koppeltraining: lehnt Garmin es ab, kommt dieselbe Einheit unter einer Sportart — mit ihren Zielen, und nur einmal", async (t) => {
  const userId = await konto(t);
  await aufgezeichnet(userId, "Forerunner 970");
  const g = garmin(t, {
    stoere: (name, _mal, _tu, rumpf) => (name === "POST /workoutportal/workout/v2" && rumpf.sport === "MULTI_SPORT" ? Response.json({ errorMessage: "not supported" }, { status: 400 }) : null),
  });
  g.trainings.set("701", { workoutName: "alt", sport: "CYCLING", segments: [] });
  g.termine.set("702", { scheduleId: 702, workoutId: 701, date: heute });
  const r = await zeile(userId, { title: "Rad + Kraft", watchPlan: RAD_UND_KRAFT, garminWorkoutId: "701", garminScheduleId: "702" });
  const e = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(e.ok, true);
  assert.deepEqual(e.verluste.map((v) => /zwei Sportarten/.test(v.text)), [true], "nur dieser eine Verlust, die Ziele sind da");
  assert.deepEqual(aufDerUhr(g), [[heute, "Rad + Kraft"]]);
  assert.equal(g.trainings.size, 1);
  assert.equal([...g.trainings.values()][0].segments[0].steps[0].targetType, "HEART_RATE");
  assert.equal(g.log.filter((x) => x === "POST /workoutportal/workout/v2").length, 2);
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
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, await lies(r.id)), GEPRUEFT);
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
  assert.deepEqual(await gw.pushWorkoutToWatch(userId, r), GEPRUEFT);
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
  g.trainings.set("901", { workoutName: "Vergessen", description: alterMarker(ID), sport: "RUNNING" });
  g.termine.set("902", { scheduleId: 902, workoutId: 901, date: heute });
  // Der neue Marker: ohne Planzeile eine Altlast, mit ihr gehoert es zu uns, auch wenn die Zeile seine Kennung nicht hat.
  g.trainings.set("911", { workoutName: "Neu und vergessen", description: gw.workoutMarker(ID), sport: "RUNNING" });
  g.termine.set("912", { scheduleId: 912, workoutId: 911, date: heute });
  g.trainings.set("921", { workoutName: "Gerade entstanden", description: gw.workoutMarker(r.id), sport: "RUNNING" });
  g.termine.set("922", { scheduleId: 922, workoutId: 921, date: heute });
  g.trainings.set("931", { workoutName: "Vor dem Umbau entstanden", description: alterMarker(r.id), sport: "RUNNING" });
  g.termine.set("932", { scheduleId: 932, workoutId: 931, date: heute });
  g.trainings.set("903", { workoutName: "Vom Verein", sport: "CYCLING" });
  g.termine.set("904", { scheduleId: 904, workoutId: 903, date: heute });
  g.termine.set("905", { scheduleId: 905, workoutId: 903, date: shiftIsoDate(heute, 1) });
  const tag = await holeKalenderTag(userId, heute);
  assert.deepEqual(tag.map((e) => [e.titel, e.herkunft]).sort(), [
    ["Gerade entstanden", "unser"], ["Lauf", "unser"], ["Neu und vergessen", "altlast"], ["Vergessen", "altlast"], ["Vom Verein", "fremd"], ["Vor dem Umbau entstanden", "unser"],
  ]);
  const alt = tag.find((e) => e.titel === "Vergessen");
  assert.deepEqual([alt.workoutId, alt.scheduleId, alt.sportart], ["901", "902", "running"]);
  assert.deepEqual(await gw.entferneAusKalender(userId, alt.scheduleId), { ok: true });
  assert.deepEqual(await gw.deleteGarminWorkoutById(userId, "901", "902"), { ok: true }, "schon ausgeplant ist kein Fehler");
  assert.equal(g.trainings.has("901"), false);
});

test("der Uhr-Kalender erkennt eine Altlast am Titel, auch wenn sie dort noch in Umschreibung steht", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  await zeile(userId, { title: "Hüfte und Rücken mobilisieren" });
  // Ohne Marker sagt nur der Titel, dass es unseres ist. Auf der Uhr liegt er so, wie das Modell ihn schrieb.
  g.trainings.set("901", { workoutName: "Huefte und Ruecken mobilisieren", sport: "OTHER" });
  g.termine.set("902", { scheduleId: 902, workoutId: 901, date: heute });
  g.trainings.set("903", { workoutName: "Huefte mit dem Verein", sport: "OTHER" });
  g.termine.set("904", { scheduleId: 904, workoutId: 903, date: heute });
  const tag = await holeKalenderTag(userId, heute);
  assert.deepEqual(tag.map((e) => [e.titel, e.herkunft]).sort(), [["Huefte mit dem Verein", "fremd"], ["Huefte und Ruecken mobilisieren", "altlast"]]);
});
