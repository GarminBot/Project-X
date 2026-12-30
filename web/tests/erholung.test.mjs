// Seine Erholung: EINE Rechnung, EIN Name, EINE Skala (R-142, lib/readiness.ts, 24.12.2026).
//
// Bis dahin verglich die Startseite mit den letzten 7 Tagen und der Chat mit 60. An 232 echten Tagen von
// neun Konten stimmten die zwei Zahlen an 63 ueberein, an 49 stand eine andere Stufe da. Und wer keine
// Messwerte hatte, bekam im Chat «Belastbarkeit heute: ~10/100»: der fehlende Wert zaehlte als 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erholungHeute, erholungHeuteZeile, erholungText, ERHOLUNG_TAGE } from "../lib/readiness.ts";
import { mitFertigerNacht } from "../lib/nachtLage.ts";
import { computeTrainability } from "../lib/gating.ts";
import { shiftIsoDate } from "../lib/time.ts";

const HEUTE = "2026-12-24";
const tag = (vor, teil = {}) => ({ date: shiftIsoDate(HEUTE, -vor), sleepHours: 7.5, restingHr: 50, restingHrMethod: "device", hrv: 60, bodyBattery: null, sleepStatus: "enhanced_confirmed_final", ...teil });
const reihe = (n, teil = () => ({})) => Array.from({ length: n }, (_, i) => tag(i, teil(i)));
const rechne = (tage, einheiten = [], stand = "fertig") => erholungHeute({ tage, stand }, einheiten, HEUTE);

test("ob sieben oder sechzig Tage geladen sind: es ist dieselbe Zahl", () => {
  // Aeltere Tage mit ganz anderen Werten: frueher zogen sie die Norm im Chat weg.
  const tage = reihe(60, (i) => (i >= ERHOLUNG_TAGE ? { hrv: 95, restingHr: 40 } : { hrv: 60 + (i % 3) }));
  const kurz = rechne(tage.slice(0, ERHOLUNG_TAGE));
  assert.equal(kurz.hasData, true);
  assert.deepEqual(rechne(tage), kurz);
  assert.equal(ERHOLUNG_TAGE, 7);
});

test("alle Schreiber und die Startseite rechnen ueber dieselbe Funktion", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const p of ["lib/coach.ts", "lib/engines/state.ts", "lib/erholungLaden.ts"]) assert.match(lies(p), /\berholungHeute\(/, p);
  assert.match(lies("app/page.tsx"), /ladeErholung\(user\.sub, \{/);
  for (const p of ["lib/coach.ts", "lib/engines/state.ts", "lib/engines/quickReply.ts", "lib/briefing.ts", "lib/sync.ts", "app/page.tsx"]) assert.doesNotMatch(lies(p), /\bcomputeReadiness\(/, `${p} rechnet nicht selbst`);
});

test("ohne Nacht von heute kein Wert: weder 0 noch der von gestern", () => {
  const ohneHeute = reihe(10).slice(1);
  for (const stand of ["fehlt", "unvollstaendig"]) {
    const r = rechne(ohneHeute, [], stand);
    assert.deepEqual([r.hasData, r.wartet, r.label], [false, true, "Noch kein Wert"], stand);
    assert.equal(erholungText(r, HEUTE), null);
    assert.match(erholungHeuteZeile(r, HEUTE), /noch kein Wert.*Schaetze keinen/);
  }
  assert.equal(rechne([], [], "ohne-tracking").wartet, false, "wer nichts misst, wartet auf nichts");
  assert.equal(erholungHeuteZeile(rechne([], [], "ohne-tracking"), HEUTE), "");
});

test("wer die Uhr nachts nie traegt, sieht den Stand von gestern mit Datum, aelter nicht", () => {
  const nurPuls = (vor) => tag(vor, { sleepHours: null, hrv: null, sleepStatus: null });
  const gestern = rechne([nurPuls(1), nurPuls(2), nurPuls(3), nurPuls(4), nurPuls(5)], [], "ohne-tracking");
  assert.equal(gestern.datum, "2026-12-23");
  assert.match(erholungText(gestern, HEUTE), /^Erholung \d+\/100 \([^)]+\), Stand 23\.12\.$/);
  assert.equal(rechne([nurPuls(2), nurPuls(3), nurPuls(4), nurPuls(5), nurPuls(6)], [], "ohne-tracking").hasData, false);
});

test("eine Zeile nur mit Schritten ist kein Tag mit Erholungswerten", () => {
  const leer = tag(0, { sleepHours: null, restingHr: null, hrv: null });
  const r = rechne([leer, ...reihe(8).slice(1)], [], "ohne-tracking");
  assert.equal(r.datum, "2026-12-23");
});

test("die halbe Nacht zaehlt nicht, und das Training von gestern einmal", () => {
  // Das Geraet hat sie nicht bestaetigt, und gegen seine Norm ist sie weit zu kurz.
  const halb = [tag(0, { sleepHours: 4.2, sleepStatus: null }), ...reihe(15).slice(1)];
  const nacht = mitFertigerNacht(halb, HEUTE);
  assert.equal(nacht.stand, "unvollstaendig");
  const r = erholungHeute(nacht, [], HEUTE);
  assert.deepEqual([r.hasData, r.wartet], [false, true]);
  // Mit nur sieben Tagen fehlt die Norm, und die halbe Nacht gilt als ganze: so rechnete die Startseite.
  assert.equal(mitFertigerNacht(halb.slice(0, 7), HEUTE).stand, "fertig");
  assert.match(readFileSync(new URL("../lib/erholungLaden.ts", import.meta.url), "utf8"), /getErholungsTage\(userId, HEALTH_CONTEXT_DAYS,/);
  const lauf = { date: "2026-12-23", durationMin: 60 };
  const ohne = rechne(reihe(8)).score;
  assert.equal(rechne(reihe(8), [lauf]).score, ohne - 10);
  assert.equal(rechne(reihe(8), [{ date: "2026-12-22", durationMin: 60 }]).score, ohne, "nur der Vortag");
  assert.match(readFileSync(new URL("../lib/erholungLaden.ts", import.meta.url), "utf8"), /mergeDuplicateActivities\(/, "aus zwei Quellen zusammengefuehrt");
});

test("die Zeile nennt, woraus die Zahl entstand, und die Zahl der Uhr nicht", () => {
  const r = rechne([tag(0, { hrv: 66, bodyBattery: 17 }), ...reihe(8).slice(1)], [{ date: "2026-12-23", durationMin: 60 }]);
  const zeile = erholungHeuteZeile(r, HEUTE);
  for (const da of ["HRV 66 ms (Schnitt der Tage davor 60)", "Schlaf 7.5 h (gegen 8 h)", "Ruhepuls 50 (Schnitt der Tage davor 50)", "der Energiewert der Uhr nach der Nacht", "minus 10 fuer 60 Min Training am Vortag"]) assert.ok(zeile.includes(da), da);
  assert.doesNotMatch(zeile, /\b17\b/);
  assert.deepEqual(r.signalNamen, ["HRV", "Schlaf", "Ruhepuls", "Body Battery"]);
});

test("ohne Erholungswert gibt es auch keine Belastbarkeit, statt einer von 10", () => {
  assert.equal(computeTrainability({ phase: "aufbau", trend: { aktuell: null, richtung: "unbekannt" }, erholungScore: null }).score, null);
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /erholungScore: readiness\.hasData \? readiness\.score : null,/);
  assert.doesNotMatch(coach, /Belastbarkeit heute: \$\{/, "keine zweite Skala neben der Erholung");
});
