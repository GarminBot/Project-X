import type { Metadata } from "next";
import Link from "next/link";
import Foto from "@/components/Foto";
import { UnterseiteKopf } from "@/components/Unterseite";
import { kanonisch } from "@/lib/app";
import { vorschau } from "@/lib/metadaten";
import { alleArtikel, datumText } from "@/lib/wissen";

export const metadata: Metadata = {
  title: "Wissen",
  description: "Trainingswissen aus dem Referenzdokument von Sniixx: Periodisierung, Zonen, Tapering, Erholung, Ernährung — jede Aussage mit ihrer Regel.",
  alternates: { canonical: kanonisch("/wissen") },
  openGraph: vorschau("/wissen"),
};

/**
 * Die Liste der Wissensartikel, im Raster der Website: zwei Karten je Zeile,
 * jede mit ihrem Foto (dasselbe wie im Kopf des Artikels, lib/wissenBild.ts).
 * Bis zum 13.10.2026 eine schmale Liste ohne Bild am linken Rand. Ohne
 * Artikel ein ehrlicher Satz statt einer leeren Rubrik — und dann steht
 * /wissen weder in der Fusszeile noch in der Sitemap (lib/wissen.ts).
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
          <ul className="grid gap-x-8 gap-y-14 md:grid-cols-2">
            {liste.map((a) => (
              <li key={a.slug} className="hebe">
                <Link href={`/wissen/${a.slug}`} className="group block">
                  <Foto name={a.foto} sizes="(min-width: 1280px) 600px, (min-width: 768px) 46vw, 100vw" className="aspect-[16/9] rounded-[16px]" />
                  <p className="mt-5 text-[14px] text-grau">{datumText(a.datum)}</p>
                  <h2 className="mt-1 text-[24px] font-extrabold leading-[1.15] tracking-[-0.02em] text-tinte group-hover:text-akzent sm:text-[28px]">{a.titel}</h2>
                  {a.beschreibung && <p className="mt-2 max-w-[62ch] text-[17px] leading-relaxed text-grau">{a.beschreibung}</p>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
