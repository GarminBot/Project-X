import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArtikelKarten from "@/components/ArtikelKarten";
import Bild from "@/components/Bild";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import RegelNummern from "@/components/RegelNummern";
import { LESESPALTE, UnterseiteKopf } from "@/components/Unterseite";
import { kanonisch, registrierenUrl, siteUrl } from "@/lib/app";
import { FOTOS } from "@/lib/fotos";
import { alsJsonLd, vorschau } from "@/lib/metadaten";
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
    title: a.titel,
    description: a.beschreibung || undefined,
    alternates: { canonical: kanonisch(`/wissen/${a.slug}`) },
    openGraph: { ...vorschau(`/wissen/${a.slug}`), type: "article", title: a.titel, description: a.beschreibung || undefined },
  };
}

/**
 * Ein Wissensartikel: oben das Foto als Band mit Titel und Beschreibung (wie
 * jede Unterseite mit Motiv), darunter der Text in EINER Spalte in der Mitte,
 * nach dem ersten Absatz die App-Ansicht, falls der Kopf eine nennt. Unten
 * die Regeln, auf denen er steht, und genau ein Aufruf zur Probezeit — die
 * Zahl kommt aus dem Code (lib/zahlen.ts). Welches Foto, entscheidet
 * lib/wissenBild.ts; ohne Foto gibt es keinen Artikel.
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
  const daten = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.titel,
    description: a.beschreibung,
    datePublished: a.datum,
    image: `${siteUrl()}/fotos/${a.foto}-${FOTOS[a.foto].breiten[0]}.webp`,
    inLanguage: "de-CH",
    mainEntityOfPage: kanonisch(`/wissen/${a.slug}`),
    author: { "@type": "Organization", name: "Sniixx", url: siteUrl() },
    publisher: { "@type": "Organization", name: "Sniixx", url: siteUrl() },
  };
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(daten) }} />
        <UnterseiteKopf
          kopf={{ titel: a.titel, untertitel: a.beschreibung }}
          foto={a.foto}
          lesespalte
          oben={
            <>
              <Link href="/wissen" className="link">
                Wissen
              </Link>{" "}
              · {datumText(a.datum)}
            </>
          }
        />
        <div className={`${LESESPALTE} pb-20 pt-12 sm:pt-16`}>
          {/* Die Absaetze fuellen die Spalte: ihre eigene Leseweite (62ch) liesse rechts eine Kante stehen. */}
          <Markdown text={a.text} nachErstemAbsatz={abbildung} className="space-y-4 [&>ol]:max-w-none [&>p]:max-w-none [&>pre]:max-w-none [&>ul]:max-w-none" />
          <footer className="mt-14 space-y-6 border-t border-linie pt-8">
            {a.regeln.length > 0 && (
              <p className="text-[15px] leading-relaxed text-grau">
                Steht auf {a.regeln.length === 1 ? "der Regel" : "den Regeln"}{" "}
                <RegelNummern regeln={a.regeln} />{" "}
                des Referenzdokuments von Sniixx —{" "}
                <Link href="/wissenschaft" className="link">
                  so ist es aufgebaut
                </Link>
                .
              </p>
            )}
            <div className="space-y-3">
              <p className="text-[20px] font-extrabold leading-tight tracking-[-0.02em] text-tinte">Ein Plan, der das jeden Tag für dich nachrechnet.</p>
              <Knopf href={registrierenUrl()}>{ZAHLEN.probezeit_tage} Tage kostenlos testen</Knopf>
            </div>
          </footer>
        </div>
      </article>
      {weiter.length > 0 && (
        <section id="weiterlesen" aria-labelledby="weiterlesen-titel" className="border-t border-linie">
          <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
            <h2 id="weiterlesen-titel" className="hebe mb-10 text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:mb-12 sm:text-[36px]">
              Weiterlesen
            </h2>
            <ArtikelKarten liste={weiter} reihe ebene={3} />
            <div className="hebe mt-12">
              <Knopf href="/wissen" art="leise">
                Alle Artikel
              </Knopf>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
