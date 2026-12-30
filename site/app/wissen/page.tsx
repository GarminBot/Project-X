import type { Metadata } from "next";
import ArtikelKarten from "@/components/ArtikelKarten";
import { UnterseiteKopf } from "@/components/Unterseite";
import { kanonisch } from "@/lib/app";
import { vorschau } from "@/lib/metadaten";
import { alleArtikel } from "@/lib/wissen";
import { Brotkrumen } from "@/components/Strukturdaten";

export const metadata: Metadata = {
  title: "Trainingswissen: Trainingsplan, Zonen, Tapering",
  description: "Trainingswissen von Sniixx: Periodisierung, Zonen, Tapering, Erholung, Ernährung — und wie die App damit plant.",
  alternates: { canonical: kanonisch("/wissen") },
  openGraph: vorschau("/wissen"),
};

/**
 * Die Liste der Wissensartikel: die neusten drei bis fuenf als Lamellen ueber
 * die ganze Breite, der Rest im Raster zu dritt, ohne Luecke in der letzten
 * Zeile. Jeder Artikel mit seinem Foto (dasselbe wie im Kopf des Artikels,
 * lib/wissenBild.ts), aus components/ArtikelKarten.tsx. Ohne Artikel ein
 * ehrlicher Satz statt einer leeren Rubrik — und dann steht /wissen weder im
 * Menue noch in der Fusszeile (lib/wissen.ts, menueSeiten).
 */
export default function WissenSeite() {
  const liste = alleArtikel();
  const gross = Math.min(liste.length, 3 + (liste.length % 3));
  return (
    <>
      <Brotkrumen pfad="/wissen" />
      <UnterseiteKopf
        kopf={{
          titel: "Wissen",
          untertitel: "Was hinter einem Plan steht, der nachrechnet: Periodisierung, Zonen, Tapering, Erholung, Ernährung — und wie Sniixx damit plant.",
        }}
      />
      {liste.length === 0 ? (
        <div className="breit raum">
          <p className="max-w-[62ch] text-[18px] leading-relaxed">Die ersten Artikel sind in Arbeit.</p>
        </div>
      ) : (
        <>
          <ArtikelKarten liste={liste.slice(0, gross)} lamellen mitText />
          {liste.length > gross && (
            <div className="raum hell">
              <div className="breit">
                <ArtikelKarten liste={liste.slice(gross)} />
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
