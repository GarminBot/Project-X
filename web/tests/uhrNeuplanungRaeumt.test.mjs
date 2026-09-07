// Eine Neuplanung darf nur die Uhr-Eintraege raeumen, deren Zeilen sie auch
// loescht.
//
// Der Fehler (Phase A, 07.09.2026): wendePlanAn gab removeStaleWatchEntries
// ALLE Zeilen — auch vergangene und im Chat vereinbarte (gepinnte). Die
// ueberlebten replacePlannedWorkouts, aber ihr Garmin-Eintrag war weg, der
// Status blieb "pushed" mit toten IDs, und der Bulk-Push ueberspringt
// "pushed". Ergebnis: die vereinbarte Einheit verschwand von der Uhr und
// stand auf /plan weiter als "Auf der Uhr".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { zuRaeumendeUhrZeilen } = await import("../lib/garminWorkouts.ts");

const z = (date, extra = {}) => ({ date, pinned: false, garminWorkoutId: "w", garminScheduleId: "s", ...extra });

test("zuRaeumendeUhrZeilen: dieselbe Bedingung wie replacePlannedWorkouts", async (t) => {
  const heute = "2026-09-07";

  await t.test("vergangene Zeilen bleiben unangetastet — sie werden nicht geloescht", () => {
    assert.deepEqual(zuRaeumendeUhrZeilen([z("2026-09-06")], heute), []);
  });

  await t.test("gepinnte (vereinbarte) Zeilen bleiben unangetastet", () => {
    assert.deepEqual(zuRaeumendeUhrZeilen([z("2026-09-08", { pinned: true })], heute), []);
  });

  await t.test("kuenftige, nicht gepinnte Zeilen mit Uhr-Eintrag werden geraeumt — heute eingeschlossen", () => {
    const rows = [z("2026-09-07"), z("2026-09-08"), z("2026-09-20")];
    assert.deepEqual(zuRaeumendeUhrZeilen(rows, heute), rows);
  });

  await t.test("ohne Uhr-Eintrag gibt es nichts zu raeumen", () => {
    assert.deepEqual(zuRaeumendeUhrZeilen([z("2026-09-08", { garminWorkoutId: null, garminScheduleId: null })], heute), []);
    // Eine halb angelegte Einheit (nur workoutId) zaehlt.
    assert.equal(zuRaeumendeUhrZeilen([z("2026-09-08", { garminScheduleId: null })], heute).length, 1);
  });

  await t.test("der gemeldete Fall: drei Zeilen, genau eine wird geraeumt", () => {
    const rows = [
      z("2026-09-05", { title: "gestern gepusht" }),
      z("2026-09-09", { pinned: true, title: "vereinbart und gepusht" }),
      z("2026-09-10", { title: "normal geplant, gepusht" }),
    ];
    assert.deepEqual(
      zuRaeumendeUhrZeilen(rows, heute).map((r) => r.title),
      ["normal geplant, gepusht"],
    );
  });
});

test("Verdrahtung: wendePlanAn raeumt ueber den Filter, nicht ueber alle Zeilen", () => {
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /removeStaleWatchEntries\(userId, zuRaeumendeUhrZeilen\(/, "der Filter fehlt am Aufruf");
  assert.equal(
    /removeStaleWatchEntries\(userId, aktuell\.length > 0 \? aktuell : oldWorkouts\)/.test(plan),
    false,
    "der alte, ungefilterte Aufruf steht noch da",
  );
});
