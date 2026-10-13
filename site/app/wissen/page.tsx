import type { Metadata } from "next";
import ArtikelKarten from "@/components/ArtikelKarten";
import { UnterseiteKopf } from "@/components/Unterseite";
import { kanonisch } from "@/lib/app";
import { vorschau } from "@/lib/metadaten";
import { alleArtikel } from "@/lib/wissen";

export const metadata: Metadata = {
  title: "Wissen",
  description: "Trainingswissen aus dem Referenzdokument von Sniixx: Periodisierung, Zonen, Tapering, Erholung, Ernährung — jede Aussage mit ihrer Regel.",
  alternates: { canonical: kanonisch("/wissen") },
  openGraph: vorschau("/wissen"),
};

/**
 * Die Liste der Wissensartikel, im Raster der Website: zwei Karten je Zeile,
 * jede mit ihrem Foto (dasselbe wie im Kopf des Artikels, lib/wissenBild.ts).
 * Bis zum 13.10.2026 eine schmale Liste ohne Bild am linken Rand. Die Karte
 * ist dieselbe wie auf der Startseite und unter jedem Artikel
 * (components/ArtikelKarten.tsx). Ohne Artikel ein ehrlicher Satz statt einer
 * leeren Rubrik — und dann steht /wissen weder im Menue noch in der
 * Fusszeile (lib/wissen.ts, menueSeiten).
 */
export default function WissenSeite() {
  const liste = alleArtikel();
  return (
    <>
      <UnterseiteKopf
        kopf={{
          titel: "Wissen",
          untertitel: "Was hinter einem Plan steht, der nachrechnet — aus dem Referenzdokument von Sniixx, jede Aussage mit der Regel, aus der sie kommt.",
        }}
      />
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-20 sm:px-8">
        {liste.length === 0 ? (
          <p className="max-w-[62ch] text-[17px] leading-relaxed text-grau">Die ersten Artikel sind in Arbeit.</p>
        ) : (
          <ArtikelKarten liste={liste} />
        )}
      </div>
    </>
  );
}
