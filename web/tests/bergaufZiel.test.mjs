// R-79 (Abschnitt 19.11): bergauf bekommt die Uhr nie ein Pace-Ziel.
//
// Geprueft wird die Zusage an der Stelle, an der jede Struktur auf dem Weg zur
// Uhr vorbeikommt (ensureWatchPlan → fertig), nicht nur die Hilfsfunktion —
// sonst bliebe eine gespeicherte Struktur von vor der Regel unbemerkt stehen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ohnePaceBergauf, BERGAUF } from "../lib/uhr/bergaufZiel.ts";
import { ensureWatchPlan, WATCH_STRUCTURE_RULES } from "../lib/watchStepGen.ts";

const pace = { type: "pace", min: 4.5, max: 5.0 };
const puls = { type: "heart_rate", min: 160, max: 172 };
const plan = (steps) => ({ sport: "running", steps });

test("R-79: ein Intervall bergauf verliert sein Pace-Ziel und bekommt die RPE", () => {
  const p = plan([
    { kind: "single", stepType: "warmup", durationMinutes: 15, description: "Einlaufen", target: pace },
    {
      kind: "repeat",
      iterations: 5,
      description: "Bergintervalle",
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 4, description: "Hart", target: pace },
        { kind: "single", stepType: "recovery", durationMinutes: 2, description: "Gehend zurueck" },
      ],
    },
  ]);
  const r = ohnePaceBergauf(p, "Hügelintervalle 5x4 Min");
  const intervall = r.plan.steps[1].steps[0];
  assert.equal(intervall.target, undefined, "kein Pace-Ziel mehr");
  assert.match(intervall.description, /Hart, RPE ~17, Puls zaehlt ab der zweiten Haelfte/);
  assert.equal(r.plan.steps[0].target, pace, "das flache Einlaufen behaelt sein Ziel");
  assert.equal(r.verluste.length, 1);
  assert.match(r.verluste[0].text, /1 Pace-Ziel bergauf entfernt .*als RPE im Schrittnamen/);
  // Der Hinweis geht an den Athleten (Uhr-Export) — ohne Regelnummer, seit
  // die Trainingsgrundlagen intern sind (lib/internesWissen.ts).
  assert.doesNotMatch(r.verluste[0].text, /R-\d|19\.11/);
});

test("R-79: kurze Bergsprints bekommen RPE 18-19, ein Puls-Ziel bleibt stehen", () => {
  const p = plan([
    {
      kind: "repeat",
      iterations: 10,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 0.5, description: "Bergsprint", target: pace },
        { kind: "single", stepType: "interval", durationMinutes: 3, description: "Anstieg", target: puls },
      ],
    },
  ]);
  const r = ohnePaceBergauf(p, "Intervalle");
  assert.equal(r.plan.steps[0].steps[0].target, undefined);
  assert.match(r.plan.steps[0].steps[0].description, /Bergsprint, RPE 18-19/);
  assert.equal(r.plan.steps[0].steps[1].target, puls, "Puls ist bergauf die richtige Groesse");
});

test("R-79: heisst die EINHEIT Bergintervalle, gilt es fuer ihre Intervalle, auch ohne Wort im Schritt", () => {
  const p = plan([
    {
      kind: "repeat",
      iterations: 6,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 3, description: "Hart", target: pace },
        { kind: "single", stepType: "recovery", durationMinutes: 2, description: "Locker", target: pace },
      ],
    },
  ]);
  const r = ohnePaceBergauf(p, "Bergintervalle 6x3 Min");
  assert.equal(r.plan.steps[0].steps[0].target, undefined, "das Intervall verliert die Pace");
  assert.equal(r.plan.steps[0].steps[1].target, pace, "die Pause ohne Bergwort behaelt ihr Ziel");
  // Dieselbe Struktur unter einem flachen Titel bleibt, wie sie ist.
  assert.equal(ohnePaceBergauf(p, "Tempodauerlauf").plan, p);
});

test("R-79: flach und auf dem Laufband bleibt die Pace", () => {
  const flach = plan([{ kind: "single", stepType: "interval", durationMinutes: 20, description: "Schwelle", target: pace }]);
  const r1 = ohnePaceBergauf(flach, "Schwellenlauf");
  assert.equal(r1.plan, flach, "unveraendert, nicht einmal kopiert");
  assert.equal(r1.verluste.length, 0);
  const band = plan([{ kind: "single", stepType: "interval", durationMinutes: 4, description: "Bergauf 10 %", target: pace }]);
  assert.equal(ohnePaceBergauf(band, "Laufband Bergintervalle").plan, band, "Laufband: umgerechnete Pace ist gueltig");
  // "Bergab" ist nicht bergauf — "berg" allein zaehlt nicht.
  assert.equal(BERGAUF.test("Bergab locker"), false);
  assert.equal(BERGAUF.test("Bergintervall 4 Min"), true);
});

test("R-79: ensureWatchPlan bereinigt auch eine GESPEICHERTE Struktur, ohne Modellaufruf", async () => {
  const gespeichert = plan([
    {
      kind: "repeat",
      iterations: 4,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 4, description: "Anstieg hart", target: pace },
        { kind: "single", stepType: "recovery", durationMinutes: 2, description: "Zurueck" },
      ],
    },
  ]);
  const r = await ensureWatchPlan(
    { title: "Bergintervalle", detail: "4x4 Min Anstieg hart, 2 Min zurueck", watchEligible: true, watchPlan: gespeichert, watchSport: "running" },
    "",
  );
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, false, "kein Modellaufruf");
  assert.equal(r.watchPlan.steps[0].steps[0].target, undefined);
  assert.ok(r.verluste.some((v) => /Pace-Ziel bergauf entfernt/.test(v.text)));
});

test("R-79: der Generator bekommt die Regel mit", () => {
  assert.match(WATCH_STRUCTURE_RULES, /BERGAUF \(Bergintervalle, Anstiege, Hügel\): NIE ein pace-Ziel/);
});
