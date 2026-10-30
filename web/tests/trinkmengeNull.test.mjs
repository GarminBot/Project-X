// "getrunken 0 von 3056 ml" ist keine Trinkmenge.
//
// Garmin meldet 0 ml, wenn der Athlet in Garmin Connect nichts eintraegt. Der
// Kontext gab das als Tatsache weiter, und der Coach mahnte: Erich ueber 25
// Nachrichten lang ("da erinnere ich dich zum dritten Mal liebevoll: 0 von
// 3820 ml getrunken"), Oswald am 29.10. rund zehnmal, dazu Oscar und Alain.
import { test } from "node:test";
import assert from "node:assert/strict";

const { renderGarminAktuell, trinkmengeText } = await import("../lib/garminMetrics.ts");

const HEUTE = "2026-10-29";
const snap = (hydrationMl) => ({
  date: HEUTE,
  readinessScore: 70,
  readinessLevel: "MODERATE",
  recoveryTimeHours: null,
  acuteLoad: null,
  loadRatio: null,
  readinessFeedback: null,
  steps: 4200,
  intensityMinutes: 12,
  averageStress: 28,
  hydrationMl,
  hydrationZielMl: 3056,
});

test("eine 0 von Garmin steht nicht als Trinkmenge im Kontext", () => {
  const text = renderGarminAktuell(snap(0), { heute: HEUTE });
  assert.equal(/getrunken/.test(text), false, text);
  assert.match(text, /4200 Schritte/, "die anderen Tageszaehler bleiben");
});

test("eine eingetragene Menge steht weiter drin", () => {
  assert.match(renderGarminAktuell(snap(1500), { heute: HEUTE }), /getrunken 1500 von 3056 ml/);
});

test("trinkmengeText: 0 und fehlend sind nicht erfasst", () => {
  assert.equal(trinkmengeText({ hydrationMl: 0, hydrationZielMl: 3056 }), null);
  assert.equal(trinkmengeText({ hydrationMl: null, hydrationZielMl: 3056 }), null);
  assert.equal(trinkmengeText({ hydrationMl: 750, hydrationZielMl: null }), "getrunken 750 ml");
});
