// "pre-taper-overload" ist kein Taper, und das Gate fasst keine Ruhetage an.
//
// Zwei Befunde aus derselben Wurzel: es gab kein Praedikat fuer "wird jetzt
// getapert", also stand an beiden Aufrufstellen `phase !== "keiner"`. Damit
// zaehlte die letzte AUFBAUWOCHE vor dem Taper (7.2: Volumen ggf. leicht
// erhoeht, Intensitaet normal) als Taper — in der wichtigsten Woche der Saison.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTaper, istTaper } from "../lib/framework.ts";
import { gateFuerEinheit } from "../lib/gating.ts";

/** Die Gate-Eingabe eines voellig unauffaelligen Tages. */
const RUHIG = {
  stress: null,
  returnToTraining: false,
  nfor: false,
  erholungssignale: 0,
  hrvZweiTageTief: false,
  trend: "stabil",
  phase: "aufbau",
};

test("Taper-Phase und Gate-Reihenfolge", async (t) => {
  await t.test("istTaper deckt genau die drei echten Taper-Phasen ab", () => {
    assert.equal(istTaper("beginn"), true);
    assert.equal(istTaper("mitte"), true);
    assert.equal(istTaper("ende"), true);
    assert.equal(istTaper("keiner"), false);
    assert.equal(istTaper("pre-taper-overload"), false, "die letzte Aufbauwoche ist kein Taper");
  });

  await t.test("die Woche vor dem A-Taper ist pre-taper-overload — und faellt durch istTaper", () => {
    // Amateur: taperDays = 14, also ist Tag 15-21 die Vorstufe.
    for (const tage of [15, 18, 21]) {
      const { phase } = computeTaper(tage, "A", "amateur");
      assert.equal(phase, "pre-taper-overload", `Tag ${tage}`);
      assert.equal(istTaper(phase), false, `Tag ${tage} wurde als Taper gewertet`);
    }
  });

  await t.test("und der echte Taper wird weiterhin erkannt (Regression)", () => {
    for (const tage of [14, 9, 5, 1]) {
      const { phase } = computeTaper(tage, "A", "amateur");
      assert.equal(istTaper(phase), true, `Tag ${tage} vor dem Rennen gilt nicht als Taper (${phase})`);
    }
  });

  await t.test("der Uebergang Vorstufe -> Taper ist genau EIN Wechsel", () => {
    // Das ist die Eigenschaft, an der "dein Taper beginnt heute" haengt: mit
    // der alten Regel (!== "keiner") gab es den Wechsel schon eine Woche
    // frueher — und danach nie wieder.
    let wechsel = 0;
    for (let tage = 30; tage >= 1; tage--) {
      const heute = istTaper(computeTaper(tage, "A", "amateur").phase);
      const gestern = istTaper(computeTaper(tage + 1, "A", "amateur").phase);
      if (heute && !gestern) wechsel++;
    }
    assert.equal(wechsel, 1, "der Taper beginnt nicht genau einmal");
  });

  await t.test("Ruhetag, Fixtermin und Wettkampf werden auch beim Wiedereinstieg nicht gegatet", () => {
    for (const typ of ["ruhe", "fix", "wettkampf"]) {
      assert.deepEqual(
        gateFuerEinheit({ ...RUHIG, typ, returnToTraining: true }),
        { art: "unveraendert" },
        `${typ} wurde wegen Wiedereinstieg heruntergestuft`,
      );
      assert.deepEqual(
        gateFuerEinheit({ ...RUHIG, typ, nfor: true }),
        { art: "unveraendert" },
        `${typ} bekam wegen NFOR einen Ruhetag angeboten`,
      );
    }
  });

  await t.test("bei echten Trainingseinheiten greifen beide Trigger unveraendert (Regression)", () => {
    for (const typ of ["z1z2", "schwelle", "hit", "kraft"]) {
      assert.equal(
        gateFuerEinheit({ ...RUHIG, typ, returnToTraining: true }).art,
        "eine-stufe-runter",
        `${typ}: Wiedereinstieg greift nicht mehr`,
      );
      assert.equal(
        gateFuerEinheit({ ...RUHIG, typ, nfor: true }).art,
        "ruhetag-anbieten",
        `${typ}: NFOR greift nicht mehr`,
      );
    }
  });
});
