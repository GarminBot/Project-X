import { FILM } from "@/lib/film";

/**
 * Der Film (lib/film.ts): zwei <video>, eines je Format, sichtbar je nach
 * Breite. Das Video selbst laedt erst, wenn jemand auf Abspielen drueckt
 * (preload="none") — die rund 10 MB kostet nur, wer den Film sehen will.
 *
 * Die Titelbilder laedt der Browser beide, auch das des versteckten Formats
 * (gemessen in Chromium, 18.10.2026). Bewusst so: sie sind klein (zusammen
 * unter 80 KB, tests/film.test.mjs) und stehen auch ohne Skript da.
 *
 * Bedient wird er mit der Leiste des Browsers — einen eigenen Knopf gibt es
 * nicht mehr (Fynn, 19.10.2026: „den button braucht es nicht“). /bewegung.js
 * (Punkt 6) laesst einen Klick aufs Titelbild den Film starten (in Edge tat
 * das sonst nur das kleine Dreieck), haelt das andere Format an und laesst
 * beim Drehen des Handys das andere Format uebernehmen.
 *
 * Von Rand zu Rand (Fynn, 22.12.2026: „füge das video etwas anderst ein, so ist
 * es viel zu klein“; vorher hoechstens 720 px quer und 52 svh hoch). Nie hoeher
 * als der Bildschirm unter der Kopfzeile, sonst laege die Leiste zum Abspielen
 * unter dem Rand. Wird er dadurch schmaler, steht er mittig (19.10.2026).
 *
 * Unter dem Film steht nichts. Eine Textfassung gab es kurz ("Der Film als
 * Text") — Fynn, 19.10.2026: „nimm ‚der film als text‘ raus“. Die
 * Bildunterschrift („68 Sekunden, mit Ton. Die App-Ansichten … Demo-Konto.“)
 * ebenso — Fynn, 20.10.2026: „nimm die ganze zeile raus“. Vorleser hoeren den
 * Namen des Videos, mit Laenge und Ton.
 */
export default function Film({ className = "" }: { className?: string }) {
  const name = `Der Sniixx-Film, ${FILM.sekunden} Sekunden, mit Ton`;
  return (
    <figure className={["mx-auto w-full max-w-[min(100%,calc((100svh-64px)*9/16))] md:max-w-[min(100%,calc((100svh-64px)*16/9))]", className].join(" ")}>
      <div className="film relative w-full overflow-clip bg-nacht">
        <video
          className="block aspect-[9/16] w-full md:hidden"
          controls
          preload="none"
          playsInline
          width={FILM.hoch.breite}
          height={FILM.hoch.hoehe}
          poster={FILM.hoch.titel}
          aria-label={`${name}, Hochformat`}
        >
          <source src={FILM.hoch.video} type="video/mp4" />
        </video>
        <video
          className="hidden aspect-video w-full md:block"
          controls
          preload="none"
          playsInline
          width={FILM.quer.breite}
          height={FILM.quer.hoehe}
          poster={FILM.quer.titel}
          aria-label={`${name}, Querformat`}
        >
          <source src={FILM.quer.video} type="video/mp4" />
        </video>
      </div>
    </figure>
  );
}
