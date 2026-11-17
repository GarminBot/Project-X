// Die Deloadwoche darf keine Blockwoche sein.
//
// Die 1-4-Rotation (derivedMesocycleWeek) und der Deload-Zaehler (zyklusLage)
// haben denselben Anker, aber einen Versatz von einer Woche. Weil die
// Deload-Periode (12 bzw. 8 Wochen) ein Vielfaches von 4 ist, faellt die
// Deloadwoche IMMER auf denselben Rotationsschritt — ausgerechnet auf Woche 1,
// den HIT-Block.
//
// Folge im Kontext: gleichzeitig "DELOADWOCHE — Volumen um 30-35 % senken,
// Intensitaet nur kurz antippen" und "Kontingent harte Einheiten: 3 in dieser
// Woche". Das ist keine Anzeigefrage, sondern eine gerechnete Trainingsvorgabe.
//
// Es gab fuer zyklusLage, derivedMesocycleWeek und istBlockwoche NULL Tests.
// Genau so ist der Fehler entstanden: der Wochen-Offset wurde eingefuegt, ohne
// dass jemand den zweiten Zaehler mitgezogen haette.
import { test } from "node:test";
import assert from "node:assert/strict";
import { derivedMesocycleWeek, istBlockwoche, zyklusLage } from "../lib/zyklus.ts";
import { generateWeekPlan } from "../lib/planner.ts";

/** Montag, als Anker fuer alle Rechnungen. */
const START = new Date("2026-01-05T00:00:00Z");

/** Das ISO-Datum n Wochen nach dem Anker. */
function wocheN(n) {
  const d = new Date(START);
  d.setUTCDate(d.getUTCDate() + n * 7);
  return d.toISOString().slice(0, 10);
}

test("Deloadwoche", async (t) => {
  await t.test("in KEINER Deloadwoche ist istBlockwoche true — ueber 60 Wochen, beide Level", () => {
    // Die Eigenschaft, an der die Trainingsqualitaet haengt.
    for (const level of ["amateur", "elite"]) {
      for (let w = 0; w < 60; w++) {
        const heute = wocheN(w);
        if (!zyklusLage(START, heute, level).testwoche) continue;
        assert.equal(
          istBlockwoche(START, heute, level, "hyrox"),
          false,
          `${level}, Woche ${w} (${heute}) ist Deload UND Blockwoche`,
        );
      }
    }
  });

  await t.test("es gibt ueberhaupt Deloadwochen im geprueften Zeitraum", () => {
    // Sonst waere der Test oben leer und wuerde nichts beweisen.
    let amateur = 0;
    let elite = 0;
    for (let w = 0; w < 60; w++) {
      if (zyklusLage(START, wocheN(w), "amateur").testwoche) amateur++;
      if (zyklusLage(START, wocheN(w), "elite").testwoche) elite++;
    }
    assert.ok(amateur >= 4, `Amateur: ${amateur} Deloadwochen in 60 Wochen`);
    assert.ok(elite >= 6, `Elite: ${elite} Deloadwochen in 60 Wochen`);
  });

  await t.test("die Deloadwoche faellt tatsaechlich auf Rotationswoche 1 — der Grund fuer die Kollision", () => {
    // Festgehalten, damit klar bleibt, WARUM der Guard noetig ist: ohne ihn
    // waere jede Deloadwoche eine Blockwoche.
    for (const level of ["amateur", "elite"]) {
      for (let w = 0; w < 60; w++) {
        const heute = wocheN(w);
        if (!zyklusLage(START, heute, level).testwoche) continue;
        assert.equal(derivedMesocycleWeek(START, heute), 1, `${level}, Woche ${w}: Rotationsschritt`);
      }
    }
  });

  await t.test("ausserhalb der Deloadwoche bleibt Rotationswoche 1 eine Blockwoche (Regression)", () => {
    let gefunden = 0;
    for (let w = 0; w < 60; w++) {
      const heute = wocheN(w);
      if (zyklusLage(START, heute, "amateur").testwoche) continue;
      if (derivedMesocycleWeek(START, heute) !== 1) continue;
      assert.equal(istBlockwoche(START, heute, "amateur", "hyrox"), true, `Woche ${w} haette Blockwoche bleiben muessen`);
      gefunden++;
    }
    assert.ok(gefunden > 5, `nur ${gefunden} normale Blockwochen geprueft`);
  });

  await t.test("Einsteiger haben nie eine Blockwoche (Regression)", () => {
    for (let w = 0; w < 24; w++) {
      assert.equal(istBlockwoche(START, wocheN(w), "einsteiger", "hyrox"), false);
    }
  });

  await t.test("Sportarten mit Ausdauerkern haben nie eine Blockwoche (Grundmodell nach Sportart)", () => {
    for (const sport of ["laufsport", "triathlon", "ski", "radsport", "mtb"]) {
      for (let w = 0; w < 24; w++) {
        assert.equal(istBlockwoche(START, wocheN(w), "amateur", sport), false, `${sport}, Woche ${w}`);
      }
    }
  });

  await t.test("der Fallback-Planer baut in der Deloadwoche kein 3-HIT-Muster", () => {
    const harte = (plan) => plan.filter((p) => p.sessionTyp === "hit").length;
    // Hyrox behaelt den Zyklus mit Blockwoche (lib/grundmodell.ts).
    const ohne = generateWeekPlan("hyrox", "amateur", 1, wocheN(0), null, false);
    const mit = generateWeekPlan("hyrox", "amateur", 1, wocheN(0), null, true);
    assert.ok(harte(ohne) >= 2, `Blockwoche sollte mehrere HIT-Einheiten haben (war ${harte(ohne)})`);
    assert.ok(harte(mit) < harte(ohne), `Deloadwoche muss weniger HIT haben (${harte(mit)} vs ${harte(ohne)})`);
    // Laufen plant kontinuierlich: jede Woche Schwelle und VO2max, in der Deloadwoche weniger.
    const qualitaet = (plan) => plan.filter((p) => p.sessionTyp === "hit" || p.sessionTyp === "schwelle").length;
    for (const woche of [1, 2, 3, 4]) {
      assert.equal(qualitaet(generateWeekPlan("laufsport", "amateur", woche, wocheN(0), null, false)), 2, `Laufen, Rotationswoche ${woche}`);
    }
    assert.ok(qualitaet(generateWeekPlan("laufsport", "amateur", 1, wocheN(0), null, true)) < 2, "Laufen, Deloadwoche");
  });

  await t.test("ohne den neuen Parameter ist der Plan byte-identisch (Regression)", () => {
    // Kein bestehender Aufrufer darf still kippen.
    const alt = generateWeekPlan("laufsport", "amateur", 1, wocheN(0), null);
    const explizit = generateWeekPlan("laufsport", "amateur", 1, wocheN(0), null, false);
    assert.deepEqual(alt, explizit);
  });
});
