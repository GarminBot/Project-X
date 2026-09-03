// Der geraeteunabhaengige Trainingsstatus (lib/trainingsstatus.ts): aus der
// CTL/TSB-Serie, nach den Regeln des Referenzdokuments (5.1, 5.4, 7, 11.1).
import test from "node:test";
import assert from "node:assert/strict";
import { bestimmeTrainingsstatus, AUFBAU_PCT, VERLUST_PCT, PAUSE_TAGE } from "../lib/trainingsstatus.ts";
import { shiftIsoDate } from "../lib/time.ts";

const HEUTE = "2026-09-03";

/** Serie ueber `tage` Tage bis heute: ctl linear von `von` nach `bis`, tsb aus einer Funktion des Index. */
function serie(tage, von, bis, tsb = () => -10) {
  const out = [];
  for (let i = 0; i <= tage; i++) {
    const t = tage === 0 ? 1 : i / tage;
    out.push({ date: shiftIsoDate(HEUTE, i - tage), ctl: Math.round((von + (bis - von) * t) * 10) / 10, tsb: tsb(i, tage) });
  }
  return out;
}

const basis = {
  heute: HEUTE,
  ersteAktivitaet: shiftIsoDate(HEUTE, -60),
  letzteAktivitaet: shiftIsoDate(HEUTE, -1),
  ueberlastung: "ok",
  taper: false,
};

test("Aufbau: Fitness steigt ueber zwei Wochen um mehr als die Schwelle", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 30, 36) });
  assert.equal(s.key, "aufbau");
  assert.equal(s.text, "Aufbau");
  assert.equal(s.ton, "gut");
  assert.match(s.kurz, /Fitness \+\d+ % in 2 Wochen/);
});

test("Formerhalt: die Fitness bleibt innerhalb der Toleranz", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 40, 40.5) });
  assert.equal(s.key, "erhalt");
  assert.equal(s.text, "Formerhalt");
  assert.equal(s.ton, "neutral");
});

test("die Schwellen sind exakt: knapp darunter ist Erhalt, genau darauf Aufbau", () => {
  // 14-Tage-Fenster: der Punkt vor 14 Tagen liegt bei Index tage-14.
  const knapp = serie(14, 100, 100 + AUFBAU_PCT - 0.2);
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: knapp }).key, "erhalt");
  const genau = serie(14, 100, 100 + AUFBAU_PCT);
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: genau }).key, "aufbau");
});

test("Formverlust: die Fitness faellt deutlich, ohne Taper", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 50, 44) });
  assert.equal(s.key, "formverlust");
  assert.equal(s.ton, "schlecht");
  assert.match(s.kurz, /Fitness -\d+ %/);
  // Genau an der Grenze zaehlt es noch als Verlust.
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: serie(14, 100, 100 + VERLUST_PCT) }).key, "formverlust");
});

test("Erholung: leichter Rueckgang, waehrend die Ermuedung abgebaut wird (TSB steigt)", () => {
  // CTL -5 % in 14 Tagen, TSB in den letzten 5 Tagen von -14 auf -4 (das Beispiel aus 5.1).
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(14, 40, 38, (i, n) => (i >= n - 5 ? -14 + (i - (n - 5)) * 2 : -14)) });
  assert.equal(s.key, "erholung");
  assert.equal(s.text, "Erholung");
  assert.match(s.kurz, /Ermüdung baut ab/);
});

test("derselbe leichte Rueckgang OHNE steigendes TSB ist der Beginn eines Verlusts", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(14, 40, 38, () => -10) });
  assert.equal(s.key, "formverlust");
});

test("Ueberlastung ueberstimmt jeden Trend — auch einen Aufbau", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 30, 36), ueberlastung: "reduzieren" });
  assert.equal(s.key, "ueberlastung");
  assert.equal(s.text, "Überlastung");
  // "beobachten" allein aendert den Status nicht.
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: serie(42, 30, 36), ueberlastung: "beobachten" }).key, "aufbau");
});

test("Taper: fallende Fitness ist beabsichtigt — mit positiver Form Formhoch, sonst Erholung", () => {
  const hoch = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 50, 44, () => 8), taper: true });
  assert.equal(hoch.key, "formhoch");
  assert.equal(hoch.ton, "gut");
  assert.match(hoch.kurz, /Taper, Form \+8/);
  const noch = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 50, 44, () => -6), taper: true });
  assert.equal(noch.key, "erholung");
  assert.match(noch.kurz, /Taper/);
});

test("14 Tage ohne Einheit sind ein Formverlust, auch wenn die Serie noch hoch steht", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 40, 40), letzteAktivitaet: shiftIsoDate(HEUTE, -PAUSE_TAGE) });
  assert.equal(s.key, "formverlust");
  assert.match(s.kurz, /keine Einheit seit 14 Tagen/);
  // 13 Tage sind noch keine Pause im Sinn von 11.1.
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: serie(42, 40, 40), letzteAktivitaet: shiftIsoDate(HEUTE, -13) }).key, "erhalt");
});

test("zu wenig Daten: unter zwei Wochen Historie gibt es keinen Status, nur den Grund", () => {
  const jung = bestimmeTrainingsstatus({ ...basis, serie: serie(42, 0, 20), ersteAktivitaet: shiftIsoDate(HEUTE, -10) });
  assert.equal(jung.key, "zu-wenig-daten");
  assert.match(jung.grund, /zwei Wochen/);
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: [], ersteAktivitaet: null, letzteAktivitaet: null }).key, "zu-wenig-daten");
  // Eine zu kurze Serie ebenfalls — auch wenn die erste Einheit lange her ist.
  assert.equal(bestimmeTrainingsstatus({ ...basis, serie: serie(7, 30, 31) }).key, "zu-wenig-daten");
});

test("eine Serie, die bei 0 beginnt, wird als Aufbau gelesen statt durch 0 geteilt", () => {
  const s = bestimmeTrainingsstatus({ ...basis, serie: serie(14, 0, 5) });
  assert.equal(s.key, "aufbau");
  assert.match(s.kurz, /\+100 %/);
});
