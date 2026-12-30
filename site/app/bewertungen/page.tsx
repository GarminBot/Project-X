import type { Metadata } from "next";
import BewertungenAbschnitt from "@/components/Bewertungen";
import Reihe from "@/components/Reihe";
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
      <section className="raum hell">
        <div className="breit">
          {zeigeBewertungen(stand) ? <BewertungenAbschnitt stand={stand} /> : <p className="hebe max-w-[52ch] text-[20px] font-medium leading-[1.5]">{kopf.leer}</p>}
          {zeigeInstagram(instagram) && <InstagramReihe stand={instagram} />}
        </div>
      </section>
      <div className="raum">
        <div className="breit">
          {teile.map((t) => (
            <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
          ))}
        </div>
      </div>
    </>
  );
}
