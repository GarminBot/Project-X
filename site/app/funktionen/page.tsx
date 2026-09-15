import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import Platzhalter from "@/components/Platzhalter";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("funktionen.md", "/funktionen");
}

/**
 * Jeder Bereich ist ein Abschnitt in content/funktionen.md, hier mit
 * Anker (fuer die Karten der Startseite) und einer Bildflaeche daneben.
 * Text und Bild wechseln die Seite — links, rechts, links —, damit die
 * Seite beim Scrollen nicht wie eine Liste wirkt.
 */
export default function FunktionenSeite() {
  const { kopf, text } = inhalt("funktionen.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <UnterseiteKopf kopf={kopf} />
      {teile.map((t, i) => (
        <section key={t.titel} id={slug(t.titel)} className="scroll-mt-6 border-t border-linie">
          <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-5 py-12 sm:px-8 sm:py-16 md:grid-cols-2 md:gap-14">
            <div className={i % 2 === 1 ? "md:order-2" : ""}>
              <h2 className="max-w-[28ch] text-[28px] font-extrabold leading-[1.08] tracking-[-0.025em] text-tinte sm:text-[36px]">{t.titel}</h2>
              <div className="mt-6">
                <Markdown text={t.text} />
              </div>
            </div>
            <Platzhalter text={`Screenshot, Phase 2 — ${t.titel}, hell und dunkel`} className="self-start" />
          </div>
        </section>
      ))}
    </>
  );
}
