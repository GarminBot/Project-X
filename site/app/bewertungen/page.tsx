import type { Metadata } from "next";
import BewertungenAbschnitt from "@/components/Bewertungen";
import Markdown from "@/components/Markdown";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { leseBewertungen, zeigeBewertungen } from "@/lib/bewertungen";
import InstagramReihe from "@/components/InstagramReihe";
import { leseInstagram, zeigeInstagram } from "@/lib/instagram";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { Brotkrumen, JsonLd } from "@/components/Strukturdaten";
import { appAngaben } from "@/lib/metadaten";
import { bewertungsseitenDaten } from "@/lib/strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("bewertungen.md", "/bewertungen");
}

/**
 * Alle Bewertungen mit Text (Wunsch des Inhabers, 19.10.2026) — erreichbar
 * ueber das Siegel unten rechts auf der Startseite
 * (components/BewertungsHinweis.tsx) und den Link im Abschnitt dort.
 * Darunter, wie die Bewertungen entstehen (content/bewertungen.md). Unter
 * drei Bewertungen kein Schnitt — dieselbe Grenze wie auf der Startseite.
 * Kein Foto: Bewertungen brauchen keines.
 */
export default function BewertungenSeite() {
  const { kopf, text } = inhalt("bewertungen.md");
  const { teile } = abschnitte(text);
  const stand = leseBewertungen();
  // Die App mit Schnitt und Stimmen (lib/strukturdaten.ts) — nur, wenn die Seite die Bewertungen zeigt.
  const bewertungsDaten = bewertungsseitenDaten(appAngaben());
  // Darunter alle Instagram-Beitraege, die gezeigt werden duerfen (seit 20.10.2026, ab drei).
  const instagram = leseInstagram();
  return (
    <>
      <Brotkrumen pfad="/bewertungen" />
      {bewertungsDaten && <JsonLd daten={bewertungsDaten} />}
      <UnterseiteKopf kopf={kopf} />
      <section className="mx-auto w-full max-w-[1280px] px-5 pb-8 sm:px-8">
        {zeigeBewertungen(stand) ? <BewertungenAbschnitt stand={stand} /> : <p className="hebe max-w-[52ch] text-[18px] leading-[1.5] text-tinte">{kopf.leer}</p>}
        {zeigeInstagram(instagram) && <InstagramReihe stand={instagram} />}
      </section>
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-8 sm:px-8">
        {teile.map((t) => (
          <section key={t.titel} id={slug(t.titel)} className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
            <div className="mt-5 md:mt-0">
              <Markdown text={t.text} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
