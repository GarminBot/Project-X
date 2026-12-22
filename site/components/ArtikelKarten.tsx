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
 * `lamellen` ist die Startseite (seit dem 22.12.2026): je Artikel eine Zeile
 * ueber die ganze Breite, das Foto als Streifen im Winkel der Seite — dieselbe
 * Form wie die Sportarten (globals.css, .lamellen), hier links statt rechts.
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

export default function ArtikelKarten({ liste, reihe = false, ebene = 2, lamellen = false }: { liste: Artikel[]; reihe?: boolean; ebene?: 2 | 3; lamellen?: boolean }) {
  if (liste.length === 0) return null;
  const Titel = ebene === 3 ? "h3" : "h2";
  if (lamellen) {
    return (
      <ul className="lamellen lamellen-artikel">
        {liste.map((a) => (
          <li key={a.slug}>
            <div className="lamelle">
              <Foto name={a.foto} bisBreite={KARTE_BIS_BREITE} sizes="(min-width: 768px) 46vw, 50vw" />
            </div>
            <div>
              <Titel>
                <Link href={`/wissen/${a.slug}`}>{a.titel}</Link>
              </Titel>
              <small>{datumText(a.datum)}</small>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  const drei = reihe && liste.length >= 3;
  return (
    <ul className={["staffel grid gap-x-8 gap-y-14 md:grid-cols-2", drei ? "lg:grid-cols-3" : ""].join(" ")}>
      {liste.map((a) => (
        <li key={a.slug} className="hebe">
          <Link href={`/wissen/${a.slug}`} className="group block">
            <Foto
              name={a.foto}
              bisBreite={KARTE_BIS_BREITE}
              sizes={drei ? "(min-width: 1600px) 490px, (min-width: 1024px) 30vw, (min-width: 768px) 46vw, 100vw" : "(min-width: 1600px) 750px, (min-width: 768px) 46vw, 100vw"}
              className="aspect-[16/9] rounded-[4px]"
            />
            <p className="mt-5 text-[14px] text-grau">{datumText(a.datum)}</p>
            <Titel
              className={[
                "mt-1 font-semibold leading-[1.15] text-tinte group-hover:text-akzent",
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
