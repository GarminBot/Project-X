import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("geraete.md", "/geraete");
}

/**
 * Oben die Tabelle mit Stand (die Einleitung der Datei), darunter ein
 * Absatz je Geraet mit einer Sprungliste, die am Laptop mitlaeuft. Keine
 * Logos — Garmin, WHOOP und Oura verlangen dafuer eine Freigabe; ein Text
 * mit Stand sagt mehr.
 */
export default function GeraeteSeite() {
  const { kopf, text } = inhalt("geraete.md");
  const { einleitung, teile } = abschnitte(text);
  return (
    <>
      <Brotkrumen pfad="/geraete" />
      <UnterseiteKopf kopf={kopf} foto="geraete" />
      <section className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-14 sm:px-8 sm:pt-20">
        <div className="hebe">
          <Markdown text={einleitung} />
        </div>
      </section>
      <section className="border-t border-linie">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-14">
          <nav aria-label="Abschnitte" className="hidden self-start md:sticky md:top-28 md:block">
            <ul className="space-y-2.5 text-[14px] text-grau">
              {teile.map((t) => (
                <li key={t.titel}>
                  <a href={`#${slug(t.titel)}`} className="link-nav">
                    {t.titel}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            {teile.map((t) => (
              <article key={t.titel} id={slug(t.titel)} className="hebe scroll-mt-24 border-b border-linie py-10 last:border-b-0">
                <h2 className="max-w-[28ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
                <div className="mt-5">
                  <Markdown text={t.text} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
