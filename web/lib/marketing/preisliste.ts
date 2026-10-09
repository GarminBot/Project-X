// Die Preisliste der Marketing-Zentrale — aus dem Code, nie getippt.
//
// Jede Zahl, die ein Angebot beschreibt (Preis, Probezeit, Empfehlungsbonus),
// kommt hier aus ihrer EINEN Quelle: lib/abo.ts, lib/probezeit.ts,
// lib/empfehlungen.ts. Die Rollen lesen sie im Prompt, Marke & Recht prueft
// jeden Text dagegen (lib/marketing/pruefung.ts). Ein Rabatt, der hier nicht
// steht, existiert nicht — und kann deshalb in keiner Anzeige stehen.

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

/** Die erlaubten Tageszahlen fuer Probezeit und Bonus. */
export function erlaubteTage(p: Preisliste = PREISLISTE): number[] {
  return [p.probezeitTage, p.bonusTage, p.probezeitTage + p.bonusTage];
}

export function preislisteText(p: Preisliste = PREISLISTE): string {
  return [
    "## Preisliste (aus dem Code — die einzigen Zahlen für Angebote)",
    `- Abo: ${p.monatChf} CHF pro Monat oder ${p.jahrChf} CHF pro Jahr. Zahlung per Karte, jederzeit kündbar zum Periodenende. TWINT nicht erwähnen — es ist an der Kasse noch nicht eingeschaltet (CLAUDE.md, Betreiber-Schritte).`,
    `- Probezeit: ${p.probezeitTage} Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung.`,
    `- Empfehlung: Wer mit dem Code eines zahlenden Athleten kommt, bekommt ${p.bonusTage} Probetage zusätzlich. Wer wirbt, bekommt einen Monat gutgeschrieben, sobald der Geworbene zum ersten Mal bezahlt hat (nach einer Haltefrist, begrenzte Anzahl pro Jahr).`,
    "- Es gibt keine Rabatte, Gutscheine, Aktionen oder Gratis-Monate ausser diesen. Erfinde keine.",
  ].join("\n");
}
