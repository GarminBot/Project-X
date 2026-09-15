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
 * Zahlen stehen in den Texten der Website als Platzhalter ({{preis_monat}},
 * {{probezeit_tage}}, …) und werden beim Lesen aus lib/zahlen.ts gefuellt —
 * aus dem Code der App, nicht getippt. Die Rechtstexte der App bleiben
 * unangetastet: dort steht, was der Athlet unterschrieben hat.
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
import { appUrl } from "./app";
import { trenneKopf, type Kopf } from "./kopf";
import { fuelle } from "./zahlen";

/** Platzhalter, die nicht aus dem Code der App kommen: die App-Adresse. */
export function extraPlatzhalter(): Record<string, string> {
  return { app_url: appUrl() };
}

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
  const { kopf, text } = trenneKopf(readFileSync(path.join(SITE_CONTENT, relativ), "utf8"));
  const extra = extraPlatzhalter();
  const gefuellt: Kopf = {};
  for (const [k, v] of Object.entries(kopf)) gefuellt[k] = fuelle(v, extra);
  return { kopf: gefuellt, text: fuelle(text, extra) };
}
