// Die Belegzeile des Dashboards haelt genau EINE Reihe (lib/belegAuswahl.ts).
//
// Zwei Zusagen stehen hier, beide aus der Meldung vom 17.09.2026:
//   1. Keine einsame Zelle in einer zweiten Reihe — das Budget deckelt.
//   2. HRV hat Vorrang, sobald ein Geraet sie misst. Wo sie NICHT gemessen
//      werden kann, kostet sie keinen Platz.
//
// Die beiden ersten Faelle sind die echte Lage zweier Produktionskonten vom
// 17.09.2026 (gemessen, nicht erfunden): fynn ohne HRV in 7 Tagen, erich mit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { waehleBelege, BELEG_BUDGET } from "../lib/belegAuswahl.ts";

/** Die Zeile, wie app/page.tsx sie baut — Reihenfolge = Anzeige, rang = Vorrang. */
const zeile = (hatHrv, { stress = true } = {}) => [
  { label: "Ruhepuls", rang: 1, wert: "46" },
  { label: "HRV", rang: 2, wert: hatHrv ? "39" : null, entbehrlich: !hatHrv },
  { label: "Schlaf", rang: 3, wert: "7.9" },
  ...(stress ? [{ label: "Stress", rang: 9, wert: "6" }] : []),
  { label: "Load Ratio", rang: 4, wert: "0.93" },
  { label: "VO2max Laufen", rang: 7, wert: "53.8" },
  { label: "Trainingsstatus", rang: 5, wert: "Aufbau" },
  { label: "Schritte heute", rang: 8, wert: "29" },
  { label: "Woche", rang: 6, wert: "5 Std 19 Min" },
];

const namen = (zellen) => zellen.map((z) => z.label);

test("ohne HRV am Geraet: der Stress nimmt ihren Platz, alles andere bleibt", () => {
  const gewaehlt = waehleBelege(zeile(false));
  assert.equal(gewaehlt.length, 8, "genau eine Reihe");
  assert.deepEqual(namen(gewaehlt), [
    "Ruhepuls",
    "Schlaf",
    "Stress",
    "Load Ratio",
    "VO2max Laufen",
    "Trainingsstatus",
    "Schritte heute",
    "Woche",
  ]);
  assert.ok(!namen(gewaehlt).includes("HRV"), "die leere HRV-Pille kostet keinen Platz mehr");
});

test("mit HRV am Geraet: sie ist drin, und der Stress weicht als erster", () => {
  const gewaehlt = waehleBelege(zeile(true));
  assert.equal(gewaehlt.length, 8);
  assert.ok(namen(gewaehlt).includes("HRV"), "HRV hat Vorrang, sobald sie gemessen wird");
  assert.ok(!namen(gewaehlt).includes("Stress"), "der schlechteste Rang weicht");
  // Die Zeile bleibt in Anzeige-Reihenfolge, nicht nach Rang sortiert.
  assert.deepEqual(namen(gewaehlt), [
    "Ruhepuls",
    "HRV",
    "Schlaf",
    "Load Ratio",
    "VO2max Laufen",
    "Trainingsstatus",
    "Schritte heute",
    "Woche",
  ]);
});

test("passt alles ins Budget, wird nichts gestrichen", () => {
  const gewaehlt = waehleBelege(zeile(true, { stress: false }));
  assert.equal(gewaehlt.length, 8);
  assert.ok(namen(gewaehlt).includes("HRV"));
  assert.ok(namen(gewaehlt).includes("Schritte heute"));
});

test("eine entbehrliche Zelle MIT Wert bleibt", () => {
  const gewaehlt = waehleBelege([
    { label: "HRV", rang: 2, wert: "61", entbehrlich: true },
    { label: "Ruhepuls", rang: 1, wert: "44" },
  ]);
  assert.deepEqual(namen(gewaehlt), ["HRV", "Ruhepuls"]);
});

test("eine STOERUNG bleibt sichtbar: leer, aber nicht entbehrlich", () => {
  // "Heute kein Schlafwert" ist eine Aussage ueber die Uhr, die der Athlet
  // loesen kann — die faellt nie weg.
  const gewaehlt = waehleBelege([
    { label: "Schlaf", rang: 3, wert: null },
    { label: "Ruhepuls", rang: 1, wert: "46" },
  ]);
  assert.deepEqual(namen(gewaehlt), ["Schlaf", "Ruhepuls"]);
});

test("ohne Rang entscheidet die Position in der Liste", () => {
  const gewaehlt = waehleBelege([{ label: "A", wert: "1" }, { label: "B", wert: "2" }, { label: "C", wert: "3" }], 2);
  assert.deepEqual(namen(gewaehlt), ["A", "B"]);
});

test("bei gleichem Rang gewinnt die fruehere Zelle", () => {
  const gewaehlt = waehleBelege([{ label: "A", rang: 5, wert: "1" }, { label: "B", rang: 5, wert: "2" }], 1);
  assert.deepEqual(namen(gewaehlt), ["A"]);
});

test("Randfaelle werfen nicht", () => {
  assert.deepEqual(waehleBelege([]), []);
  assert.equal(waehleBelege(zeile(true), 0).length, 1, "ein Budget von 0 waere eine leere Zeile");
  assert.equal(BELEG_BUDGET, 8);
});
