"use client";

/**
 * Eine Uhrzeit, die weitergeht.
 *
 * Der Server rendert `initial` (die Zeit des Aufrufs); ab der Hydrierung
 * tickt sie in der Zeitzone des Athleten weiter. Rein Anzeige — die Rechnung
 * dahinter (Fenster, Stille, Urteil) bleibt serverseitig und wird ueber
 * LiveAktualisierung alle paar Minuten nachgezogen.
 */

import { minutenAlsUhr, useOrtszeitMinuten } from "./useOrtszeit";

export default function LiveUhr({
  initial,
  zeitzone,
  className,
}: {
  /** "HH:MM", wie der Server sie gerendert hat. */
  initial: string;
  zeitzone?: string | null;
  className?: string;
}) {
  const min = useOrtszeitMinuten(zeitzone);
  return (
    <time className={className} suppressHydrationWarning>
      {min == null ? initial : minutenAlsUhr(min)}
    </time>
  );
}
