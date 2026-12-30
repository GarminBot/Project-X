import type { Metadata } from "next";
import Foto from "./Foto";
import { kanonisch } from "@/lib/app";
import type { FotoName } from "@/lib/fotos";
import { inhalt, type Inhalt } from "@/lib/inhalte";
import { vorschau } from "@/lib/metadaten";

/**
 * Was alle Unterseiten teilen: Titel und Beschreibung aus dem Kopf der
 * Textdatei, die kanonische Adresse, und der Seitenkopf.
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

/**
 * Die Lesespalte der Wissensartikel: EINE Spalte in der Mitte, Text und
 * Fusszeile darin. Rund 70 Zeichen bei 17 px (688 px Text plus Rand).
 * Bis zum 13.10.2026 stand der Artikel links im Raster der Website, und
 * rechts blieb die halbe Seite leer.
 */
export const LESESPALTE = "mx-auto w-full max-w-[47rem] px-5 sm:px-8";

/**
 * Breiten der Teko 700 in Hundertstel em, im Browser gemessen (30.12.2026).
 * Geschaetzt mit einem Mittelwert lief „Impressum“ am Handy ueber den Rand.
 */
const BREITEN: [number, string][] = [
  [20, " "],
  [26, ":.,I"],
  [34, "1-"],
  [44, "L7TFE"],
  [48, "JZ23?S69"],
  [51, "CGP058R4«»"],
  [54, "BOQUXYÖÜDKNVAÄ"],
  [63, "H–&"],
  [67, "M"],
  [84, "W—"],
];
const breite = (text: string) => [...text.toUpperCase()].reduce((summe, z) => summe + (BREITEN.find(([, zeichen]) => zeichen.includes(z))?.[0] ?? 54), 0) / 100;

/** Die schmalste Spalte (in em), in der ein Titel in hoechstens `zeilen` Zeilen steht. */
function schmalste(titel: string, zeilen: number): number {
  // Getrennt wird am Leerschlag und nach dem Bindestrich, wie im Browser.
  const teile = titel.split(/(?<=\s)|(?<=-)/);
  const breit = (von: number, bis: number) => breite(teile.slice(von, bis).join("").trimEnd());
  for (let platz = Math.max(...teile.map((t) => breite(t.trimEnd()))); ; platz += 0.05) {
    let anzahl = 1;
    let von = 0;
    for (let i = 1; i <= teile.length; i++) {
      if (breit(von, i) > platz + 0.001) {
        anzahl++;
        von = i - 1;
      }
    }
    if (anzahl <= zeilen) return platz;
  }
}

/**
 * Wie gross der Titel steht, in vw: er soll quer ueber den Schnitt laufen und
 * in hoechstens zwei Zeilen passen, am Handy in vier. „Wissen“ und ein
 * Artikeltitel mit 60 Zeichen brauchen dafuer verschiedene Groessen.
 */
function titelMasse(titel: string, kurz: boolean): React.CSSProperties {
  const passend = (platz: number, zeilen: number, hoechstens: number) => Math.min(hoechstens, platz / schmalste(titel, zeilen)).toFixed(2);
  return {
    "--quer": passend(88, kurz ? 1 : 2, kurz ? 18 : 10.5),
    "--hoch": passend(87, kurz ? 2 : 4, kurz ? 25 : 15),
  } as React.CSSProperties;
}

/**
 * Der Kopf jeder Unterseite, im selben Schnitt wie die Startseite: links
 * schwarz, mit Foto, wo die Seite ein Motiv hat, rechts weiss mit dem Satz
 * dazu. Der Titel laeuft quer darueber und kehrt sich an der Kante um
 * (globals.css, .seitenkopf). Kurze Titel stehen mitten auf dem Schnitt,
 * lange beginnen links. Ohne Foto ist der Kopf flacher: Preise und Fragen
 * haben kein Motiv, und ein Foto ohne Aussage waere Fuellung.
 *
 * Das Foto fuellt nur die schwarze Haelfte: so reichen auch die Fotos der
 * Sportarten, die hoechstens 800 px breit sind.
 */
export function UnterseiteKopf({
  kopf,
  foto,
  oben,
  angebot = false,
  children,
}: {
  kopf: Pick<Inhalt["kopf"], string>;
  foto?: FotoName;
  /** Eine Zeile ueber dem Untertitel, z. B. „Wissen · 12. Oktober 2026“. */
  oben?: React.ReactNode;
  /** Der Untertitel nennt die Probezeit als Angebot (/bewegung.js, Aktionscode). */
  angebot?: boolean;
  /** Unter dem Untertitel: ein Knopf, ein Hinweis. */
  children?: React.ReactNode;
}) {
  const kurz = kopf.titel.length <= 20;
  return (
    <header className={["seitenkopf", foto ? "" : "seitenkopf-flach", kurz ? "seitenkopf-mitte" : ""].filter(Boolean).join(" ")}>
      <div className="seitenkopf-buehne">{foto && <Foto name={foto} sofort schleier="stark" sizes="(min-width: 768px) 57vw, 60vw" bildKlasse="zoom-langsam" />}</div>
      <h1 className="auftritt" style={titelMasse(kopf.titel, kurz)}>
        {kopf.titel}
      </h1>
      {(oben || kopf.untertitel || children) && (
        <div className="seitenkopf-text">
          {oben && <small>{oben}</small>}
          {kopf.untertitel && <p data-angebot={angebot || undefined}>{kopf.untertitel}</p>}
          {children}
        </div>
      )}
    </header>
  );
}
