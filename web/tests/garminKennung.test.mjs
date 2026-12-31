// Garmins Aktivitaets-Kennung und unser Praefix davor.
//
// Gespeichert wird «garmin-24391502592», damit eine Garmin-Kennung von der
// eines anderen Anbieters unterscheidbar bleibt. Zu Garmin selbst gehoert nur
// die Zahl: am 17.09.2026 ging der Praefix mit in eine Adresse, Garmin
// antwortete mit 500, und der Fehler sah nach einem Problem beim Anbieter aus.

import test from "node:test";
import assert from "node:assert/strict";

const { garminAktivitaetsId } = await import("../lib/garminActivityDetail.ts");

test("garminAktivitaetsId schaelt den Praefix ab", () => {
  assert.equal(garminAktivitaetsId("garmin-24391502592"), "24391502592");
  assert.equal(garminAktivitaetsId("24391502592"), "24391502592", "eine rohe Zahl bleibt, wie sie ist");
});

test("Was keine Garmin-Kennung ist, ergibt null statt eines kaputten Pfades", () => {
  // Eine Strava-Zeile, eine manuelle Zeile, eine COROS-Kennung.
  assert.equal(garminAktivitaetsId("strava-12345"), null);
  assert.equal(garminAktivitaetsId("coros-abc123"), null);
  assert.equal(garminAktivitaetsId("rl-test-9001"), null);
  assert.equal(garminAktivitaetsId("garmin-"), null, "Praefix ohne Zahl");
  assert.equal(garminAktivitaetsId("garmin-abc"), null);
  assert.equal(garminAktivitaetsId(""), null);
  assert.equal(garminAktivitaetsId(null), null);
  assert.equal(garminAktivitaetsId(undefined), null);
});

test("Der doppelte Praefix wird nicht still halbiert", () => {
  // "garmin-garmin-123" ist ein Datenfehler, kein gueltiger Pfad. Wuerde die
  // Funktion nur einmal abschneiden und "garmin-123" zurueckgeben, ginge
  // genau der Fehler wieder an Garmin, den dieser Test verhindern soll.
  assert.equal(garminAktivitaetsId("garmin-garmin-123"), null);
});
