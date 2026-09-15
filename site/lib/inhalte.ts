/**
 * Alle Texte der Website kommen aus Markdown-Dateien — so kann der Betreiber
 * sie direkt auf GitHub aendern, wie heute bei web/content/landing.md.
 *
 * Zwei Orte:
 * - site/content/…      die Texte der Website (Hero, Abschnitte, FAQ, Preise)
 * - ../web/content/…    die drei Rechtstexte der App (Datenschutz, Impressum,
 *                       AGB). Sie werden GELESEN, nicht kopiert: Website und
 *                       App zeigen dieselbe Datei. Eine Kopie waere die naechste
 *                       Stelle, an der zwei Fassungen auseinanderlaufen.
 *
 * Gelesen wird beim Bauen (statischer Export); zur Laufzeit gibt es keinen
 * Dateizugriff mehr. Fehlt eine Datei, bricht der Build LAUT ab — eine leere
 * Seite ist schlimmer als ein sichtbarer Fehler, weil niemand sie bemerkt.
 *
 * Auf Vercel braucht der Blick nach ../web die Projekt-Einstellung "Include
 * source files outside of the Root Directory" (siehe README).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { trenneKopf, type Kopf } from "./kopf";

export type Inhalt = { kopf: Kopf; text: string };

export const SITE_CONTENT = path.join(process.cwd(), "content");
export const WEB_CONTENT = path.join(process.cwd(), "..", "web", "content");

/** Die drei Rechtstexte — als Liste, nie aus einer Adresse abgeleitet. */
const RECHTSTEXTE = {
  datenschutz: "datenschutz.md",
  impressum: "impressum.md",
  agb: "agb.md",
} as const;
export type Rechtstext = keyof typeof RECHTSTEXTE;
export const RECHTSTEXT_NAMEN = Object.keys(RECHTSTEXTE) as Rechtstext[];

export function rechtstext(name: Rechtstext): Inhalt {
  return trenneKopf(readFileSync(path.join(WEB_CONTENT, RECHTSTEXTE[name]), "utf8"));
}

/**
 * Eine Textdatei der Website, relativ zu site/content, z.B. "start/hero.md".
 * Der Pfad kommt aus dem Code der Seiten, nie aus einer Anfrage — die
 * Pruefung unten ist trotzdem da, damit ein Tippfehler nicht irgendwo
 * anders im Dateisystem landet.
 */
export function inhalt(relativ: string): Inhalt {
  if (!/^[a-z0-9][a-z0-9/_-]*\.md$/i.test(relativ) || relativ.includes("..")) {
    throw new Error(`Unerlaubter Inhaltspfad: ${relativ}`);
  }
  return trenneKopf(readFileSync(path.join(SITE_CONTENT, relativ), "utf8"));
}
