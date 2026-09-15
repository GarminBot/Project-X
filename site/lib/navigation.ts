/**
 * Die Seiten der Website an EINER Stelle: Kopfzeile, Fusszeile und Sitemap
 * lesen dieselbe Liste. Eine Seite, die hier fehlt, ist nicht erreichbar —
 * und eine, die hier steht, muss es geben (ein Test haelt das fest).
 *
 * Die Rechtstexte stehen nur in der Fusszeile.
 */
export type Seite = { pfad: string; titel: string };

/** Hauptnavigation, in dieser Reihenfolge. Wird in Phase 1 gefuellt. */
export const HAUPT_SEITEN: Seite[] = [];

export const RECHTS_SEITEN: Seite[] = [
  { pfad: "/datenschutz", titel: "Datenschutz" },
  { pfad: "/impressum", titel: "Impressum" },
  { pfad: "/agb", titel: "AGB" },
];

/** Alles, was in die Sitemap gehoert. */
export function alleSeiten(): Seite[] {
  return [{ pfad: "/", titel: "Start" }, ...HAUPT_SEITEN, ...RECHTS_SEITEN];
}
