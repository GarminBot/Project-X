// Hilfen fuer die Tests des Wochenvertrags (lib/wochenvertrag.ts) und der
// Pruefungen, die ihn lesen (lib/planSanity.ts Check 6 und 7).
//
// Der Wochenvertrag kommt im Betrieb aus lib/planPruefKontext.ts (Soll je
// Kalenderwoche, Ausnahmen aus Struktur). Tests, die EINE Regel pruefen, geben
// ihn als Konstante vor.

/** Eine Kraft-Untergrenze von 1, wie sie fuer jede Sportart mit Kraft-Slot gilt. */
export const KRAFT_SOLL = { min: 1, ziel: 2, grund: "Test" };

/** Ein Zeitraum, der alles aufhebt, was `gilt` nennt — ueber das ganze Jahr, damit jede Testwoche darin liegt. */
export const ausnahme = (art, grund, gilt = ["kraft", "qualitaet"]) => ({ art, von: "2000-01-01", bis: "2100-12-31", grund, gilt });

/**
 * Der Wochenvertrag fuer `pruefePlan`.
 *
 * `heute` liegt standardmaessig VOR jeder Testwoche: alle Wochen sind dann
 * zukuenftig, und eine Woche mit sieben Tagen gilt als ausgeplant.
 */
export function wochen({ kraft = null, qualitaet = null, ausnahmen = [], heute = "2026-01-01", kraftErledigt = null, vergangenesGeliefert = false } = {}) {
  return { heute, soll: () => ({ kraft, qualitaet, ausnahmen }), kraftErledigt, vergangenesGeliefert };
}
