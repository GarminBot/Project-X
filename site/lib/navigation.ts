/**
 * Die Seiten der Website an EINER Stelle: Kopfzeile, Fusszeile und Sitemap
 * lesen dieselbe Liste. Eine Seite, die hier fehlt, ist nicht erreichbar —
 * und eine, die hier steht, muss es geben (ein Test haelt das fest).
 *
 * Drei Gruppen: die Hauptseiten stehen in der Kopfzeile, die weiteren nur
 * in der Fusszeile, die Rechtstexte ebenfalls nur dort.
 */
export type Seite = { pfad: string; titel: string };

/** Hauptnavigation, in dieser Reihenfolge (AUFTRAG-MARKETING-SEITE.md, 3.1). */
export const HAUPT_SEITEN: Seite[] = [
  { pfad: "/funktionen", titel: "Funktionen" },
  { pfad: "/geraete", titel: "Geräte" },
  { pfad: "/wissenschaft", titel: "Wissenschaft" },
  { pfad: "/preise", titel: "Preise" },
  { pfad: "/faq", titel: "FAQ" },
];

/** Nur in der Fusszeile und in der Sitemap. */
export const WEITERE_SEITEN: Seite[] = [{ pfad: "/ueber", titel: "Über Sniixx" }];

export const RECHTS_SEITEN: Seite[] = [
  { pfad: "/datenschutz", titel: "Datenschutz" },
  { pfad: "/impressum", titel: "Impressum" },
  { pfad: "/agb", titel: "AGB" },
];

/** Alles, was in die Sitemap gehoert. */
export function alleSeiten(): Seite[] {
  return [{ pfad: "/", titel: "Start" }, ...HAUPT_SEITEN, ...WEITERE_SEITEN, ...RECHTS_SEITEN];
}
