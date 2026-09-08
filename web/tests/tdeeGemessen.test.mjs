// Gemessene Trainingskalorien schlagen die MET-Schaetzung.
//
// ── DIE MESSUNG, DIE DAS AUSGELOEST HAT (03.09.2026) ───────────────────────
// 25 echte Einheiten aus der Produktion, unsere Schaetzung gegen die Zahl der
// Uhr. Mittlere absolute Abweichung 34.4 %, mit System:
//
//   Laufen   -2 bis  -8 %   die ACSM-Gleichung mit Pace trifft
//   Rad     +26 bis +210 %  ohne Geschwindigkeit greift ein Richtwert, und
//                           eine lockere Fahrt sieht darin aus wie eine
//                           zuegige (122 kcal gemessen, 378 geschaetzt)
//   Kraft   -33 bis  -62 %  der Richtwert kennt weder Saetze noch Pausen
//
// Die Zahl der Uhr lag die ganze Zeit in activities.garmin_detail.kalorien —
// gespeichert, aber ohne einen einzigen Leser.
//
// ── WAS HIER SCHIEFGEHEN KANN ──────────────────────────────────────────────
// Zwei Dinge, und beide haben eigene Tests:
//   1. DOPPELZAEHLUNG. Garmin liefert Gesamtkalorien, also inklusive dessen,
//      was der Koerper in der Zeit ohnehin verbraucht haette. Dieser Anteil
//      steckt schon im Grundumsatz — er muss abgezogen werden.
//   2. EINE KAPUTTE GERAETEZAHL. Sie traegt das Etikett "gemessen" und wird
//      deshalb nicht hinterfragt. Unplausible Werte muessen auf die Schaetzung
//      zurueckfallen, nicht durchgereicht werden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { berechneTdee, metFuerEinheit } from "../lib/tdee.ts";

/** Fynns Stammdaten, damit die Zahlen unten vergleichbar bleiben. */
const KOERPER = { gewichtKg: 75, groesseCm: 178, geburtsjahr: 1996, geschlecht: "m", jahr: 2026 };
const tdee = (einheiten, extra = {}) => berechneTdee({ ...KOERPER, einheiten, ...extra });

test("die gemessene Zahl gewinnt gegen die Schaetzung", () => {
  // Der echte Fall: 92 Min Rad, Uhr 786 kcal, unsere Schaetzung 992.
  const rad = { titel: "Künten Radfahren", minuten: 92, typ: "cycling" };
  const geschaetzt = tdee([rad]);
  const gemessen = tdee([{ ...rad, gemesseneKcal: 786 }]);
  assert.ok(geschaetzt.kcal !== gemessen.kcal, "die gemessene Zahl aendert nichts — sie wird nicht gelesen");
  assert.ok(
    gemessen.training < geschaetzt.training,
    `gemessen (${Math.round(gemessen.training)}) muesste unter der Schaetzung (${Math.round(geschaetzt.training)}) liegen`,
  );
  assert.match(gemessen.herleitung, /laut Uhr/, "die Herkunft muss in der Herleitung stehen");
});

test("KEINE DOPPELZAEHLUNG: der Grundumsatz der Trainingszeit wird abgezogen", () => {
  // Eine Stunde bei einem Grundumsatz von rund 1750 kcal/Tag sind rund 73 kcal,
  // die ohnehin verbraucht worden waeren. Sie duerfen nicht zweimal zaehlen.
  const roh = 700;
  const r = tdee([{ titel: "Lauf", minuten: 60, typ: "running", gemesseneKcal: roh }]);
  const ruheAnteil = r.grundumsatz / 24;
  assert.ok(
    Math.abs(r.training - (roh - ruheAnteil)) < 1,
    `training=${Math.round(r.training)}, erwartet ${Math.round(roh - ruheAnteil)} (${roh} minus ${Math.round(ruheAnteil)} Grundumsatz)`,
  );
  assert.ok(r.training < roh, "der volle Messwert wurde uebernommen — das zaehlt den Grundumsatz doppelt");
  assert.match(r.herleitung, /Grundumsatz/, "der Abzug gehoert in die Herleitung, sonst wirkt die Zahl falsch");
});

test("eine unplausible Gearetezahl faellt auf die Schaetzung zurueck", () => {
  const einheit = { titel: "Lauf", minuten: 60, typ: "running", paceMinProKm: 5.5 };
  const referenz = tdee([einheit]).training;
  for (const [kcal, was] of [
    [50, "viel zu niedrig (Sensorfehler)"],
    [12000, "viel zu hoch (Einheitenfehler)"],
    [0, "null"],
    [-300, "negativ"],
  ]) {
    const r = tdee([{ ...einheit, gemesseneKcal: kcal }]);
    assert.ok(
      Math.abs(r.training - referenz) < 1,
      `${was}: ${kcal} kcal wurde uebernommen statt verworfen (training=${Math.round(r.training)})`,
    );
    assert.match(r.herleitung, /geschaetzt/, `${was}: die Herleitung muesste die Schaetzung ausweisen`);
  }
});

test("REGRESSION: ohne gemessene Zahl aendert sich nichts", () => {
  // Die allermeisten Einheiten haben keinen Messwert (Strava ohne Garmin,
  // manuell erfasst, geplant). Fuer sie muss alles bleiben wie bisher.
  const einheiten = [
    { titel: "Longrun", minuten: 109, typ: "running", paceMinProKm: 5.2 },
    { titel: "Krafttraining", minuten: 40, typ: "strength" },
  ];
  const a = tdee(einheiten);
  const b = tdee(einheiten.map((e) => ({ ...e, gemesseneKcal: null })));
  assert.equal(a.kcal, b.kcal);
  assert.equal(Math.round(a.training), Math.round(b.training));
  assert.match(a.herleitung, /MET/, "ohne Messwert muss die MET-Herleitung sichtbar bleiben");
});

test("gemischter Tag: eine Einheit gemessen, eine geschaetzt", () => {
  // Der Normalfall an einem Doppeltag — Garmin zeichnet den Lauf auf, das
  // Vereinstraining nicht.
  const r = tdee([
    { titel: "Lauf", minuten: 42, typ: "running", paceMinProKm: 5.38, gemesseneKcal: 472 },
    { titel: "Fussballtraining", minuten: 90, typ: "fussball" },
  ]);
  assert.match(r.herleitung, /laut Uhr/);
  assert.match(r.herleitung, /geschaetzt/);
  assert.ok(r.training > 400, `Trainingsanteil zu klein: ${Math.round(r.training)}`);
});

test("DIE ECHTEN AUSREISSER werden kleiner", () => {
  // Die drei schlimmsten Faelle aus der Messung. Kein exakter Zielwert, aber
  // die Richtung muss stimmen: naeher an der Uhr als vorher.
  const faelle = [
    { titel: "Lenzburg Radfahren", minuten: 36, typ: "cycling", gemessen: 122 },
    { titel: "Künten Radfahren", minuten: 51, typ: "cycling", gemessen: 244 },
    { titel: "Künten Radfahren", minuten: 291, typ: "cycling", gemessen: 2183 },
  ];
  for (const f of faelle) {
    const alt = tdee([{ titel: f.titel, minuten: f.minuten, typ: f.typ }]);
    const neu = tdee([{ titel: f.titel, minuten: f.minuten, typ: f.typ, gemesseneKcal: f.gemessen }]);
    // Verglichen wird gegen den NETTO-Erwartungswert: die Messung abzueglich
    // des Grundumsatzes derselben Zeit. Gegen die Brutto-Messung zu pruefen
    // waere falsch — der Abzug ist die Doppelzaehlungs-Korrektur, kein Fehler.
    const soll = f.gemessen - neu.grundumsatz / 24 / 60 * f.minuten;
    const abwAlt = Math.abs(alt.training - soll) / soll;
    const abwNeu = Math.abs(neu.training - soll) / soll;
    assert.ok(abwNeu < abwAlt, `${f.titel}: neu ${(abwNeu * 100).toFixed(0)} % daneben, alt ${(abwAlt * 100).toFixed(0)} %`);
    assert.ok(abwNeu < 0.02, `${f.titel}: ${(abwNeu * 100).toFixed(0)} % vom Netto-Sollwert entfernt`);
  }
});

test("die MET-Schaetzung selbst bleibt unveraendert", () => {
  // metFuerEinheit speist auch andere Stellen. Der Umbau darf sie nicht
  // anfassen.
  assert.equal(metFuerEinheit({ titel: "Lauf", minuten: 60, paceMinProKm: 5 }).met.toFixed(1), "12.4");
  assert.equal(metFuerEinheit({ titel: "Krafttraining", minuten: 40 }).met, 3.5);
});

test("Apple meldet AKTIVE Kalorien: kein zweiter Abzug des Grundumsatzes (kcalOhneGrundumsatz)", async () => {
  const { kcalOhneGrundumsatz } = await import("../lib/tdee.ts");
  assert.equal(kcalOhneGrundumsatz("Apple Health"), true);
  assert.equal(kcalOhneGrundumsatz("Garmin"), false);
  assert.equal(kcalOhneGrundumsatz("Strava"), false);
  assert.equal(kcalOhneGrundumsatz(null), false);
  const roh = 700;
  const gesamt = tdee([{ titel: "Lauf", minuten: 60, typ: "running", gemesseneKcal: roh }]);
  const aktiv = tdee([{ titel: "Lauf", minuten: 60, typ: "running", gemesseneKcal: roh, kcalOhneGrundumsatz: true }]);
  assert.ok(Math.abs(aktiv.training - roh) < 1, `aktiv=${Math.round(aktiv.training)}, erwartet ${roh}`);
  assert.ok(aktiv.training > gesamt.training, "der Apple-Wert ist schon netto — er muss HOEHER landen als der Garmin-Wert nach Abzug");
  assert.match(aktiv.herleitung, /aktiv laut Uhr/);
  assert.doesNotMatch(aktiv.herleitung, /abzueglich/);
});
