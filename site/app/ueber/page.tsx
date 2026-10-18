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
 * Sniixx Intelligence, der Text des Gruenders (sobald er da ist, M9), der
 * Kontakt aus content/kontakt.md — und die Bildnachweise. Name und Anschrift
 * des Inhabers stehen nur in den Rechtstexten (tests/inhaber.test.mjs).
 *
 * Bildnachweise ohne Namen (Entscheid des Inhabers, 18.10.2026: „namen raus.
 * braucht es nicht, sagen dass wir von unsplash nehmen ist gut"). Die
 * Unsplash-Lizenz verlangt keine Namensnennung; Fotograf, Ort und Foto-ID
 * jedes Bildes bleiben als Nachweis in lib/fotos.ts und public/fotos/QUELLEN.md.
 */
export default function UeberSeite() {
  const { kopf, text } = inhalt("ueber.md");
  const { teile } = abschnitte(text);
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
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
          <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.55] text-grau md:mt-0">
            Die Screenshots stammen aus einem Demo-Konto mit erfundenen Daten. Die Fotos stammen von{" "}
            <a href="https://unsplash.com" rel="noreferrer" className="link text-tinte">
              Unsplash
            </a>{" "}
            und stehen unter der Unsplash-Lizenz. Alle sind in der Schweiz aufgenommen.
          </p>
        </section>
      </div>
    </>
  );
}
