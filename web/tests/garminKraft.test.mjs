// Kraft auf der Garmin-Uhr: Uebungskatalog, Wiederholungen, Gewicht, Pausen —
// rein, ohne Datenbank und ohne Garmin.
//
// Die Uebungsnamen unten sind aus den Kraft-Strukturen der Produktion
// abgeschrieben (21.-23.09.2026). Die Katalog-Kennungen wurden beim Bau gegen
// Garmins eigene Liste (Exercises.json, 1531 Uebungen) geprueft: jede
// Kennung in lib/uhr/garminKraft.ts steht dort. Die Nutzlast daraus baut
// lib/uhr/garminTraining.ts; hier steht, was sie aus ganzen Krafteinheiten macht.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KRAFT_FAMILIE,
  findeUebung,
  gewichtAusText,
  kraftVerluste,
  normiere,
  repsAusText,
} from "../lib/uhr/garminKraft.ts";
import { baueTraining, findeUebungOffiziell } from "../lib/uhr/garminTraining.ts";

/** Die Schritte, wie sie zur Uhr gehen. */
const schritte = (plan) => baueTraining("Test", plan, "11111111-1111-4111-8111-111111111111").segments[0].steps;

// ── Uebungen aus der Produktion → Garmins Katalog ────────────────────────────
const ERWARTET = [
  ["Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)", "SQUAT", "SQUAT"],
  ["Kniebeuge: 3 Sätze à 5 Wdh. bei ~80-90 % 1RM, 2-3 Min Pause, nicht bis Versagen", "SQUAT", "SQUAT"],
  ["Kniebeuge mit Kettlebell", "SQUAT", "KETTLEBELL_SQUAT"],
  ["Langhantel-Kniebeuge 5 Wdh.", "SQUAT", "BARBELL_BACK_SQUAT"],
  ["Goblet Squat 10 Wdh.", "SQUAT", "GOBLET_SQUAT"],
  ["Bulgarian Split Squat: 4 Wdh. pro Bein bei ~80-90 % 1RM", "LUNGE", "DUMBBELL_BULGARIAN_SPLIT_SQUAT"],
  ["Ausfallschritt", "LUNGE", "LUNGE"],
  ["Ausfallschritte im Gehen, 10 pro Bein", "LUNGE", "WALKING_LUNGE"],
  ["Kreuzheben: 3 Sätze à 4 Wdh. bei ~80-90 % 1RM", "DEADLIFT", "DEADLIFT"],
  ["Rumänisches Kreuzheben, 3x 3-6 Wdh., 2 Min Pause", "DEADLIFT", "ROMANIAN_DEADLIFT"],
  ["Einbeiniges Kreuzheben mit Kurzhantel", "DEADLIFT", "SINGLE_LEG_ROMANIAN_DEADLIFT_WITH_DUMBBELL"],
  ["Hip Thrust 8 Wdh.", "HIP_RAISE", "BARBELL_HIP_THRUST_WITH_BENCH"],
  ["Glute Bridge / Beckenheben", "HIP_RAISE", "HIP_RAISE"],
  ["Nordic Hamstring Curl", "LEG_CURL", "LEG_CURL"],
  ["Wadenheben: 3 Saetze a 8-12 Wdh.", "CALF_RAISE", "STANDING_CALF_RAISE"],
  ["Plank: 3x60s Halten, 60s Pause", "PLANK", "PLANK"],
  ["Side Plank: 2 Sätze à 30 s pro Seite, Rumpfspannung halten", "PLANK", "SIDE_PLANK"],
  ["Seitstütz 45 Sek", "PLANK", "SIDE_PLANK"],
  ["Plank-Variante: 45 Sek stabilize halten (RPE 6-7)", "PLANK", "PLANK"],
  ["Dead Bug: 3 Sätze à 8 Wdh. pro Seite, kontrolliert", "HIP_STABILITY", "DEAD_BUG"],
  ["Pallof Press: ca. 10 kontrollierte Wiederholungen je Satz, Rumpfspannung halten", "CORE", "CABLE_CORE_PRESS"],
  ["Suitcase Carry: ca. 30-40 m Gehstrecke je Satz, Schulter unten halten", "CARRY", "CARRY"],
  ["Halter haengen: 3-4 Sätze à 45-60 Sek (RPE 6-7), Griff halten", "CARRY", "BAR_HOLDS"],
  ["Beinstrecke: 3 Saetze a 8-12 Wdh.", null, null],
  ["Rudern Zugapparat: 3 Saetze a 8-12 Wdh., moderate Last (2 Wdh. Reserve), 90s Pause", "ROW", "SEATED_CABLE_ROW"],
  ["Bankdruecken: 3 Saetze a 8-12 Wdh., moderate Last", "BENCH_PRESS", "BENCH_PRESS"],
  ["Kurzhantel-Bankdrücken 10 Wdh.", "BENCH_PRESS", "DUMBBELL_BENCH_PRESS"],
  ["Klimmzüge 5 Wdh.", "PULL_UP", "PULL_UP"],
  ["Liegestütze 12 Wdh.", "PUSH_UP", "PUSH_UP"],
  ["Schulterdrücken mit Kurzhanteln 8 Wdh.", "SHOULDER_PRESS", "DUMBBELL_SHOULDER_PRESS"],
  ["Kettlebell Swing 15 Wdh.", "HIP_RAISE", "KETTLEBELL_SWING"],
  ["Burpees 10 Wdh.", "TOTAL_BODY", "BURPEE"],
  ["Plyometrie Stufe 1: Sprungseil / beidbeinige Sprünge mit sauberen Landungen, ca. 30 Bodenkontakte", "CARDIO", "JUMP_ROPE"],
  ["Box Jumps 3x5", "PLYO", "BOX_JUMP"],
  ["Copenhagen Plank 30 Sek je Seite", "PLANK", "SIDE_PLANK"],
  ["Nacken isometrisch - Flexion: Stirn gegen Hand/Widerstand, 45 Sek", null, null],
  ["Rudergerät 500 m", null, null],
  ["Rumpfstabilisation: 3x 45s Plank mit 45s Pause", "PLANK", "PLANK"],
  ["Exzentrische Rumpfarbeit", null, null],
];

for (const [text, category, exerciseName] of ERWARTET) {
  test(`Katalog: "${text.slice(0, 44)}" → ${category ?? "kein Eintrag"}${exerciseName ? "/" + exerciseName : ""}`, () => {
    const u = findeUebung(text);
    if (category === null) assert.equal(u, null);
    else assert.deepEqual(u, { category, exerciseName });
  });
}

test("normiere: Umlaute, Bindestriche und Schraegstriche stoeren die Muster nicht", () => {
  assert.equal(normiere("Rückenstrecker/Hüft-Übung"), "rueckenstrecker hueft uebung");
  assert.deepEqual(findeUebung("RÜCKENSTRECKER 12 Wdh."), { category: "HYPEREXTENSION", exerciseName: "HYPEREXTENSION" });
});

// ── Wiederholungen aus dem Text ──────────────────────────────────────────────
test("Wiederholungen: '4 Wdh.', '8-12 Wdh.' (die untere), '3x5' (die zweite), '10 kontrollierte Wiederholungen', 'x6'", () => {
  assert.equal(repsAusText("Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus"), 4);
  assert.equal(repsAusText("Wadenheben: 3 Saetze a 8-12 Wdh., moderate Last"), 8);
  assert.equal(repsAusText("Box Jumps 3x5"), 5);
  assert.equal(repsAusText("Rumänisches Kreuzheben, 3x 3-6 Wdh., 2 Min Pause"), 3);
  assert.equal(repsAusText("Pallof Press: ca. 10 kontrollierte Wiederholungen je Satz"), 10);
  assert.equal(repsAusText("Liegestütze x6"), 6);
  assert.equal(repsAusText("Klimmzüge 5 reps"), 5);
});

test("Wiederholungen: Zeit, Strecke und Gewicht sind keine Wiederholungen", () => {
  assert.equal(repsAusText("Plank: 3x60s Halten, 60s Pause"), null);
  assert.equal(repsAusText("Seitstütz 45 Sek"), null);
  assert.equal(repsAusText("Suitcase Carry: ca. 30-40 m Gehstrecke je Satz"), null);
  assert.equal(repsAusText("Kniebeuge 55 kg"), null);
  assert.equal(repsAusText("Halter haengen: 3-4 Sätze à 45-60 Sek"), null);
  assert.equal(repsAusText(""), null);
  assert.equal(repsAusText(undefined), null);
});

test("Gewicht: '55 kg', '55-kg-Klasse', '22,5 kg' — nicht '80-90 % 1RM'", () => {
  assert.equal(gewichtAusText("Kniebeuge (Squat) 55 kg, 4 Wdh."), 55);
  assert.equal(gewichtAusText("Squat 55-kg-Klasse, 3x 3-6 Wdh."), 55);
  assert.equal(gewichtAusText("Kettlebell 22,5 kg Swing"), 22.5);
  assert.equal(gewichtAusText("Kniebeuge bei ~80-90 % 1RM"), null);
  assert.equal(gewichtAusText("Suitcase Carry 30-40 m"), null);
});

// ── Die Nutzlast: Erichs Einheit vom 22.09.2026, wie sie gespeichert ist ─────
const ERICH = {
  sport: "strength",
  steps: [
    {
      kind: "repeat",
      iterations: 1,
      steps: [{ kind: "single", stepType: "interval", durationMinutes: 12, description: "Plyometrie Stufe 1: Sprungseil / beidbeinige Sprünge mit sauberen Landungen, ca. 30 Bodenkontakte, Fokus auf Landetechnik" }],
    },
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

test("Erichs Kniebeuge: Uebung aus dem Katalog, 4 Wiederholungen statt 2:00, 55 kg, Pause als rest, keine Pause nach dem letzten Satz der Einheit", () => {
  const vorher = structuredClone(ERICH);
  const [plyo, gruppe] = schritte(ERICH);
  assert.equal(gruppe.repeatValue, 5);
  assert.equal(gruppe.skipLastRestStep, true);
  const [satz, pause] = gruppe.steps;
  assert.deepEqual([satz.exerciseCategory, satz.exerciseName], ["SQUAT", "SQUAT"]);
  assert.deepEqual([satz.durationType, satz.durationValue], ["REPS", 4]);
  assert.deepEqual([satz.weightValue, satz.weightDisplayUnit], [55, "KILOGRAM"]);
  assert.equal(satz.description, "Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus (Evaluation 23.09.)", "die Notiz bleibt");
  assert.deepEqual([pause.intensity, pause.durationType, pause.durationValue], ["REST", "TIME", 180]);
  // Plyometrie ohne Wiederholungszahl: bleibt ein Zeitschritt, aber mit Uebung.
  assert.deepEqual([plyo.durationType, plyo.durationValue, plyo.exerciseCategory, plyo.exerciseName], ["TIME", 720, "CARDIO", "JUMP_ROPE"]);
  assert.deepEqual(ERICH, vorher, "der gespeicherte Plan ist unangetastet");
});

// ── Die Pause nach dem letzten Satz: Fynns Einheit vom 05.10.2026, so gespeichert ──
// Gepusht mit skipLastRestStep an jedem Block. Garmin meldete danach den ersten
// Satz jeder folgenden Uebung mit der Umbauzeit darin (Bulgarian Split Squat
// 297 s, Nordic Curls 200 s; der zweite Satz je 64 s) — die Uhr sprang nach
// dem letzten Satz sofort in die naechste Uebung.
const FYNN = {
  sport: "strength",
  steps: [
    { kind: "repeat", iterations: 1, steps: [{ kind: "single", stepType: "interval", durationMinutes: 5, uebung: "Plyometrie", description: "Plyo Stufe 1: 30 Bodenkontakte, weiche Landungen" }] },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1.5, reps: 4, gewichtKg: 0, uebung: "Kniebeuge", description: "Kniebeuge, 4 Wdh., 80-85% 1RM" }, { kind: "single", stepType: "rest", durationMinutes: 2, description: "Pause" }] },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1.5, reps: 5, gewichtKg: 0, uebung: "Bulgarian Split Squat", description: "Bulgarian Split Squat, 5 Wdh. pro Bein" }, { kind: "single", stepType: "rest", durationMinutes: 2, description: "Pause" }] },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, reps: 5, gewichtKg: 0, uebung: "Nordic Curls", description: "Nordic Curls, 5 Wdh. progressiv" }, { kind: "single", stepType: "rest", durationMinutes: 2, description: "Pause" }] },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, reps: 8, uebung: "Dead Bug", description: "Dead Bug, 8 Wdh. pro Seite" }, { kind: "single", stepType: "rest", durationMinutes: 1, description: "Pause" }] },
    { kind: "repeat", iterations: 2, steps: [{ kind: "single", stepType: "interval", durationMinutes: 0.5, uebung: "Side Plank", description: "Side Plank, 30s pro Seite" }, { kind: "single", stepType: "rest", durationMinutes: 1, description: "Pause" }] },
  ],
};

test("Fynns Einheit vom 05.10.: nach dem letzten Satz einer Uebung bleibt die Pause, nur nach der letzten Uebung entfaellt sie", () => {
  const [plyo, ...bloecke] = schritte(FYNN);
  assert.equal(plyo.type, "WorkoutStep", "eine Runde ohne Pause ist kein Block");
  // Side Plank ist die letzte Uebung.
  assert.deepEqual(
    bloecke.map((b) => b.skipLastRestStep),
    [false, false, false, false, true],
  );
  // Die Pause selbst steht in jedem Block, als rest mit ihrer Zeit.
  assert.deepEqual(
    bloecke.map((b) => [b.steps[1].intensity, b.steps[1].durationValue]),
    [["REST", 120], ["REST", 120], ["REST", 120], ["REST", 60], ["REST", 60]],
  );
});

test("die letzte Pause entfaellt nur, wo sie nichts trennt: am Ende, vor dem Ausklang und vor einer eigenen Pause", () => {
  const satz = (text) => ({ kind: "single", stepType: "interval", durationMinutes: 1, description: text });
  const pause = (min) => ({ kind: "single", stepType: "rest", durationMinutes: min, description: "Pause" });
  const block = (n, ...steps) => ({ kind: "repeat", iterations: n, steps });
  const felder = (steps) => schritte({ sport: "strength", steps }).map((s) => s.skipLastRestStep);
  // Eine eigene Pause danach: sonst stuenden zwei hintereinander.
  assert.deepEqual(felder([block(3, satz("Kniebeuge 5 Wdh."), pause(2)), pause(3), block(3, satz("Kreuzheben 5 Wdh."), pause(2))]), [true, undefined, true]);
  // Danach nur noch der Ausklang: keine Pause vor dem Dehnen.
  assert.deepEqual(felder([block(3, satz("Kniebeuge 5 Wdh."), pause(2)), { kind: "single", stepType: "cooldown", durationMinutes: 5, description: "Dehnen" }]), [true, undefined]);
  // Ein Zirkel vor der naechsten Uebung behaelt die Pause nach der letzten Runde.
  assert.deepEqual(felder([block(3, satz("Liegestütze 10 Wdh."), satz("Kniebeuge 10 Wdh."), pause(1.5)), satz("Plank 45 Sek")]), [false, undefined]);
  // Ein einzelner Satz mit Pause: ohne sie gaebe es zwischen den Uebungen gar keine. Nach dem letzten kommt keine mehr.
  assert.deepEqual(
    schritte({ sport: "strength", steps: [block(1, satz("Kniebeuge 5 Wdh."), pause(2)), block(1, satz("Kreuzheben 5 Wdh."), pause(2))] }).map((s) => [s.stepOrder, s.intensity]),
    [[1, "ACTIVE"], [2, "REST"], [3, "ACTIVE"]],
  );
  // Ohne Pause am Ende des Blocks gibt es nichts zu streichen.
  assert.deepEqual(felder([block(3, pause(1), satz("Kniebeuge 5 Wdh.")), satz("Plank 45 Sek")]), [false, undefined]);
});

test("recovery in einem Kraft-Workout wird zu rest — als recovery zeigt die App '--'", () => {
  const plan = {
    sport: "strength",
    steps: [
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Kniebeuge 5 Wdh." },
      { kind: "single", stepType: "recovery", durationMinutes: 2.5, description: "Pause nach Kniebeuge" },
    ],
  };
  const [, pause] = schritte(plan);
  assert.deepEqual([pause.intensity, pause.description], ["REST", "Pause nach Kniebeuge"]);
});

test("das Feld reps schlaegt den Text, gewichtKg ebenso", () => {
  const plan = { sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description: "Kniebeuge 8-12 Wdh.", reps: 10, gewichtKg: 60 }] };
  const [s] = schritte(plan);
  assert.deepEqual([s.durationValue, s.weightValue], [10, 60]);
});

test("Warmup und Cooldown behalten die Zeit, bekommen aber die Uebung, wenn eine erkennbar ist", () => {
  const plan = {
    sport: "strength",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 5, description: "Seilspringen locker" },
      { kind: "single", stepType: "cooldown", durationMinutes: 3, description: "Cool-down: Dehnen und lockern" },
    ],
  };
  const [w, c] = schritte(plan);
  assert.deepEqual([w.durationType, w.exerciseCategory], ["TIME", "CARDIO"]);
  assert.deepEqual([c.durationType, c.durationValue, c.exerciseCategory], ["TIME", 180, undefined]);
});

test("die Kraft-Familie ist Kraft, HIIT und Cardio — Laufen und Rad bleiben unangetastet", () => {
  assert.deepEqual([...KRAFT_FAMILIE].sort(), ["cardio", "hiit", "strength"]);
});

test("Verluste: Uebungen ohne Katalog-Eintrag werden mit Namen gemeldet, eine Meldung", () => {
  const plan = {
    sport: "strength",
    steps: [
      { kind: "repeat", iterations: 3, steps: [{ kind: "single", stepType: "interval", durationMinutes: 0.75, description: "Nacken isometrisch - Flexion: Stirn gegen Hand/Widerstand, 45 Sek" }, { kind: "single", stepType: "rest", durationMinutes: 0.75, description: "Pause" }] },
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Kniebeuge 5 Wdh." },
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Exzentrische Rumpfarbeit" },
    ],
  };
  const v = kraftVerluste(plan, findeUebungOffiziell);
  assert.equal(v.length, 1);
  assert.equal(v[0].art, "uebung");
  assert.equal(v[0].text, "2 Übungen haben keinen Eintrag in Garmins Übungskatalog und laufen als Zeitschritt mit Notiz: Nacken isometrisch, Exzentrische Rumpfarbeit.");
  assert.deepEqual(kraftVerluste({ sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description: "Kniebeuge 5 Wdh." }] }, findeUebungOffiziell), []);
  assert.deepEqual(kraftVerluste({ sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 30, description: "Dauerlauf" }] }, findeUebungOffiziell), [], "kein Katalog fuer Laufen");
});

test("wirft bei keiner Eingabe", () => {
  assert.equal(findeUebung(null), null);
  assert.equal(findeUebung(""), null);
});
