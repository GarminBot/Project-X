import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { kanonisch, registrierenUrl, siteUrl } from "@/lib/app";
import { alsJsonLd, vorschau } from "@/lib/metadaten";
import { alleArtikel, artikel, datumText } from "@/lib/wissen";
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
 * Ein Wissensartikel. Unten die Regeln, auf denen er steht, und genau ein
 * Aufruf zur Probezeit — die Zahl kommt aus dem Code (lib/zahlen.ts).
 */
export default async function ArtikelSeite({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const a = artikel(slug);
  if (!a && slug === PLATZHALTER) {
    return (
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-20 pt-14 sm:px-8 sm:pt-20">
        <p className="max-w-[62ch] text-[18px] leading-relaxed text-grau">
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
    inLanguage: "de-CH",
    mainEntityOfPage: kanonisch(`/wissen/${a.slug}`),
    author: { "@type": "Organization", name: "Sniixx", url: siteUrl() },
    publisher: { "@type": "Organization", name: "Sniixx", url: siteUrl() },
  };
  return (
    <article className="mx-auto w-full max-w-[1280px] px-5 pb-20 pt-14 sm:px-8 sm:pt-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(daten) }} />
      <header className="max-w-[62ch] space-y-4">
        <p className="text-[14px] text-grau">
          <Link href="/wissen" className="link">
            Wissen
          </Link>{" "}
          · {datumText(a.datum)}
        </p>
        <h1 className="auftritt hyphens-auto text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[52px]">{a.titel}</h1>
        {a.beschreibung && <p className="auftritt text-[18px] leading-[1.5] text-grau sm:text-[20px]">{a.beschreibung}</p>}
      </header>
      <div className="mt-10 max-w-[70ch]">
        <Markdown text={a.text} />
      </div>
      <footer className="mt-14 max-w-[70ch] space-y-6 border-t border-linie pt-8">
        {a.regeln.length > 0 && (
          <p className="text-[15px] leading-relaxed text-grau">
            Steht auf {a.regeln.length === 1 ? "der Regel" : "den Regeln"} {a.regeln.join(", ")} des Referenzdokuments von Sniixx —{" "}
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
    </article>
  );
}
