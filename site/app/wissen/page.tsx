import type { Metadata } from "next";
import Link from "next/link";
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
 * Die Liste der Wissensartikel. Ohne Artikel ein ehrlicher Satz statt einer
 * leeren Rubrik — und dann steht /wissen weder in der Fusszeile noch in der
 * Sitemap (lib/wissen.ts).
 */
export default function WissenSeite() {
  const liste = alleArtikel();
  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 pb-20 pt-14 sm:px-8 sm:pt-20">
      <header className="max-w-[62ch] space-y-5">
        <h1 className="auftritt text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[60px]">Wissen</h1>
        <p className="auftritt text-[18px] leading-[1.5] text-grau sm:text-[21px]">
          Was hinter einem Plan steht, der nachrechnet — aus dem Referenzdokument von Sniixx, jede Aussage mit der Regel, aus der sie kommt.
        </p>
      </header>
      {liste.length === 0 ? (
        <p className="mt-12 max-w-[62ch] text-[17px] leading-relaxed text-grau">Die ersten Artikel sind in Arbeit.</p>
      ) : (
        <ul className="mt-12 divide-y divide-linie border-y border-linie">
          {liste.map((a) => (
            <li key={a.slug} className="hebe py-7">
              <Link href={`/wissen/${a.slug}`} className="group block max-w-[70ch]">
                <p className="text-[14px] text-grau">{datumText(a.datum)}</p>
                <h2 className="mt-1 text-[24px] font-extrabold leading-[1.15] tracking-[-0.02em] text-tinte group-hover:text-akzent sm:text-[28px]">{a.titel}</h2>
                {a.beschreibung && <p className="mt-2 text-[17px] leading-relaxed text-grau">{a.beschreibung}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
