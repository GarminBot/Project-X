// Instagram-Beitraege auf sniixx.com — die Regeln (20.10.2026).
//
// ── WAS GEBAUT IST ─────────────────────────────────────────────────────────
// Wer Sniixx auf Instagram in einem Beitrag markiert („Personen markieren“,
// der Reiter „Markiert“ auf dem Profil), erscheint stuendlich in der Suche
// der App (GET /<ig>/tags, lib/marketing/plattformen/meta.ts). Jeder Beitrag
// kommt GENAU EINMAL als Nachricht in den Marketing-Bot, mit Bild und zwei
// Knoepfen. Erst „Zeigen“ bringt ihn auf die Website — als Reihe im
// Bewertungs-Abschnitt der Startseite (die neusten vier) und auf /bewertungen
// (alle), ab drei Beitraegen.
//
// ── ENTSCHIEDEN (Fynn, 20.10.2026) ─────────────────────────────────────────
// - EIN Knopf: „Zeigen“ heisst, die Person ist einverstanden. Markieren allein
//   ist keine Erlaubnis — das Foto gehoert der Person, die es gemacht hat, und
//   wer darauf zu sehen ist, hat ein Recht am eigenen Bild. Die Nachricht
//   sagt das und gibt den Satz fuer die Direktnachricht mit; Instagram laesst
//   unter markierten Fotos keinen Kommentar per Schnittstelle zu.
// - Platz B: im Bewertungs-Abschnitt (aus drei gerenderten Entwuerfen).
// - Nur Markierungen im Bild, keine @-Erwaehnungen im Text (die braeuchten
//   einen Webhook bei Meta). Stories gehen ueber die Schnittstelle gar nicht.
// - Sichtbar ab drei Beitraegen, wie die Bewertungen.
//
// ── WARUM DIE BILDER BEI UNS LIEGEN ────────────────────────────────────────
// Eine Einbettung von Instagram laedt Instagrams Skripte und Cookies — und
// die Website verspricht, dass sie kein Cookie setzt (Hinweis beim ersten
// Besuch, CLAUDE.md). Deshalb holt die App das Bild einmal, verkleinert es
// ohne Metadaten und legt es mit dem Rest der Website ins Repo
// (lib/instagramWebsite.ts). Auf Instagram fuehrt erst ein Klick.
//
// Importfrei: die Website prueft mit DIESEM Code, was die App schreibt
// (site/tests/instagram.test.mjs).

/** Unter so vielen Beitraegen keine Reihe — dieselbe Zahl wie site/lib/instagram.ts. */
export const INSTAGRAM_MINDESTENS = 3;
/** Hoechstens so viele stehen in der Datei der Website (die Startseite zeigt davon vier). */
export const WEBSITE_HOECHSTENS = 24;
/**
 * Die Breiten, in denen jedes Bild auf der Website liegt: WebP, QUADRATISCH
 * aus der Mitte geschnitten (die Reihe zeigt Quadrate — mehr zu speichern
 * waere Gewicht, das niemand sieht), nie vergroessert. 800 reicht fuer eine
 * Kachel von rund 300 px auf einem Bildschirm mit doppelter Dichte; in der
 * Sichtpruefung vom 20.10.2026 wog ein Foto mit viel Laub in 960 × 1200
 * schon 320 KB.
 */
export const BILD_BREITEN = [400, 800] as const;
/** So viele neue Beitraege meldet ein Takt — der Rest kommt in den naechsten Stunden. */
export const MELDUNGEN_JE_TAKT = 3;
/**
 * Fehlt ein Beitrag in einer vollstaendigen Suche, ist er erst „vermisst“.
 * Weg ist er, wenn ihn auch eine zweite Suche mindestens so viel spaeter nicht
 * findet — eine einzelne leere Antwort von Meta nimmt nichts von der Website.
 */
export const VERMISST_MINDESTENS_MS = 50 * 60_000;
/** Die Beschreibung des Beitrags in der Nachricht an den Inhaber: nur der Anfang. */
export const BESCHRIFTUNG_MAX = 300;
/** Telegram nimmt unter einem Bild hoechstens 1024 Zeichen. */
export const TELEGRAM_BILDTEXT_MAX = 1024;

export type Art = "bild" | "video" | "album";
export type Status = "neu" | "gemeldet" | "frei" | "nicht" | "entfernt";

/** IMAGE | VIDEO | CAROUSEL_ALBUM (Meta) → unsere Art; alles andere ist kein Beitrag fuer die Website. */
export function artAus(mediaType: string | null | undefined): Art | null {
  if (mediaType === "IMAGE") return "bild";
  if (mediaType === "VIDEO") return "video";
  if (mediaType === "CAROUSEL_ALBUM") return "album";
  return null;
}

/** Ein Instagram-Name: Buchstaben, Ziffern, Punkt, Unterstrich, hoechstens 30 Zeichen. */
export function istNutzername(s: unknown): s is string {
  return typeof s === "string" && /^[A-Za-z0-9._]{1,30}$/.test(s);
}

/**
 * Der Link eines Beitrags in der einen Form, die die Website annimmt:
 * https://www.instagram.com/<p|reel|tv>/<kennung>/ — ohne Abfrage, ohne Anker.
 * Alles andere (ein Profil, eine fremde Seite) → null.
 */
export function normalisiereLink(roh: unknown): string | null {
  if (typeof roh !== "string") return null;
  let u: URL;
  try {
    u = new URL(roh);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !/^(www\.)?instagram\.com$/.test(u.hostname)) return null;
  const m = /^\/(p|reel|tv)\/([A-Za-z0-9_-]{5,64})\/?$/.exec(u.pathname);
  if (!m) return null;
  return `https://www.instagram.com/${m[1]}/${m[2]}/`;
}

/** Derselbe Ausdruck, mit dem die Website jeden Link prueft (site/lib/instagram.ts). */
export const LINK_MUSTER = /^https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[A-Za-z0-9_-]{5,64}\/$/;

/** Der Dateiname eines Bildes im Repo der Website (site/public/instagram/). Aus unserer Kennung, nicht aus der von Instagram. */
export function bildName(id: string, breite: number): string {
  return `${id}-${breite}.webp`;
}

const MONAT = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Europe/Zurich" });
const TAG = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });

/** "2026-10" — der Monat in Zuerich (ein Beitrag vom 1. November um 00:30 ist ein November-Beitrag). */
export function monatAus(d: Date): string {
  return MONAT.format(d).slice(0, 7);
}

// ── DIE DATEI FUER DIE WEBSITE ─────────────────────────────────────────────

export type WebsiteBeitrag = {
  /** Unsere Kennung — zugleich der Name der Bilddateien (bildName). */
  id: string;
  nutzer: string;
  link: string;
  /** "2026-10" */
  monat: string;
  art: Art;
  /** Masse der grossen Fassung — damit die Seite beim Laden nicht springt. */
  breite: number;
  hoehe: number;
};

export type WebsiteInstagram = {
  /** Der Instagram-Name von Sniixx (fuer „folgen“) — null, wenn ihn die Schnittstelle nicht nannte. */
  konto: string | null;
  beitraege: WebsiteBeitrag[];
};

export type WebsiteBild = { bild: string; breite: number; hoehe: number; commit?: string };

export type BeitragsZeile = {
  id: string;
  status: string;
  nutzer: string | null;
  permalink: string | null;
  art: string;
  veroeffentlichtAm: Date | null;
  gefundenAm: Date;
  website: unknown;
};

/** Liegen die Bilder dieser Zeile im Repo? */
export function websiteBild(w: unknown): WebsiteBild | null {
  const b = w as Partial<WebsiteBild> | null;
  if (!b || typeof b.bild !== "string" || typeof b.breite !== "number" || typeof b.hoehe !== "number") return null;
  return b as WebsiteBild;
}

/**
 * Was auf der Website steht: nur freigegebene Beitraege, deren Bilder schon im
 * Repo liegen, mit gueltigem Namen und Link — die neusten zuerst. Keine
 * Beschreibung, keine Kennung von Instagram.
 */
export function websiteStand(zeilen: BeitragsZeile[], konto: string | null): WebsiteInstagram {
  const beitraege = zeilen
    .filter((z) => z.status === "frei")
    .map((z) => ({ z, bild: websiteBild(z.website), link: normalisiereLink(z.permalink), art: istArt(z.art) ? z.art : null }))
    .filter((x): x is typeof x & { bild: WebsiteBild; link: string; art: Art } => x.bild != null && x.link != null && x.art != null && istNutzername(x.z.nutzer))
    .sort((a, b) => zeit(b.z) - zeit(a.z))
    .slice(0, WEBSITE_HOECHSTENS)
    .map(({ z, bild, link, art }) => ({
      id: z.id,
      nutzer: z.nutzer as string,
      link,
      monat: monatAus(z.veroeffentlichtAm ?? z.gefundenAm),
      art,
      breite: bild.breite,
      hoehe: bild.hoehe,
    }));
  return { konto: istNutzername(konto) ? konto : null, beitraege };
}

/** Die Zeile traegt schon unsere Art (artAus hat beim Finden uebersetzt). */
export const istArt = (a: unknown): a is Art => a === "bild" || a === "video" || a === "album";
const zeit = (z: BeitragsZeile) => (z.veroeffentlichtAm ?? z.gefundenAm).getTime();

/** Die Datei, wie sie ins Repo geht — stabil formatiert, damit gleicher Inhalt dieselbe Pruefsumme gibt. */
export function websiteDatei(stand: WebsiteInstagram): string {
  return `${JSON.stringify(stand, null, 2)}\n`;
}

// ── WEG VON DER WEBSITE ────────────────────────────────────────────────────

/** Fehlt er schon seit einer frueheren vollstaendigen Suche? Dann ist er weg (Markierung entfernt, geloescht oder privat). */
export function istVerschwunden(z: { vermisstSeit: Date | null }, jetzt: Date): boolean {
  return z.vermisstSeit != null && jetzt.getTime() - z.vermisstSeit.getTime() >= VERMISST_MINDESTENS_MS;
}

// ── DIE NACHRICHT AN DEN INHABER ───────────────────────────────────────────

/** Der Satz fuer die Direktnachricht — zum Kopieren, Fragen bleibt Sache des Inhabers. */
export const ANFRAGE_SATZ =
  "Danke fürs Markieren! Dürfen wir deinen Beitrag auf sniixx.com zeigen, mit deinem Instagram-Namen und einem Link dazu? Du kannst jederzeit sagen, dass wir ihn wieder rausnehmen.";

const ART_TEXT: Record<Art, string> = { bild: "Bild", video: "Video", album: "Album" };

export type MeldeZustand =
  | { art: "offen" }
  | { art: "frei"; ergebnis: string }
  | { art: "nicht" }
  | { art: "weg"; ergebnis: string }
  | { art: "verschwunden"; warGezeigt: boolean };

/** Der Anfang einer Beschreibung: eine Zeile, hoechstens n Zeichen, am Wort gekuerzt. */
export function auszug(text: string | null | undefined, n = BESCHRIFTUNG_MAX): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (t.length <= n) return t;
  const schnitt = t.slice(0, n - 1);
  const wort = schnitt.lastIndexOf(" ");
  return `${(wort > n * 0.6 ? schnitt.slice(0, wort) : schnitt).trimEnd()}…`;
}

/**
 * Der Text unter dem Bild im Marketing-Bot. Offen: wer markiert hat, der
 * Anfang der Beschreibung, und was „Zeigen“ heisst — mit dem Satz fuer die
 * Direktnachricht. Danach kurz, mit dem Ergebnis.
 */
export function meldeText(b: { nutzer: string; beschriftung: string | null; veroeffentlichtAm: Date | null; art: Art }, zustand: MeldeZustand = { art: "offen" }): string {
  const kopf = `Instagram · @${b.nutzer} hat Sniixx markiert`;
  const wann = `${b.veroeffentlichtAm ? `Beitrag vom ${TAG.format(b.veroeffentlichtAm)}` : "Beitrag"} · ${ART_TEXT[b.art]}`;
  const ende = (() => {
    switch (zustand.art) {
      case "offen":
        return [
          `«Zeigen» heisst: @${b.nutzer} ist einverstanden. Markieren allein reicht nicht — das Foto gehört der Person. Frag zuerst per Direktnachricht, zum Beispiel:`,
          `«${ANFRAGE_SATZ}»`,
        ].join("\n");
      case "frei":
        return `✓ Freigegeben — ${zustand.ergebnis}.`;
      case "nicht":
        return "✗ Wird nicht gezeigt. Gespeichert bleibt nur die Kennung des Beitrags, damit er nicht noch einmal kommt.";
      case "weg":
        return `Von der Website genommen — ${zustand.ergebnis}.`;
      case "verschwunden":
        return zustand.warGezeigt
          ? "Auf Instagram nicht mehr markiert (oder gelöscht) — von der Website genommen."
          : "Auf Instagram nicht mehr markiert (oder gelöscht) — erledigt.";
    }
  })();
  const ohneAuszug = [kopf, "", wann, "", ende].join("\n");
  // Was fuer die Beschreibung bleibt, damit alles unter Telegrams Grenze passt.
  const platz = Math.min(BESCHRIFTUNG_MAX, TELEGRAM_BILDTEXT_MAX - ohneAuszug.length - 6);
  const a = platz >= 40 ? auszug(b.beschriftung, platz) : null;
  return a ? [kopf, "", `«${a}»`, wann, "", ende].join("\n") : ohneAuszug;
}

export type Knopf = { text: string; callback_data?: string; url?: string };

/**
 * Die Knoepfe unter der Nachricht. callback_data "ig:<j|n|w>:<uuid>" (41 Byte):
 * j = zeigen, n = nicht zeigen, w = von der Website nehmen. Verweise nur mit
 * https — Telegram lehnt sonst die ganze Nachricht ab.
 */
export function meldeKnoepfe(id: string, b: { nutzer: string; permalink: string | null }, zustand: "offen" | "frei" | "zu"): Knopf[][] {
  const verweise: Knopf[] = [];
  const link = normalisiereLink(b.permalink);
  if (link) verweise.push({ text: "Beitrag öffnen", url: link });
  if (zustand === "offen" && istNutzername(b.nutzer)) verweise.push({ text: "Profil öffnen", url: `https://www.instagram.com/${b.nutzer}/` });
  if (zustand === "offen") {
    return [[{ text: "✓ Zeigen – einverstanden", callback_data: `ig:j:${id}` }, { text: "✗ Nicht zeigen", callback_data: `ig:n:${id}` }], ...(verweise.length ? [verweise] : [])];
  }
  if (zustand === "frei") return [[{ text: "Von der Website nehmen", callback_data: `ig:w:${id}` }], ...(verweise.length ? [verweise] : [])];
  return [];
}
