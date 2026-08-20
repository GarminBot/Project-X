// Vier Regler auf /admin wirkten in fuenf von sieben Kontext-Pfaden nicht.
//
// Es gab DREI konkurrierende Saetze von Gedaechtnis-Zahlen:
//   (a) STANDARD_ENGINE_SETTINGS — das, was auf /admin steht.
//   (b) Die Funktionsvorgaben in lib/engines/memory.ts — sie greifen bei
//       JEDEM Aufrufer, der engineSettings nicht durchreicht.
//   (c) MEMORY_VOLL_* in lib/coach.ts — sie gewinnen bei tiefe === "voll".
//
// Von sieben buildAthleteContext-Aufrufern reichten nur zwei die Einstellung
// durch. Am schiefsten bei der Essensfoto-Analyse: sie laeuft auf Sonnet, also
// NICHT im vollen Kontext, ist damit genau der Pfad, fuer den die Regler
// gedacht sind — und las sie als einziger gar nicht.
//
// Dazu (#53): lib/nutritionStore.ts war der einzige von neun compact-Aufrufern
// ohne `tiefe`. Ohne sie greift die Vorgabe "knapp", und die Naehrwertziele
// entstuenden aus 3 Aktivitaeten und 3 Gesundheitstagen — auch dann, wenn ein
// guenstiges Modell den vollen Kontext ohnehin bezahlt bekaeme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// Jeder Pfad, der buildAthleteContext mit compact:true aufruft.
const PFADE = [
  "../lib/briefing.ts",
  "../lib/chatbot.ts",
  "../lib/healthAlert.ts",
  "../lib/meal.ts",
  "../lib/nutrition.ts",
  "../lib/nutritionStore.ts",
  "../lib/sync.ts",
  "../app/api/coach/route.ts",
];

test("jeder kompakte Aufrufer reicht Tiefe UND Einstellungen durch", async (t) => {
  for (const p of PFADE) {
    const s = lies(p);
    if (!/compact: true/.test(s)) continue;

    await t.test(`${p.replace("../", "")} setzt tiefe`, () => {
      assert.match(s, /tiefe[,:]/, "tiefe wird nicht uebergeben — es greift die Vorgabe 'knapp'");
    });

    await t.test(`${p.replace("../", "")} reicht engineSettings durch`, () => {
      assert.match(
        s,
        /engineSettings[,:]/,
        "die Regler von /admin wirken hier nicht — es greifen die Vorgaben aus lib/engines/memory.ts",
      );
    });
  }
});

test("die Tiefe haengt am Modell, nicht am Pfad", async (t) => {
  await t.test("ueberall derselbe Ausdruck", () => {
    for (const p of PFADE) {
      const s = lies(p);
      if (!/compact: true/.test(s)) continue;
      assert.match(
        s,
        /routing\.kontextVoll \? "voll" : "knapp"/,
        `${p}: leitet die Tiefe anders ab als die uebrigen Pfade`,
      );
    }
  });

  await t.test("im Ernaehrungsspeicher steht das Routing VOR dem Kontextbau", () => {
    // Sonst kennt buildContext die Tiefe nicht — das war der Grund, warum sie
    // dort als einzige fehlte.
    const s = lies("../lib/nutritionStore.ts");
    for (const name of ["deriveNutritionTargets", "refreshDailyNutritionTarget"]) {
      const i = s.indexOf(`export async function ${name}`);
      assert.ok(i > 0, `${name} ist weg`);
      const block = s.slice(i, s.indexOf("\n}", i));
      const routing = block.indexOf("routeFuerAthlet(");
      const bau = block.indexOf("buildContext(userId");
      assert.ok(routing > 0, `${name}: kein Routing`);
      assert.ok(bau > routing, `${name}: der Kontext wird vor dem Routing gebaut`);
    }
  });

  await t.test("buildContext verlangt die Tiefe jetzt (kein stiller Default)", () => {
    const s = lies("../lib/nutritionStore.ts");
    assert.match(
      s,
      /async function buildContext\(userId: string, tiefe: Kontexttiefe\)/,
      "die Tiefe ist wieder optional — dann kann ein Aufrufer sie vergessen",
    );
  });
});
