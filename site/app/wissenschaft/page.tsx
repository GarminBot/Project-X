import type { Metadata } from "next";
import Datenfluss from "@/components/grafik/Datenfluss";
import Markdown from "@/components/Markdown";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("wissenschaft.md", "/wissenschaft");
}

/**
 * Das Referenzdokument erklaert — kein Auszug daraus, das bleibt in der
 * App. Nach dem ersten Abschnitt der Datenfluss, als HTML gesetzt.
 */
export default function WissenschaftSeite() {
  const { kopf, text } = inhalt("wissenschaft.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <UnterseiteKopf kopf={kopf} />
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-8 sm:px-8">
        {teile.map((t, i) => (
          <section key={t.titel} id={slug(t.titel)} className="scroll-mt-6 border-t border-linie py-10">
            <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 className="max-w-[20ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px]">{t.titel}</h2>
              <div className="mt-4 md:mt-0">
                <Markdown text={t.text} />
              </div>
            </div>
            {/* Der Datenfluss unter dem ersten Abschnitt, in voller Breite — fuenf Kaesten nebeneinander */}
            {i === 0 && <Datenfluss className="mt-10" />}
          </section>
        ))}
      </div>
    </>
  );
}
