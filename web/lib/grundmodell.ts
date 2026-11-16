// Das Grundmodell der Intensitaetsverteilung haengt an der Sportart (Fynns Delta vom
// 14.11.2026, "Grundmodell nach Sportart"; die Nummer kommt mit dem Register).
//
// Der 3:1-Zyklus mit HIT-Blockwoche (eine Woche mit bis zu fuenf harten Einheiten, danach drei
// Grundlagenwochen mit je EINER) stammt aus Studien mit trainierten Radfahrern (Ronnestad 2012
// und 2014). Fuer Laeufer ist das norwegische Modell kontinuierlich: Schwellenreize jede Woche,
// das ganze Jahr. Die Folge des pauschalen 3:1 war, dass Laeufer in drei von vier Wochen nur
// einen Qualitaetsreiz bekamen.
//
//   kontinuierlich  Laufen, Triathlon, Langlauf, Rad, MTB: keine Blockwoche; der 3:1-Rhythmus
//                   regelt nur Umfang, Entlastung und Test, nie den Entzug von Intensitaet. Die
//                   Qualitaetsreize jeder Woche kommen aus dem Mindestkatalog nach Wochenstunden
//                   (lib/intensitaet.ts).
//   eigen           Hyrox, MX, Fussball, Fitness: unveraendert, sie haben eigene Tabellen und
//                   behalten den bisherigen Zyklus.
//
// RAD UND MTB (Entscheid 16.11.2026): das Delta nennt fuer sie "kontinuierlich als Standard, die
// Blockwoche als Option in spezifischer Vorbereitung bzw. vor dem Saisonhoehepunkt". Eine Option
// braucht ein Ja des Athleten und eine eigene Ausnahme beim Abstand harter Tage (lib/harteTage.ts);
// beides gibt es noch nicht. Bis dahin planen auch Rad und MTB kontinuierlich, statt die
// Blockwoche wie bisher jede vierte Woche automatisch zu setzen.
//
// Reine Rechnung, ohne Import ausser dem Typ.

import type { Sport } from "./framework";

export type Grundmodell = "kontinuierlich" | "eigen";

const KONTINUIERLICH: ReadonlySet<string> = new Set(["laufsport", "triathlon", "ski", "radsport", "mtb"]);

export function grundmodell(sport: Sport | string | null | undefined): Grundmodell {
  return sport && KONTINUIERLICH.has(sport) ? "kontinuierlich" : "eigen";
}

/** Eine Sportart mit Ausdauerkern: fuer sie gilt der Reiz-Mindestkatalog nach Wochenstunden. */
export function mitAusdauerkern(sport: Sport | string | null | undefined): boolean {
  return grundmodell(sport) === "kontinuierlich";
}
