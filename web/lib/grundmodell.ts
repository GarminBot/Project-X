// Das Grundmodell der Intensitaetsverteilung haengt an der Sportart (Fynns Delta vom
// 14.11.2026, "Grundmodell nach Sportart"; die Nummer kommt mit dem Register).
//
// Der 3:1-Zyklus mit HIT-Blockwoche (eine Woche mit bis zu fuenf harten Einheiten, danach drei
// Grundlagenwochen mit je EINER) stammt aus Studien mit trainierten Radfahrern (Ronnestad 2012
// und 2014). Fuer Laeufer ist das norwegische Modell kontinuierlich: Schwellenreize jede Woche,
// das ganze Jahr. Die Folge des pauschalen 3:1 war, dass Laeufer in drei von vier Wochen nur
// einen Qualitaetsreiz bekamen.
//
//   kontinuierlich  Laufen, Triathlon, Langlauf: keine Blockwoche; der 3:1-Rhythmus regelt nur
//                   Umfang, Entlastung und Test, nie den Entzug von Intensitaet.
//   block           Rad, MTB: die Blockwoche bleibt die Rad-Variante (die bisherige Regel gilt
//                   dort weiter); die Grundlagenwochen tragen trotzdem die Mindestzahl nach
//                   Wochenstunden (lib/intensitaet.ts).
//   eigen           Hyrox, MX, Fussball, Fitness: unveraendert, sie haben eigene Tabellen.
//
// Reine Rechnung, ohne Import ausser dem Typ.

import type { Sport } from "./framework";

export type Grundmodell = "kontinuierlich" | "block" | "eigen";

const KONTINUIERLICH: ReadonlySet<string> = new Set(["laufsport", "triathlon", "ski"]);
const BLOCK: ReadonlySet<string> = new Set(["radsport", "mtb"]);

export function grundmodell(sport: Sport | string | null | undefined): Grundmodell {
  if (sport && KONTINUIERLICH.has(sport)) return "kontinuierlich";
  if (sport && BLOCK.has(sport)) return "block";
  return "eigen";
}

/** Eine Sportart mit Ausdauerkern: fuer sie gilt der Reiz-Mindestkatalog nach Wochenstunden. */
export function mitAusdauerkern(sport: Sport | string | null | undefined): boolean {
  return grundmodell(sport) !== "eigen";
}
