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
// RAD UND MTB: das Delta nennt fuer sie "kontinuierlich als Standard, die Blockwoche als Option in
// spezifischer Vorbereitung bzw. vor dem Saisonhoehepunkt". Seit dem 17.11.2026 gibt es die
// Option (Entscheid in Fynns Auftrag: ja, Standard aus): der Coach schlaegt sie vor, sie gilt erst
// mit dem Ja des Athleten und steht dann als Wochenregel "block" mit Ende im Skelett, wie der
// VO2max-Entwicklungsblock. In einer Woche dieser Blockphase plant Rad/MTB im Blockmodell wie
// Hyrox: Blockwoche und Grundlagenwochen des 3:1, die Ausnahme beim Abstand harter Tage und fuer
// Masters die reduzierte Blockwoche. Ob eine Woche dazugehoert, sagt nur `blockmodellAm`; ob die
// Phase fuer den Athleten gilt, nur `wirksameBlockOption`. Ihr Zyklus zaehlt ab ihrem Beginn (die
// erste Woche ist die Blockwoche, lib/zyklus.ts blockZyklusWoche).
//
// Reine Rechnung.

import type { SkelettWochenregel } from "@/db/schema";
import type { Sport } from "./framework";
import { shiftIsoDate, wochenMontag } from "./time";
import { sportartenMit } from "./sportProfil";

export type Grundmodell = "kontinuierlich" | "eigen";

const KONTINUIERLICH: ReadonlySet<string> = sportartenMit("ausdauerkern");

export function grundmodell(sport: Sport | string | null | undefined): Grundmodell {
  return sport && KONTINUIERLICH.has(sport) ? "kontinuierlich" : "eigen";
}

/** Eine Sportart mit Ausdauerkern: fuer sie gilt der Reiz-Mindestkatalog nach Wochenstunden. */
export function mitAusdauerkern(sport: Sport | string | null | undefined): boolean {
  return grundmodell(sport) === "kontinuierlich";
}

// ── Die Blockphase als Option fuer Rad und MTB ────────────────────────────────

/** Die Sportarten, fuer die eine Blockphase vereinbart werden kann. */
export const BLOCK_OPTION_SPORTARTEN: ReadonlySet<string> = sportartenMit("blockphase");
/** Eine Blockphase dauert 4 bis 12 Wochen: ein bis drei Zyklen des 3:1 (kalibrierbar). */
export const BLOCKPHASE_MIN_TAGE = 28;
export const BLOCKPHASE_MAX_TAGE = 84;

export type BlockOption = { ab: string | null; bis: string; grund: string | null };

/** Die vereinbarte Blockphase (Wochenregel "block"), die heute oder spaeter noch gilt — die juengste. */
export function blockOptionAus(regeln: readonly SkelettWochenregel[] | null | undefined, heute: string): BlockOption | null {
  const r = [...(regeln ?? [])].reverse().find((x) => x.typ === "block" && typeof x.bis === "string" && x.bis >= heute);
  if (!r || !r.bis) return null;
  return { ab: r.ab ?? null, bis: r.bis, grund: r.grund?.trim() || null };
}

/**
 * Die vereinbarte Blockphase, wenn sie fuer diesen Athleten gilt — EINE Regel fuer Kontext,
 * Pruefung, Phase, Ausblick und Standardplan: nur mit Rad oder MTB als Hauptsportart und nie,
 * solange der Zyklus wie fuer Einsteiger zaehlt (Einsteiger, Fundamentphase: `level` ist dort das
 * Zyklus-Level). Eine gespeicherte Regel ohne diese Lage ruht.
 */
export function wirksameBlockOption(
  regeln: readonly SkelettWochenregel[] | null | undefined,
  heute: string,
  a: { sport: Sport | string | null | undefined; level: string },
): BlockOption | null {
  if (!a.sport || !BLOCK_OPTION_SPORTARTEN.has(a.sport) || a.level === "einsteiger") return null;
  return blockOptionAus(regeln, heute);
}

/**
 * Plant diese Sportart in der Kalenderwoche von `datum` im Blockmodell? Die eigenen Sportarten
 * immer; Rad und MTB nur in einer Woche, die die vereinbarte Blockphase beruehrt (eine Woche
 * zaehlt, sobald ein Tag von ihr im Zeitraum liegt — wie jede Wochenregel).
 */
export function blockmodellAm(sport: Sport | string | null | undefined, datum: string, option: BlockOption | null | undefined): boolean {
  if (grundmodell(sport) === "eigen") return true;
  if (!option || !sport || !BLOCK_OPTION_SPORTARTEN.has(sport)) return false;
  const montag = wochenMontag(datum);
  return montag <= option.bis && (option.ab == null || shiftIsoDate(montag, 6) >= option.ab);
}

/** Gilt in der Woche von `datum` der Reiz-Mindestkatalog (Ausdauerkern ohne Blockphase)? */
export function katalogAm(sport: Sport | string | null | undefined, datum: string, option: BlockOption | null | undefined): boolean {
  return mitAusdauerkern(sport) && !blockmodellAm(sport, datum, option);
}
