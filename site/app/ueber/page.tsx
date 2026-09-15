import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("ueber.md", "/ueber");
}

/**
 * Sniixx Intelligence, Kuenten, der Text des Gruenders (sobald er da ist,
 * M9), der Kontakt aus content/kontakt.md.
 */
export default function UeberSeite() {
  const { kopf, text } = inhalt("ueber.md");
  const { teile } = abschnitte(text);
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  return (
    <>
      <UnterseiteKopf kopf={kopf} />
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-8 sm:px-8">
        {teile
          .filter((t) => t.text.trim().length > 0)
          .map((t) => (
            <section key={t.titel} id={slug(t.titel)} className="scroll-mt-6 border-t border-linie py-10 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 className="max-w-[20ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px]">{t.titel}</h2>
              <div className="mt-4 md:mt-0">
                <Markdown text={t.text} />
              </div>
            </section>
          ))}
        {mail && (
          <section id="kontakt" className="border-t border-linie py-10 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px]">Kontakt</h2>
            <p className="mt-4 max-w-[62ch] text-[17px] leading-[1.55] text-grau md:mt-0">
              Schreib an{" "}
              <a href={`mailto:${mail}`} className="text-akzent underline decoration-linie underline-offset-[3px] hover:decoration-current">
                {mail}
              </a>
              {kontakt.hinweis ? `. ${kontakt.hinweis}` : "."} Wer ein Konto hat, sagt es dem Coach direkt — was dort nicht funktioniert, lese ich.
            </p>
          </section>
        )}
      </div>
    </>
  );
}
