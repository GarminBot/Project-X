import type { Metadata } from "next";
import Foto from "./Foto";
import { kanonisch } from "@/lib/app";
import type { FotoName } from "@/lib/fotos";
import { inhalt, type Inhalt } from "@/lib/inhalte";
import { vorschau } from "@/lib/metadaten";

/**
 * Was alle Unterseiten teilen: Titel und Beschreibung aus dem Kopf der
 * Textdatei, die kanonische Adresse, und der Seitenkopf — mit Foto als
 * Band, ueber dem der Titel steht (Funktionen, Geraete, Wissenschaft, Ueber),
 * oder ohne Foto als grosse Ueberschrift in Leseweite (Preise, FAQ). Ein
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

export function UnterseiteKopf({ kopf, foto }: { kopf: Inhalt["kopf"]; foto?: FotoName }) {
  if (foto) {
    return (
      <header className="relative overflow-hidden">
        <Foto name={foto} schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="zoom-langsam" />
        <div className="nacht-text ueber-foto mx-auto flex min-h-[440px] w-full max-w-[1280px] flex-col justify-end px-5 pb-12 pt-36 sm:min-h-[540px] sm:px-8 sm:pb-16">
          <div className="max-w-[62ch]">
            <h1 className="auftritt hyphens-auto text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[64px]">{kopf.titel}</h1>
            {kopf.untertitel && (
              <p className="auftritt mt-5 max-w-[52ch] text-[18px] leading-[1.45] text-tinte/85 sm:text-[21px]" style={VERZUG(100)}>
                {kopf.untertitel}
              </p>
            )}
          </div>
        </div>
      </header>
    );
  }
  return (
    <header className="mx-auto w-full max-w-[1280px] px-5 pb-10 pt-14 sm:px-8 sm:pb-14 sm:pt-20">
      <div className="max-w-[62ch] space-y-5">
        <h1 className="auftritt hyphens-auto text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[60px]">{kopf.titel}</h1>
        {kopf.untertitel && (
          <p className="auftritt text-[18px] leading-[1.5] text-grau sm:text-[21px]" style={VERZUG(100)}>
            {kopf.untertitel}
          </p>
        )}
      </div>
    </header>
  );
}
