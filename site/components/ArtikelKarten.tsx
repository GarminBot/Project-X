import Link from "next/link";
import Foto from "./Foto";
import { datumText, type Artikel } from "@/lib/wissen";

/**
 * Die Karten der Wissensartikel — EINE Karte fuer die Uebersicht /wissen,
 * den Abschnitt „Aus dem Wissen“ auf der Startseite und „Weiterlesen“ unter
 * jedem Artikel: das Foto (dasselbe wie im Kopf des Artikels,
 * lib/wissenBild.ts), Datum, Titel, Beschreibung; die ganze Karte ist der Link.
 *
 * `lamellen` (Startseite, „Weiterlesen“, der Anfang von /wissen): je Artikel
 * eine Zeile ueber die ganze Breite, das Foto als Streifen im Winkel der Seite,
 * dieselbe Form wie die Sportarten (globals.css, .lamellen), hier links statt
 * rechts. Ohne `lamellen` das Raster der Uebersicht, drei je Zeile.
 * `mitText` (nur /wissen) setzt am Laptop die Beschreibung dazu; auf dem Handy
 * ist neben dem Foto kein Platz dafuer.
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

export default function ArtikelKarten({ liste, ebene = 2, lamellen = false, mitText = false }: { liste: Artikel[]; ebene?: 2 | 3; lamellen?: boolean; mitText?: boolean }) {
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
              {mitText && a.beschreibung && <p>{a.beschreibung}</p>}
              <small>{datumText(a.datum)}</small>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="staffel artikel-karten">
      {liste.map((a) => (
        <li key={a.slug} className="hebe">
          <Link href={`/wissen/${a.slug}`} className="kachel">
            <Foto name={a.foto} bisBreite={KARTE_BIS_BREITE} sizes="(min-width: 1024px) 31vw, (min-width: 768px) 46vw, 100vw" />
            <Titel>{a.titel}</Titel>
            {a.beschreibung && <p>{a.beschreibung}</p>}
            <small>{datumText(a.datum)}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
