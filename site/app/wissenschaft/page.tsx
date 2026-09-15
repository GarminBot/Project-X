import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import Platzhalter from "@/components/Platzhalter";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("wissenschaft.md", "/wissenschaft");
}

/**
 * Das Referenzdokument erklaert — kein Auszug daraus, das bleibt in der
 * App. Nach dem ersten Abschnitt die Datenfluss-Grafik (Phase 2).
 */
export default function WissenschaftSeite() {
  const { kopf, text } = inhalt("wissenschaft.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <UnterseiteKopf kopf={kopf} />
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-8 sm:px-8">
        {teile.map((t, i) => (
          <section key={t.titel} id={slug(t.titel)} className="scroll-mt-6 border-t border-linie py-10 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="max-w-[20ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px]">{t.titel}</h2>
            <div className="mt-4 space-y-6 md:mt-0">
              <Markdown text={t.text} />
              {i === 0 && <Platzhalter text="Grafik, Phase 2 — der Datenfluss: Uhr, Kalender, Ernährung, dann der Tresor, dann die gerechneten Regeln, dann der Coach, dann Telegram und App." verhaeltnis="aspect-[16/7]" />}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
