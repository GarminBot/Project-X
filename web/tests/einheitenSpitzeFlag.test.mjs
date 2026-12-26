// 5.4.1 (R-81) im Verletzungsflag: eine Einheit der letzten 7 Tage ueber ihrer
// Spitzengrenze erfuellt Kriterium 1 wie der Wochensprung (Entscheid vom
// 24.09.2026, Punkt 4 und 8). Geprueft an detectOverload UND am echten
// Zusammenbau urteileUeberlastung, der die Spitze aus den Einheiten rechnet —
// ein Parameter, den niemand setzt, waere ein hohler Wachter.
import { test } from "node:test";
import assert from "node:assert/strict";

const { detectOverload, urteileUeberlastung } = await import("../lib/overload.ts");

const HEUTE = "2026-09-24";
const tag = (n) => new Date(Date.parse(`${HEUTE}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sig = (v, key) => v.signals.find((s) => s.key === key);
const ruhig = { days: [], acwr: 1.0, tsbSeries: [-5, -4, -3], weeklyVolumeJumpPct: 2 };

test("detectOverload: eine Einheiten-Spitze erfuellt Kriterium 1, auch ohne Wochensprung", () => {
  const ohne = detectOverload(ruhig);
  assert.equal(sig(ohne, "volume").active, false);
  const mit = detectOverload({ ...ruhig, einheitenSpitze: { art: "distanz", date: "2026-09-22", title: "Langer Lauf", wert: 25, grenze: 22, bezug: 20 } });
  assert.equal(sig(mit, "volume").active, true);
  assert.equal(sig(mit, "volume").bestaetigt, true);
  assert.match(sig(mit, "volume").detail, /^Einheiten-Spitze \(5\.4\.1\): 2026-09-22 Langer Lauf: 25 km .*; Woche \+2 % gegen die Vorwoche$/);
  assert.match(sig(mit, "volume").label, /oder Einheiten-Spitze/);
});

test("urteileUeberlastung rechnet die Spitze aus den Einheiten — der Wochensprung allein haette nichts gemeldet", () => {
  // Gleichmaessige Wochen mit je 4 x 60 Minuten. HEUTE ist ein Donnerstag:
  // die Kalenderwoche ab Mo 21.09. hat bis heute zwei der vier Laeufe, der
  // Wochensprung ist also ein Minus, kein Sprung (seit dem 07.11.2026).
  const woche = (von) => [0, 2, 4, 6].map((d) => ({ date: tag(von + d), type: "Lauf", title: "Lauf", durationMin: 60, avgHr: 140, distanceKm: 10 }));
  // Acht Wochen mehr Geschichte: unter sechs Wochen Daten oder Fitness 25 ruht das ganze
  // Flag (Load Ratio bei tiefer Grundlast, seit 16.11.2026), und dieser Test prueft die
  // Verdrahtung der Spitze, nicht die Ruhe.
  const frueher = Array.from({ length: 8 }, (_, i) => woche(-48 - 7 * i)).flat();
  const basis = [...frueher, ...woche(-41), ...woche(-34), ...woche(-27), ...woche(-20), ...woche(-13)];
  // Dieselben 60 Minuten, aber 13 km statt 10: ueber 1.10 x dem laengsten der 30 Tage.
  const letzteWoche = woche(-6).map((a, i) => (i === 3 ? { ...a, distanceKm: 13, title: "Schneller Lauf" } : a));
  const urteil = (acts) =>
    urteileUeberlastung({ activities: acts, healthDays: [], performanceSettings: null, today: HEUTE, sex: null, geplant: [] });
  const mitSpitze = urteil([...basis, ...letzteWoche]);
  assert.equal(sig(mitSpitze, "volume").active, true);
  assert.match(sig(mitSpitze, "volume").detail, /Schneller Lauf: 13 km ueber der Grenze 11 km/);
  assert.match(sig(mitSpitze, "volume").detail, /Woche Mo 21\.09\. bis heute -50 % gegen die ganze Vorwoche/, "kein Wochensprung");
  const ohneSpitze = urteil([...basis, ...woche(-6)]);
  assert.equal(sig(ohneSpitze, "volume").active, false);
  // Mit nur fuenf Wochen Geschichte (Fitness unter 25) ruht das Flag: die Spitze steht im
  // Satz, zaehlt aber nicht.
  const kurz = urteil([...basis.slice(frueher.length), ...letzteWoche]);
  assert.equal(sig(kurz, "volume").active, false);
  assert.match(sig(kurz, "volume").detail, /Schneller Lauf: 13 km.*\(zaehlt nicht: bei weniger als 6 Wochen Daten oder Fitness unter 25 gilt die Grenze des Wochenumfangs\)$/);
});
