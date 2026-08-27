// GLM-Eigenheit aus dem Live-Test (27.08.2026): das nullable Pflichtfeld
// `slot` kommt in 2 von 2 Plan-Laeufen als "am" zurueck — auch an Tagen mit
// genau EINER Einheit, entgegen der Schema-Beschreibung ("NUR setzen, wenn
// zwei Einheiten"). Unter strict:true MUSS das Feld in required stehen, das
// Modell kann es also nicht weglassen, nur null waehlen — und GLM waehlt "am".
//
// Ohne Bereinigung wuerde eine Einzel-Einheit als halber Doppeltag angezeigt
// und verletzte die 8.4-Invariante (ein Tag hat EINE Einheit oder ein
// AM/PM-Paar). Regel 0b in lib/planNormalize.ts setzt den Slot einer
// Einzel-Einheit auf ganztags — und zwar VOR Regel 2, damit ein danach
// ergaenzter fixer Abend-Termin das echte Paar wiederherstellen kann.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalisierePlan } from "../lib/planNormalize.ts";

const TAG = (extra) => ({
  date: "2026-08-31", // ein Montag
  title: "Lockerer Dauerlauf",
  detail: "55 Min ruhig in Zone 2.",
  sessionTyp: "z1z2",
  durationMin: 55,
  watchEligible: true,
  ...extra,
});

test("eine Einzel-Einheit verliert ihren erfundenen Tagesabschnitt", async (t) => {
  await t.test("slot 'am' wird ganztags, der Bericht haelt es fest", () => {
    const { workouts, bericht } = normalisierePlan([TAG({ slot: "am" })], { von: "2026-08-31", tage: 1 });
    const w = workouts.find((x) => x.title === "Lockerer Dauerlauf");
    assert.equal(w.slot, "ganztags");
    assert.deepEqual(bericht.slotBereinigt, ["2026-08-31"]);
  });

  await t.test("slot 'pm' ebenso", () => {
    const { workouts } = normalisierePlan([TAG({ slot: "pm" })], { von: "2026-08-31", tage: 1 });
    assert.equal(workouts.find((x) => x.title === "Lockerer Dauerlauf").slot, "ganztags");
  });

  await t.test("ohne Slot passiert nichts — kein Berichtseintrag", () => {
    const { workouts, bericht } = normalisierePlan([TAG({})], { von: "2026-08-31", tage: 1 });
    assert.equal(workouts.find((x) => x.title === "Lockerer Dauerlauf").slot ?? "ganztags", "ganztags");
    assert.deepEqual(bericht.slotBereinigt, []);
  });

  await t.test("ein ECHTES AM/PM-Paar bleibt unangetastet", () => {
    const { workouts, bericht } = normalisierePlan(
      [
        TAG({ slot: "am" }),
        TAG({ slot: "pm", title: "Krafttraining", detail: "40 Min Athletik.", sessionTyp: "kraft", durationMin: 40 }),
      ],
      { von: "2026-08-31", tage: 1 },
    );
    const slots = workouts.map((w) => w.slot).sort();
    assert.deepEqual(slots, ["am", "pm"]);
    assert.deepEqual(bericht.slotBereinigt, []);
  });

  await t.test("ergaenzt Regel 2 einen fixen Abend-Termin, wird das Paar wieder echt", () => {
    // Reihenfolge-Beweis: Regel 0b nimmt der Einzel-Einheit erst den Slot,
    // Regel 2 haengt das Vereinstraining als pm an und setzt die bestehende
    // Einheit zurueck auf am — am Ende steht ein verdientes Paar, kein
    // erfundenes.
    const skelett = { eintraege: [{ tag: "Mo", rolle: "fix", sport: "Fussball" }] };
    const { workouts } = normalisierePlan([TAG({ slot: "am" })], { von: "2026-08-31", tage: 1, skelett });
    const lauf = workouts.find((x) => x.title === "Lockerer Dauerlauf");
    const fix = workouts.find((x) => x.sessionTyp === "fix");
    assert.ok(fix, "der fixe Termin wurde nicht ergaenzt");
    assert.equal(lauf.slot, "am");
    assert.equal(fix.slot, "pm");
  });
});
