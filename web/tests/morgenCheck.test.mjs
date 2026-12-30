// R-59 / Abschnitt 5.8: die vier subjektiven Kurz-Items des Morgenberichts.

import test from "node:test";
import assert from "node:assert/strict";

import {
  BELASTUNG_AUFFAELLIG_AB,
  MOTIVATION_AUFFAELLIG_BIS,
  TAGE_IN_FOLGE,
  cmjAbweichung,
  hatMorgenCheck,
  istItem,
  itemAuffaellig,
  morgenCheckSignal,
  morgenCheckZeile,
  stressAusItem,
} from "../lib/morgenCheck.ts";

test("die Skalen laufen gegenlaeufig — und genau eine Stelle loest das auf", () => {
  // Belastung: 5 ist schlecht.
  assert.equal(itemAuffaellig("muedigkeit", 5), true);
  assert.equal(itemAuffaellig("muedigkeit", BELASTUNG_AUFFAELLIG_AB), true);
  assert.equal(itemAuffaellig("muedigkeit", 3), false);
  assert.equal(itemAuffaellig("muskelkater", 4), true);
  assert.equal(itemAuffaellig("muskelkater", 1), false);

  // Motivation: 5 ist gut, 1 ist schlecht. Die Umkehrung ist der Kern —
  // wer sie verwechselt, dreht das Signal um, ohne dass etwas kaputtgeht.
  assert.equal(itemAuffaellig("motivation", 1), true);
  assert.equal(itemAuffaellig("motivation", MOTIVATION_AUFFAELLIG_BIS), true);
  assert.equal(itemAuffaellig("motivation", 4), false);
  assert.equal(itemAuffaellig("motivation", 5), false);
});

test("nur ganze Zahlen von 1 bis 5 zaehlen", () => {
  for (const gut of [1, 2, 3, 4, 5]) assert.equal(istItem(gut), true, String(gut));
  for (const schlecht of [0, 6, -1, 2.5, NaN, Infinity, null, undefined, "3", {}]) {
    assert.equal(istItem(schlecht), false, JSON.stringify(schlecht));
  }
  // Ein unplausibler Wert ist nie auffaellig — sonst wuerde ein Tippfehler
  // ("55" statt "5") ein Downgrade ausloesen.
  assert.equal(itemAuffaellig("muedigkeit", 55), false);
});

test("Stress 1-5 trifft die Stufen der Matrix aus 15.3", () => {
  assert.equal(stressAusItem(1), 2);   // Stufe 1-3: keine Wirkung
  assert.equal(stressAusItem(2), 4);   // Stufe 4-6: leichte Kuerzung
  assert.equal(stressAusItem(3), 6);   // dieselbe Stufe
  assert.equal(stressAusItem(4), 8);   // Stufe 7-8: eine Stufe runter
  assert.equal(stressAusItem(5), 10);  // Stufe 9-10: Ruhetag anbieten

  // Die 4 muss das 5.2-Signal ausloesen (Schwelle dort ist 7).
  assert.ok(stressAusItem(4) >= 7, "Stress-Item 4 muss das 5.2-Signal erreichen");
  assert.ok(stressAusItem(3) < 7, "Stress-Item 3 darf es noch nicht ausloesen");

  assert.equal(stressAusItem(0), null);
  assert.equal(stressAusItem(undefined), null);
});

test("ein einzelner Tag ist kein Signal — erst die Wiederholung", () => {
  const einTag = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 5, muskelkater: 5, motivation: 1 } },
  ]);
  assert.deepEqual(einTag.items, [], "ein Tag reicht nicht");
  assert.equal(einTag.text, "");

  const zweiTage = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 4 } },
    { date: "2026-09-10", check: { muedigkeit: 5 } },
  ]);
  assert.deepEqual(zweiTage.items, ["muedigkeit"]);
  assert.match(zweiTage.text, /Muedigkeit/);
  assert.match(zweiTage.text, new RegExp(String(TAGE_IN_FOLGE)));
});

test("zwei verschiedene Items an zwei Tagen sind kein Signal", () => {
  // Muskelkater gestern, Muedigkeit heute — das sind zwei einzelne Tage,
  // keine Tendenz. Eine Summenformel wuerde hier faelschlich ausloesen.
  const s = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 5, muskelkater: 1 } },
    { date: "2026-09-10", check: { muedigkeit: 1, muskelkater: 5 } },
  ]);
  assert.deepEqual(s.items, []);
});

test("ein unauffaelliger Tag beendet die Reihe, ein fehlender nicht", () => {
  // Dazwischen ein Tag mit ausdruecklich gutem Wert: die Reihe ist gebrochen.
  const gebrochen = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 5 } },
    { date: "2026-09-10", check: { muedigkeit: 2 } },
    { date: "2026-09-09", check: { muedigkeit: 5 } },
  ]);
  assert.deepEqual(gebrochen.items, [], "ein guter Tag dazwischen beendet die Reihe");

  // Dazwischen ein Tag OHNE Angabe: wer sonntags nicht antwortet, soll
  // Samstag und Montag nicht verlieren.
  const luecke = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 5 } },
    { date: "2026-09-10", check: null },
    { date: "2026-09-09", check: { muedigkeit: 4 } },
  ]);
  assert.deepEqual(luecke.items, ["muedigkeit"], "eine Luecke unterbricht nicht");
});

test("mehrere auffaellige Items werden alle genannt", () => {
  const s = morgenCheckSignal([
    { date: "2026-09-11", check: { muedigkeit: 5, motivation: 1 } },
    { date: "2026-09-10", check: { muedigkeit: 4, motivation: 2 } },
  ]);
  assert.deepEqual(s.items.sort(), ["motivation", "muedigkeit"]);
  assert.match(s.text, /Muedigkeit und Motivation|Motivation und Muedigkeit/);
});

test("leere Eingaben stuerzen nicht ab", () => {
  assert.deepEqual(morgenCheckSignal([]).items, []);
  assert.deepEqual(morgenCheckSignal([{ date: "x", check: null }]).items, []);
  assert.deepEqual(morgenCheckSignal([{ date: "x", check: {} }]).items, []);
  assert.equal(hatMorgenCheck(null), false);
  assert.equal(hatMorgenCheck({}), false);
  assert.equal(hatMorgenCheck({ muedigkeit: 3 }), true);
  assert.equal(hatMorgenCheck({ cmjCm: 38 }), true);
});

test("die Kontext-Zeile nennt die Rohwerte (R-50)", () => {
  const z = morgenCheckZeile({ muedigkeit: 4, muskelkater: 2, motivation: 3, cmjCm: 38.42 });
  assert.match(z, /Muedigkeit 4\/5/);
  assert.match(z, /Muskelkater 2\/5/);
  assert.match(z, /Motivation 3\/5/);
  assert.match(z, /38\.4 cm/);
  // Die Leserichtung muss dabeistehen, sonst liest das Modell Motivation falsch.
  // «Motivation umgekehrt» hiess es bis zum 25.12.2026: das liess sich auch als «1 = viel Lust» lesen.
  assert.match(z, /bei Muedigkeit und Muskelkater ist 5 schlecht, bei Motivation ist 5 gut/);

  assert.equal(morgenCheckZeile(null), "");
  assert.equal(morgenCheckZeile({}), "");
});

test("Sprunghoehe nur gegen die EIGENE Norm, ohne erfundene Schwelle", () => {
  const vortage = [40, 41, 39, 40, 40];
  const g = cmjAbweichung(36, vortage);
  assert.ok(g);
  assert.equal(g.normCm, 40);
  assert.equal(g.abweichungPct, -10);

  // Zu wenig Vergleichstage: lieber gar keine Aussage als eine aus zwei Werten.
  assert.equal(cmjAbweichung(36, [40, 41]), null);
  assert.equal(cmjAbweichung(null, vortage), null);
  assert.equal(cmjAbweichung(0, vortage), null);
});
