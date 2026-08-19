// "Laut Garmin gerade" — aber ist der Stand ueberhaupt von heute?
//
// Die Funktion schrieb das bedingungslos, ohne jede Altersangabe. Die
// Schwesterfunktion renderGarminSnapshot hat die Datumsklammer seit jeher, die
// Oberflaeche auch; nur der Coach-Pfad hatte beides nicht. Und
// getLatestGarminSnapshot hat KEINE Untergrenze: bricht die Garmin-Sitzung
// oder greift ein Rate-Limit, bleibt die letzte Zeile stehen und wird
// weiterhin als "gerade" ausgegeben — der Fehler ist dann unbegrenzt gross UND
// unsichtbar.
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
  await t.test("ein Stand von HEUTE bleibt unveraendert", () => {
    const text = renderGarminAktuell(snap(HEUTE), { heute: HEUTE });
    assert.match(text, /^Laut Garmin gerade:/);
    assert.match(text, /20613 Schritte/);
    assert.match(text, /Erholung noch 14 h/);
    assert.match(text, /Training Readiness 77/);
  });

  await t.test("ein Stand von GESTERN sagt das — und nennt das Datum", () => {
    const text = renderGarminAktuell(snap(GESTERN), { heute: HEUTE });
    assert.equal(/gerade/.test(text), false, "darf nicht mehr 'gerade' behaupten");
    assert.match(text, /NICHT von heute/);
    assert.match(text, new RegExp(GESTERN));
  });

  await t.test("von GESTERN fallen die Tageszaehler ganz weg", () => {
    // Ein Schrittzaehler von gestern beantwortet keine Frage ueber heute, und
    // ein datierter Zwischenstand verfuehrt trotzdem zum Rechnen.
    const text = renderGarminAktuell(snap(GESTERN), { heute: HEUTE });
    for (const weg of ["Schritte", "Intensitaetsminuten", "Stress", "getrunken", "Zwischenstand"]) {
      assert.equal(text.includes(weg), false, `"${weg}" haette wegfallen muessen: ${text}`);
    }
  });

  await t.test("von GESTERN faellt auch die Erholungszeit weg", () => {
    // Ein Countdown von gestern ist abgelaufen.
    const text = renderGarminAktuell(snap(GESTERN), { heute: HEUTE });
    assert.equal(/Erholung noch/.test(text), false, text);
  });

  await t.test("die stabilen Werte bleiben auch von gestern erhalten", () => {
    // Sie altern langsam — sie wegzulassen waere teurer als sie zu datieren.
    const text = renderGarminAktuell(snap(GESTERN), { heute: HEUTE });
    assert.match(text, /Training Readiness 77/);
    assert.match(text, /akute Last 812/);
    assert.match(text, /Last-Verhaeltnis 1\.18/);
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
