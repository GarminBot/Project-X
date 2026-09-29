// Die geplante Dauer steht in der Spalte, nicht im Fliesstext.
//
// `planned_workouts.duration_min` gibt es seit der 46. Session. Zwei Aufrufer
// lasen sie trotzdem nicht, sondern uebersetzten die Dauer aus der Prosa
// zurueck:
//
//   lib/coach.ts:1735       durationMin: dauerAusText(p.title, p.detail)
//   lib/nutritionStore.ts   const minuten = dauerAusText(p.title, p.detail)
//
// waehrend dieselbe Regeldatei an drei Stellen bereits
// `p.durationMin ?? dauerAusText(...)` benutzt (nutritionRules.ts:333/338/362).
// Zwei Wahrheiten ueber dieselbe Zahl.
//
// Und die Rueckuebersetzung ist bewusst streng — sie MUSS es sein, sonst wuerde
// "6x800m" zu 800 Minuten. Genau deshalb faellt eine Intervalleinheit ohne
// Zeitangabe im Text komplett aus Ernaehrungsregeln und Tagesbedarf, obwohl
// ihre Dauer in der Datenbank steht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dauerAusText } from "../lib/nutritionRules.ts";

const ohneKommentare = (pfad) =>
  readFileSync(new URL(pfad, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//"))
    .join("\n");

test("Quelle der geplanten Dauer", async (t) => {
  await t.test("der Fall, um den es geht: Intervalle ohne Zeitangabe im Text", () => {
    // Der Rueckfall liefert hier bewusst null — das ist richtig so, und genau
    // deshalb braucht es die Spalte davor.
    assert.equal(dauerAusText("Intervalle", "6x800m mit 400m Trab"), null);
    assert.equal(dauerAusText("Bahntraining", "10x400m, 90s Pause"), null);
  });

  await t.test("und dass der Rueckfall weiterhin greift, wo er kann (Regression)", () => {
    assert.equal(dauerAusText("Longrun", "90 Min ruhig in Zone 2"), 90);
    assert.equal(dauerAusText("Rad", "2h Grundlage"), 120);
  });

  await t.test("lib/coach.ts nimmt die Spalte zuerst", () => {
    const code = ohneKommentare("../lib/coach.ts");
    assert.ok(
      /durationMin: p\.durationMin \?\? dauerAusText\(/.test(code),
      "coach.ts uebersetzt die Dauer weiterhin nur aus dem Text zurueck",
    );
  });

  // Der Tagesbedarf loest die geplanten Einheiten seit dem 29.09.2026 in
  // lib/bedarfTraining.ts auf (nutritionStore ruft nur noch diese eine
  // Aufloesung) — dort muss die Spalte zuerst stehen. Das Verhalten pruefen
  // tests/kalorienbedarf.test.mjs ("Ruhetage und Einheiten ohne Dauer").
  await t.test("der Tagesbedarf (lib/bedarfTraining.ts) nimmt die Spalte zuerst", () => {
    const code = ohneKommentare("../lib/bedarfTraining.ts");
    assert.ok(
      /const minuten = u\.durationMin \?\? dauerAusText\(/.test(code),
      "bedarfTraining.ts uebersetzt die Dauer weiterhin nur aus dem Text zurueck",
    );
  });

  await t.test("lib/nutritionRules.ts hat es schon immer so gemacht (der Beleg fuer die zwei Wahrheiten)", () => {
    const code = ohneKommentare("../lib/nutritionRules.ts");
    const treffer = code.match(/durationMin \?\? dauerAusText\(/g) ?? [];
    assert.ok(treffer.length >= 3, `nur ${treffer.length} Stellen mit der Spalte zuerst`);
  });
});
