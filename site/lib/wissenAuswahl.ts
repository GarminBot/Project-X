/**
 * Welche Wissensartikel wo stehen — die Reihenfolge und die Auswahl fuer die
 * Startseite („Aus dem Wissen“) und unter jedem Artikel („Weiterlesen“).
 *
 * Rein und ohne Import: lib/wissen.ts liest die Dateien und laedt unter
 * node --test nicht (Importe ohne Endung). Hier stehen die Regeln, damit
 * tests/wissenWege.test.mjs sie auch mit null, einem und fuenf Artikeln
 * pruefen kann — der Export kennt nur die Artikel, die gerade im Repo liegen.
 */
type Eintrag = { slug: string; datum: string; titel: string };

/** Neuste zuerst (Datum JJJJ-MM-TT), am selben Tag nach dem Titel. */
export function ordne<T extends Eintrag>(liste: T[]): T[] {
  return [...liste].sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, "de"));
}

/** Die ersten `anzahl` einer geordneten Liste — die neusten. */
export function neuste<T>(geordnet: T[], anzahl: number): T[] {
  return geordnet.slice(0, Math.max(0, anzahl));
}

/**
 * Die anderen Artikel unter einem Artikel: ohne ihn selbst, neuste zuerst,
 * hoechstens `anzahl`. Gibt es nur ihn, ist die Liste leer — und dann gibt
 * es keinen Abschnitt.
 */
export function weitere<T extends { slug: string }>(geordnet: T[], slug: string, anzahl: number): T[] {
  return neuste(
    geordnet.filter((a) => a.slug !== slug),
    anzahl,
  );
}
