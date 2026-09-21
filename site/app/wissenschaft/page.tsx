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
      </div>
    </>
  );
}
