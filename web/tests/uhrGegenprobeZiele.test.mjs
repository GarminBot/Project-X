// Sitzt ein Zielwert am falschen Schritt (lib/uhr/gegenprobeZiele.ts, R-135, 30.12.2026)?
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Die richtige Schrittfolge mit dem Tempo der Belastung am Trab ist auf der Uhr so falsch wie eine falsche: sie schlaegt
// die ganze Einheit lang Alarm. Die Zahlen stimmen dabei alle, nur nicht ihr Platz. Darum liest diese Pruefung den Text
// ein zweites Mal, ohne den Erbauer zu kennen.
//
// Lieber kein Ziel als ein falsches: der Schritt bleibt, sein Zielwert entfaellt. Ein Modell bekommt vorher einen
// Versuch, es zu berichtigen, und eine schon gespeicherte Schrittfolge wird neu gebaut.
//
// Die Texte stehen in tests/uhrGegenprobeFaelle.mjs. Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { falscheZiele } from "../lib/uhr/gegenprobeZiele.ts";
import { bereinigeZiele } from "../lib/uhr/zielPlausibilitaet.ts";
import { bewerteEntwurf, neuerAblauf } from "../lib/watchStepGen.ts";
import { ausKurzform, kurzform } from "./uhrBauplanHilfe.mjs";
import { ZIELE } from "./uhrGegenprobeFaelle.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };

for (const [text, fassungen] of ZIELE) {
  test(`Zielwerte: ${text.slice(0, 120)}`, () => {
    for (const [urteil, ablauf] of fassungen) {
      const steps = ausKurzform(ablauf);
      assert.equal(kurzform(steps), ablauf, "Die Kurzform liest sich nicht zurück");
      const gruende = [...falscheZiele(text, steps).values()];
      if (urteil === "richtig") assert.deepEqual(gruende, [], `Fehlalarm bei ${ablauf}`);
      else assert.ok(gruende.length > 0, `Nicht bemerkt: ${ablauf}`);
    }
  });
}

const TEXT = "15 Min einlaufen. 5×3 Min hart mit 2 Min Trab, Zieltempo 4:20/km. 10 Min auslaufen.";
const RICHTIG = "auf 15 | 5x(3 [4:15-4:25] «Hart», P 2 «Traben») | aus 10";
const FALSCH = "auf 15 | 5x(3 «Hart», P 2 [4:15-4:25] «Traben») | aus 10";

test("Auf dem Weg zur Uhr verliert der falsche Schritt sein Ziel, und nur er", () => {
  const b = bereinigeZiele({ sport: "running", steps: ausKurzform(FALSCH) }, SCHWELLEN, { kadenzText: TEXT });
  assert.equal(kurzform(b.plan.steps), "auf 15 | 5x(3 «Hart», P 2 «Traben») | aus 10");
  assert.deepEqual(b.verluste.map((v) => v.art), ["ziel-entfaellt"]);
  assert.match(b.verluste[0].text, /^Schritt 2\.2: .*passt nicht zum Plan/);
  const plan = { sport: "running", steps: ausKurzform(RICHTIG) };
  assert.equal(bereinigeZiele(plan, SCHWELLEN, { kadenzText: TEXT }).plan, plan, "Was stimmt, bleibt unberührt");
});

test("Der Entwurf eines Modells kommt mit dem Grund zurück", () => {
  const bewerte = (ablauf) => bewerteEntwurf({ detail: TEXT, sport: "running", durationMin: 50, schwellen: SCHWELLEN }, ausKurzform(ablauf));
  assert.deepEqual(bewerte(RICHTIG), { form: true, fehler: [], vermutungen: [] });
  const falsch = bewerte(FALSCH);
  assert.deepEqual(falsch.fehler, [], "Die Schrittfolge selbst stimmt");
  assert.ok(falsch.vermutungen.some((v) => v.startsWith("Ein Zielwert sitzt am falschen Schritt.")), falsch.vermutungen.join("\n"));
});

test("Eine gespeicherte Schrittfolge mit falschem Zielwert wird neu gebaut, eine richtige bleibt", () => {
  const zeile = (ablauf) => ({ title: "Intervalle", detail: TEXT, watchEligible: true, watchSport: "running", durationMin: 50, watchPlan: { sport: "running", steps: ausKurzform(ablauf) } });
  const neu = neuerAblauf(zeile(FALSCH), { schwellen: SCHWELLEN });
  assert.ok(neu, "Bliebe liegen, der falsche Wert fiele nur weg und der richtige käme nie auf die Uhr");
  assert.equal(kurzform(neu.steps), RICHTIG);
  assert.equal(neuerAblauf(zeile(RICHTIG), { schwellen: SCHWELLEN }), null);
});

test("Eine Pause trägt nie ein Band über der Schwelle, auch wenn der Text es daneben schreibt", () => {
  // «… / 1 Min locker bei 250–260 W»: der Wert steht bei der Pause und gehört zur Belastung.
  const bereinigt = (text, ablauf) => bereinigeZiele({ sport: "cycling", steps: ausKurzform(ablauf) }, SCHWELLEN, { kadenzText: text });
  const b = bereinigt("10 Min einrollen. 8×2 Min hart / 1 Min locker bei 250–260 W. 10 Min ausrollen.", "auf 10 | 8x(2 «Hart», P 1 [250-260 W] «Locker») | aus 10");
  assert.equal(kurzform(b.plan.steps), "auf 10 | 8x(2 «Hart», P 1 «Locker») | aus 10");
  assert.equal(b.verluste.length, 1);
  assert.match(b.verluste[0].text, /für eine Pause ist das zu hart/);
  // Die Belastung darf über der Schwelle liegen, und eine Pause darunter behält ihr Ziel.
  const bleibt = "auf 10 | 8x(2 [250-260 W] «Hart», P 1 [120-140 W] «Locker») | aus 10";
  assert.equal(kurzform(bereinigt("10 Min einrollen. 8×2 Min hart bei 250–260 W / 1 Min locker bei 120–140 W. 10 Min ausrollen.", bleibt).plan.steps), bleibt);
});
