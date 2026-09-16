// Ein von Hand genannter Schlafwert darf die gemessene Nacht nicht loeschen.
//
// DER VORFALL (16.09.2026, gemeldet von einem Tester mit Apple Watch):
// "Schlafdaten werden nicht automatisch uebernommen so wie Ruhepuls und HRV."
// Die Daten kamen an und waren korrekt in health_metrics — Dauer UND Phasen.
// Verdraengt wurden sie erst danach: der Coach trug die im eigenen Kontext
// gelesene Dauer als Selbstauskunft nach (5.42 gemessen -> 5.4 eingetragen),
// "Manuell" steht in der Prioritaetskette vorn, und healthMerge machte daraus
//
//     const schlafVomGeraet = sleepRow.source !== MANUAL_SOURCE ? sleepRow : undefined
//
// also: sobald die DAUER von Hand kommt, gibt es keine PHASEN. An sechs Tagen
// in Folge fielen damit Tief, REM, Leicht, Wach, SpO2 und Atmung weg, obwohl
// sie in derselben Tabelle standen. Ruhepuls und HRV kamen durch — die gibt es
// manuell nicht. Genau das hat der Tester beschrieben.
//
// Das urspruengliche Argument bleibt richtig: Phasen einer 7.5-h-Messung unter
// getippten 5 Stunden waeren widerspruechlich. Falsch war die Konsequenz —
// geloescht wurde nicht der Widerspruch, sondern die Messung. Jetzt wird er
// benannt (coach.ts schlafZeile) und die Messung bleibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fuehreGesundheitsTageZusammen } from "../lib/healthMerge.ts";
import { mitManuell, DEFAULT_SOURCE_PRIORITY } from "../lib/sourcePriority.ts";

const KETTE = mitManuell(DEFAULT_SOURCE_PRIORITY);

/** Eine Zeile mit den Pflichtfeldern; alles Uebrige ist null. */
function zeile(over) {
  return {
    date: "2026-09-16",
    source: "Apple Health",
    sleepHours: null,
    sleepStatus: null,
    sleepDetail: null,
    sleepEndAt: null,
    restingHr: null,
    restingHrMethod: null,
    hrv: null,
    bodyBattery: null,
    weightKg: null,
    stressScore: null,
    steps: null,
    vo2max: null,
    menstrualFlow: null,
    morgenCheck: null,
    ...over,
  };
}

/** Die echte Datenlage des Testers am 16.09.2026. */
const PHASEN = { remMin: 67, tiefMin: 51, wachMin: 206, leichtMin: 206, spo2Prozent: 97.4, atmungProMin: 17.9 };
const GEMESSEN = zeile({ sleepHours: 5.42, sleepDetail: PHASEN, sleepStatus: "final", restingHr: 58, hrv: 47.7 });
const GETIPPT = zeile({ source: "Manuell", sleepHours: 5.4 });

test("der gemeldete Fall: die getippte Dauer gewinnt, die Phasen bleiben", () => {
  const [tag] = fuehreGesundheitsTageZusammen([GEMESSEN, GETIPPT], KETTE, 1);
  assert.equal(tag.sleepHours, 5.4, "die Angabe des Athleten gilt fuer die Dauer");
  assert.deepEqual(tag.sleepDetail, PHASEN, "die gemessenen Phasen duerfen NICHT verschwinden");
  assert.equal(tag.sleepStatus, "final", "auch der Status gehoert zur Messung");
  // Und die Herkunft sagt, woher beides kommt — sonst waere die Zeile eine
  // unehrliche Mischung aus zwei Quellen unter einem Etikett.
  assert.equal(tag.herkunft.sleepHours.quelle, "Manuell");
  assert.equal(tag.herkunft.sleepDetail.quelle, "Apple Health");
  assert.equal(tag.herkunft.sleepDetail.wert, 5.42, "die gemessene Dauer muss mitgefuehrt werden");
});

test("Ruhepuls und HRV kommen weiterhin aus der Messung", () => {
  const [tag] = fuehreGesundheitsTageZusammen([GEMESSEN, GETIPPT], KETTE, 1);
  assert.equal(tag.restingHr, 58);
  assert.equal(tag.hrv, 47.7);
});

test("REGRESSION: ohne manuelle Zeile aendert sich nichts", () => {
  const [tag] = fuehreGesundheitsTageZusammen([GEMESSEN], KETTE, 1);
  assert.equal(tag.sleepHours, 5.42);
  assert.deepEqual(tag.sleepDetail, PHASEN);
  assert.equal(tag.herkunft.sleepDetail.quelle, "Apple Health");
});

test("REGRESSION: manueller Wert ohne jede Messung bleibt allein stehen", () => {
  // Der Tester am 13.09.: die Uhr hat nichts aufgezeichnet, er nannte 6.5 h.
  // Dann ist seine Angabe die einzige Information — und es gibt keine Phasen,
  // die man faelschlich danebenstellen koennte.
  const [tag] = fuehreGesundheitsTageZusammen([GETIPPT], KETTE, 1);
  assert.equal(tag.sleepHours, 5.4);
  assert.equal(tag.sleepDetail, null);
  assert.equal(tag.herkunft.sleepDetail, undefined, "ohne Messung auch keine Phasen-Herkunft");
});

test("die Phasen kommen auch aus einer Zeile, die die Dauer gar nicht traegt", () => {
  // Ein Geraet meldet die Phasen, ein zweites die Dauer. Ohne den Fix haette
  // die Phasen-Zeile keine Chance, weil nur die dauer-fuehrende Zeile zaehlte.
  const nurPhasen = zeile({ source: "Apple Health", sleepDetail: PHASEN });
  const [tag] = fuehreGesundheitsTageZusammen([nurPhasen, GETIPPT], KETTE, 1);
  assert.deepEqual(tag.sleepDetail, PHASEN);
  assert.equal(tag.herkunft.sleepDetail.wert, null, "diese Zeile hat keine eigene Dauer");
});

test("bei zwei Geraeten fuehrt weiterhin das hoeher priorisierte", () => {
  const garmin = zeile({ source: "Garmin", sleepHours: 7.1, sleepDetail: { tiefMin: 90 } });
  const apple = zeile({ source: "Apple Health", sleepHours: 6.9, sleepDetail: PHASEN });
  const [tag] = fuehreGesundheitsTageZusammen([apple, garmin], KETTE, 1);
  assert.equal(tag.sleepHours, 7.1, "Garmin steht in DEFAULT_SOURCE_PRIORITY vor Apple Health");
  assert.deepEqual(tag.sleepDetail, { tiefMin: 90 });
});
