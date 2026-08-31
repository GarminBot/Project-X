// Der Menstruationsfluss ueberlebt das Zusammenfuehren mehrerer Quellen.
//
// WARUM DIESER TEST EXISTIERT: bis zum Fix stand `menstrualFlow` nicht in der
// Feldliste von lib/healthMerge.ts. Der Wert ueberlebte nur ueber den
// `...leit`-Spread der LEITZEILE — und die Leitzeile ist das fuehrende Geraet
// des Tages. Apple Health steht in DEFAULT_SOURCE_PRIORITY an sechster
// Stelle; in Produktion stehen 296 Garmin-Zeilen gegen 5 von Apple Health.
// Bei jeder Athletin mit Garmin verschwand der Zykluswert also lautlos, und
// das RED-S-Signal meldete danach korrekt "nicht beurteilbar" — von aussen
// nicht zu unterscheiden von "nichts erfasst".
//
// Der erste Fall unten ist die GEGENPROBE: er war vor dem Fix rot. Wer die
// Feldliste wieder anfasst, sieht es hier.
import { test } from "node:test";
import assert from "node:assert/strict";

const { fuehreGesundheitsTageZusammen } = await import("../lib/healthMerge.ts");

// Reihenfolge wie DEFAULT_SOURCE_PRIORITY, gekuerzt auf das Noetige.
const KETTE = ["Manuell", "Garmin", "Whoop", "Oura", "Polar", "Apple Health"];

function zeile(over = {}) {
  return {
    date: "2026-08-31",
    source: "Garmin",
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
    ...over,
  };
}

test("Garmin fuehrt den Tag, der Fluss kommt trotzdem aus Apple Health", () => {
  const [tag] = fuehreGesundheitsTageZusammen(
    [
      zeile({ source: "Garmin", sleepHours: 7.4, restingHr: 48, hrv: 62 }),
      zeile({ source: "Apple Health", menstrualFlow: "stark" }),
    ],
    KETTE,
    30,
  );
  // Die Leitzeile bleibt Garmin — daran aendert der Fix nichts.
  assert.equal(tag.source, "Garmin");
  assert.equal(tag.sleepHours, 7.4);
  assert.equal(tag.restingHr, 48);
  // Und der Zykluswert ist trotzdem da. DAS war vor dem Fix null.
  assert.equal(tag.menstrualFlow, "stark");
});

test("keine Herkunft fuer den Fluss — es gibt nichts, was eine Geraetemarke ausgeben koennte", () => {
  const [tag] = fuehreGesundheitsTageZusammen(
    [zeile({ source: "Garmin", hrv: 62 }), zeile({ source: "Apple Health", menstrualFlow: "leicht" })],
    KETTE,
    30,
  );
  // Bewusst weggelassen statt beim Rendern gefiltert (RF-16, Abschnitt 3):
  // was nicht existiert, kann keine spaetere Zeile versehentlich ausgeben.
  assert.equal(tag.herkunft.menstrualFlow, undefined);
  // Die uebrigen Felder behalten ihre Herkunft — der Ehrlichkeitsmechanismus
  // bleibt fuer alles andere unangetastet.
  assert.ok(tag.herkunft.hrv);
});

test("eine einzelne Quelle verhaelt sich wie vorher", () => {
  const [tag] = fuehreGesundheitsTageZusammen(
    [zeile({ source: "Apple Health", sleepHours: 8, menstrualFlow: "mittel" })],
    KETTE,
    30,
  );
  assert.equal(tag.source, "Apple Health");
  assert.equal(tag.menstrualFlow, "mittel");
});

test("ohne Zykluswert bleibt das Feld null statt undefined", () => {
  const [tag] = fuehreGesundheitsTageZusammen([zeile({ source: "Garmin", hrv: 55 })], KETTE, 30);
  assert.equal(tag.menstrualFlow, null);
});

test("der Fluss laeuft NICHT durch den Vergleichsreihen-Schutz", () => {
  // restingHr/hrv/bodyBattery werden bei Quellenwechsel unterdrueckt, damit
  // keine Z-Wert-Reihe bricht. Ein kategorialer Wert bildet keine Reihe — er
  // darf an jedem Tag aus einer anderen Quelle kommen, ohne verworfen zu
  // werden. Sonst waere ausgerechnet die Athletin ohne durchgehende
  // Erfassung diejenige, deren Werte still wegfallen.
  const tage = fuehreGesundheitsTageZusammen(
    [
      zeile({ date: "2026-08-31", source: "Garmin", hrv: 60 }),
      zeile({ date: "2026-08-31", source: "Apple Health", menstrualFlow: "stark" }),
      zeile({ date: "2026-08-30", source: "Garmin", hrv: 61 }),
      zeile({ date: "2026-08-30", source: "Polar", menstrualFlow: "leicht" }),
    ],
    KETTE,
    30,
  );
  assert.equal(tage.length, 2);
  assert.equal(tage[0].menstrualFlow, "stark");
  assert.equal(tage[1].menstrualFlow, "leicht");
});
