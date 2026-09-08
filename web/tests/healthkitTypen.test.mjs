// Waechter ueber die Typen-Tabelle der Sync-App (lib/healthkit/typen.ts).
//
// AUFTRAG-IOS-SYNC-APP.md 2.1: "Ein Waechter-Test verlangt fuer jeden
// angeforderten Typ einen Eintrag — ein Typ ohne Frist ist ein Fehler, kein
// Standardwert." Und: die Zyklus-Familie darf ohne Einwilligung nicht in der
// angeforderten Liste stehen — sonst zeigte die App den Berechtigungs-Dialog
// fuer Daten, die der Server danach verwerfen muss.
import { test } from "node:test";
import assert from "node:assert/strict";

const { HK_TYPEN, HK_ZYKLUS_TYPEN, HK_VERFALL, ROH_FRIST_HOCHFREQUENZ_TAGE, HOCHFREQUENZ_RUECKBLICK_TAGE, hkTyp, typenFuer, rueckblickFuer, herkunftsName, ANBIETER_BUNDLES } =
  await import("../lib/healthkit/typen.ts");

test("jeder Typ hat Familie, Klasse und eine entschiedene Frist (Zahl oder null)", () => {
  const familien = new Set(["quantity", "category", "workout", "correlation", "characteristic"]);
  const klassen = new Set(["hochfrequenz", "tageswert", "category", "workout", "charakteristik"]);
  for (const t of HK_TYPEN) {
    assert.ok(familien.has(t.familie), `${t.id}: Familie ${t.familie}`);
    assert.ok(klassen.has(t.klasse), `${t.id}: Klasse ${t.klasse}`);
    assert.ok("rohFristTage" in t, `${t.id}: rohFristTage fehlt`);
    assert.ok(t.rohFristTage === null || (Number.isInteger(t.rohFristTage) && t.rohFristTage > 0), `${t.id}: Frist ${t.rohFristTage}`);
    assert.equal(typeof t.zyklus, "boolean", `${t.id}: zyklus`);
  }
});

test("Fristen folgen der Klasse: nur Hochfrequenz verfaellt, und zwar mit der einen Zahl", () => {
  for (const t of HK_TYPEN) {
    if (t.klasse === "hochfrequenz") assert.equal(t.rohFristTage, ROH_FRIST_HOCHFREQUENZ_TAGE, t.id);
    else assert.equal(t.rohFristTage, null, `${t.id} darf nicht verfallen`);
  }
  assert.equal(HK_VERFALL.length, HK_TYPEN.filter((t) => t.klasse === "hochfrequenz").length);
});

test("keine doppelten Kennungen, Apple-Praefixe stimmen zur Familie", () => {
  const ids = HK_TYPEN.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "doppelte Kennung");
  for (const t of HK_TYPEN) {
    if (t.familie === "quantity") assert.ok(t.id.startsWith("HKQuantityTypeIdentifier"), t.id);
    if (t.familie === "category") assert.ok(t.id.startsWith("HKCategoryTypeIdentifier"), t.id);
    if (t.familie === "characteristic") assert.ok(t.id.startsWith("HKCharacteristicTypeIdentifier"), t.id);
    if (t.familie === "quantity") assert.ok(t.einheit, `${t.id} ohne Einheit`);
  }
});

test("die Zyklus-Familie steht NUR mit Einwilligung in der angeforderten Liste", () => {
  const ohne = new Set(typenFuer(false));
  const mit = new Set(typenFuer(true));
  assert.ok(HK_ZYKLUS_TYPEN.length >= 10, "Zyklus-Familie unvollstaendig");
  for (const id of HK_ZYKLUS_TYPEN) {
    assert.ok(!ohne.has(id), `${id} ohne Einwilligung angefordert`);
    assert.ok(mit.has(id), `${id} fehlt mit Einwilligung`);
  }
  assert.ok(ohne.has("HKCategoryTypeIdentifierSleepAnalysis"));
  assert.ok(ohne.has("HKQuantityTypeIdentifierHeartRateVariabilitySDNN"));
  // Basaltemperatur gehoert zur Zyklus-Familie, obwohl sie ein Quantity-Typ ist.
  assert.ok(HK_ZYKLUS_TYPEN.includes("HKQuantityTypeIdentifierBasalBodyTemperature"));
  assert.ok(HK_ZYKLUS_TYPEN.includes("HKCategoryTypeIdentifierMenstrualFlow"));
  assert.equal(mit.size - ohne.size, HK_ZYKLUS_TYPEN.length);
});

test("die abgebildeten Typen sind da und richtig verdrahtet", () => {
  assert.equal(hkTyp("HKCategoryTypeIdentifierSleepAnalysis")?.abbildung, "sleep");
  assert.equal(hkTyp("HKQuantityTypeIdentifierRestingHeartRate")?.abbildung, "restingHr");
  assert.equal(hkTyp("HKQuantityTypeIdentifierHeartRateVariabilitySDNN")?.abbildung, "hrv");
  assert.equal(hkTyp("HKQuantityTypeIdentifierStepCount")?.klasse, "hochfrequenz");
  assert.equal(hkTyp("HKQuantityTypeIdentifierStepCount")?.abbildung, "steps");
  assert.equal(hkTyp("HKQuantityTypeIdentifierDietaryEnergyConsumed")?.abbildung, "calories");
  assert.equal(hkTyp("HKWorkoutTypeIdentifier")?.abbildung, "workout");
  assert.equal(hkTyp("HKQuantityTypeIdentifierHeartRate")?.klasse, "hochfrequenz");
  assert.equal(hkTyp("gibtEsNicht"), undefined);
});

test("Herkunfts-Name: schreibende App statt 'Apple Health'", () => {
  assert.equal(herkunftsName("com.apple.health.abc-123"), "Apple Health");
  assert.equal(herkunftsName("com.apple.health.abc-123", "Fynns Apple Watch"), "Fynns Apple Watch");
  assert.equal(herkunftsName("com.garmin.connect.mobile"), "Garmin");
  assert.equal(herkunftsName("com.ouraring.oura"), "Oura");
  assert.equal(herkunftsName("com.cronometer.app"), "Cronometer");
  assert.equal(herkunftsName(null, "  "), null);
  assert.equal(herkunftsName("org.unbekannt.app", "Irgendwas"), "Irgendwas");
  for (const bundles of Object.values(ANBIETER_BUNDLES)) for (const b of bundles) assert.ok(b.includes("."), b);
});

test("Erst-Sync-Fenster: jeder Hochfrequenz-Typ hat den Rueckblick, kein anderer — und er liegt hinter der Rohfrist", () => {
  const fenster = rueckblickFuer(true);
  for (const t of HK_TYPEN) {
    if (t.klasse === "hochfrequenz") assert.equal(fenster[t.id], HOCHFREQUENZ_RUECKBLICK_TAGE, t.id);
    else assert.equal(fenster[t.id], undefined, `${t.id} (${t.klasse}) darf kein Fenster haben — volle Historie`);
  }
  assert.ok(Object.keys(fenster).length >= 10, "es gibt Hochfrequenz-Typen");
  // Die Rohzeilen verfallen nach 30 Tagen zu Stundenwerten — das Fenster muss
  // weiter reichen, sonst wuerde gelesen, was gleich wieder geht.
  assert.ok(HOCHFREQUENZ_RUECKBLICK_TAGE > ROH_FRIST_HOCHFREQUENZ_TAGE);
  // Ohne Zyklus-Einwilligung kein Fenster fuer Zyklus-Typen (sie werden gar nicht angefordert).
  const ohne = rueckblickFuer(false);
  for (const id of HK_ZYKLUS_TYPEN) assert.equal(ohne[id], undefined, id);
});

test("Waechter: jeder Typ hat eine Abbildung ODER einen begruendeten Werkzeug-Vermerk — nie beides, nie keins", () => {
  // Der Auftrag vom 08.09.2026: "am Schluss soll keine Variable, welche wir
  // von Apple holen, NICHT verwendet werden, ausser es macht ueberhaupt keinen
  // Sinn". Ein Typ ohne beides laege still im Tresor, und niemand wuesste,
  // ob das eine Entscheidung oder ein Versehen ist.
  const ohne = HK_TYPEN.filter((t) => !t.abbildung && !t.verwendung).map((t) => t.id);
  assert.deepEqual(ohne, [], `ohne Abbildung und ohne Grund: ${ohne.join(", ")}`);
  const beides = HK_TYPEN.filter((t) => t.abbildung && t.verwendung).map((t) => t.id);
  assert.deepEqual(beides, []);
  for (const t of HK_TYPEN) {
    if (t.verwendung) assert.ok(t.verwendung.length >= 25, `${t.id}: Grund zu duenn — "${t.verwendung}"`);
  }
  // Was ueber die Einheit und die Zyklus-Marker laeuft, ist als solches markiert.
  assert.equal(hkTyp("HKQuantityTypeIdentifierRunningPower")?.abbildung, "einheit");
  assert.equal(hkTyp("HKCategoryTypeIdentifierPregnancy")?.abbildung, "zyklusMarker");
  assert.equal(hkTyp("HKCategoryTypeIdentifierPregnancy")?.zyklus, true);
  assert.match(hkTyp("HKQuantityTypeIdentifierBasalEnergyBurned")?.verwendung ?? "", /Mifflin/);
});
