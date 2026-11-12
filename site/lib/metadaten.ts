import type { Metadata } from "next";
import { kanonisch } from "./app";
import { leseBewertungen } from "./bewertungen";
import { inhalt } from "./inhalte";
import { leseInstagram } from "./instagram";
import { alleSeiten, SPORT_SEITE, WISSEN_SEITE } from "./navigation";
import { brotkrumen, startseitenDaten, type App } from "./strukturdaten";
import { ZAHLEN } from "./zahlen";

/**
 * Was Suchmaschinen und Messenger ueber eine Seite lesen, ausser Titel und
 * Beschreibung: die Vorschaukarte mit ihrer Adresse und die strukturierten
 * Daten (gebaut in lib/strukturdaten.ts).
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
 * Strukturierte Daten der Startseite (schema.org als JSON-LD), gebaut in
 * lib/strukturdaten.ts.
 *
 * `WebSite` ist die Stelle, an der Google den Seitennamen im Suchergebnis
 * abliest; `Organization` traegt Logo, Firma und Kontakt; `WebApplication`
 * die App mit ihren zwei Preisen und, ab drei Bewertungen, dem Schnitt.
 * Bis zum 12.11.2026 stand hier „Mehr nicht“: eine App mit Preis brauchte
 * fuer ein Rich Result Bewertungen, und die gab es nicht. Seit dem
 * 18.10.2026 zeigt die Website Bewertungen (content/bewertungen.json), und
 * der Schnitt steht nur unter derselben Bedingung im Markup wie auf der
 * Seite (`zeigeBewertungen`). FAQ-Markup gibt es weiterhin nicht: Google
 * fuehrt FAQ nicht mehr in seiner Galerie der Rich Results.
 *
 * Die Kontaktadresse kommt aus content/kontakt.md, derselben Datei wie die
 * Fusszeile: zwei Adressen fuer denselben Zweck waeren die naechste Stelle,
 * an der zwei Fassungen auseinanderlaufen. Die Beschreibung der App ist die
 * der Startseite (content/start/hero.md), die Preise kommen aus ZAHLEN.
 * Das Instagram-Konto (sameAs) kommt ebenfalls aus content/kontakt.md (Feld
 * `instagram`), sonst aus content/instagram.json; ein Name mit anderen
 * Zeichen als Buchstaben, Ziffern, Punkt und Unterstrich ergibt kein sameAs.
 */
export function strukturdaten(): Record<string, unknown>[] {
  const start = kanonisch("/");
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  return startseitenDaten({
    ...appAngaben(),
    logo: `${start}/logo.png`,
    ...(mail ? { mail } : {}),
    instagram: instagramKonto(kontakt.instagram, leseInstagram()?.konto),
  });
}

const INSTAGRAM_NAME = /^[A-Za-z0-9._]{1,30}$/;

/** Das Konto fuer sameAs: zuerst content/kontakt.md, sonst instagram.json — nur ein gueltiger Name, sonst keins. */
export function instagramKonto(ausKontakt: string | undefined, ausInstagram: string | null | undefined): string | null {
  const name = ausKontakt?.trim() || ausInstagram?.trim() || "";
  return INSTAGRAM_NAME.test(name) ? name : null;
}

/** Was Startseite und /bewertungen ueber die App gleich sagen. */
export function appAngaben(): App {
  const beschreibung = inhalt("start/hero.md").kopf.beschreibung?.trim();
  return {
    start: kanonisch("/"),
    ...(beschreibung ? { beschreibung } : {}),
    preise: { monat: ZAHLEN.preis_monat, jahr: ZAHLEN.preis_jahr, url: kanonisch("/preise") },
    bewertungen: leseBewertungen(),
  };
}

/**
 * Die Brotkrumen einer Unterseite: Startseite, bei Artikeln „Wissen“ und bei
 * den Seiten je Sportart „Sportarten“ in der Mitte, dann die Seite selbst mit
 * dem Namen aus dem Menue (lib/navigation.ts) — oder dem uebergebenen, bei
 * Artikeln und Sportarten dem Titel.
 */
export function brotkrumenFuer(pfad: string, titel?: string): Record<string, unknown> {
  const seite = [...alleSeiten(), WISSEN_SEITE].find((s) => s.pfad === pfad);
  const name = titel ?? seite?.titel;
  if (!name) throw new Error(`brotkrumenFuer: ${pfad} steht nicht in lib/navigation.ts — Titel mitgeben`);
  // Die Rubrik, unter der eine Seite haengt — fuer beide dieselbe Regel.
  const rubrik = [WISSEN_SEITE, SPORT_SEITE].find((r) => pfad.startsWith(`${r.pfad}/`));
  const mitte = rubrik ? [{ name: rubrik.titel, url: kanonisch(rubrik.pfad) }] : [];
  return brotkrumen({ name: "Startseite", url: kanonisch("/") }, [...mitte, { name, url: kanonisch(pfad) }]);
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
