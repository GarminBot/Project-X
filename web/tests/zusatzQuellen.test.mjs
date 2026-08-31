// Teilquellen: Zwift und MyWhoosh kennen nur Rollentrainer-Fahrten.
//
// Das Prioritaetsmodell setzt voraus, dass eine Quelle ALLES abdeckt — es
// waehlt genau eine aus, und die fuehrt danach das Zusammenfuehren der
// Duplikate an und steht im Umschalter als die geltende. Eine Indoor-Plattform
// darf das nie werden: sie weiss von Laufen und Aussenfahrten nichts.
//
// Geprueft wird beides, und die zweite Haelfte ist die wichtigere:
//   - eine Zusatzquelle gewinnt nie gegen ein Geraet,
//   - und ohne Zusatzquellen verhaelt sich ALLES exakt wie vorher.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SOURCE_PRIORITY,
  IMMER_MITLESEN,
  MANUAL_SOURCE,
  istZusatzQuelle,
  waehlbareQuellen,
  waehlePrimaerquelle,
  ZUSATZ_QUELLEN,
} from "../lib/sourcePriority.ts";

const ORDER = DEFAULT_SOURCE_PRIORITY;

test("eine Zusatzquelle gewinnt nie gegen ein Geraet", () => {
  // Der Fall, der eintritt: der Athlet faehrt Zwift, hat aber auch Garmin.
  assert.equal(waehlePrimaerquelle(["Zwift", "Garmin"], ORDER), "Garmin");
  assert.equal(waehlePrimaerquelle(["Garmin", "Zwift"], ORDER), "Garmin", "unabhaengig von der Eingabereihenfolge");
  assert.equal(waehlePrimaerquelle(["MyWhoosh", "Strava"], ORDER), "Strava");
  assert.equal(waehlePrimaerquelle(["Zwift", "MyWhoosh", "Strava", "Garmin"], ORDER), "Garmin");
});

test("ohne jedes Geraet gewinnt die Zusatzquelle — sonst saehe der Athlet gar nichts", () => {
  assert.equal(waehlePrimaerquelle(["Zwift"], ORDER), "Zwift");
  // Stabil gegen die Eingabereihenfolge: der Prompt-Cache haengt an
  // byte-gleichen Antworten, ein wackelnder Wert entwertet ihn.
  assert.equal(waehlePrimaerquelle(["Zwift", MANUAL_SOURCE], ORDER), "Zwift");
  assert.equal(waehlePrimaerquelle([MANUAL_SOURCE, "Zwift"], ORDER), "Zwift");
  assert.equal(waehlePrimaerquelle([MANUAL_SOURCE], ORDER), MANUAL_SOURCE);
  assert.equal(waehlePrimaerquelle([], ORDER), undefined);
});

test("REGRESSION: ohne Zusatzquellen aendert sich nichts", () => {
  // Der Zustand aller heutigen Konten. Waere hier ein Unterschied, haette der
  // Umbau vier Athleten betroffen, die von Zwift nichts wissen.
  const faelle = [
    [["Garmin", "Strava"], "Garmin"],
    [["Strava", "Garmin"], "Garmin"],
    [["Strava"], "Strava"],
    [["Strava", MANUAL_SOURCE], "Strava"],
    [["Apple Health", "Strava"], "Apple Health"],
    [["Polar", "Suunto", "Strava"], "Polar"],
  ];
  for (const [vorhanden, erwartet] of faelle) {
    assert.equal(waehlePrimaerquelle(vorhanden, ORDER), erwartet, `bei [${vorhanden.join(", ")}]`);
  }
});

test("der Umschalter bietet weder Manuell noch eine Zusatzquelle an", () => {
  // Eine Zusatzquelle waehlen zu koennen hiesse "alles andere ausblenden" —
  // genau das Gegenteil dessen, wofuer sie da ist.
  assert.deepEqual(waehlbareQuellen(["Garmin", "Zwift", MANUAL_SOURCE, "Strava"]), ["Garmin", "Strava"]);
  assert.deepEqual(waehlbareQuellen(["Zwift", "MyWhoosh"]), [], "nur Zusatzquellen: kein Umschalter");
  // Regression: die Reihenfolge bleibt, und ein gewoehnlicher Fall ist
  // unveraendert.
  assert.deepEqual(waehlbareQuellen(["Garmin", "Strava"]), ["Garmin", "Strava"]);
});

test("IMMER_MITLESEN traegt Manuell UND jede Zusatzquelle", () => {
  // Die Liste an EINER Stelle. Der urspruengliche "Manuell"-Fehler entstand,
  // weil sie einzeln im Lesepfad stand und beim naechsten Anbieter niemand
  // daran dachte.
  assert.ok(IMMER_MITLESEN.includes(MANUAL_SOURCE));
  for (const q of ZUSATZ_QUELLEN) {
    assert.ok(IMMER_MITLESEN.includes(q), `${q} fehlt in IMMER_MITLESEN`);
    assert.ok(istZusatzQuelle(q));
  }
  assert.ok(!istZusatzQuelle("Garmin"));
  assert.ok(!istZusatzQuelle(MANUAL_SOURCE), "Manuell ist keine Zusatzquelle — es schlaegt jede Messung");
});

test("jede Zusatzquelle steht auch in DEFAULT_SOURCE_PRIORITY", () => {
  // Sonst wirft resolveSourceOrder sie raus (bewusst, gegen Altbestand), und
  // sortiereNachQuelle gibt ihr MAX_SAFE_INTEGER — sie sortierte dann in jeder
  // Zusammenfuehrung ans Ende, auch wenn sie die einzige Quelle mit Watt ist.
  for (const q of ZUSATZ_QUELLEN) {
    assert.ok(DEFAULT_SOURCE_PRIORITY.includes(q), `${q} fehlt in DEFAULT_SOURCE_PRIORITY`);
  }
});
