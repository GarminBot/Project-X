import { FOTOS, type FotoName } from "@/lib/fotos";

/**
 * Ein Foto aus public/fotos, in jeder Breite, die das Manifest kennt: AVIF
 * zuerst, WebP als Rueckfall, der Browser waehlt nach `sizes`. Beschnitt und
 * Bildfokus kommen aus lib/fotos.ts (erzeugt vom Foto-Werkzeug), der Rahmen
 * (.foto) beschneidet, `schleier` legt den Verlauf fuer Text darueber.
 *
 * `hoch` nennt eine zweite Fassung desselben Fotos fuer schmale Bildschirme
 * (Handy: Hochformat statt Breitbild) — Art Direction ueber <source media>,
 * nicht ueber CSS-Beschnitt, damit auf dem Handy der Laeufer im Bild bleibt.
 *
 * `bisBreite` laesst die groesseren Fassungen weg, wo das Foto nie so breit
 * gezeigt wird (die Karten der Wissensartikel): sonst bietet die Seite eine
 * Fassung an, die keine Anzeige braucht — und tests/fotos.test.mjs rechnet
 * sie ins Budget. Die kleinste Fassung bleibt immer.
 *
 * Kein next/image: statischer Export ohne Bildoptimierung; die Groessen sind
 * beim Bauen erzeugt, was mehr Kontrolle gibt als ein Optimierer zur Laufzeit.
 */
export default function Foto({
  name,
  hoch,
  sizes = "100vw",
  sofort = false,
  schleier,
  className = "",
  bildKlasse = "",
  bisBreite,
}: {
  name: FotoName;
  hoch?: FotoName;
  sizes?: string;
  sofort?: boolean;
  schleier?: "unten" | "links" | "stark";
  className?: string;
  bildKlasse?: string;
  bisBreite?: number;
}) {
  const f = FOTOS[name];
  // Das Manifest fuehrt die Breiten absteigend; ueber `bisBreite` faellt alles weg ausser der kleinsten.
  const breiten = (n: FotoName): readonly number[] => {
    const alle = FOTOS[n].breiten;
    const passend = bisBreite ? alle.filter((b) => b <= bisBreite) : alle;
    return passend.length > 0 ? passend : alle.slice(-1);
  };
  const quellen = (n: FotoName, typ: "avif" | "webp") => breiten(n).map((b) => `/fotos/${n}-${b}.${typ} ${b}w`).join(", ");
  const groesste = breiten(name)[0];
  // "unten" fuer Beschriftungen am Fussrand (Kacheln), "stark" fuer Titel und
  // Absaetze ueber dem ganzen Bild (Hero, Schluss, Koepfe der Unterseiten).
  const schleierKlasse = schleier === "unten" ? "schleier" : schleier === "links" ? "schleier-links" : schleier === "stark" ? "schleier-stark" : "";
  return (
    <div className={`foto ${schleierKlasse} ${className}`}>
      <picture>
        {hoch && <source media="(max-width: 767px)" type="image/avif" srcSet={quellen(hoch, "avif")} sizes={sizes} />}
        {hoch && <source media="(max-width: 767px)" type="image/webp" srcSet={quellen(hoch, "webp")} sizes={sizes} />}
        <source type="image/avif" srcSet={quellen(name, "avif")} sizes={sizes} />
        <img
          src={`/fotos/${name}-${groesste}.webp`}
          srcSet={quellen(name, "webp")}
          sizes={sizes}
          alt={f.alt}
          width={groesste}
          height={Math.round(groesste / f.seiten)}
          loading={sofort ? "eager" : "lazy"}
          fetchPriority={sofort ? "high" : undefined}
          decoding="async"
          style={{ objectPosition: f.fokus }}
          className={bildKlasse}
        />
      </picture>
    </div>
  );
}
