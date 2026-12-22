/**
 * Die Wissensartikel unter /wissen — eine Markdown-Datei je Artikel in
 * content/wissen/, geschrieben vom SEO-Experten der Marketing-Zentrale
 * (web/lib/marketing/plattformen/github.ts) oder von Hand.
 *
 * Kopf: titel, beschreibung, suchbegriff, datum (JJJJ-MM-TT), freiwillig
 * geaendert (JJJJ-MM-TT, fuer dateModified der strukturierten Daten), bild (ein Foto
 * aus public/fotos) und freiwillig appBild (eine App-Ansicht aus
 * public/bilder). Das Bild waehlt lib/wissenBild.ts — fehlt es, nach dem
 * Thema; einen Artikel ohne Foto gibt es nicht. Ohne titel oder
 * datum wird eine Datei nicht veroeffentlicht — lieber kein Artikel als einer,
 * dessen Kopf ein Tippfehler zerlegt hat.
 *
 * Gibt es keinen Artikel, steht /wissen weder im Menue noch in der
 * Fusszeile, und Startseite, Artikelseite und /wissenschaft zeigen keinen
 * Abschnitt dazu: eine leere Rubrik waere Fuellung. Fuer Menue und Fusszeile
 * steht die Bedingung EINMAL, in `menueSeiten()`. Die Seite /wissen selbst
 * gibt es immer (mit einem ehrlichen Satz), deshalb steht sie in der Sitemap.
 *
 * Bis zum 13.10.2026 trug der Kopf auch die Regelnummern, auf denen ein
 * Artikel stand, und die Seite nannte sie. Die Trainingsgrundlagen sind seither
 * intern (web/lib/internesWissen.ts): ein Artikel nennt weder sie noch ihre
 * Nummern, und ein altes Feld "regeln" wird nicht mehr gelesen.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { extraPlatzhalter } from "./inhalte";
import { datumFeld, trenneKopf } from "./kopf";
import { menue, type Seite } from "./navigation";
import { neuste, ordne, weitere } from "./wissenAuswahl";
import { artikelAppBild, artikelFoto, type ArtikelAppBild, type ArtikelFoto } from "./wissenBild";
import { fuelle } from "./zahlen";

export const WISSEN_ORDNER = path.join(process.cwd(), "content", "wissen");

export type Artikel = {
  slug: string;
  titel: string;
  beschreibung: string;
  suchbegriff: string;
  datum: string;
  /** Wann der Artikel zuletzt inhaltlich geaendert wurde (Kopffeld `geaendert`, JJJJ-MM-TT, freiwillig) — sonst null. */
  geaendert: string | null;
  /** Immer gesetzt: das genannte Foto oder das nach dem Thema (lib/wissenBild.ts). */
  foto: ArtikelFoto;
  /** Die App-Ansicht nach dem ersten Absatz, falls der Kopf eine nennt. */
  appBild: { name: ArtikelAppBild; alt: string } | null;
  text: string;
};

export function alleArtikel(): Artikel[] {
  if (!existsSync(WISSEN_ORDNER)) return [];
  const raus: Artikel[] = [];
  // Wie jeder Text der Website: Probezeit und Preise stehen als Platzhalter
  // ({{probezeit_tage}}) und kommen aus dem Code der App (lib/zahlen.ts).
  const extra = extraPlatzhalter();
  for (const datei of readdirSync(WISSEN_ORDNER)) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/.exec(datei);
    if (!m) continue;
    const { kopf, text } = trenneKopf(readFileSync(path.join(WISSEN_ORDNER, datei), "utf8"));
    const datum = datumFeld(kopf.datum);
    if (!kopf.titel || !datum || !text) continue;
    raus.push({
      slug: m[1],
      titel: fuelle(kopf.titel, extra),
      beschreibung: fuelle(kopf.beschreibung ?? "", extra),
      suchbegriff: kopf.suchbegriff ?? "",
      datum,
      geaendert: datumFeld(kopf.geaendert),
      foto: artikelFoto({ bild: kopf.bild, suchbegriff: kopf.suchbegriff, titel: kopf.titel, slug: m[1] }),
      // trenneKopf schreibt Feldnamen klein: appBild heisst hier appbild.
      appBild: artikelAppBild(kopf.appbild),
      text: fuelle(text, extra),
    });
  }
  return ordne(raus);
}

export function artikel(slug: string): Artikel | null {
  return alleArtikel().find((a) => a.slug === slug) ?? null;
}

/**
 * Das Menue der Kopf- und Fusszeile: die Hauptseiten, dazu /wissen, sobald es
 * mindestens einen Artikel gibt. Die EINE Stelle fuer diese Bedingung — Kopf
 * und Fuss fragen hier, nicht selbst.
 */
export function menueSeiten(): Seite[] {
  return menue(alleArtikel().length > 0);
}

/**
 * „Aus dem Wissen“ auf der Startseite: vorne der Artikel aus `zuerst`
 * (content/start/wissen.md), dahinter die neusten. Sonst stand dort zuoberst,
 * was gerade erschienen war, im Dezember 2026 ein Artikel zur Radleistung.
 * Eine Adresse, die es nicht gibt, bricht den Bau.
 */
export function startArtikel(zuerst: string, anzahl = 3): Artikel[] {
  const liste = alleArtikel();
  if (liste.length === 0) return [];
  const vorne = liste.find((a) => a.slug === zuerst);
  if (!vorne) throw new Error(`content/start/wissen.md: den Artikel „${zuerst}“ gibt es nicht.`);
  return [vorne, ...weitere(liste, zuerst, anzahl - 1)];
}

/** Die neusten Artikel, neuste zuerst — fuer /wissenschaft. */
export function neusteArtikel(anzahl = 3): Artikel[] {
  return neuste(alleArtikel(), anzahl);
}

/** Die anderen Artikel unter einem Artikel („Weiterlesen“): ohne ihn selbst, neuste zuerst (lib/wissenAuswahl.ts). */
export function weitereArtikel(slug: string, anzahl = 3): Artikel[] {
  return weitere(alleArtikel(), slug, anzahl);
}

/** „9. Oktober 2026“ */
export function datumText(iso: string): string {
  const [j, m, t] = iso.split("-").map(Number);
  const monate = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  return `${t}. ${monate[m - 1]} ${j}`;
}
