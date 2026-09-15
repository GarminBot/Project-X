import type { Metadata } from "next";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import Preise from "@/components/Preise";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("preise.md", "/preise");
}

/**
 * Die zwei Karten (Zahlen aus dem Code), darunter die Antworten zu
 * Probezeit, Zahlung, Kuendigung und Einladungen aus content/preise.md.
 */
export default function PreiseSeite() {
  const { kopf, text } = inhalt("preise.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <UnterseiteKopf kopf={kopf} />
      <section className="mx-auto w-full max-w-[1200px] px-5 pb-6 sm:px-8">
        <Preise />
        <p className="mt-4 text-[14px] text-grau">
          Die Einzelheiten stehen in den <Link href="/agb" className="text-tinte underline decoration-linie underline-offset-[3px] hover:decoration-current">AGB</Link>.
        </p>
      </section>
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-8 sm:px-8">
        {teile.map((t) => (
          <section key={t.titel} id={slug(t.titel)} className="scroll-mt-6 border-t border-linie py-10 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="max-w-[20ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px]">{t.titel}</h2>
            <div className="mt-4 md:mt-0">
              <Markdown text={t.text} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
