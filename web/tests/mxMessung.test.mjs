// R-55 / R-56 / R-57 — Griffkraft, Runden-Kennzahlen, Muster-Interpretation.

import test from "node:test";
import assert from "node:assert/strict";

import {
  AUSREISSER_FAKTOR,
  DECAY_FENSTER,
  GRIP_DECAY_HOCH_PCT,
  HF_DRIFT_DEUTLICH_BPM,
  LAP_DECAY_HOCH_PCT,
  MX_GUARDRAILS,
  erkenneMuster,
  erkenneRaceGap,
  pulsDrift,
  rundenKennzahlen,
  werteGripAus,
} from "../lib/mxMessung.ts";

/** Runden aus Sekunden bauen, optional mit Puls. */
const r = (sekunden, puls) => sekunden.map((s, i) => ({ sekunden: s, puls: puls?.[i] }));

test("Grip Decay und Recovery, rechts und links getrennt", () => {
  const a = werteGripAus({
    gripLinksPre: 50, gripLinksPost: 40, gripLinksPlus10: 46,
    gripRechtsPre: 54, gripRechtsPost: 48, gripRechtsPlus10: 52,
  });
  assert.ok(a);
  assert.equal(a.decayLinks, 20);          // (50-40)/50
  assert.equal(a.decayRechts, 11.1);       // (54-48)/54
  assert.equal(a.recoveryLinks, 92);       // 46/50
  assert.equal(a.recoveryRechts, 96.3);    // 52/54
  assert.match(a.text, /links 20 %/);
  assert.match(a.text, /rechts 11\.1 %/);
});

test("eine einzelne Seite reicht, fehlende Werte ergeben null", () => {
  const nurLinks = werteGripAus({ gripLinksPre: 50, gripLinksPost: 45 });
  assert.ok(nurLinks);
  assert.equal(nurLinks.decayLinks, 10);
  assert.equal(nurLinks.decayRechts, null);
  assert.equal(nurLinks.recoveryLinks, null);

  // Ohne PRE gibt es keinen Bezug — dann wird nichts gerechnet.
  assert.equal(werteGripAus({ gripLinksPost: 45 }), null);
  assert.equal(werteGripAus({}), null);
  assert.equal(werteGripAus(null), null);
});

test("unplausible Griffwerte werden verworfen, nicht gerechnet", () => {
  // 500 kg ist kein Dynamometer-Wert, sondern ein Tippfehler.
  assert.equal(werteGripAus({ gripLinksPre: 500, gripLinksPost: 45 }), null);
  assert.equal(werteGripAus({ gripLinksPre: 50, gripLinksPost: 0 }), null);
});

test("Arm-Pump-RPE kommt in den Text, wenn er da ist", () => {
  const a = werteGripAus({ gripLinksPre: 50, gripLinksPost: 42, armPumpRpe: 7 });
  assert.match(a.text, /Arm-Pump-RPE 7\/10/);
});

test("Runden-Kennzahlen: Best, Schnitt, Streuung, Lap Decay", () => {
  // Zehn Runden, die letzten fuenf deutlich langsamer.
  const k = rundenKennzahlen(r([100, 101, 99, 100, 100, 106, 107, 105, 106, 106]));
  assert.ok(k);
  assert.equal(k.anzahl, 10);
  assert.equal(k.bestS, 99);
  // (106.0 - 100.0) / 100.0 = +6 %
  assert.equal(k.lapDecayPct, 6);
  assert.ok(k.cvPct > 0);
  assert.equal(k.markiert, 0);
  assert.match(k.text, /Lap Decay \+6 %/);
});

test("eine Sturzrunde wird MARKIERT, nicht stillschweigend geloescht", () => {
  // Runde 6 dauert mehr als das 1.5-Fache des Medians — ein Ereignis,
  // kein Ermuedungseffekt.
  const k = rundenKennzahlen(r([100, 101, 99, 100, 100, 240, 101, 100, 102, 101, 100]));
  assert.ok(k);
  assert.equal(k.markiert, 1, "die Sturzrunde muss gezaehlt werden");
  assert.equal(k.anzahl, 10, "und aus der Rechnung fallen");
  // Sie darf den Decay nicht verfaelschen: ohne sie laufen die Runden gleich.
  assert.ok(Math.abs(k.lapDecayPct) < 2, `Decay ${k.lapDecayPct} — die Sturzrunde wirkt noch mit`);
  // Und sie muss SICHTBAR sein.
  assert.match(k.text, /Ausreisser markiert/);
});

test("zu wenig Runden ergeben keine Kennzahlen und keinen Decay", () => {
  assert.equal(rundenKennzahlen(r([100, 101])), null);
  assert.equal(rundenKennzahlen(null), null);
  assert.equal(rundenKennzahlen([]), null);

  // Drei Runden reichen fuer Streuung, aber nicht fuer zwei Decay-Fenster.
  const k = rundenKennzahlen(r([100, 105, 110]));
  assert.ok(k);
  assert.equal(k.lapDecayPct, null, "Decay braucht zwei volle Fenster");
});

test("Pulsdrift misst dieselben Fenster wie der Lap Decay", () => {
  const d = pulsDrift(r(Array(10).fill(100), [150, 151, 149, 150, 150, 162, 163, 161, 162, 162]));
  assert.equal(d, 12);
  // Zu wenig Werte: keine Aussage.
  assert.equal(pulsDrift(r([100, 100, 100], [150, 152, 151])), null);
  assert.equal(DECAY_FENSTER, 5);
});

test("Muster A: Rundenabfall mit Griffkraftverlust, Puls stabil", () => {
  const b = erkenneMuster({ lapDecayPct: 8, gripDecayPct: 22, pulsDriftBpm: 2 });
  assert.equal(b.muster, "lokal");
  assert.match(b.text, /Muster A/);
  // R-57: Hypothese, nicht Diagnose.
  assert.match(b.text, /nicht bewiesen/);
  assert.match(b.text, /MX10/);
});

test("Muster B: Rundenabfall mit steigendem Puls, Griffkraft wenig veraendert", () => {
  const b = erkenneMuster({ lapDecayPct: 8, gripDecayPct: 5, pulsDriftBpm: 14 });
  assert.equal(b.muster, "kardiovaskulaer");
  assert.match(b.text, /Muster B/);
  assert.match(b.text, /keine Ursache/);
});

test("beides oder nichts auffaellig: keine Festlegung", () => {
  // Griff UND Puls auffaellig — das Dokument kennt dafuer kein Muster.
  const beide = erkenneMuster({ lapDecayPct: 8, gripDecayPct: 22, pulsDriftBpm: 14 });
  assert.equal(beide.muster, null);
  assert.match(beide.text, /nicht eindeutig/);

  // Ohne Rundenabfall gibt es gar kein Muster — er ist die Voraussetzung.
  const kein = erkenneMuster({ lapDecayPct: 1, gripDecayPct: 30, pulsDriftBpm: 20 });
  assert.equal(kein.muster, null);
  assert.equal(kein.text, "", "ohne Rundenabfall wird nichts behauptet");
});

test("fehlende Werte fuehren nie zu einem Muster", () => {
  assert.equal(erkenneMuster({ lapDecayPct: null, gripDecayPct: 30, pulsDriftBpm: 20 }).muster, null);
  const ohneGrip = erkenneMuster({ lapDecayPct: 8, gripDecayPct: null, pulsDriftBpm: 14 });
  // Ohne Griffwert bleibt Muster B moeglich — es verlangt "wenig veraendert",
  // und "nicht gemessen" ist nicht "hoch".
  assert.equal(ohneGrip.muster, "kardiovaskulaer");
  const garnichts = erkenneMuster({ lapDecayPct: 8, gripDecayPct: null, pulsDriftBpm: null });
  assert.equal(garnichts.muster, null);
});

test("Muster C vergleicht Rennen gegen Training", () => {
  const b = erkenneRaceGap({ raceBestS: 110, trainingBestS: 100, raceMentalRpe: 8, trainingMentalRpe: 5 });
  assert.equal(b.muster, "race-gap");
  assert.match(b.text, /10 % unter/);
  assert.match(b.text, /8 gegen 5/);
  // Keine psychologische Diagnose.
  assert.match(b.text, /separat untersucht/);

  // Gleich schnell: kein Befund.
  assert.equal(erkenneRaceGap({ raceBestS: 101, trainingBestS: 100 }).muster, null);
  assert.equal(erkenneRaceGap({ raceBestS: null, trainingBestS: 100 }).muster, null);
});

test("die Leitplanken nennen alle vier Verbote aus 16.4.8", () => {
  assert.match(MX_GUARDRAILS, /Hypothese/);
  assert.match(MX_GUARDRAILS, /Kausalitaet aus Korrelation/);
  assert.match(MX_GUARDRAILS, /Overtraining-Urteil/);
  assert.match(MX_GUARDRAILS, /Readiness-Daten/);
  assert.match(MX_GUARDRAILS, /Gruppengrenzwert/);
});

test("die Schwellen stehen als benannte Konstanten, nicht im Code verstreut", () => {
  // Sie sind Setzungen und muessen auffindbar sein, um sie mit echten Daten
  // nachzuziehen — genau das verlangt 16.4.6/16.4.8.
  assert.equal(typeof LAP_DECAY_HOCH_PCT, "number");
  assert.equal(typeof GRIP_DECAY_HOCH_PCT, "number");
  assert.equal(typeof HF_DRIFT_DEUTLICH_BPM, "number");
  assert.equal(AUSREISSER_FAKTOR, 1.5);
});
