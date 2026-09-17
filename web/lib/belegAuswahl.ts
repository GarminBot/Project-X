// Die Belegzeile des Dashboards ist eine RANGLISTE mit Budget, keine Liste,
// die alles nimmt, was da ist.
//
// WARUM: die Zeile wuchs mit jeder Runde (VO2max, Trainingsstatus, Schritte,
// Stress), und ab der neunten Zelle rutschte EINE davon allein in eine zweite
// Reihe — gemeldet am 17.09.2026 mit "Stress allein auf einer neuen Linie
// unten". Eine einsame Zelle unter acht sieht aus wie ein Fehler, nicht wie
// eine Zahl.
//
// ZWEI REGELN, beide aus dem gemeldeten Fall:
//
//  1. BUDGET. Ab lg bekommt das Grid genau so viele Spalten, wie es Zellen
//     gibt (components/dashboard/Bausteine.tsx) — eine Reihe, immer. Damit die
//     Zellen dabei nicht beliebig schmal werden, deckelt BELEG_BUDGET die
//     Zahl. Weicht etwas, dann das mit dem schlechtesten Rang.
//
//  2. WAS DAS GERAET NICHT MESSEN KANN, KOSTET KEINEN PLATZ. Eine alte Uhr
//     liefert nie HRV; die Zelle stand trotzdem dauerhaft mit der Pille "Dein
//     Geraet misst keine" da und verdraengte eine Zahl, die es gibt. Sobald
//     eine Uhr HRV liefert, ist sie wieder da — dieser Vorrang war die
//     ausdrueckliche Bedingung des Athleten.
//
// NICHT dasselbe ist ein Wert, der HEUTE fehlt, obwohl das Geraet ihn sonst
// liefert: das ist eine Stoerung und bleibt sichtbar. Die Unterscheidung
// trifft der Aufrufer (nur er kennt die Tage), nicht diese Funktion.
//
// RANG UND REIHENFOLGE SIND GETRENNT, und das ist Absicht: der Stress gehoert
// in der Anzeige neben die anderen Erholungssignale, weicht aber als erster —
// beides zugleich geht nur mit zwei Ordnungen.

/** So viele Zellen stehen hoechstens in der Zeile. */
export const BELEG_BUDGET = 8;

/** Nur das, was die Auswahl braucht — der Rest der Zelle interessiert hier nicht. */
export type BelegKandidat = {
  wert: string | null;
  /**
   * Kleiner = wichtiger. Ohne Angabe gilt die Position in der Liste, damit
   * eine Zeile ohne besondere Wuensche einfach von links nach rechts weicht.
   */
  rang?: number;
  /**
   * true = die Zelle darf wegfallen, wenn sie keinen Wert hat, weil das Geraet
   * dieses Feld gar nicht misst. Der Aufrufer setzt das NUR, wenn er es
   * belegen kann — im Zweifel bleibt die Zelle stehen und sagt, was fehlt.
   */
  entbehrlich?: boolean;
};

/**
 * Die Zellen einer Belegzeile auswaehlen.
 *
 * Eingabe in ANZEIGE-Reihenfolge, Ausgabe ebenso — gestrichen wird nach Rang.
 */
/**
 * Wie viele Spalten die Zeile zwischen lg und xl bekommt.
 *
 * Ab xl ist es die Zellenzahl selbst — eine Reihe. Darunter reicht die Breite
 * dafuer nicht (bei 1024px waeren acht Spalten 118px, und "Trainingsstatus"
 * lief dort nachweislich aus der Zelle), also zwei Reihen. Aufgerundet die
 * HAELFTE, damit beide gleich lang sind: eine volle Reihe und ein Rest von
 * einer Zelle waere genau der Anblick, der hier gemeldet wurde.
 */
export function lgSpalten(zellen: number): number {
  const n = Math.max(1, zellen);
  return n <= 4 ? n : Math.ceil(n / 2);
}

export function waehleBelege<T extends BelegKandidat>(kandidaten: T[], budget = BELEG_BUDGET): T[] {
  const moeglich = kandidaten.filter((z) => z.wert != null || !z.entbehrlich);
  const platz = Math.max(1, budget);
  if (moeglich.length <= platz) return moeglich;

  // Die besten nach Rang bestimmen (bei Gleichstand gewinnt die fruehere
  // Zelle), danach wieder in Anzeige-Reihenfolge ausgeben.
  const behalten = new Set(
    moeglich
      .map((z, i) => ({ i, rang: z.rang ?? i }))
      .sort((a, b) => a.rang - b.rang || a.i - b.i)
      .slice(0, platz)
      .map((e) => e.i),
  );
  return moeglich.filter((_, i) => behalten.has(i));
}
