// Der Schlaf VOR Mitternacht gehoert zur Nacht — nicht zum Vortag und nicht
// in den Papierkorb.
//
// Gemeldet am 18.09.2026: Robin schrieb morgens nur "guten Morgen", der Coach
// nannte ihm knapp 6 Stunden, die Health-App zeigte "etwas ueber 6". An seinen
// Rohdaten nachgerechnet (Health-App gegen gespeicherten Wert):
//
//   15.09.  6h19 : 5h17   eingeschlafen 22:55   -> 61 Min fehlten
//   17.09.  6h46 : 5h28   eingeschlafen 22:29   -> 79 Min fehlten
//   18.09.  6h19 : 5h56   eingeschlafen 23:21   -> 23 Min fehlten
//   12./14./16.09.         eingeschlafen nach 00:00 -> auf die Minute gleich
//
// Die Differenz ist jedes Mal exakt der Schlaf vor Mitternacht. Ursache: ein
// Sample gehoerte zum Tag seines ENDES, und die Abend-Samples endeten am
// Vortag — wo der Nickerchen-Filter sie verwarf. Sie landeten also nirgends.
import { test } from "node:test";
import assert from "node:assert/strict";

const { projiziereTage } = await import("../lib/healthkit/abbildung.ts");

const C = "HKCategoryTypeIdentifier";
let n = 0;
const schlaf = (start, end, categoryValue) => ({
  hkUuid: `u${++n}`,
  type: C + "SleepAnalysis",
  startAt: new Date(start),
  endAt: new Date(end),
  value: null,
  unit: null,
  categoryValue,
  sourceBundle: "com.apple.health.watch",
  sourceName: "Apple Watch",
  metadata: null,
});
const KERN = 3, TIEF = 4, REM = 5, WACH = 2;
const TZ = 120; // Zuerich im Sommer, wie bei Robin

// Lokal 23:00 -> 05:05, mit einer Wachphase um 23:35.
const NACHT = [
  schlaf("2026-09-17T21:00:00Z", "2026-09-17T21:35:00Z", KERN), // 23:00-23:35, 35 Min
  schlaf("2026-09-17T21:35:00Z", "2026-09-17T21:40:00Z", WACH), // 23:35-23:40,  5 Min
  schlaf("2026-09-17T21:40:00Z", "2026-09-17T21:45:00Z", KERN), // 23:40-23:45,  5 Min
  schlaf("2026-09-17T21:45:00Z", "2026-09-17T22:25:00Z", TIEF), // 23:45-00:25, 40 Min
  schlaf("2026-09-17T22:25:00Z", "2026-09-18T03:05:00Z", KERN), // 00:25-05:05, 280 Min
];

test("die ganze Nacht zaehlt, auch was vor Mitternacht liegt", () => {
  const p = projiziereTage(NACHT, TZ, new Set(["2026-09-18"]));
  assert.equal(p.tage.length, 1);
  const t = p.tage[0];
  assert.equal(t.date, "2026-09-18");
  // 35 + 5 + 40 + 280 = 360 Min. Vor dem Fix waren es 320 (5.33 h): die
  // ersten drei Samples enden lokal noch am 17.09.
  assert.equal(t.sleepHours, 6);
  assert.equal(t.sleepEndAt.toISOString(), "2026-09-18T03:05:00.000Z");
});

test("die Phasen tragen den Abendteil mit", () => {
  const d = projiziereTage(NACHT, TZ, new Set(["2026-09-18"])).tage[0].sleepDetail;
  assert.equal(d.tiefMin, 40);
  assert.equal(d.leichtMin, 320); // 35 + 5 + 280
  assert.equal(d.remMin, 0);
  // Die Wachphase um 23:35 liegt vor Mitternacht und wurde frueher gar nicht
  // gesehen — jetzt gehoert sie zur Nacht.
  assert.equal(d.wachMin, 5);
});

test("Regression: wer nach Mitternacht einschlaeft, bekommt denselben Wert wie bisher", () => {
  const spaet = [
    schlaf("2026-09-17T22:30:00Z", "2026-09-18T01:00:00Z", KERN), // 00:30-03:00, 150 Min
    schlaf("2026-09-18T01:00:00Z", "2026-09-18T01:30:00Z", REM), // 03:00-03:30, 30 Min
    schlaf("2026-09-18T01:30:00Z", "2026-09-18T04:00:00Z", TIEF), // 03:30-06:00, 150 Min
  ];
  const t = projiziereTage(spaet, TZ, new Set(["2026-09-18"])).tage[0];
  assert.equal(t.sleepHours, 5.5); // 330 Min
  assert.equal(t.sleepDetail.remMin, 30);
});

test("ein Nickerchen am Nachmittag ist keine Nacht", () => {
  // Lokal 15:00-15:40 — faellt in das Fenster zwischen Aufwachen und Abend.
  const nap = [schlaf("2026-09-18T13:00:00Z", "2026-09-18T13:40:00Z", KERN)];
  const p = projiziereTage(nap, TZ, new Set(["2026-09-18", "2026-09-19"]));
  assert.equal(p.tage.length, 0);
});

test("ein Abend allein erzeugt keine Zeile fuer einen Tag, der noch nicht da ist", () => {
  // So kommt es beim naechtlichen Sync an: betroffeneTage meldet das lokale
  // Enddatum der Samples, hier also den 17.09. Der 18.09. ist noch nicht
  // angebrochen und steht nicht in der Menge — es darf keine Zeile mit
  // "0.7 h geschlafen" entstehen, die im Kontext als neueste gelesen wuerde.
  const abend = NACHT.slice(0, 3);
  const p = projiziereTage(abend, TZ, new Set(["2026-09-17"]));
  assert.equal(p.tage.length, 0);
  // Am Morgen ist derselbe Abend Teil der Nacht — die Zeilen liegen im
  // Tresor, und abbildeTage laedt einen Tag Rand.
  const morgens = projiziereTage(NACHT, TZ, new Set(["2026-09-18"]));
  assert.equal(morgens.tage[0].sleepHours, 6);
});

test("ein Abendteil zieht den Vortag nicht in die Laenge", () => {
  // Nacht 16->17 (lokal 00:10-05:10, 300 Min) und dazu der Abend des 17.,
  // der zur Nacht 17->18 gehoert. Der 17.09. darf nur seine eigene Nacht
  // zeigen — frueher konnten beide im selben Tages-Eimer landen.
  const zwei = [
    schlaf("2026-09-16T22:10:00Z", "2026-09-17T03:10:00Z", KERN), // 00:10-05:10 am 17.
    ...NACHT.slice(0, 3), // Abend des 17.
  ];
  const t = projiziereTage(zwei, TZ, new Set(["2026-09-17"])).tage[0];
  assert.equal(t.sleepHours, 5);
  assert.equal(t.sleepEndAt.toISOString(), "2026-09-17T03:10:00.000Z");
});
