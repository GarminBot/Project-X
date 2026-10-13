import type { Metadata } from "next";
import Link from "next/link";
import Datenfluss from "@/components/grafik/Datenfluss";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import RegelNummern from "@/components/RegelNummern";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { neusteArtikel } from "@/lib/wissen";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("wissenschaft.md", "/wissenschaft");
}

/**
 * Das Referenzdokument erklaert — kein Auszug daraus, das bleibt in der
 * App. Nach dem ersten Abschnitt der Datenfluss, als HTML gesetzt.
 *
 * Am Ende die Artikel, die auf dem Dokument aufbauen (die neusten fuenf, je
 * mit ihren Regelnummern) und der Weg zu allen unter /wissen. Ohne Artikel
 * kein Abschnitt.
 */
export default function WissenschaftSeite() {
  const { kopf, text } = inhalt("wissenschaft.md");
  const { teile } = abschnitte(text);
  const artikel = neusteArtikel(5);
  return (
    <>
      <UnterseiteKopf kopf={kopf} foto="wissenschaft" />
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-6 sm:px-8 sm:pt-10">
        {teile.map((t, i) => (
          <section key={t.titel} id={slug(t.titel)} className={["scroll-mt-24 py-12", i > 0 ? "border-t border-linie" : ""].join(" ")}>
            <div className="hebe md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
              <div className="mt-5 md:mt-0">
                <Markdown text={t.text} />
              </div>
            </div>
            {/* Der Datenfluss unter dem ersten Abschnitt, in voller Breite — fuenf Kaesten nebeneinander */}
            {i === 0 && <Datenfluss className="mt-12" />}
          </section>
        ))}
        {artikel.length > 0 && (
          <section id="artikel" aria-labelledby="artikel-titel" className="scroll-mt-24 border-t border-linie py-12">
            <div className="hebe md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 id="artikel-titel" className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">
                Artikel, die darauf aufbauen
              </h2>
              <div className="mt-5 space-y-7 md:mt-0">
                <p className="max-w-[62ch] text-[17px] leading-[1.55] text-grau">
                  Einzelne Teile des Dokuments, ausgeführt für das eigene Training. Jeder Artikel nennt die Regeln, auf denen er steht.
                </p>
                <ul className="space-y-5 border-t border-linie pt-5">
                  {artikel.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/wissen/${a.slug}`} className="link text-[18px] font-bold leading-snug text-tinte">
                        {a.titel}
                      </Link>
                      {a.regeln.length > 0 && (
                        <p className="mt-1.5 text-[15px] leading-relaxed text-grau">
                          {a.regeln.length === 1 ? "Regel" : "Regeln"} <RegelNummern regeln={a.regeln} />
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                <Knopf href="/wissen" art="leise">
                  Alle Artikel
                </Knopf>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
