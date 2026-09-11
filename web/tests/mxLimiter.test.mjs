// R-58 / Abschnitt 16.4.9: das MX-Limiter-Profil ueber sechs Dimensionen.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { MIN_PUNKTE, SCHWACH_AB_PCT, limiterProfil, trendPct } from "../lib/mxLimiter.ts";

/** Eine Eingabe, in der alles unauffaellig ist. */
const ruhig = () => ({
  readiness: [70, 71, 70, 69, 70, 71],
  cardio: [1.0, 1.01, 1.0, 0.99, 1.0, 1.01],
  kraft: [2, 2, 2, 2, 2, 2],
  mxMuskulatur: [92, 91, 92, 93, 92, 92],
  mxLeistung: [4, 4.1, 4, 3.9, 4, 4],
  mxKontrolle: [3, 3.1, 3, 2.9, 3, 3],
});

test("die Richtung stimmt je Saeule — sonst dreht sich das Signal um", () => {
  // Hoeher ist besser (Griffkraft-Erholung): mehr = positiver Trend.
  assert.ok(trendPct([80, 80, 90, 90], true) > 0);
  // Niedriger ist besser (Lap Decay): mehr = NEGATIVER Trend.
  assert.ok(trendPct([4, 4, 8, 8], false) < 0);
  // Und umgekehrt.
  assert.ok(trendPct([8, 8, 4, 4], false) > 0);
});

test("zu wenige Punkte ergeben keinen Trend", () => {
  assert.equal(trendPct([70, 71], true), null);
  assert.equal(trendPct([], true), null);
  assert.equal(trendPct(Array(MIN_PUNKTE).fill(70), true), 0);
});

test("eine Saeule ohne Daten ist NICHT schwach, sondern unbekannt", () => {
  // Der entscheidende Punkt: der einzige MX-Athlet in Produktion hat kein
  // Hand-Dynamometer. Ohne diese Regel waere seine Muskulatur dauerhaft der
  // Flaschenhals — aus fehlenden Daten waere eine Schwaeche geworden.
  const p = limiterProfil({ ...ruhig(), mxMuskulatur: [] });
  const m = p.saeulen.find((s) => s.id === "mx-muskulatur");
  assert.equal(m.trendPct, null);
  assert.match(m.grund, /keine Daten/);
  assert.notEqual(p.schwaechste?.id, "mx-muskulatur", "eine Saeule ohne Daten darf nie die schwaechste sein");
  assert.match(p.text, /nicht beurteilbar/);
});

test("die schwaechste Saeule wird benannt — mit Daten und Fokus", () => {
  const p = limiterProfil({
    ...ruhig(),
    // Lap Decay steigt deutlich: die Leistung faellt ab.
    mxLeistung: [4, 4, 4, 8, 8, 8],
  });
  assert.equal(p.schwaechste?.id, "mx-leistung");
  assert.ok(p.schwaechste.trendPct < SCHWACH_AB_PCT);
  assert.match(p.text, /MX-Leistung/);
  assert.match(p.text, /MX07/, "der Fokus aus 16.4.9 fehlt");
  // R-57: Beobachtung, nicht Diagnose.
  assert.match(p.text, /nicht als Diagnose/);
  // Und die starken Saeulen bleiben.
  assert.match(p.text, /Erhaltungsdosis/);
});

test("ohne deutliche Abweichung wird der Fokus NICHT verschoben", () => {
  const p = limiterProfil(ruhig());
  // Es gibt zwar eine relativ schwaechste, aber keine auffaellige.
  assert.ok(p.schwaechste);
  assert.match(p.text, /kein Anlass/);
  assert.doesNotMatch(p.text, /Kandidat fuer den Fokus/);
});

test("Readiness bekommt bewusst keinen Trainingsbaustein", () => {
  const p = limiterProfil({ ...ruhig(), readiness: [70, 70, 70, 55, 55, 55] });
  assert.equal(p.schwaechste?.id, "readiness");
  // 16.4.9: "Saeule 1 chronisch schwach -> keine Trainingsloesung, sondern
  // Erholungs-/Flaschenhals-Weg". Ein Baustein hier waere genau der falsche
  // Rat: mehr Training gegen zu wenig Erholung.
  assert.match(p.text, /keine Trainingsloesung/);
  assert.doesNotMatch(p.schwaechste.fokus, /MX\d\d/);
});

test("alle sechs Saeulen stehen im Bericht, mit ihrer Quelle", () => {
  const p = limiterProfil(ruhig());
  assert.equal(p.saeulen.length, 6);
  for (const s of p.saeulen) {
    assert.ok(s.quelle.length > 0, `${s.id} nennt keine Quelle`);
    assert.ok(p.text.includes(s.name), `${s.name} fehlt im Bericht`);
  }
  // Die Belege gehoeren dazu — 16.4.9 verlangt "benannt UND begruendet".
  assert.match(p.text, /HRV/);
  assert.match(p.text, /16\.4\.6|Griffkraft/);
});

test("gar keine Daten: kein Befund, kein Absturz", () => {
  const leer = { readiness: [], cardio: [], kraft: [], mxMuskulatur: [], mxLeistung: [], mxKontrolle: [] };
  const p = limiterProfil(leer);
  assert.equal(p.schwaechste, null);
  assert.equal(p.saeulen.length, 6);
  assert.doesNotMatch(p.text, /Kandidat/);
  assert.doesNotMatch(p.text, /kein Anlass/, "ohne jede Saeule gibt es auch keine Entwarnung");
});

test("das Profil ist an die Testwoche gekoppelt, nicht an jeden Tag", () => {
  // 16.4.9 Punkt 2: "Einmal pro Zyklus (an Test-/Deload-Wochen gekoppelt,
  // 3.2)". Taeglich waere es Rauschen — ein Trend ueber Wochen aendert sich
  // nicht von Dienstag auf Mittwoch.
  const s = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.ok(s.includes("limiterProfil("), "coach.ts ruft limiterProfil nicht auf");
  const i = s.indexOf("limiterProfil(");
  const umfeld = s.slice(Math.max(0, i - 1500), i);
  assert.ok(
    umfeld.includes("testwoche"),
    "das Profil haengt nicht an der Testwoche — es wuerde jeden Tag gerechnet",
  );
});
