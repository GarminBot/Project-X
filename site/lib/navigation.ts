/**
 * Die Seiten der Website an EINER Stelle: Kopfzeile, Fusszeile und Sitemap
 * lesen dieselbe Liste. Eine Seite, die hier fehlt, ist nicht erreichbar —
 * und eine, die hier steht, muss es geben (ein Test haelt das fest).
 *
 * Drei Gruppen: die Hauptseiten stehen in der Kopfzeile, die weiteren nur
 * in der Fusszeile, die Rechtstexte ebenfalls nur dort. /wissen kommt in
 * Kopf- und Fusszeile dazu, sobald es Artikel gibt (`menue`).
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

/** Die Uebersicht der Wissensartikel — im Menue nur, solange es Artikel gibt. */
export const WISSEN_SEITE: Seite = { pfad: "/wissen", titel: "Wissen" };

/**
 * Das Menue der Kopfzeile (und der erste Block der Fusszeile): die
 * Hauptseiten, dazu /wissen, sobald es mindestens einen Artikel gibt — eine
 * leere Rubrik im Menue waere Fuellung. Ob es Artikel gibt, entscheidet
 * `menueSeiten()` in lib/wissen.ts; hier steht nur die Zusammensetzung, damit
 * sie ohne Dateizugriff pruefbar ist. Bis zum 13.10.2026 stand /wissen nur in
 * der Fusszeile, und die Artikel fand niemand.
 */
export function menue(gibtArtikel: boolean): Seite[] {
  return gibtArtikel ? [...HAUPT_SEITEN, WISSEN_SEITE] : HAUPT_SEITEN;
}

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
