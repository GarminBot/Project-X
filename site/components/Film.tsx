import Markdown from "@/components/Markdown";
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
 * Der Knopf oben rechts startet das sichtbare Format (/bewegung.js, Punkt 6):
 * in Edge startete ein Klick aufs Titelbild nichts, nur das kleine Dreieck in
 * der Leiste — gemessen am 18.10.2026. Bis zum Start blendet das Skript die
 * Leiste aus; wird das Handy gedreht, uebernimmt das andere Format die Stelle.
 * Oben, weil unten rechts der Hinweis (Hinweis.tsx) beim ersten Besuch liegt
 * und unten links die Zeile des Titelbilds. Leise, nicht Signalrot: das
 * bleibt dem einen Weg ins Konto. Ohne Skript bleibt der Knopf versteckt, und
 * der Film laeuft ueber die Leiste des Browsers.
 *
 * Darunter der Film als Text (`text`, aus content/start/film.md): alles, was
 * er sagt, steht nur als Tafel im Bild — ohne Text kaeme ein Vorleser nicht
 * dran.
 */
export default function Film({ text, className = "" }: { text: string; className?: string }) {
  const name = `Der Sniixx-Film, ${FILM.sekunden} Sekunden, mit Ton`;
  return (
    <figure className={className}>
      <div className="film relative w-full max-w-[min(100%,calc(78svh*9/16))] overflow-clip rounded-[16px] border border-linie bg-nacht md:max-w-[min(100%,calc(85svh*16/9))]">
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
        <button type="button" className="nacht-text knopf knopf-leise absolute right-4 top-4 bg-nacht text-[15px] sm:right-6 sm:top-6" hidden>
          <span className="py-1">Film ansehen · {FILM.sekunden} s</span>
          <span aria-hidden="true" className="knopf-pfeil">
            <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor">
              <path d="M4.5 2.5v11l9-5.5z" />
            </svg>
          </span>
        </button>
      </div>
      <figcaption className="mt-3 text-[13px] text-grau">
        {FILM.sekunden} Sekunden, mit Ton. Die App-Ansichten im Film stammen aus dem Demo-Konto.
      </figcaption>
      <details className="mt-4 max-w-[62ch] border-t border-linie">
        <summary className="cursor-pointer list-none py-4 text-[15px] font-bold text-tinte [&::-webkit-details-marker]:hidden">Der Film als Text</summary>
        <div className="pb-4 [&_li]:text-[15px]">
          <Markdown text={text} />
        </div>
      </details>
    </figure>
  );
}
