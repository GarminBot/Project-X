import type { Metadata } from "next";
import Knopf from "@/components/Knopf";
import Reihe from "@/components/Reihe";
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
 * Satz aus content/trainingsplan.md, darunter je Sportart der App ein Streifen
 * auf ihre Seite (content/sportarten/, lib/sportarten.ts), danach, was für
 * alle gilt. Ohne Foto im Kopf: die neun Streifen sind das Bild der Seite.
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
      <SportKarten liste={liste} />
      <div className="raum hell">
        <div className="breit">
          {teile.map((t) => (
            <Reihe key={t.titel} titel={t.titel} text={t.text} />
          ))}
        </div>
      </div>
      <section className="raum">
        <div className="breit">
          <h2 className="hebe titel-riese">Probier es mit deiner Sportart aus.</h2>
          <div className="hebe achse mt-8">
            <p className="text-[18px] leading-[1.5]">Ohne Karte. Die Probezeit beginnt, wenn die Einrichtung fertig ist.</p>
            <Knopf href={registrierenUrl()} className="ml-[6px] mt-7">
              {ZAHLEN.probezeit_tage} Tage kostenlos testen
            </Knopf>
          </div>
        </div>
      </section>
    </>
  );
}
