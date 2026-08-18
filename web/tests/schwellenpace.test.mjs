// Die Plausibilitaets-Bandbreite fuer die Schwellenpace.
//
// Anlass: in Produktion standen 50.01 und 49.59 min/km — Garmin lieferte fuer
// zwei Konten rund 0.333 m/s. Der eine Schreibpfad (lib/garminMetrics.ts) hat
// die Pruefung seit dem 09.08., der andere (lib/thresholds.ts) hatte sie nie.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PACE_MAX_MIN_PRO_KM,
  PACE_MIN_MIN_PRO_KM,
  paceAusGeschwindigkeit,
  paceIstPlausibel,
} from "../lib/thresholds.ts";

test("der reale Produktionsfall wird verworfen", () => {
  // 0.3333 m/s -> 50.01 min/km. Genau der Wert, der bei zwei Athleten stand.
  assert.equal(paceAusGeschwindigkeit(0.3333), undefined);
  assert.equal(paceAusGeschwindigkeit(0.336), undefined); // 49.60
});

test("plausible Schwellengeschwindigkeiten kommen durch", () => {
  // 3.99 m/s = 14.4 km/h -> 4.18 min/km (fynns hinterlegter Wert).
  assert.equal(paceAusGeschwindigkeit(3.988), 4.18);
  // 3.56 m/s -> 4.68 min/km (erichs Wert).
  assert.equal(paceAusGeschwindigkeit(3.562), 4.68);
});

test("die Bandgrenzen selbst gelten noch als plausibel", () => {
  assert.equal(paceIstPlausibel(PACE_MIN_MIN_PRO_KM), true);
  assert.equal(paceIstPlausibel(PACE_MAX_MIN_PRO_KM), true);
  assert.equal(paceIstPlausibel(PACE_MIN_MIN_PRO_KM - 0.01), false);
  assert.equal(paceIstPlausibel(PACE_MAX_MIN_PRO_KM + 0.01), false);
});

test("eine Weltrekord-Pace faellt raus, keine untere Luecke", () => {
  // 7 m/s = 25 km/h -> 2.38 min/km. Schneller als jeder Mensch ueber die
  // Schwelle laeuft, also mit hoher Wahrscheinlichkeit ein Einheitenfehler.
  assert.equal(paceAusGeschwindigkeit(7), undefined);
});

test("fehlende oder unsinnige Eingaben ergeben undefined statt einer Zahl", () => {
  assert.equal(paceAusGeschwindigkeit(undefined), undefined);
  assert.equal(paceAusGeschwindigkeit(0), undefined);
  assert.equal(paceIstPlausibel(Number.NaN), false);
  assert.equal(paceIstPlausibel(Number.POSITIVE_INFINITY), false);
});
