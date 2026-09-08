// Die Apple-Tageswerte ohne eigene Spalte (Migration 0094): aktive Kalorien,
// Trainingsminuten, Koerperfett, tages_detail (Blutdruck, Temperatur,
// Symptome, Ereignisse …) und die weiteren Naehrwerte einer Tagesbilanz.
//
// Der Befund davor: die Sync-App holte 177 Typen, der Server legte sie in den
// Tresor — und projiziert wurden neun. Alles hier stand da, nur ohne Leser.
//
// Die Regeln, die hier festgehalten sind:
//   1. Zaehler (aktive Kalorien, Trainingsminuten, Tageslicht, Stuerze): je
//      Quelle summiert, die groesste gewinnt — wie Schritte.
//   2. Symptome: Apples Severity-Skala hat 1 = NICHT vorhanden (0 = vorhanden
//      ohne Staerke). Wer 0..4 als "nicht vorhanden .. stark" liest, dreht die
//      beiden Werte um — genau das tat das Werkzeug vor dieser Runde.
//   3. Einheiten werden in die des Schluessels umgerechnet (mmol/L -> mg/dl,
//      degF -> C, Anteil -> Prozent, BAC-Anteil -> Promille).
//   4. Ein neuer Detail-Block ERSETZT den alten (ein zurueckgezogenes Symptom
//      darf nicht ueberleben) — geprueft ueber das coalesce in repo.ts nur
//      indirekt: hier, dass die Projektion je Tag GENAU den Stand liefert.
import { test } from "node:test";
import assert from "node:assert/strict";

const { projiziereTage, symptomStufe, detailWert, DETAIL_SCHLUESSEL } = await import("../lib/healthkit/abbildung.ts");
const { renderTagesDetail, renderNaehrstoffe } = await import("../lib/tagesDetailText.ts");
const { fuehreGesundheitsTageZusammen } = await import("../lib/healthMerge.ts");
const { filtereUnplausible } = await import("../lib/healthLimits.ts");
const { berechneTdee } = await import("../lib/tdee.ts");
const { HK_TYPEN } = await import("../lib/healthkit/typen.ts");

const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";
let n = 0;
const z = (type, start, end, over = {}) => ({
  hkUuid: `u${++n}`,
  type,
  startAt: new Date(start),
  endAt: new Date(end),
  value: null,
  unit: null,
  categoryValue: null,
  sourceBundle: "com.apple.health.watch",
  sourceName: "Apple Watch",
  ...over,
});
const TZ = 120;
const TAG = new Set(["2026-09-04"]);
const um = (h) => `2026-09-04T${String(h).padStart(2, "0")}:00:00Z`;

test("aktive Kalorien und Trainingsminuten: je Quelle summiert, die groesste gewinnt", () => {
  const p = projiziereTage(
    [
      z(Q + "ActiveEnergyBurned", um(6), um(7), { value: 300 }),
      z(Q + "ActiveEnergyBurned", um(7), um(8), { value: 212.4 }),
      z(Q + "ActiveEnergyBurned", um(6), um(8), { value: 420, sourceBundle: "com.apple.health.iphone" }),
      z(Q + "AppleExerciseTime", um(6), um(7), { value: 31 }),
      z(Q + "AppleExerciseTime", um(7), um(8), { value: 16 }),
    ],
    TZ,
    TAG,
  );
  assert.equal(p.tage[0].activeKcal, 512);
  assert.equal(p.tage[0].exerciseMin, 47);
  assert.equal(p.tage[0].steps, null);
});

test("kJ werden zu kcal — die App fragt kcal an, ein Fremdgeraet kann kJ schreiben", () => {
  const p = projiziereTage([z(Q + "ActiveEnergyBurned", um(6), um(7), { value: 2092, unit: "kJ" })], TZ, TAG);
  assert.equal(p.tage[0].activeKcal, 500);
});

test("Koerperfett: gemessen als Anteil oder Prozent; sonst aus Magermasse und Gewicht", () => {
  const direkt = projiziereTage([z(Q + "BodyFatPercentage", um(6), um(6), { value: 0.152, unit: "%" })], TZ, TAG);
  assert.equal(direkt.tage[0].bodyFatPct, 15.2);
  const prozent = projiziereTage([z(Q + "BodyFatPercentage", um(6), um(6), { value: 18.4, unit: "%" })], TZ, TAG);
  assert.equal(prozent.tage[0].bodyFatPct, 18.4);
  const lean = projiziereTage(
    [z(Q + "BodyMass", um(6), um(6), { value: 80, unit: "kg" }), z(Q + "LeanBodyMass", um(6), um(6), { value: 68, unit: "kg" })],
    TZ,
    TAG,
  );
  assert.equal(lean.tage[0].bodyFatPct, 15);
  // Magermasse ohne Gewicht desselben Tages: keine Zahl, statt einer geratenen.
  const nurLean = projiziereTage([z(Q + "LeanBodyMass", um(6), um(6), { value: 68, unit: "kg" })], TZ, TAG);
  assert.equal(nurLean.tage.length, 0);
});

test("tages_detail: Blutdruck aus der Korrelation, Temperatur/Zucker/Taille umgerechnet, Zaehler je Quelle", () => {
  const p = projiziereTage(
    [
      z("HKCorrelationTypeIdentifierBloodPressure", um(7), um(7), {
        metadata: { objekte: [{ type: Q + "BloodPressureSystolic", value: 118 }, { type: Q + "BloodPressureDiastolic", value: 76 }] },
      }),
      z(Q + "BodyTemperature", um(7), um(7), { value: 98.6, unit: "degF" }),
      z(Q + "BloodGlucose", um(8), um(8), { value: 5.5, unit: "mmol/L" }),
      z(Q + "WaistCircumference", um(8), um(8), { value: 32, unit: "in" }),
      z(Q + "AppleWalkingSteadiness", um(8), um(8), { value: 0.92, unit: "%" }),
      z(Q + "BloodAlcoholContent", um(20), um(20), { value: 0.0005, unit: "%" }),
      z(Q + "WalkingHeartRateAverage", um(9), um(9), { value: 90 }),
      z(Q + "WalkingHeartRateAverage", um(15), um(15), { value: 96 }),
      z(Q + "TimeInDaylight", um(9), um(10), { value: 25 }),
      z(Q + "TimeInDaylight", um(12), um(13), { value: 20 }),
      z(Q + "TimeInDaylight", um(9), um(13), { value: 40, sourceBundle: "com.apple.health.iphone" }),
      z(C + "AppleStandHour", um(7), um(8), { categoryValue: 0 }),
      z(C + "AppleStandHour", um(8), um(9), { categoryValue: 1 }),
      z(C + "AppleStandHour", um(9), um(10), { categoryValue: 0 }),
      z(C + "MindfulSession", um(19), "2026-09-04T19:12:30Z"),
    ],
    TZ,
    TAG,
  );
  const td = p.tage[0].tagesDetail;
  assert.deepEqual(td.blutdruck, { sys: 118, dia: 76 });
  assert.equal(td.koerpertempC, 37);
  assert.equal(td.blutzuckerMgDl, 99);
  assert.equal(td.tailleCm, 81);
  assert.equal(td.gehstabilitaetPct, 92);
  assert.equal(td.alkoholPromille, 0.5);
  assert.equal(td.gehpuls, 93);
  assert.equal(td.tageslichtMin, 45);
  assert.equal(td.stehstunden, 2);
  assert.equal(td.achtsamkeitMin, 13);
});

test("Blutdruck aus zwei Einzelwerten, wenn keine Korrelation da ist — unplausible Paare fallen weg", () => {
  const p = projiziereTage(
    [z(Q + "BloodPressureSystolic", um(7), um(7), { value: 121 }), z(Q + "BloodPressureDiastolic", um(7), um(7), { value: 79 })],
    TZ,
    TAG,
  );
  assert.deepEqual(p.tage[0].tagesDetail.blutdruck, { sys: 121, dia: 79 });
  const falsch = projiziereTage(
    [z(Q + "BloodPressureSystolic", um(7), um(7), { value: 70 }), z(Q + "BloodPressureDiastolic", um(7), um(7), { value: 90 })],
    TZ,
    TAG,
  );
  assert.equal(falsch.tage.length, 0);
});

test("Symptome: Apples Severity 1 = NICHT vorhanden, 0 = vorhanden; Presence- und Appetit-Typen haben eigene Skalen", () => {
  assert.deepEqual(symptomStufe(C + "Fever", 0), { name: "Fieber", stufe: 1 });
  assert.equal(symptomStufe(C + "Fever", 1), null);
  assert.deepEqual(symptomStufe(C + "Fever", 3), { name: "Fieber", stufe: 3 });
  assert.deepEqual(symptomStufe(C + "MoodChanges", 1), { name: "Stimmungsschwankungen", stufe: 1 });
  assert.equal(symptomStufe(C + "MoodChanges", 0), null);
  assert.equal(symptomStufe(C + "AppetiteChanges", 1), null);
  assert.deepEqual(symptomStufe(C + "AppetiteChanges", 2), { name: "Appetit verringert", stufe: 2 });
  assert.equal(symptomStufe(Q + "StepCount", 2), null);

  const p = projiziereTage(
    [
      z(C + "Coughing", um(6), um(6), { categoryValue: 2 }),
      z(C + "Coughing", um(18), um(18), { categoryValue: 4 }),
      z(C + "Headache", um(6), um(6), { categoryValue: 1 }),
      z(C + "HighHeartRateEvent", "2026-09-04T12:30:00Z", "2026-09-04T12:30:00Z"),
      z(C + "IrregularHeartRhythmEvent", "2026-09-04T22:10:00Z", "2026-09-04T22:10:00Z"),
    ],
    TZ,
    TAG,
  );
  const td = p.tage[0].tagesDetail;
  // Je Tag die staerkste Stufe, "nicht vorhanden" erscheint gar nicht.
  assert.deepEqual(td.symptome, { Husten: 4 });
  // Ereignisse mit Ortszeit; das zweite liegt lokal schon am 05.09.
  assert.deepEqual(td.ereignisse, ["Hoher Puls in Ruhe 14:30"]);
});

test("Klartext: alles Gesetzte in fester Reihenfolge, nichts Erfundenes", () => {
  assert.equal(renderTagesDetail(null), "");
  assert.equal(renderTagesDetail({}), "");
  const text = renderTagesDetail({
    blutdruck: { sys: 118, dia: 76 },
    koerpertempC: 38.2,
    stehstunden: 9,
    symptome: { Fieber: 3, Husten: 2 },
    ereignisse: ["Hoher Puls in Ruhe 14:30"],
  });
  assert.equal(text, "Blutdruck 118/76, Koerpertemperatur 38.2 °C, 9 Stehstunden, Symptome: Fieber (mittel), Husten (leicht), Ereignisse: Hoher Puls in Ruhe 14:30");
  assert.equal(renderNaehrstoffe({ wasserMl: 1850, natriumMg: 2310.4, koffeinMg: 120, vitaminB12Mcg: 4 }), "Wasser 1'850 ml, Natrium 2'310 mg, Koffein 120 mg");
  assert.equal(renderNaehrstoffe({ zuckerG: 0 }), "");
});

test("Naehrwerte: die Kalorien-App liefert die Bilanz, Wasser darf aus einer Trink-App kommen", () => {
  const p = projiziereTage(
    [
      z(Q + "DietaryEnergyConsumed", um(10), um(10), { value: 1800, sourceBundle: "com.cronometer.app" }),
      z(Q + "DietarySodium", um(10), um(10), { value: 1200, sourceBundle: "com.cronometer.app" }),
      z(Q + "DietarySodium", um(18), um(18), { value: 900, sourceBundle: "com.cronometer.app" }),
      z(Q + "DietaryWater", um(10), um(10), { value: 500, sourceBundle: "com.cronometer.app" }),
      z(Q + "DietaryWater", um(9), um(9), { value: 1.2, unit: "L", sourceBundle: "com.waterminder.app" }),
      z(Q + "DietaryWater", um(15), um(15), { value: 0.6, unit: "L", sourceBundle: "com.waterminder.app" }),
    ],
    TZ,
    TAG,
  );
  assert.equal(p.bilanzen.length, 1);
  assert.deepEqual(p.bilanzen[0].naehrstoffe, { natriumMg: 2100, wasserMl: 1800 });
  // Eine reine Trink-App ohne Kalorien ergibt KEINE Tagesbilanz.
  const nurWasser = projiziereTage([z(Q + "DietaryWater", um(9), um(9), { value: 1200, sourceBundle: "com.waterminder.app" })], TZ, TAG);
  assert.equal(nurWasser.bilanzen.length, 0);
});

test("detailWert: jeder Schluessel in DETAIL_SCHLUESSEL hat eine Umrechnung, die die Rohzahl nicht verliert", () => {
  for (const type of Object.keys(DETAIL_SCHLUESSEL)) {
    const w = detailWert(type, 42, null);
    assert.ok(w != null && Number.isFinite(w), type);
  }
  assert.equal(detailWert(Q + "WalkingSpeed", 5.4, "km/h"), 1.5);
  assert.equal(Math.round(detailWert(Q + "BodyTemperature", 100.4, "degF") * 10) / 10, 38);
});

test("Merge: die neuen Felder fallen feldweise auf die naechste Quelle zurueck, absolut und ohne Reihen-Schutz", () => {
  const KETTE = ["Garmin", "Apple Health"];
  const zeile = (over) => ({
    date: "2026-09-04",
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
  });
  const [tag] = fuehreGesundheitsTageZusammen(
    [
      zeile({ source: "Garmin", restingHr: 48 }),
      zeile({ source: "Apple Health", activeKcal: 512, exerciseMin: 47, bodyFatPct: 15.2, tagesDetail: { stehstunden: 9 } }),
    ],
    KETTE,
    30,
  );
  assert.equal(tag.source, "Garmin");
  assert.equal(tag.activeKcal, 512);
  assert.equal(tag.exerciseMin, 47);
  assert.equal(tag.bodyFatPct, 15.2);
  assert.deepEqual(tag.tagesDetail, { stehstunden: 9 });
  assert.equal(tag.herkunft.activeKcal.quelle, "Apple Health");
  assert.equal(tag.herkunft.activeKcal.abweichend, true);
  // Ohne Apple-Zeile: null, nicht undefined.
  const [nur] = fuehreGesundheitsTageZusammen([zeile({ restingHr: 48 })], KETTE, 30);
  assert.equal(nur.activeKcal, null);
  assert.equal(nur.tagesDetail, null);
});

test("Limits: 250'000 kcal aktiv oder 1 % Koerperfett fallen durch, die uebrigen Felder bleiben", () => {
  const { item, verworfen } = filtereUnplausible({ activeKcal: 250000, exerciseMin: 47, bodyFatPct: 1, steps: 9843 });
  assert.deepEqual(
    verworfen.map((v) => v.feld),
    ["activeKcal", "bodyFatPct"],
  );
  assert.equal(item.activeKcal, null);
  assert.equal(item.bodyFatPct, null);
  assert.equal(item.exerciseMin, 47);
  assert.equal(item.steps, 9843);
});

test("TDEE: die gemessenen aktiven Kalorien eines Tages ersetzen Alltag UND Training — aber nie unter dem gemessenen Training", () => {
  const KOERPER = { gewichtKg: 75, groesseCm: 178, geburtsjahr: 1996, geschlecht: "m", jahr: 2026 };
  const lauf = { titel: "Lauf", minuten: 60, typ: "running", gemesseneKcal: 620, kcalOhneGrundumsatz: true };
  const geschaetzt = berechneTdee({ ...KOERPER, schritte: 9000, einheiten: [lauf] });
  const gemessen = berechneTdee({ ...KOERPER, schritte: 9000, einheiten: [lauf], aktivKcalTag: 1100 });
  assert.ok(gemessen.kcal !== geschaetzt.kcal, "der Tageswert wird nicht gelesen");
  assert.equal(gemessen.alltag + gemessen.training, 1100);
  assert.equal(gemessen.training, 620);
  assert.match(gemessen.herleitung, /Bewegung 1100 kcal \(aktive Kalorien laut Uhr/);
  assert.ok(gemessen.annahmen.some((a) => a.includes("gemessenen aktiven Kalorien")));
  // Ring unter dem gemessenen Training: unvollstaendig, wird ignoriert.
  const unvollstaendig = berechneTdee({ ...KOERPER, schritte: 9000, einheiten: [lauf], aktivKcalTag: 400 });
  assert.equal(unvollstaendig.kcal, geschaetzt.kcal);
  // Ohne Angabe: unveraendert.
  const ohne = berechneTdee({ ...KOERPER, schritte: 9000, einheiten: [lauf], aktivKcalTag: null });
  assert.equal(ohne.kcal, geschaetzt.kcal);
});

test("Waechter: jeder Typ mit Abbildung 'detail' hat einen Schluessel — oder eine ausdrueckliche Sonderbehandlung", () => {
  const sonder = new Set([C + "AppleStandHour", C + "MindfulSession", "HKCorrelationTypeIdentifierBloodPressure", Q + "BloodPressureSystolic", Q + "BloodPressureDiastolic"]);
  for (const t of HK_TYPEN) {
    if (t.abbildung !== "detail") continue;
    assert.ok(DETAIL_SCHLUESSEL[t.id] || sonder.has(t.id), `${t.id} ist 'detail', hat aber keinen Schluessel`);
  }
});
