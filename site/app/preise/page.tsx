import type { Metadata } from "next";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import Preise from "@/components/Preise";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("preise.md", "/preise");
}

/**
 * Die zwei Tafeln (Zahlen aus dem Code), darunter die Antworten zu
 * Probezeit, Zahlung, Kuendigung und Einladungen aus content/preise.md.
 * Kein Foto: ein Preis braucht keines, und eines ohne Aussage waere Fuellung.
 */
export default function PreiseSeite() {
  const { kopf, text } = inhalt("preise.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <Brotkrumen pfad="/preise" />
      <UnterseiteKopf kopf={kopf} angebot />
      <section className="mx-auto w-full max-w-[1280px] px-5 pb-8 sm:px-8">
        <Preise />
        <p className="hebe mt-5 text-[14px] text-grau">
          Die Einzelheiten stehen in den{" "}
          <Link href="/agb" className="link text-tinte">
            AGB
          </Link>
          .
        </p>
      </section>
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-8 sm:px-8">
        {teile.map((t) => (
          <section key={t.titel} id={slug(t.titel)} className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
            {/* Die Probezeit nennt das Angebot: /bewegung.js setzt dort die Tage eines Aktionscodes ein (wie in der Einleitung). */}
            <div className="mt-5 md:mt-0" data-angebot={slug(t.titel) === "die-probezeit" || undefined}>
              <Markdown text={t.text} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
