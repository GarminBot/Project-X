import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArtikelKarten from "@/components/ArtikelKarten";
import Bild from "@/components/Bild";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { Brotkrumen, JsonLd } from "@/components/Strukturdaten";
import { LESESPALTE, UnterseiteKopf } from "@/components/Unterseite";
import { kanonisch, registrierenUrl, siteUrl } from "@/lib/app";
import { FOTOS } from "@/lib/fotos";
import { vorschau } from "@/lib/metadaten";
import { artikelDaten } from "@/lib/strukturdaten";
import { alleArtikel, artikel, datumText, weitereArtikel } from "@/lib/wissen";
import { ZAHLEN } from "@/lib/zahlen";

// Statischer Export: jede Seite entsteht beim Bauen, unbekannte Adressen gibt es nicht.
export const dynamicParams = false;

/**
 * Der statische Export verlangt mindestens EINE Seite je dynamischer Route.
 * Solange es keinen Artikel gibt, entsteht deshalb genau eine: /wissen/bald,
 * mit noindex, ohne Eintrag in Sitemap und Fusszeile.
 */
const PLATZHALTER = "bald";

export function generateStaticParams() {
  const liste = alleArtikel().map((a) => ({ slug: a.slug }));
  return liste.length ? liste : [{ slug: PLATZHALTER }];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = (await params).slug;
  const a = artikel(slug);
  if (!a) return slug === PLATZHALTER ? { title: "Wissen", robots: { index: false, follow: true } } : {};
  return {
    // Mit „ · Sniixx“ waeren lange Titel ueber 62 Zeichen, und Google kuerzt
    // sie im Suchergebnis mitten im Wort. Ein langer Titel steht deshalb
    // ohne Marke; die Marke steht in der Adresse daneben.
    title: a.titel.length > 51 ? { absolute: a.titel } : a.titel,
    description: a.beschreibung || undefined,
    alternates: { canonical: kanonisch(`/wissen/${a.slug}`) },
    openGraph: { ...vorschau(`/wissen/${a.slug}`), type: "article", title: a.titel, description: a.beschreibung || undefined },
  };
}

/**
 * Ein Wissensartikel: oben das Foto als Band mit Titel und Beschreibung (wie
 * jede Unterseite mit Motiv), darunter der Text auf Weiss in EINER Spalte in der Mitte,
 * nach dem ersten Absatz die App-Ansicht, falls der Kopf eine nennt. Unten
 * genau ein Aufruf zur Probezeit — die Zahl kommt aus dem Code
 * (lib/zahlen.ts). Welches Foto, entscheidet lib/wissenBild.ts; ohne Foto
 * gibt es keinen Artikel. Die Regeln, auf denen ein Artikel steht, nennt die
 * Seite seit dem 13.10.2026 nicht mehr (web/lib/internesWissen.ts).
 *
 * Danach „Weiterlesen“: die anderen Artikel (hoechstens drei, neuste zuerst)
 * mit derselben Karte wie auf /wissen — bis zum 13.10.2026 endete jeder
 * Artikel in einer Sackgasse. Gibt es nur diesen einen, faellt der Abschnitt weg.
 */
export default async function ArtikelSeite({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const a = artikel(slug);
  if (!a && slug === PLATZHALTER) {
    return (
      <div className={`${LESESPALTE} pb-20 pt-14 sm:pt-20`}>
        <p className="text-[18px] leading-relaxed text-grau">
          Die ersten Artikel erscheinen bald.{" "}
          <Link href="/wissen" className="link">
            Zur Übersicht
          </Link>
        </p>
      </div>
    );
  }
  if (!a) notFound();
  // Datum als volle Zuercher Zeit, Herausgeber mit Logo (lib/strukturdaten.ts).
  const daten = artikelDaten({
    start: kanonisch("/"),
    url: kanonisch(`/wissen/${a.slug}`),
    titel: a.titel,
    beschreibung: a.beschreibung || undefined,
    datum: a.datum,
    geaendert: a.geaendert,
    bild: `${siteUrl()}/fotos/${a.foto}-${FOTOS[a.foto].breiten[0]}.webp`,
    logo: `${siteUrl()}/logo.png`,
  });
  const handy = a.appBild?.name === "dashboard-handy";
  const weiter = weitereArtikel(a.slug, 3);
  // Auf grossen Bildschirmen ragt eine Breitbild-Ansicht links und rechts um
  // 8.5rem ueber die Spalte hinaus (sonst ist sie zu klein zum Lesen); die
  // Unterschrift bleibt in der Flucht des Texts.
  const abbildung = a.appBild && (
    <figure className={handy ? "py-4" : "py-4 lg:-mx-[8.5rem]"}>
      <Bild name={a.appBild.name} alt={a.appBild.alt} rahmen={handy ? "handy" : "haarlinie"} className={handy ? "max-w-[300px]" : ""} />
      <figcaption className={`mt-3 text-[14px] text-grau${handy ? "" : " lg:px-[8.5rem]"}`}>App-Ansicht aus dem Demo-Konto</figcaption>
    </figure>
  );
  return (
    <>
      <article>
        <JsonLd daten={daten} />
        <Brotkrumen pfad={`/wissen/${a.slug}`} titel={a.titel} />
        <UnterseiteKopf
          kopf={{ titel: a.titel, untertitel: a.beschreibung }}
          foto={a.foto}
          oben={
            <>
              <Link href="/wissen" className="link">
                Wissen
              </Link>{" "}
              · {datumText(a.datum)}
            </>
          }
        />
        <div className="raum hell">
          <div className={LESESPALTE}>
            {/* Die Absaetze fuellen die Spalte: ihre eigene Leseweite (62ch) liesse rechts eine Kante stehen. */}
            <Markdown text={a.text} nachErstemAbsatz={abbildung} className="space-y-4 [&>ol]:max-w-none [&>p]:max-w-none [&>pre]:max-w-none [&>ul]:max-w-none" />
          </div>
        </div>
        <footer className="raum">
          <div className="breit">
            <p className="hebe titel-riese">Ein Plan, der das jeden Tag für dich nachrechnet.</p>
            <div className="hebe achse mt-8">
              <Knopf href={registrierenUrl()} className="ml-[6px]">
                {ZAHLEN.probezeit_tage} Tage kostenlos testen
              </Knopf>
            </div>
          </div>
        </footer>
      </article>
      {weiter.length > 0 && (
        <section id="weiterlesen" aria-labelledby="weiterlesen-titel" className="raum hell">
          <div className="breit">
            <h2 id="weiterlesen-titel" className="hebe titel-riese mb-8 sm:mb-14">
              Weiterlesen
            </h2>
          </div>
          <ArtikelKarten liste={weiter} ebene={3} lamellen />
          <div className="breit hebe mt-10 sm:mt-14">
            <Knopf href="/wissen" art="leise" className="ml-[6px]">
              Alle Artikel
            </Knopf>
          </div>
        </section>
      )}
    </>
  );
}
