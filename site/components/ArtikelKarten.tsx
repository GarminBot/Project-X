import Link from "next/link";
import Foto from "./Foto";
import { datumText, type Artikel } from "@/lib/wissen";

/**
 * Die Karten der Wissensartikel — EINE Karte fuer die Uebersicht /wissen,
 * den Abschnitt „Aus dem Wissen“ auf der Startseite und „Weiterlesen“ unter
 * jedem Artikel: das Foto (dasselbe wie im Kopf des Artikels,
 * lib/wissenBild.ts), Datum, Titel, Beschreibung; die ganze Karte ist der Link.
 *
 * `reihe` ist eine Zeile von hoechstens drei (Startseite, Weiterlesen): drei
 * Karten stehen nebeneinander, eine oder zwei je in der halben Breite — eine
 * einzelne Karte ueber die ganze Breite waere ein Foto so hoch wie der
 * Bildschirm. Ohne `reihe` (die Uebersicht) immer zwei je Zeile.
 *
 * `ebene` ist die Ueberschrift der Karte: h2 auf /wissen, wo sie direkt unter
 * dem Seitentitel stehen, h3 unter einer Abschnittsueberschrift.
 *
 * Hoechstens die Fassung mit 1400 px: am Laptop ist eine Karte hoechstens
 * 600 px breit (bei doppelter Pixeldichte 1200), auf dem Handy so breit wie
 * der Bildschirm (430 px, bei dreifacher Dichte 1290). Die 2000er-Fassung
 * braucht keine Karte — angeboten zaehlte sie trotzdem ins Budget der
 * Startseite (tests/fotos.test.mjs).
 */
const KARTE_BIS_BREITE = 1400;

export default function ArtikelKarten({ liste, reihe = false, ebene = 2, klein = false }: { liste: Artikel[]; reihe?: boolean; ebene?: 2 | 3; klein?: boolean }) {
  if (liste.length === 0) return null;
  // Die Startseite seit dem 01.12.2026: kleine Karten — am Handy Bild links,
  // Titel rechts; ab md drei nebeneinander. Dasselbe Foto wie im Artikel.
  if (klein) {
    const Klein = ebene === 3 ? "h3" : "h2";
    return (
      <ul className="staffel grid gap-4 md:grid-cols-3 md:gap-6">
        {liste.map((a) => (
          <li key={a.slug} className="hebe">
            <Link href={`/wissen/${a.slug}`} className="group grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-4 md:block">
              <Foto name={a.foto} bisBreite={800} sizes="(min-width: 1280px) 390px, (min-width: 768px) 30vw, 104px" className="aspect-[4/3] rounded-[10px] md:aspect-[16/9]" />
              <div>
                <p className="text-[13px] text-grau md:mt-3">{datumText(a.datum)}</p>
                <Klein className="mt-0.5 text-[17px] font-extrabold leading-[1.2] tracking-[-0.015em] text-tinte group-hover:text-akzent">{a.titel}</Klein>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  const drei = reihe && liste.length >= 3;
  const Titel = ebene === 3 ? "h3" : "h2";
  return (
    <ul className={["staffel grid gap-x-8 gap-y-14 md:grid-cols-2", drei ? "lg:grid-cols-3" : ""].join(" ")}>
      {liste.map((a) => (
        <li key={a.slug} className="hebe">
          <Link href={`/wissen/${a.slug}`} className="group block">
            <Foto
              name={a.foto}
              bisBreite={KARTE_BIS_BREITE}
              sizes={drei ? "(min-width: 1280px) 390px, (min-width: 1024px) 30vw, (min-width: 768px) 46vw, 100vw" : "(min-width: 1280px) 600px, (min-width: 768px) 46vw, 100vw"}
              className="aspect-[16/9] rounded-[16px]"
            />
            <p className="mt-5 text-[14px] text-grau">{datumText(a.datum)}</p>
            <Titel
              className={[
                "mt-1 font-extrabold leading-[1.15] tracking-[-0.02em] text-tinte group-hover:text-akzent",
                drei ? "text-[22px] sm:text-[24px]" : "text-[24px] sm:text-[28px]",
              ].join(" ")}
            >
              {a.titel}
            </Titel>
            {a.beschreibung && <p className={["mt-2 max-w-[62ch] leading-relaxed text-grau", drei ? "text-[16px]" : "text-[17px]"].join(" ")}>{a.beschreibung}</p>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
