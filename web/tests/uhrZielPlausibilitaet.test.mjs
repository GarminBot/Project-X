// Plausibilitaet der Zielwerte — die Faelle sind ECHT: jede Zahl unten stand
// am 21.09.2026 so in planned_workouts.watch_plan der Produktion.
//
// 67 Ziele in 30 Tagen, 21 davon unbrauchbar. Ein einziger Push scheiterte
// daran sichtbar ("target.min must be a positive number."); die uebrigen
// haette Garmin angenommen, und die Uhr haette die Einheit lang Alarm
// geschlagen — "Puls 80-90" an Kniebeugen sind die "% 1RM" aus dem Text.

import { test } from "node:test";
import assert from "node:assert/strict";
import { bereinigeZiele, pruefeZiel, zielePlausibel, OHNE_STEUERGROESSE } from "../lib/uhr/zielPlausibilitaet.ts";
import { bildeAb } from "../lib/uhr/abbildung.ts";
import { GARMIN } from "../lib/uhr/faehigkeiten.ts";

const einzel = (target, extra = {}) => {
  const s = { kind: "single", stepType: "interval", durationMinutes: 5, ...extra };
  if (target) s.target = target;
  return s;
};
const lauf = (...steps) => ({ sport: "running", steps });
const arten = (v) => v.map((x) => x.art);

// ── Erich, 08.09.2026, pm, "Krafttraining Maximalkraft": der Push scheiterte ──
test("power 0-0 (der gescheiterte Push vom 08.09.) entfaellt, gemeldet", () => {
  const b = bereinigeZiele(lauf(einzel({ type: "power", min: 0, max: 0 }, { stepType: "warmup" })));
  assert.equal(b.plan.steps[0].target, undefined);
  assert.deepEqual(arten(b.verluste), ["ziel-entfaellt"]);
  assert.match(b.verluste[0].text, /Schritt 1: Watt 0-0 ist kein gültiger Wert/);
});

// ── Fynn, 26.09.: heart_rate 5-5; Testkonto: 3-4, 1-2, 0.6-0.7 ─────────────
for (const [min, max] of [
  [5, 5],
  [3, 4],
  [1, 2],
  [0.6, 0.7],
]) {
  test(`heart_rate ${min}-${max} ist eine Zonennummer, kein Pulsband — entfaellt`, () => {
    const u = pruefeZiel({ type: "heart_rate", min, max }, "running", null);
    assert.equal(u.ok, false);
    assert.match(u.grund, /kein plausibles Pulsband in bpm/);
  });
}

// ── Fynn, 14.09., "Krafttraining Maximalkraft (kompakt)": 80-90 und 55-65 ──
test("mit Schwellenpuls: 80-90 (die % 1RM aus dem Text) und 55-65 sind kein Trainingspuls", () => {
  // Unter der Zone-1-Untergrenze des Projekts (60 % LTHR = 105 bpm). Eine
  // erste Fassung mit 45 % liess die 80 noch durch — am echten Wert gemessen.
  const s = { lthrRun: 175 };
  for (const [min, max] of [
    [80, 90],
    [55, 65],
  ]) {
    const u = pruefeZiel({ type: "heart_rate", min, max }, "running", s);
    assert.equal(u.ok, false, `${min}-${max} muss durchfallen`);
    assert.match(u.grund, /Schwellenpuls 175/);
  }
  // Ohne Schwelle sind 80-90 bpm ein (seltsames, aber moegliches) Band —
  // die Grenze ist dokumentiert: ohne Zahl kein Urteil ueber den Sinn.
  assert.equal(pruefeZiel({ type: "heart_rate", min: 80, max: 90 }, "running", null).ok, true);
});

test("plausible Ziele bleiben unveraendert — dieselbe Objektreferenz", () => {
  const plan = lauf(
    einzel({ type: "heart_rate", min: 140, max: 148 }, { stepType: "warmup", durationMinutes: 10 }),
    {
      kind: "repeat",
      iterations: 4,
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        einzel(undefined, { stepType: "recovery", durationMinutes: 2 }),
      ],
    },
    einzel({ type: "power", min: 200, max: 250 }, { stepType: "cooldown" }),
  );
  const b = bereinigeZiele(plan, { ftpWatts: 250, lthrRun: 170, strydCpWatts: 280, thresholdPaceMinPerKm: 4.5 });
  assert.equal(b.plan, plan, "ohne Befund kommt exakt derselbe Plan heraus");
  assert.deepEqual(b.verluste, []);
});

test("eine vertauschte Pace (min > max) wird gedreht, nicht entfernt", () => {
  const b = bereinigeZiele(lauf(einzel({ type: "pace", min: 4.5, max: 4 })));
  assert.deepEqual(b.plan.steps[0].target, { type: "pace", min: 4, max: 4.5 });
  assert.deepEqual(b.verluste, []);
});

test("relativ zur Schwelle: 3.6-facher FTP ist kein Radziel, 250 % der Schwellenpace keine Laufpace", () => {
  assert.equal(pruefeZiel({ type: "power", min: 800, max: 900 }, "cycling", { ftpWatts: 250 }).ok, false);
  assert.equal(pruefeZiel({ type: "power", min: 150, max: 200 }, "cycling", { ftpWatts: 250 }).ok, true);
  assert.equal(pruefeZiel({ type: "pace", min: 12, max: 13 }, "running", { thresholdPaceMinPerKm: 4.5 }).ok, false);
  assert.equal(pruefeZiel({ type: "pace", min: 5.5, max: 6 }, "running", { thresholdPaceMinPerKm: 4.5 }).ok, true);
});

// ── Kraft: jedes Ziel entfaellt, EINE Meldung ─────────────────────────────
test("Krafttraining: alle Ziele entfallen, als eine Meldung statt zwoelf", () => {
  // Fynn, 14.09.: zwoelf Schritte, elf davon mit "Puls 80-90" oder "55-65".
  const steps = [
    einzel({ type: "heart_rate", min: 55, max: 65 }, { stepType: "warmup", durationMinutes: 8 }),
    ...Array.from({ length: 10 }, (_, i) =>
      einzel({ type: "heart_rate", min: 80, max: 90 }, { description: `Übung ${i + 1}`, durationMinutes: 1 }),
    ),
    einzel({ type: "heart_rate", min: 55, max: 65 }, { stepType: "cooldown", durationMinutes: 4 }),
  ];
  const b = bereinigeZiele({ sport: "strength", steps }, { lthrRun: 175 });
  assert.ok(
    b.plan.steps.every((s) => s.target === undefined),
    "kein Schritt darf ein Ziel behalten",
  );
  assert.equal(b.verluste.length, 1);
  assert.match(b.verluste[0].text, /^12 Zielwerte entfernt — Krafttraining steuert die Uhr nicht über Puls, Watt oder Pace\.$/);
  // Die Schrittnamen und Dauern bleiben — nur das Ziel geht.
  assert.equal(b.plan.steps[1].description, "Übung 1");
  assert.equal(b.plan.steps[1].durationMinutes, 1);
});

test("Kraft ohne Ziele: nichts zu tun, dieselbe Referenz", () => {
  const plan = {
    sport: "strength",
    steps: [
      {
        kind: "repeat",
        iterations: 3,
        steps: [
          einzel(undefined, { description: "Plank", durationMinutes: 1 }),
          einzel(undefined, { stepType: "rest", description: "Pause", durationMinutes: 1 }),
        ],
      },
    ],
  };
  const b = bereinigeZiele(plan, null);
  assert.equal(b.plan, plan);
  assert.deepEqual(b.verluste, []);
});

test("die Trainingsarten ohne Steuergroesse sind genau Kraft, Yoga, Pilates, Sonstiges", () => {
  assert.deepEqual([...OHNE_STEUERGROESSE].sort(), ["other", "pilates", "strength", "yoga"]);
});

// ── das Pruef-Praedikat der Erzeugung ───────────────────────────────────────
test("zielePlausibel: bei Laufen faellt Unsinn durch, bei Kraft zaehlen Ziele nicht", () => {
  const unsinn = [einzel({ type: "heart_rate", min: 3, max: 4 })];
  assert.equal(zielePlausibel("running", unsinn, null), false, "das starke Modell soll ran");
  assert.equal(zielePlausibel("strength", unsinn, null), true, "wird ohnehin entfernt — kein zweiter Aufruf dafuer");
  assert.equal(zielePlausibel("running", [einzel({ type: "heart_rate", min: 140, max: 150 })], null), true);
  assert.equal(zielePlausibel("running", [{ kind: "repeat", iterations: 2, steps: unsinn }], null), false, "auch in Wiederholungsbloecken");
});

// ── die Nullprobe bleibt: bereinigt geht durch die Abbildung wie vorher ─────
test("ein bereinigter Plan ist fuer Garmin weiterhin die Nullprobe", () => {
  const b = bereinigeZiele(
    lauf(einzel({ type: "heart_rate", min: 0, max: 0 }), einzel({ type: "heart_rate", min: 140, max: 150 })),
    null,
  );
  const ab = bildeAb(b.plan, GARMIN, null);
  assert.deepEqual(ab.plan, b.plan);
  assert.equal(ab.unmoeglich, null);
});

test("wirft bei keiner Eingabe", () => {
  for (const t of [
    { type: "heart_rate", min: NaN, max: 150 },
    { type: "power", min: "abc", max: 250 },
    { type: "pace", min: -1, max: 5 },
    { type: "heart_rate" },
  ]) {
    assert.equal(pruefeZiel(t, "running", null).ok, false);
  }
  assert.deepEqual(bereinigeZiele({ sport: "running", steps: [] }, null).verluste, []);
});
