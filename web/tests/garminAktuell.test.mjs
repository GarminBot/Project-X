// "Laut Garmin gerade" — aber ist der Stand ueberhaupt von heute?
//
// Die Funktion schrieb das bedingungslos, ohne jede Altersangabe. Die
// Schwesterfunktion renderGarminSnapshot hat die Datumsklammer seit jeher, die
// Oberflaeche auch; nur der Coach-Pfad hatte beides nicht. Und
// getLatestGarminSnapshot hat KEINE Untergrenze: bricht die Garmin-Sitzung
// oder greift ein Rate-Limit, bleibt die letzte Zeile stehen und wird
// weiterhin als "gerade" ausgegeben — der Fehler ist dann unbegrenzt gross UND
// unsichtbar.
//
// Seit R-142 (24.12.2026) stehen Readiness, Erholungszeit und Garmins Last hier gar nicht mehr: das
// sind Urteile der Uhr, und er hoert sie nur auf seine Frage (lib/uhrwerte.ts, tests/geraeteUrteil.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderGarminAktuell } from "../lib/garminMetrics.ts";

const HEUTE = "2026-08-19";
const GESTERN = "2026-08-18";

/** Nur die Felder, die renderGarminAktuell liest. */
const snap = (date) => ({
  date,
  readinessScore: 77,
  readinessLevel: "HIGH",
  recoveryTimeHours: 14,
  acuteLoad: 812,
  loadRatio: 1.18,
  readinessFeedback: "Dein Schlaf war kuerzer als ueblich.",
  steps: 20613,
  intensityMinutes: 98,
  averageStress: 31,
  hydrationMl: 1200,
  hydrationZielMl: 2500,
});

test("Garmin-Momentwerte", async (t) => {
  await t.test("ein Stand von HEUTE: was die Uhr zaehlt, ohne ihr Urteil", () => {
    const text = renderGarminAktuell(snap(HEUTE), { heute: HEUTE });
    assert.match(text, /^Laut Garmin gerade: bisher heute \(Zwischenstand\)/);
    for (const da of ["20613 Schritte", "98 Intensitaetsminuten", "Stress 31"]) assert.ok(text.includes(da), da);
    assert.doesNotMatch(text, /Readiness|Erholung|Last|812|1\.18|Schlaf war/);
  });

  await t.test("von GESTERN fallen die Tageszaehler ganz weg", () => {
    // Ein Schrittzaehler von gestern beantwortet keine Frage ueber heute, und
    // ein datierter Zwischenstand verfuehrt trotzdem zum Rechnen.
    const text = renderGarminAktuell(snap(GESTERN), { heute: HEUTE });
    for (const weg of ["Schritte", "Intensitaetsminuten", "Stress", "getrunken", "Zwischenstand"]) {
      assert.equal(text.includes(weg), false, `"${weg}" haette wegfallen muessen: ${text}`);
    }
  });

  await t.test("von GESTERN bleibt nichts: kein Kopf, kein 'gerade'", () => {
    assert.equal(renderGarminAktuell(snap(GESTERN), { heute: HEUTE }), "");
  });

  await t.test("OHNE heute-Angabe verhaelt es sich wie bisher (Regression)", () => {
    // Kein Aufrufer darf still kippen.
    const alt = renderGarminAktuell(snap(GESTERN));
    assert.match(alt, /^Laut Garmin gerade:/);
    assert.match(alt, /20613 Schritte/);
  });

  await t.test("bleibt nach dem Filtern nichts uebrig, kommt auch kein Kopf", () => {
    const nurZaehler = { date: GESTERN, steps: 500, intensityMinutes: null, averageStress: null,
      hydrationMl: null, hydrationZielMl: null, readinessScore: null, readinessLevel: null,
      recoveryTimeHours: null, acuteLoad: null, loadRatio: null, readinessFeedback: null };
    assert.equal(renderGarminAktuell(nurZaehler, { heute: HEUTE }), "");
    // Derselbe Schnappschuss von heute liefert sehr wohl etwas.
    assert.match(renderGarminAktuell({ ...nurZaehler, date: HEUTE }, { heute: HEUTE }), /500 Schritte/);
  });

  await t.test("kein Schnappschuss ergibt einen leeren String", () => {
    assert.equal(renderGarminAktuell(null, { heute: HEUTE }), "");
  });
});
