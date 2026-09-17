// Garmins Aktivitaets-Kennung — und der Praefix, der nie in ihren Pfad darf.
//
// DER VORFALL (17.09.2026): Der erste echte Live-Abruf der Streckenspur ueber
// /admin scheiterte mit "Garmin request failed (500)". In der angezeigten URL
// stand
//   /activity-service/activity/garmin-24391502592/details
// — also unsere externalId MIT dem Praefix "garmin-", das lib/garminConnect.ts
// beim Speichern setzt, damit eine Garmin-Kennung von einer Strava-Kennung
// unterscheidbar bleibt. Garmin bekam eine ID, die es nicht gibt, und
// antwortete mit 500. Der Fehler sah nach einem Problem beim Anbieter aus und
// lag bei uns.
//
// garminAktivitaetsId() existiert genau dafuer und war an dieser Stelle nicht
// benutzt. Bis heute hatte die Funktion keinen einzigen Test, obwohl die
// gesamte ID-Umformung an ihr haengt.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { garminAktivitaetsId } = await import("../lib/garminActivityDetail.ts");

test("garminAktivitaetsId schaelt den Praefix ab", () => {
  assert.equal(garminAktivitaetsId("garmin-24391502592"), "24391502592");
  assert.equal(garminAktivitaetsId("24391502592"), "24391502592", "eine rohe Zahl bleibt, wie sie ist");
});

test("Was keine Garmin-Kennung ist, ergibt null statt eines kaputten Pfades", () => {
  // Eine Strava-Zeile, eine manuelle Zeile, eine COROS-Kennung: alle drei
  // wuerden ungefiltert in Garmins Pfad landen und dort einen 500 ausloesen.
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

/**
 * Den Block ausschneiden, der einen Platzhalter belegt.
 *
 * Bewusst NICHT die ganze Datei durchsuchen: `garminAktivitaetsId` kaeme dort
 * auch dann vor, wenn der Aufruf in einem ganz anderen Zweig steht oder sein
 * Ergebnis verworfen wird. Genau so bleibt ein Waechter gruen, waehrend die
 * Regel, die er halten soll, verschwunden ist.
 */
function block(quelle, marke) {
  const start = quelle.indexOf(marke);
  assert.ok(start >= 0, `Anker nicht gefunden: ${marke}`);
  // Bis zur naechsten Zeile, die auf derselben Ebene schliesst.
  const rest = quelle.slice(start);
  const ende = rest.indexOf("\n    }\n");
  assert.ok(ende > 0, `Blockende nach ${marke} nicht gefunden`);
  return rest.slice(0, ende);
}

test("Waechter: die Admin-Probe setzt eine BEREINIGTE Kennung in Garmins Pfad", () => {
  const quelle = readFileSync("lib/adminActions.ts", "utf8");
  const b = block(quelle, 'if (pfad.includes("{activity_id}"))');

  assert.ok(
    b.includes("garminAktivitaetsId"),
    "Der Block muss die Kennung ueber garminAktivitaetsId schaelen — sonst geht unser Praefix an Garmin.",
  );
  assert.ok(
    !/replaceAll\("\{activity_id\}",\s*\w+\.externalId\)/.test(b),
    "Die ROHE externalId darf nicht in den Pfad: genau das ergab /activity/garmin-24391502592/details und einen 500.",
  );
});
