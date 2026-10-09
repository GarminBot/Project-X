/**
 * Die Wissensartikel unter /wissen — eine Markdown-Datei je Artikel in
 * content/wissen/, geschrieben vom SEO-Experten der Marketing-Zentrale
 * (web/lib/marketing/plattformen/github.ts) oder von Hand.
 *
 * Kopf: titel, beschreibung, suchbegriff, regeln (R-Nummern aus dem
 * Referenzdokument, mit Komma getrennt), datum (JJJJ-MM-TT). Ohne titel oder
 * datum wird eine Datei nicht veroeffentlicht — lieber kein Artikel als einer,
 * dessen Kopf ein Tippfehler zerlegt hat.
 *
 * Gibt es keinen Artikel, gibt es auch keine Seite /wissen in Fusszeile und
 * Sitemap: eine leere Rubrik waere Fuellung.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { trenneKopf } from "./kopf";

export const WISSEN_ORDNER = path.join(process.cwd(), "content", "wissen");

export type Artikel = {
  slug: string;
  titel: string;
  beschreibung: string;
  suchbegriff: string;
  regeln: string[];
  datum: string;
  text: string;
};

export function alleArtikel(): Artikel[] {
  if (!existsSync(WISSEN_ORDNER)) return [];
  const raus: Artikel[] = [];
  for (const datei of readdirSync(WISSEN_ORDNER)) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/.exec(datei);
    if (!m) continue;
    const { kopf, text } = trenneKopf(readFileSync(path.join(WISSEN_ORDNER, datei), "utf8"));
    if (!kopf.titel || !/^\d{4}-\d{2}-\d{2}$/.test(kopf.datum ?? "") || !text) continue;
    raus.push({
      slug: m[1],
      titel: kopf.titel,
      beschreibung: kopf.beschreibung ?? "",
      suchbegriff: kopf.suchbegriff ?? "",
      regeln: (kopf.regeln ?? "")
        .split(",")
        .map((r) => r.trim())
        .filter((r) => /^R-\d{1,3}$/.test(r)),
      datum: kopf.datum,
      text,
    });
  }
  return raus.sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, "de"));
}

export function artikel(slug: string): Artikel | null {
  return alleArtikel().find((a) => a.slug === slug) ?? null;
}

/** „9. Oktober 2026“ */
export function datumText(iso: string): string {
  const [j, m, t] = iso.split("-").map(Number);
  const monate = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  return `${t}. ${monate[m - 1]} ${j}`;
}
