// "Ich habe schlicht kein Werkzeug" — dreimal hintereinander, und es stimmte nicht.
//
// ── WAS WIRKLICH WAR ───────────────────────────────────────────────────────
// Der Athlet fragte am 26.08.2026 dreimal nach den Strava-Segmenten seines
// Laufs vom Morgen. Der Coach antwortete jedes Mal, er habe kein Werkzeug
// dafuer — zuletzt sogar "und das wird sich auch nicht aendern".
//
// An den Produktionsdaten nachgesehen: der Lauf WURDE geprueft (26.08. 10:50),
// und es hatte schlicht kein Abschnitt die Mindestlaenge von 300 m erreicht.
// 30 von 35 Laeufen desselben Kontos haben Segmente. Die Faehigkeit war da,
// der Befund war leer — zwei sehr verschiedene Dinge.
//
// DREI URSACHEN, die zusammenwirkten:
//   1. Der Kontext nannte nicht, ZU WELCHER Einheit die Segmente gehoeren.
//      Er zeigte die neueste Einheit, die welche HAT — bei leerer heutiger
//      also die von vorgestern, ohne Hinweis darauf.
//   2. Es gab kein Signal fuer "nachgesehen, nichts gefunden". Der Coach
//      konnte das nicht von "nie nachgesehen" unterscheiden.
//   3. Die falsche Antwort landete im Verlauf, und das Modell hat sich mit
//      jeder Wiederholung fester darauf berufen ("Ich muss ehrlich bleiben,
//      auch wenn du nochmal fragst"). Dieselbe Klasse wie die leere
//      Assistant-Nachricht aus Session 7 und die kaputte Rollenfolge aus
//      Session 28: ein einmal falsch gespeicherter Satz vergiftet jeden
//      folgenden Zug.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderSegmente } from "../lib/stravaSegments.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die Segment-Zeile nennt, zu welcher Einheit sie gehoert", () => {
  const segmente = [
    { name: "Dorfstrasse", distanzM: 1200, sekunden: 244, puls: 168, prRang: 1, steigungProzent: 4.2, hoehenmeter: 50 },
  ];
  const ohne = renderSegmente(segmente);
  const mit = renderSegmente(segmente, "2026-08-24, Fahrt am Nachmittag");

  assert.match(ohne, /Segment-Vergleiche/, "die Zeile entsteht gar nicht mehr");
  assert.match(mit, /aus der Einheit 2026-08-24, Fahrt am Nachmittag/, "die Herkunft fehlt");
  // Regression: der Inhalt selbst bleibt unveraendert.
  assert.match(mit, /Dorfstrasse/);
  assert.match(mit, /persönliche Bestzeit/);
  assert.ok(mit.length > ohne.length, "die Herkunft macht die Zeile nicht laenger — sie fehlt");
});

test("leere Segmente ergeben weiterhin gar keine Zeile", () => {
  // Sonst stuende bei jeder Nachricht eine leere Ueberschrift im Kontext.
  assert.equal(renderSegmente([], "egal"), "");
  assert.equal(renderSegmente(null, "egal"), "");
  assert.equal(renderSegmente(undefined), "");
  // Und Segmente ohne Rang und ohne nennenswerte Steigung sind nicht
  // bemerkenswert — auch dann bleibt die Zeile weg.
  assert.equal(
    renderSegmente([{ name: "flach", distanzM: 800, sekunden: 200, puls: null, prRang: null, steigungProzent: 0.4, hoehenmeter: 2 }], "x"),
    "",
  );
});

test("der Kontext unterscheidet 'nachgesehen, nichts gefunden' von 'nie nachgesehen'", () => {
  const s = lies("../lib/coach.ts");
  // Der Befund haengt an stravaSegmentsAt — ohne dieses Feld ist der
  // Unterschied nicht ausdrueckbar.
  assert.match(s, /neuesteEinheit\.stravaSegmentsAt/, "der Zeitstempel wird nicht ausgewertet");
  assert.match(s, /KEINE hinterlegt/, "es gibt keine Zeile fuer den leeren Befund");
  assert.match(s, /Befund, kein fehlendes Werkzeug/, "der Unterschied wird dem Modell nicht gesagt");
  // Und die Zeile muss auch wirklich in den Block wandern.
  assert.match(s, /ohneSegmente, \.\.\.ausfuehrung/, "die Zeile wird gebaut, aber nicht gerendert");
});

test("das Modell darf sich nicht auf die eigene Fehlauskunft berufen", () => {
  const s = lies("../lib/coach.ts");
  assert.match(s, /EIGENEN FRUEHEREN ANTWORTEN SIND KEIN BELEG/, "die Anker-Regel fehlt");
  assert.match(s, /massgeblich ist der Katalog/, "der Katalog wird nicht als massgeblich benannt");
  // Und der Unterschied, um den es eigentlich geht.
  assert.match(s, /"das kann ich nicht" sind zwei verschiedene Dinge/, "die Unterscheidung Befund/Faehigkeit fehlt");
});
