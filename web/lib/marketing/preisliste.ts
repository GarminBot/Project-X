// Die Preisliste fuer Texte nach aussen — aus dem Code, nie getippt.
//
// Jede Zahl, die ein Angebot beschreibt (Preis, Probezeit, Empfehlungsbonus),
// kommt hier aus ihrer EINEN Quelle: lib/abo.ts, lib/probezeit.ts,
// lib/empfehlungen.ts. Die Textpruefung (lib/marketing/pruefung.ts, auch fuer
// video/) haelt jeden Text dagegen. Ein Rabatt, der hier nicht steht,
// existiert nicht — und kann deshalb in keiner Anzeige stehen.

import { PREISE } from "../abo";
import { PROBEZEIT_TAGE } from "../probezeit";
import { BONUS_TAGE } from "../empfehlungen";

export type Preisliste = {
  monatChf: number;
  jahrChf: number;
  probezeitTage: number;
  bonusTage: number;
};

export const PREISLISTE: Preisliste = {
  monatChf: PREISE.monat.chf,
  jahrChf: PREISE.jahr.chf,
  probezeitTage: PROBEZEIT_TAGE,
  bonusTage: BONUS_TAGE,
};

/** Die erlaubten Frankenbetraege in Texten — die Preise, sonst nichts. */
export function erlaubteBetraege(p: Preisliste = PREISLISTE): number[] {
  return [p.monatChf, p.jahrChf];
}

/**
 * Die erlaubten Tageszahlen fuer Probezeit und Bonus. Probezeit plus Bonus
 * (bis zum 28.11.2026 "mit Einladung 44", kurz "29") gibt es nicht mehr: seit
 * dem 28.11.2026 verlaengert eine Einladung die Probezeit nicht, ihre Tage
 * kommen beim Abschluss des Abos.
 */
export function erlaubteTage(p: Preisliste = PREISLISTE): number[] {
  return [p.probezeitTage, p.bonusTage];
}

/**
 * Die Tageszahlen, die eine Probezeit beschreiben ("14 Tage kostenlos") — ohne
 * den Bonus. Seit dem 04.11.2026 noetig: der Bonus blieb 30, die Probezeit
 * wurde 14, und "30 Tage kostenlos" haette als Bonuszahl die Pruefung
 * bestanden, obwohl es das alte Angebot ist. Seit dem 28.11.2026 ist der Bonus
 * 15 und keine Probezeit mehr — "15 Tage kostenlos" sperrt dieselbe Regel.
 */
export function erlaubteProbezeitTage(p: Preisliste = PREISLISTE): number[] {
  return [p.probezeitTage];
}
