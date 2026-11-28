// Die Preisliste der Marketing-Zentrale — aus dem Code, nie getippt.
//
// Jede Zahl, die ein Angebot beschreibt (Preis, Probezeit, Empfehlungsbonus),
// kommt hier aus ihrer EINEN Quelle: lib/abo.ts, lib/probezeit.ts,
// lib/empfehlungen.ts. Die Rollen lesen sie im Prompt, Marke & Recht prueft
// jeden Text dagegen (lib/marketing/pruefung.ts). Ein Rabatt, der hier nicht
// steht, existiert nicht — und kann deshalb in keiner Anzeige stehen.

import { PREISE } from "../abo";
import { PROBEZEIT_TAGE } from "../probezeit";
import { BONUS_TAGE, WERBER_TAGE } from "../empfehlungen";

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

/** Die erlaubten Tageszahlen fuer Probezeit und Bonus. */
export function erlaubteTage(p: Preisliste = PREISLISTE): number[] {
  return [p.probezeitTage, p.bonusTage, p.probezeitTage + p.bonusTage];
}

/**
 * Die Tageszahlen, die eine Probezeit beschreiben ("14 Tage kostenlos", mit
 * Einladung 29) — ohne den Bonus allein. Seit dem 04.11.2026 noetig: der Bonus
 * blieb 30, die Probezeit wurde 14, und "30 Tage kostenlos" haette als
 * Bonuszahl die Pruefung bestanden, obwohl es das alte Angebot ist. Seit dem
 * 28.11.2026 ist der Bonus 15 — "15 Tage kostenlos" sperrt dieselbe Regel.
 */
export function erlaubteProbezeitTage(p: Preisliste = PREISLISTE): number[] {
  return [p.probezeitTage, p.probezeitTage + p.bonusTage];
}

export function preislisteText(p: Preisliste = PREISLISTE): string {
  return [
    "## Preisliste (aus dem Code — die einzigen Zahlen für Angebote)",
    `- Abo: ${p.monatChf} CHF pro Monat oder ${p.jahrChf} CHF pro Jahr. Zahlung mit TWINT oder Karte (TWINT ist seit Oktober 2026 an der Kasse eingeschaltet), jederzeit kündbar zum Periodenende.`,
    `- Probezeit: ${p.probezeitTage} Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung.`,
    `- Empfehlung: Wer mit dem Code eines zahlenden Athleten kommt, bekommt ${p.bonusTage} Probetage zusätzlich. Wer wirbt, bekommt ${WERBER_TAGE} Tage gutgeschrieben (ein halber Monatspreis), sobald der Geworbene zum ersten Mal bezahlt hat (nach einer Haltefrist, begrenzte Anzahl pro Jahr).`,
    "- Es gibt keine Rabatte, Gutscheine, Aktionen oder Gratis-Monate ausser diesen. Erfinde keine.",
  ].join("\n");
}
