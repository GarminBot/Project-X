import type { Metadata } from "next";
import Foto from "./Foto";
import { kanonisch } from "@/lib/app";
import type { FotoName } from "@/lib/fotos";
import { inhalt, type Inhalt } from "@/lib/inhalte";
import { vorschau } from "@/lib/metadaten";

/**
 * Was alle Unterseiten teilen: Titel und Beschreibung aus dem Kopf der
 * Textdatei, die kanonische Adresse, und der Seitenkopf — mit Foto als
 * Band, ueber dem der Titel steht (Funktionen, Geraete, Wissenschaft, Ueber,
 * jeder Wissensartikel), oder ohne Foto als grosse Ueberschrift in Leseweite
 * (Preise, FAQ, die Uebersicht /wissen). Ein
 * Foto bekommt, wer ein Motiv hat; Preise und Fragen haben keines, und ein
 * Foto ohne Aussage waere Fuellung.
 */
export function unterseiteMetadata(datei: string, pfad: string): Metadata {
  const { kopf } = inhalt(datei);
  return {
    // seitentitel fuer den Browser-Tab, wenn die Ueberschrift ein Satz ist
    // ("Ein Preis, zwei Laufzeiten." liest sich im Tab nicht als Seitenname).
    title: kopf.seitentitel || kopf.titel || pfad,
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: kanonisch(pfad) },
    openGraph: vorschau(pfad),
  };
}

const VERZUG = (ms: number) => ({ "--verzug": `${ms}ms` }) as React.CSSProperties;

/**
 * Die Lesespalte der Wissensartikel: EINE Spalte in der Mitte, Kopf, Text
 * und Fusszeile darin. Rund 70 Zeichen bei 17 px (688 px Text plus Rand).
 * Bis zum 13.10.2026 stand der Artikel links im Raster der Website, und
 * rechts blieb die halbe Seite leer.
 */
export const LESESPALTE = "mx-auto w-full max-w-[47rem] px-5 sm:px-8";

export function UnterseiteKopf({
  kopf,
  foto,
  oben,
  lesespalte = false,
  angebot = false,
}: {
  kopf: Inhalt["kopf"];
  foto?: FotoName;
  /** Eine Zeile ueber dem Titel, z. B. „Wissen · 12. Oktober 2026“. */
  oben?: React.ReactNode;
  /** Titel in der Lesespalte statt links im Raster — fuer Artikel, deren Text darunter in der Mitte steht. */
  lesespalte?: boolean;
  /** Der Untertitel nennt die Probezeit als Angebot (/bewegung.js, Aktionscode). */
  angebot?: boolean;
}) {
  if (foto) {
    return (
      <header className="relative overflow-clip">
        <Foto name={foto} schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="zoom-langsam" />
        <div
          className={[
            "nacht-text ueber-foto flex min-h-[340px] flex-col justify-end pb-9 pt-28 sm:min-h-[400px] sm:pb-12",
            lesespalte ? LESESPALTE : "mx-auto w-full max-w-[1280px] px-5 sm:px-8",
          ].join(" ")}
        >
          <div className={lesespalte ? "" : "max-w-[62ch]"}>
            {oben && <div className="auftritt mb-4 text-[14px] text-tinte/80">{oben}</div>}
            <h1
              className={[
                "auftritt titel-seite hyphens-auto text-tinte",
              ].join(" ")}
            >
              {kopf.titel}
            </h1>
            {kopf.untertitel && (
              <p data-angebot={angebot || undefined} className="auftritt mt-4 max-w-[52ch] text-[16px] leading-[1.45] text-tinte/85 sm:text-[18px]" style={VERZUG(100)}>
                {kopf.untertitel}
              </p>
            )}
          </div>
        </div>
      </header>
    );
  }
  return (
    <header className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-10 sm:px-8 sm:pb-10 sm:pt-14">
      <div className="max-w-[62ch] space-y-4">
        <h1 className="auftritt titel-seite hyphens-auto text-tinte">{kopf.titel}</h1>
        {kopf.untertitel && (
          <p data-angebot={angebot || undefined} className="auftritt text-[16px] leading-[1.5] text-grau sm:text-[18px]" style={VERZUG(100)}>
            {kopf.untertitel}
          </p>
        )}
      </div>
    </header>
  );
}
