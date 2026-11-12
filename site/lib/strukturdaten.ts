/**
 * Strukturierte Daten (schema.org als JSON-LD) — die reinen Bausteine.
 *
 * Hier wird nur gebaut, nicht gelesen: jede Funktion bekommt, was sie
 * braucht (Adressen, Preise, Bewertungen, Personen), und gibt die Knoten
 * zurueck. Gelesen und zusammengesetzt wird in lib/metadaten.ts. So prueft
 * tests/strukturdaten.test.mjs dieselben Funktionen, die der Bau benutzt,
 * mit erfundenen Werten — ohne Inhaltsdateien und ohne Next.
 *
 * Ohne Importe ausser ./bewertungen (nur node:), damit der Test-Lader die
 * Datei direkt laedt.
 *
 * Feste Kennungen (`@id`): Website, Organisation und App stehen
 * ausgeschrieben nur auf der Startseite. Andere Seiten verweisen per `@id`
 * darauf, statt die Angaben zu wiederholen — zwei Fassungen derselben Firma
 * laufen sonst auseinander. Ausnahme ist der Herausgeber eines Artikels:
 * Google liest Name und Logo dort am Artikel selbst.
 */
import { zeigeBewertungen, type Bewertungen } from "./bewertungen";

export type Knoten = Record<string, unknown>;

/**
 * Der Name der Firma, wie er sichtbar in der Fusszeile steht
 * (components/Fuss.tsx, dort als Text, den tests/inhaber.test.mjs liest).
 * Eine gemeinsame Quelle im Code gibt es nicht; tests/strukturdaten.test.mjs
 * haelt diesen Wert an der Fusszeile im Export fest.
 */
export const FIRMA = "Sniixx Intelligence";

const KONTEXT = "https://schema.org";

/** `https://sniixx.com/#organisation` — `start` ist die kanonische Adresse der Startseite. */
export function kennung(start: string, teil: "website" | "organisation" | "app"): string {
  return `${start}/#${teil}`;
}

const verweis = (start: string, teil: "website" | "organisation" | "app") => ({ "@id": kennung(start, teil) });

/**
 * Ein Datum (JJJJ-MM-TT) als volle Zeit in Zuercher Ortszeit, z. B.
 * `2026-11-05T08:00:00+01:00`. Google meldet ein blosses Datum als
 * „ungueltiger Datum/Uhrzeit-Wert, Zeitzone fehlt“ (Rich-Results-Test,
 * 12.11.2026). Der Versatz kommt aus der Zeitzone, nicht getippt: im Sommer
 * +02:00, im Winter +01:00. Um 08:00 liegt kein Tag in der Umstellung.
 */
export function zuercherZeit(datum: string, uhrzeit = "08:00"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) throw new Error(`zuercherZeit: „${datum}“ ist kein Datum JJJJ-MM-TT`);
  if (!/^\d{2}:\d{2}$/.test(uhrzeit)) throw new Error(`zuercherZeit: „${uhrzeit}“ ist keine Uhrzeit hh:mm`);
  // Erst mit Winterzeit raten, dann den Versatz lesen, der in Zuerich in
  // diesem Augenblick gilt. Liegt die Ortszeit in der Sommerzeit, ist der
  // geratene Augenblick eine Stunde spaeter — derselbe Tag, derselbe Versatz.
  const augenblick = new Date(`${datum}T${uhrzeit}:00+01:00`);
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Zurich", timeZoneName: "longOffset" })
      .formatToParts(augenblick)
      .find((t) => t.type === "timeZoneName")?.value ?? "";
  const versatz = /^GMT([+-]\d{2}:\d{2})$/.exec(name)?.[1] ?? (name === "GMT" ? "+00:00" : null);
  if (!versatz) throw new Error(`zuercherZeit: Versatz „${name}“ nicht lesbar`);
  return `${datum}T${uhrzeit}:00${versatz}`;
}

/** Preise als Zeichenkette mit zwei Nachkommastellen: 39 → "39.00". */
export function preisText(n: number): string {
  return n.toFixed(2);
}

export type Preise = { monat: number; jahr: number; url: string };

export function angebote(p: Preise): Knoten[] {
  return [
    { "@type": "Offer", name: "Monatsabo", price: preisText(p.monat), priceCurrency: "CHF", url: p.url },
    { "@type": "Offer", name: "Jahresabo", price: preisText(p.jahr), priceCurrency: "CHF", url: p.url },
  ];
}

/**
 * Der Schnitt der Bewertungen — nur unter derselben Bedingung, unter der die
 * Seite ihn zeigt (ab drei, `zeigeBewertungen`). Google verlangt, dass die
 * Zahl sichtbar ist; ein Schnitt, den die Seite verschweigt, waere eine
 * Behauptung nur fuer die Suchmaschine.
 */
export function bewertungsSchnitt(b: Bewertungen | null): Knoten | null {
  if (!zeigeBewertungen(b) || b.schnitt === null) return null;
  return { "@type": "AggregateRating", ratingValue: b.schnitt, ratingCount: b.anzahl, bestRating: 5, worstRating: 1 };
}

export type App = {
  /** Kanonische Adresse der Startseite. */
  start: string;
  beschreibung?: string;
  preise: Preise;
  bewertungen: Bewertungen | null;
};

/** Die App als `WebApplication` — ausgeschrieben, mit Preisen und, ab drei Bewertungen, dem Schnitt. */
export function appKnoten(a: App): Knoten {
  const schnitt = bewertungsSchnitt(a.bewertungen);
  return {
    "@context": KONTEXT,
    "@type": "WebApplication",
    "@id": kennung(a.start, "app"),
    name: "Sniixx Coach",
    url: a.start,
    applicationCategory: "SportsApplication",
    operatingSystem: "Web",
    inLanguage: "de-CH",
    ...(a.beschreibung ? { description: a.beschreibung } : {}),
    publisher: verweis(a.start, "organisation"),
    offers: angebote(a.preise),
    ...(schnitt ? { aggregateRating: schnitt } : {}),
  };
}

export type Startseite = App & {
  mail?: string;
  logo: string;
  /** Der Instagram-Name ohne @, falls die Website einen kennt. */
  instagram?: string | null;
};

/** Der eine Block der Startseite: Website, Organisation, App. */
export function startseitenDaten(s: Startseite): Knoten[] {
  return [
    // alternateName: der Name nach aussen (Google-Anmeldung, Telegram, Stripe),
    // entschieden am 24.09.2026; "Sniixx" bleibt der Seitenname.
    {
      "@context": KONTEXT,
      "@type": "WebSite",
      "@id": kennung(s.start, "website"),
      name: "Sniixx",
      alternateName: "Sniixx Coach",
      url: s.start,
      inLanguage: "de-CH",
      publisher: verweis(s.start, "organisation"),
    },
    {
      "@context": KONTEXT,
      "@type": "Organization",
      "@id": kennung(s.start, "organisation"),
      name: "Sniixx",
      legalName: FIRMA,
      url: s.start,
      logo: s.logo,
      ...(s.mail ? { email: s.mail } : {}),
      ...(s.instagram ? { sameAs: [`https://www.instagram.com/${s.instagram}/`] } : {}),
    },
    appKnoten(s),
  ];
}

export type Krume = { name: string; url: string };

/** Brotkrumen: die Startseite zuerst, die Seite selbst zuletzt, Positionen ab 1. */
export function brotkrumen(start: Krume, weiter: Krume[]): Knoten {
  return {
    "@context": KONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: [start, ...weiter].map((k, i) => ({ "@type": "ListItem", position: i + 1, name: k.name, item: k.url })),
  };
}

/**
 * /bewertungen: die App mit Schnitt und den einzelnen Stimmen. Ein `Review`
 * nur fuer eine Stimme mit Name UND Text — eine Stimme ohne Namen hat keinen
 * Autor, und eine Note ohne Text steht im Schnitt. Unter drei Bewertungen
 * zeigt die Seite keine, dann gibt es auch keine Daten (null).
 */
export function bewertungsseitenDaten(a: App): Knoten | null {
  if (!zeigeBewertungen(a.bewertungen)) return null;
  const reviews = a.bewertungen.stimmen
    .filter((s) => s.name && s.text)
    .map((s) => ({
      "@type": "Review",
      author: { "@type": "Person", name: s.name },
      reviewRating: { "@type": "Rating", ratingValue: s.wert, bestRating: 5, worstRating: 1 },
      reviewBody: s.text,
    }));
  return { ...appKnoten(a), ...(reviews.length ? { review: reviews } : {}) };
}

export type Person = { name: string; rolle: string };

/** /ueber: die Seite ueber die Organisation, dazu je Person Name und Rolle, wie sie auf der Seite stehen. */
export function ueberSeitenDaten(start: string, url: string, personen: Person[]): Knoten[] {
  return [
    { "@context": KONTEXT, "@type": "AboutPage", url, inLanguage: "de-CH", mainEntity: verweis(start, "organisation") },
    ...personen.map((p) => ({ "@context": KONTEXT, "@type": "Person", name: p.name, jobTitle: p.rolle, worksFor: verweis(start, "organisation") })),
  ];
}

export type ArtikelDaten = {
  start: string;
  url: string;
  titel: string;
  beschreibung?: string;
  datum: string;
  geaendert?: string | null;
  bild: string;
  logo: string;
};

/**
 * Ein Wissensartikel. Autor ist die Organisation: kein Mensch hat die
 * Artikel allein geschrieben, und einen Autor zu erfinden waere falsch.
 */
export function artikelDaten(a: ArtikelDaten): Knoten {
  const veroeffentlicht = zuercherZeit(a.datum);
  const firma = { "@type": "Organization", "@id": kennung(a.start, "organisation"), name: "Sniixx", url: a.start };
  return {
    "@context": KONTEXT,
    "@type": "Article",
    headline: a.titel,
    ...(a.beschreibung ? { description: a.beschreibung } : {}),
    datePublished: veroeffentlicht,
    dateModified: a.geaendert ? zuercherZeit(a.geaendert) : veroeffentlicht,
    image: a.bild,
    inLanguage: "de-CH",
    mainEntityOfPage: a.url,
    author: firma,
    publisher: { ...firma, logo: { "@type": "ImageObject", url: a.logo } },
  };
}
