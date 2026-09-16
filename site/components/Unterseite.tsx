import type { Metadata } from "next";
import { kanonisch } from "@/lib/app";
import { inhalt, type Inhalt } from "@/lib/inhalte";

/**
 * Was alle Unterseiten teilen: Titel und Beschreibung aus dem Kopf der
 * Textdatei, die kanonische Adresse, und der Seitenkopf mit grosser
 * Ueberschrift und Untertitel in Leseweite.
 */
export function unterseiteMetadata(datei: string, pfad: string): Metadata {
  const { kopf } = inhalt(datei);
  return {
    // seitentitel fuer den Browser-Tab, wenn die Ueberschrift ein Satz ist
    // ("Ein Preis, zwei Laufzeiten." liest sich im Tab nicht als Seitenname).
    title: kopf.seitentitel || kopf.titel || pfad,
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: kanonisch(pfad) },
  };
}

export function UnterseiteKopf({ kopf }: { kopf: Inhalt["kopf"] }) {
  return (
    <header className="mx-auto w-full max-w-[1200px] px-5 pb-10 pt-12 sm:px-8 sm:pb-14 sm:pt-16">
      <div className="max-w-[62ch] space-y-4">
        <h1 className="hyphens-auto text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[52px]">{kopf.titel}</h1>
        {kopf.untertitel && <p className="text-[18px] leading-[1.5] text-grau sm:text-[20px]">{kopf.untertitel}</p>}
      </div>
    </header>
  );
}
