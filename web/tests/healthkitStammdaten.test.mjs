// Stammdaten aus Apple Health ins Profil (lib/healthkit/stammdaten.ts):
// Groesse, Geburtsdatum, Geschlecht, FTP — nur wo NICHTS steht.
//
// Der Befund: die Sync-App holte alle vier seit Phase 2, der Server legte sie
// in den Tresor und liess das Profil leer. Der Tagesbedarf meldete deshalb
// weiter "Fuer den Grundumsatz fehlt: Koerpergroesse".
import { test } from "node:test";
import assert from "node:assert/strict";
import { stammdatenAus, profilPatch, groesseCm, geschlechtAus } from "../lib/healthkit/stammdaten.ts";

const Q = "HKQuantityTypeIdentifier";
const X = "HKCharacteristicTypeIdentifier";
const s = (type, over = {}) => ({
  uuid: "u",
  type,
  familie: type.startsWith(X) ? "characteristic" : "quantity",
  start: new Date("2026-09-04T06:00:00Z"),
  end: new Date("2026-09-04T06:00:00Z"),
  value: null,
  unit: null,
  categoryValue: null,
  sourceBundle: "com.apple.Health",
  sourceName: "Health",
  device: null,
  metadata: null,
  workout: null,
  ...over,
});

test("Groesse in cm, egal ob HealthKit cm, m, in oder ft geliefert hat", () => {
  assert.equal(groesseCm(178, "cm"), 178);
  assert.equal(groesseCm(1.78, "m"), 178);
  assert.equal(groesseCm(70, "in"), 178);
  assert.equal(groesseCm(5.84, "ft"), 178);
  assert.equal(groesseCm(178, null), 178);
  assert.equal(groesseCm(17.8, "cm"), null, "unplausibel: kein Wert statt eines falschen");
});

test("Geschlecht: nur weiblich/maennlich, aus Text oder aus Apples Zahl", () => {
  assert.equal(geschlechtAus(null, "weiblich"), "w");
  assert.equal(geschlechtAus(2, null), "m");
  assert.equal(geschlechtAus(1, null), "w");
  assert.equal(geschlechtAus(3, "andere"), null);
  assert.equal(geschlechtAus(0, "nicht gesetzt"), null);
});

test("stammdatenAus liest den neuesten Wert je Typ und prueft Plausibilitaet", () => {
  const v = stammdatenAus(
    [
      s(Q + "Height", { value: 1.75, unit: "m", end: new Date("2020-01-01T00:00:00Z") }),
      s(Q + "Height", { value: 178, unit: "cm" }),
      s(X + "DateOfBirth", { metadata: { wert: "1996-04-12" } }),
      s(X + "BiologicalSex", { value: 2, metadata: { wert: "maennlich" } }),
      s(Q + "CyclingFunctionalThresholdPower", { value: 243.6, unit: "W" }),
    ],
    new Date("2026-09-08T00:00:00Z"),
  );
  assert.deepEqual(v, { heightCm: 178, birthDate: "1996-04-12", birthYear: 1996, sex: "m", ftpWatts: 244 });
  // Unplausibles faellt weg, ohne den Rest zu kippen.
  const u = stammdatenAus([s(X + "DateOfBirth", { metadata: { wert: "2025-01-01" } }), s(Q + "CyclingFunctionalThresholdPower", { value: 12 })], new Date("2026-09-08T00:00:00Z"));
  assert.deepEqual(u, {});
  assert.deepEqual(stammdatenAus([]), {});
});

test("profilPatch: ergaenzt Luecken, ueberschreibt nie", () => {
  const v = { heightCm: 178, birthDate: "1996-04-12", birthYear: 1996, sex: "m", ftpWatts: 244 };
  const leer = profilPatch(v, { heightCm: null, birthYear: null, sex: null, performanceSettings: null });
  assert.equal(leer.patch.heightCm, 178);
  assert.equal(leer.patch.birthYear, 1996);
  assert.equal(leer.patch.birthDate, "1996-04-12");
  assert.equal(leer.patch.sex, "m");
  assert.equal(leer.patch.performanceSettings.ftpWatts, 244);
  assert.deepEqual(leer.patch.performanceSettings.__apple, { ftpWatts: 244 });
  assert.equal(leer.gesetzt.length, 4);

  // Alles schon da: NICHTS wird angefasst — auch nicht, wenn Apple anders sagt.
  const voll = profilPatch(v, { heightCm: 180, birthYear: 1990, sex: "w", performanceSettings: { ftpWatts: 260 } });
  assert.deepEqual(voll.patch, {});
  assert.deepEqual(voll.gesetzt, []);
});

test("FTP: ein zuvor aus Apple uebernommener Wert darf nachziehen, ein eigener nicht", () => {
  const nachziehen = profilPatch({ ftpWatts: 250 }, { heightCm: 1, birthYear: 1, sex: "m", performanceSettings: { ftpWatts: 244, __apple: { ftpWatts: 244 } } });
  assert.equal(nachziehen.patch.performanceSettings.ftpWatts, 250);
  assert.equal(nachziehen.patch.performanceSettings.__apple.ftpWatts, 250);
  const eigener = profilPatch({ ftpWatts: 250 }, { heightCm: 1, birthYear: 1, sex: "m", performanceSettings: { ftpWatts: 260, __apple: { ftpWatts: 244 } } });
  assert.deepEqual(eigener.patch, {}, "der Athlet hat 260 selbst gesetzt — Apple bleibt draussen");
  // Unveraendert: kein Schreibvorgang.
  const gleich = profilPatch({ ftpWatts: 244 }, { heightCm: 1, birthYear: 1, sex: "m", performanceSettings: { ftpWatts: 244, __apple: { ftpWatts: 244 } } });
  assert.deepEqual(gleich.patch, {});
  // Ein von Garmin gesetzter Wert (__garmin, nicht __apple) bleibt ebenfalls.
  const garmin = profilPatch({ ftpWatts: 250 }, { heightCm: 1, birthYear: 1, sex: "m", performanceSettings: { ftpWatts: 244, __garmin: { ftpWatts: 244 } } });
  assert.deepEqual(garmin.patch, {});
});
