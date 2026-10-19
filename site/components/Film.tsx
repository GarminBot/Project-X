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
 * Bedient wird er mit der Leiste des Browsers — einen eigenen Knopf gibt es
 * nicht mehr (Fynn, 19.10.2026: „den button braucht es nicht“). /bewegung.js
 * (Punkt 6) laesst einen Klick aufs Titelbild den Film starten (in Edge tat
 * das sonst nur das kleine Dreieck), haelt das andere Format an und laesst
 * beim Drehen des Handys das andere Format uebernehmen.
 *
 * Mittig, Bild und Text darunter in derselben Breite (Fynn, 19.10.2026: „auf
 * dem Handy nicht mittig“ — das Hochformat ist auf 78 svh begrenzt und damit
 * oft schmaler als die Spalte).
 *
 * Darunter der Film als Text (`text`, aus content/start/film.md): alles, was
 * er sagt, steht nur als Tafel im Bild — ohne Text kaeme ein Vorleser nicht
 * dran.
 */
export default function Film({ text, className = "" }: { text: string; className?: string }) {
  const name = `Der Sniixx-Film, ${FILM.sekunden} Sekunden, mit Ton`;
  return (
    <figure className={["mx-auto w-full max-w-[min(100%,calc(78svh*9/16))] md:max-w-[min(100%,calc(85svh*16/9))]", className].join(" ")}>
      <div className="film relative w-full overflow-clip rounded-[16px] border border-linie bg-nacht">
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
      <figcaption className="mt-3 text-[13px] text-grau">
        {FILM.sekunden} Sekunden, mit Ton. Die App-Ansichten im Film stammen aus dem Demo-Konto.
      </figcaption>
      <details className="mt-4 border-t border-linie">
        <summary className="cursor-pointer list-none py-4 text-[15px] font-bold text-tinte [&::-webkit-details-marker]:hidden">Der Film als Text</summary>
        <div className="pb-4 [&_li]:text-[15px]">
          <Markdown text={text} />
        </div>
      </details>
    </figure>
  );
}
