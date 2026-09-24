import type { Metadata } from "next";
import { kanonisch } from "./app";
import { inhalt } from "./inhalte";

/**
 * Was Suchmaschinen und Messenger ueber eine Seite lesen, ausser Titel und
 * Beschreibung: die Vorschaukarte mit ihrer Adresse und, auf der Startseite,
 * die strukturierten Daten.
 */

/** Das eine Vorschaubild, 1200x630, fuer alle Seiten. */
const BILD = { url: "/og.png", width: 1200, height: 630, alt: "Sniixx — Ein Trainingsplan, der weiss, was gestern war." };

/**
 * Die Vorschaukarte einer Seite, MIT ihrer Adresse (og:url).
 *
 * WARUM je Seite und nicht einmal im Layout: Next fuegt `openGraph` nicht
 * zusammen. Eine Seite mit eigenem `openGraph` ersetzt den des Layouts
 * ganz, also muss jede Seite die ganze Karte tragen. Titel und
 * Beschreibung fuellt Next selbst aus den Seitenmetadaten nach
 * (resolve-metadata, inheritFromMetadata), die Adresse nicht: bis zum
 * 24.09.2026 stand auf keiner Seite ein og:url. Ohne Pfad (Layout, 404)
 * bleibt die Karte ohne Adresse, weil es keine kanonische gibt.
 */
export function vorschau(pfad?: string): NonNullable<Metadata["openGraph"]> {
  return {
    type: "website",
    locale: "de_CH",
    siteName: "Sniixx",
    images: [BILD],
    ...(pfad ? { url: kanonisch(pfad) } : {}),
  };
}

/**
 * Strukturierte Daten der Startseite (schema.org als JSON-LD).
 *
 * `WebSite` ist die Stelle, an der Google den Seitennamen im Suchergebnis
 * abliest; `Organization` traegt Logo und Kontakt. Mehr nicht: eine
 * `SoftwareApplication` mit Preis brauchte fuer ein Rich Result Bewertungen,
 * und die gibt es bewusst nicht; FAQ-Snippets zeigt Google seit 2023 nur
 * noch Behoerden- und Gesundheitsseiten.
 *
 * Die Kontaktadresse kommt aus content/kontakt.md, derselben Datei wie die
 * Fusszeile: zwei Adressen fuer denselben Zweck waeren die naechste Stelle,
 * an der zwei Fassungen auseinanderlaufen.
 */
export function strukturdaten(): Record<string, unknown>[] {
  const url = kanonisch("/");
  const mail = inhalt("kontakt.md").kopf.mail?.trim();
  return [
    // alternateName: der Name nach aussen (Google-Anmeldung, Telegram, Stripe),
    // entschieden am 24.09.2026; "Sniixx" bleibt der Seitenname.
    { "@context": "https://schema.org", "@type": "WebSite", name: "Sniixx", alternateName: "Sniixx Coach", url },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Sniixx",
      url,
      logo: `${url}/logo.png`,
      ...(mail ? { email: mail } : {}),
    },
  ];
}

/**
 * JSON fuer ein <script type="application/ld+json">. Das `<` wird maskiert,
 * damit ein Text wie "</script>" in den Daten das Tag nicht schliessen kann.
 * scripts/ohne-js.mjs laesst genau diese Form im Export stehen, und nur,
 * wenn sie gueltiges JSON ist.
 */
export function alsJsonLd(daten: unknown): string {
  return JSON.stringify(daten).replace(/</g, "\\u003c");
}
