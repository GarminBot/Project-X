// Die Median-Dauer der Trainingsrealitaet gilt nicht fuer die lange Einheit der Woche.
//
// Analyse von Fynns Plan (15.11.2026, "warum habe ich keine Longruns?"): der Planung
// stand "Laufen moderat: … Median-Dauer 43 Min" mit dem Satz, ein Zielband mehr als
// 10-15 % neben der Median-Zeile sei "falsch" — und der Satz davor zaehlte "wie lang"
// zur Kalibrierung. Ein Longrun von 70 Min lag 63 % darueber. Seit dem 28.09. stand
// kein Lauf ueber 60 Min im Plan; der Sonntag war ein 40-Minuten-Lauf.
import { test } from "node:test";
import assert from "node:assert/strict";

const { renderTrainingsRealitaet } = await import("../lib/trainingsRealitaet.ts");
const { planSystemRahmen } = await import("../lib/phasePlan.ts");

const realitaet = (maxDauer) => ({
  tage: 56,
  einheiten: 50,
  minutenProWoche: 364,
  laengsteEinheitMin: 114,
  gruppen: [
    { sport: "run", band: "moderat", anzahl: 19, medianPace: 361, medianHf: 156, medianDauer: 43, maxDauer, schwellenBasis: "gemessen" },
  ],
  hardware: { radPowermeter: false, laufLeistung: false },
});

test("der Block nennt die laengste Einheit, sobald sie ausserhalb des 10-15-%-Bands liegt", () => {
  // Ab dem 24.11. faellt der 74-Minuten-Lauf vom 28.09. aus dem Fenster; dann ist der
  // laengste ein 59-Minuten-Lauf — unter dem Anderthalbfachen, bisher also unsichtbar.
  assert.match(renderTrainingsRealitaet(realitaet(59)), /Median-Dauer 43 Min, laengste 59 Min/);
  assert.match(renderTrainingsRealitaet(realitaet(74)), /laengste 74 Min/);
  // Im Band (43 x 1.15 = 49.45) sagt sie nichts Eigenes.
  assert.doesNotMatch(renderTrainingsRealitaet(realitaet(48)), /laengste 48 Min/);
});

test("die Median-Dauer bindet die gewoehnlichen Einheiten, die lange waechst von der laengsten aus", () => {
  const text = renderTrainingsRealitaet(realitaet(74));
  assert.match(text, /Ein Zielband \(Pace, Puls, Watt\), das mehr als 10-15 %/);
  assert.match(text, /wie lang eine gewoehnliche Einheit ist/);
  assert.match(text, /Die Median-Dauer gilt fuer die gewoehnlichen Einheiten, NICHT fuer die lange Einheit der Woche/);
  assert.match(text, /waechst von dort hoechstens um 10 %/);
  const prompt = planSystemRahmen();
  assert.match(prompt, /Die lange Einheit der Woche \(Longrun, langer Ride\) richtet sich NICHT nach der Median-Dauer/);
  assert.match(prompt, /ein Longrun, der das bisher Laengste deutlich uebersteigt, ist keine Progression/, "die Obergrenze bleibt");
  assert.doesNotMatch(prompt, /Auch die Dauer der laengsten Einheit orientiert sich daran/);
});

test("die R-81-Grenze ist auch der naechste Schritt des langen Laufs — in Minuten umzurechnen, mit dem Schritt danach", async () => {
  const { gelaendeAuftrag, renderDistanzSpitze } = await import("../lib/gelaendeRegeln.ts");
  const l = { laengsterLauf30: { wert: 10.9, date: "2026-11-14", title: "Schwellenlauf" } };
  const auftrag = gelaendeAuftrag(l, { gelaende: false });
  assert.match(auftrag, /Kein Lauf ueber 12 km \(R-81\)\. Fuer den langen Lauf ist das auch der naechste Schritt: rechne die Grenze mit der lockeren Median-Pace aus "## Reale Trainingsrealitaet" in Minuten um\. Laeuft er sie, liegt sie danach bei 13\.2 km\./);
  assert.match(renderDistanzSpitze(l), /fuer den langen Lauf ist sie der naechste Schritt, kein Grund, ihn kurz zu halten/);
});
