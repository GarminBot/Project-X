/**
 * Die Seiten der Website an EINER Stelle: Kopfzeile, Fusszeile und Sitemap
 * lesen dieselbe Liste. Eine Seite, die hier fehlt, ist nicht erreichbar —
 * und eine, die hier steht, muss es geben (ein Test haelt das fest).
 *
 * Die Hauptseiten und „Über uns“ stehen in der Kopfzeile, die Rechtstexte
 * nur in der Fusszeile. /wissen kommt in Kopf- und Fusszeile dazu, sobald es
 * Artikel gibt (`menue`).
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
 * „Über uns“ — seit dem 18.10.2026 in der Kopfzeile, als letzter Punkt
 * (Entscheid Fynn: „Ja, in die Kopfzeile“). Bis dahin stand die Seite als
 * „Über Sniixx“ nur in der Fusszeile. Bewusst nicht in HAUPT_SEITEN: die
 * sind die fuenf des Auftrags (tests/links.test.mjs).
 */
export const UEBER_SEITE: Seite = { pfad: "/ueber", titel: "Über uns" };

/**
 * Das Menue der Kopfzeile (und der erste Block der Fusszeile): die
 * Hauptseiten, dazu /wissen, sobald es mindestens einen Artikel gibt — eine
 * leere Rubrik im Menue waere Fuellung —, und zuletzt „Über uns“. Ob es Artikel gibt, entscheidet
 * `menueSeiten()` in lib/wissen.ts; hier steht nur die Zusammensetzung, damit
 * sie ohne Dateizugriff pruefbar ist. Bis zum 13.10.2026 stand /wissen nur in
 * der Fusszeile, und die Artikel fand niemand.
 */
export function menue(gibtArtikel: boolean): Seite[] {
  return [...HAUPT_SEITEN, ...(gibtArtikel ? [WISSEN_SEITE] : []), UEBER_SEITE];
}

/**
 * Alle Bewertungen mit Text (seit dem 19.10.2026) — erreichbar ueber das
 * Siegel unten rechts auf der Startseite und den Link im Abschnitt dort.
 * Nicht im Menue: die Kopfzeile traegt die fuenf des Auftrags, Wissen und
 * Ueber uns. In der Sitemap schon, wie jede Seite mit eigener Adresse.
 */
export const BEWERTUNGEN_SEITE: Seite = { pfad: "/bewertungen", titel: "Bewertungen" };

/**
 * Die Uebersicht der Sportarten (seit dem 12.11.2026) — darunter je Sportart
 * eine Seite, /trainingsplan/<adresse> (lib/sportarten.ts). Erreichbar ueber
 * die Kacheln der Startseite und die Fusszeile. Nicht im Menue der Kopfzeile:
 * dort passt kein weiterer Punkt ohne neue Messung (components/Kopf.tsx).
 * In der Sitemap schon; die Seiten je Sportart haengt app/sitemap.ts an, wie
 * die Wissensartikel.
 */
export const SPORT_SEITE: Seite = { pfad: "/trainingsplan", titel: "Sportarten" };

/**
 * Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP, seit dem 16.11.2026) —
 * ein eigenes, kleineres Abo. Auf diese Adresse zeigen der MCP-Server selbst
 * (websiteUrl, resource_documentation in web/lib/mcp/) und das Verzeichnis
 * von Claude. Nicht im Menue der Kopfzeile (dort passt nichts mehr), aber in
 * der Fusszeile und der Sitemap.
 */
export const MCP_SEITE: Seite = { pfad: "/mcp", titel: "Claude und ChatGPT" };

export const RECHTS_SEITEN: Seite[] = [
  { pfad: "/datenschutz", titel: "Datenschutz" },
  { pfad: "/impressum", titel: "Impressum" },
  { pfad: "/agb", titel: "AGB" },
];

/** Alles, was in die Sitemap gehoert. */
export function alleSeiten(): Seite[] {
  return [{ pfad: "/", titel: "Start" }, ...HAUPT_SEITEN, SPORT_SEITE, MCP_SEITE, UEBER_SEITE, BEWERTUNGEN_SEITE, ...RECHTS_SEITEN];
}
