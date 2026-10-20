/**
 * Die Instagram-Beitraege im Bewertungs-Abschnitt (seit dem 20.10.2026).
 *
 * Wer Sniixx auf Instagram markiert, kommt einmal als Nachricht in den
 * Marketing-Bot des Inhabers. Erst sein „Zeigen“ — das heisst: die Person ist
 * einverstanden — bringt den Beitrag hierher, als Zeile in
 * content/instagram.json und mit zwei Bildern unter public/instagram/,
 * geschrieben von der App in EINEM Commit (web/lib/instagramWebsite.ts). Die
 * Form der Datei kommt aus web/lib/instagram.ts (websiteStand);
 * tests/instagram.test.mjs haelt beide gleich.
 *
 * Die Bilder liegen hier, nicht bei Instagram: eine Einbettung luede
 * Instagrams Skripte und Cookies, und die Website verspricht, keine zu setzen.
 *
 * Fehlt die Datei, gibt es keine Reihe. Ist sie kaputt oder fehlt ein Bild,
 * bricht der Bau — lieber laut als ein leeres Bild auf der Startseite. Rein bis
 * auf das Lesen der Dateien, ohne Importe ohne Endung (der Test laedt dieses
 * Modul direkt).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Unter so vielen Beitraegen keine Reihe — dieselbe Zahl wie web/lib/instagram.ts INSTAGRAM_MINDESTENS. */
export const INSTAGRAM_MINDESTENS = 3;
/** So viele zeigt die Startseite, die neusten zuerst; /bewertungen zeigt alle. */
export const START_HOECHSTENS = 4;
/** Die Breiten jedes Bildes, quadratisch — dieselben wie web/lib/instagram.ts BILD_BREITEN. */
export const BILD_BREITEN = [400, 800] as const;

export type Art = "bild" | "video" | "album";
export type Beitrag = { id: string; nutzer: string; link: string; monat: string; art: Art; breite: number; hoehe: number };
export type Instagram = { konto: string | null; beitraege: Beitrag[] };

const NUTZER = /^[A-Za-z0-9._]{1,30}$/;
const LINK = /^https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[A-Za-z0-9_-]{5,64}\/$/;
const KENNUNG = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ARTEN: readonly string[] = ["bild", "video", "album"];

/** Wo ein Bild auf der Website liegt. */
export function bildPfad(id: string, breite: number): string {
  return `/instagram/${id}-${breite}.webp`;
}

/**
 * Prueft die Datei und gibt sie typisiert zurueck — oder wirft mit dem Grund.
 * `bildDa` sagt, ob ein Bild unter public/ liegt; ohne Pruefer wird das nicht
 * nachgesehen (der Test der App-Seite braucht keine Dateien).
 */
export function pruefeInstagram(roh: unknown, bildDa?: (pfad: string) => boolean): Instagram {
  const f = (grund: string) => new Error(`content/instagram.json: ${grund}`);
  if (!roh || typeof roh !== "object") throw f("kein Objekt");
  const s = roh as Record<string, unknown>;
  if (s.konto !== null && !(typeof s.konto === "string" && NUTZER.test(s.konto))) throw f("konto ist kein Instagram-Name");
  if (!Array.isArray(s.beitraege)) throw f("beitraege fehlt");
  const ids = new Set<string>();
  for (const [i, b] of (s.beitraege as Record<string, unknown>[]).entries()) {
    const wo = `beitraege[${i}]`;
    if (typeof b?.id !== "string" || !KENNUNG.test(b.id)) throw f(`${wo}.id`);
    if (ids.has(b.id)) throw f(`${wo}.id steht doppelt`);
    ids.add(b.id);
    if (typeof b.nutzer !== "string" || !NUTZER.test(b.nutzer)) throw f(`${wo}.nutzer ist kein Instagram-Name`);
    if (typeof b.link !== "string" || !LINK.test(b.link)) throw f(`${wo}.link ist kein Beitrag auf instagram.com`);
    if (typeof b.monat !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.monat)) throw f(`${wo}.monat`);
    if (typeof b.art !== "string" || !ARTEN.includes(b.art)) throw f(`${wo}.art`);
    for (const m of ["breite", "hoehe"] as const) {
      const n = b[m];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 100 || n > 4000) throw f(`${wo}.${m}`);
    }
    if (bildDa) {
      for (const w of BILD_BREITEN) if (!bildDa(bildPfad(b.id, w))) throw f(`${wo}: das Bild ${bildPfad(b.id, w)} fehlt unter public/`);
    }
  }
  return s as unknown as Instagram;
}

/** Zeigt die Seite die Reihe? */
export function zeigeInstagram(s: Instagram | null): s is Instagram {
  return s != null && s.beitraege.length >= INSTAGRAM_MINDESTENS;
}

/** „2026-10“ → „Oktober 2026“. */
export function monatText(monat: string): string {
  const d = new Date(`${monat}-15T12:00:00Z`);
  return new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

/** Die Datei aus dem Repo, die Bilder geprueft — null, wenn es (noch) keine gibt. */
export function leseInstagram(verzeichnis = path.join(process.cwd(), "content"), oeffentlich = path.join(process.cwd(), "public")): Instagram | null {
  const datei = path.join(verzeichnis, "instagram.json");
  if (!existsSync(datei)) return null;
  return pruefeInstagram(JSON.parse(readFileSync(datei, "utf8")), (p) => existsSync(path.join(oeffentlich, ...p.split("/").filter(Boolean))));
}
