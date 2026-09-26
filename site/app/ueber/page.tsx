import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { FOTOS } from "@/lib/fotos";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("ueber.md", "/ueber");
}

/**
 * Sniixx Intelligence, Kuenten, der Text des Gruenders (sobald er da ist,
 * M9), der Kontakt aus content/kontakt.md — und die Bildnachweise: die
 * Fotos der Website kommen von Unsplash, die Namen und Aufnahmeorte aus
 * lib/fotos.ts, ein Name je Foto, auch wenn es in zwei Beschnitten vorliegt.
 */
export default function UeberSeite() {
  const { kopf, text } = inhalt("ueber.md");
  const { teile } = abschnitte(text);
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  const fotografen = [...new Map(Object.values(FOTOS).map((f) => [f.unsplash, f])).values()];
  return (
    <>
      <UnterseiteKopf kopf={kopf} foto="ueber" />
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-6 sm:px-8 sm:pt-10">
        {teile
          .filter((t) => t.text.trim().length > 0)
          .map((t) => (
            <section key={t.titel} id={slug(t.titel)} className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
              <div className="mt-5 md:mt-0">
                <Markdown text={t.text} />
              </div>
            </section>
          ))}
        {mail && (
          <section id="kontakt" className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">Kontakt</h2>
            <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.55] text-grau md:mt-0">
              Schreib an{" "}
              <a href={`mailto:${mail}`} className="link text-akzent">
                {mail}
              </a>
              {kontakt.hinweis ? `. ${kontakt.hinweis}` : "."} Wer ein Konto hat, sagt es dem Coach direkt — was dort nicht funktioniert, lese ich.
            </p>
          </section>
        )}
        <section id="bildnachweise" className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
          <h2 className="text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">Bildnachweise</h2>
          <div className="mt-5 max-w-[62ch] space-y-4 md:mt-0">
            <p className="text-[17px] leading-[1.55] text-grau">
              Die Screenshots stammen aus einem Demo-Konto mit erfundenen Daten. Die Fotos stammen von Unsplash und stehen unter der Unsplash-Lizenz; die Lizenz verlangt keine Namensnennung, wir nennen die Namen trotzdem. Alle Fotos sind in der Schweiz aufgenommen — der Ort steht so auf der jeweiligen Fotoseite.
            </p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-grau">
              {fotografen.map((f) => (
                <li key={f.unsplash}>
                  <a href={`https://unsplash.com/photos/${f.unsplash}`} rel="noreferrer" className="link text-tinte">
                    {f.fotograf}
                  </a>
                  , {f.ort}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}
