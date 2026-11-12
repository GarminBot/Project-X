import type { Metadata } from "next";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import SportKarten from "@/components/SportKarten";
import { Brotkrumen } from "@/components/Strukturdaten";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { SPORT_PFAD, sportSeiten } from "@/lib/sportarten";
import { ZAHLEN } from "@/lib/zahlen";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("trainingsplan.md", SPORT_PFAD);
}

/**
 * Die Übersicht der Sportarten (seit dem 12.11.2026): oben Titel und ein
 * Satz aus content/trainingsplan.md, darunter je Sportart der App eine Karte
 * auf ihre Seite (content/sportarten/, lib/sportarten.ts), danach, was für
 * alle gilt. Ohne Foto im Kopf: die neun Karten sind das Bild der Seite.
 *
 * Erreichbar über die Kacheln der Startseite („Für wen“) und die Fusszeile.
 */
export default function SportartenSeite() {
  const { kopf, text } = inhalt("trainingsplan.md");
  const { teile } = abschnitte(text);
  const liste = sportSeiten();
  return (
    <>
      <Brotkrumen pfad={SPORT_PFAD} />
      <UnterseiteKopf kopf={kopf} />
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-16 sm:px-8 sm:pb-24">
        <SportKarten liste={liste} />
      </div>
      {teile.map((t) => (
        <section key={t.titel} className="border-t border-linie">
          <div className="mx-auto grid w-full max-w-[1280px] gap-6 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
            <h2 className="hebe max-w-[18ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">{t.titel}</h2>
            <div className="hebe">
              <Markdown text={t.text} />
            </div>
          </div>
        </section>
      ))}
      <section className="border-t border-linie">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="hebe max-w-[62ch] space-y-5">
            <p className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-tinte sm:text-[30px]">Probier es mit deiner Sportart aus.</p>
            <p className="text-[17px] leading-[1.55] text-grau">Ohne Karte. Die Probezeit beginnt, wenn die Einrichtung fertig ist.</p>
            <Knopf href={registrierenUrl()}>{ZAHLEN.probezeit_tage} Tage kostenlos testen</Knopf>
          </div>
        </div>
      </section>
    </>
  );
}
