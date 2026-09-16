import Link from "next/link";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl, registrierenUrl } from "@/lib/app";
import { HAUPT_SEITEN } from "@/lib/navigation";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Kopfzeile: Wortmarke links, die Hauptseiten in der Mitte, rechts der Weg
 * ins Konto. "Anmelden" ist leise, "30 Tage kostenlos testen" ist der einzige
 * gefuellte Knopf der Zeile. Beide zeigen auf die App-Adresse aus lib/app.ts;
 * die Zahl kommt aus lib/zahlen.ts, also aus dem Code der App.
 *
 * Auf dem Handy passt die Mitte nicht in die Zeile — dort stehen die
 * Hauptseiten hinter einem nativen Aufklapper in einer zweiten Zeile. Kein
 * Skript, kein Zustand: dasselbe <details>, das die FAQ benutzt, und damit
 * per Tastatur bedienbar, ohne dass jemand daran denken muss. Sie nur in die
 * Fusszeile zu legen war zu wenig: wer auf dem Handy die Preise sucht, muss
 * sonst die ganze Startseite durchscrollen.
 */
export default function Kopf() {
  return (
    <header className="border-b border-linie">
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
        <Link href="/" className="shrink-0">
          <Wortmarke />
        </Link>
        {HAUPT_SEITEN.length > 0 && (
          <nav aria-label="Hauptnavigation" className="hidden items-center gap-6 text-[15px] text-grau md:flex">
            {HAUPT_SEITEN.map((s) => (
              <Link key={s.pfad} href={s.pfad} className="hover:text-tinte">
                {s.titel}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <a
            href={anmeldenUrl()}
            className="rounded-full border border-linie px-4 py-2 text-[14px] font-medium text-tinte hover:border-grau"
          >
            Anmelden
          </a>
          <a
            href={registrierenUrl()}
            className="hidden rounded-full bg-akzent px-4 py-2 text-[14px] font-bold text-akzent-text hover:opacity-90 sm:inline-block md:hidden lg:inline-block"
          >
            {ZAHLEN.probezeit_tage} Tage kostenlos testen
          </a>
        </div>
      </div>
      {HAUPT_SEITEN.length > 0 && (
        <details className="group border-t border-linie md:hidden">
          <summary className="mx-auto flex w-full max-w-[1200px] cursor-pointer list-none items-center justify-between px-5 py-3 text-[15px] font-medium text-tinte [&::-webkit-details-marker]:hidden">
            Menü
            <span aria-hidden="true" className="text-[20px] font-normal leading-none text-grau group-open:hidden">
              +
            </span>
            <span aria-hidden="true" className="hidden text-[20px] font-normal leading-none text-grau group-open:inline">
              –
            </span>
          </summary>
          <nav aria-label="Hauptnavigation" className="mx-auto w-full max-w-[1200px] px-5 pb-3">
            {HAUPT_SEITEN.map((s) => (
              <Link key={s.pfad} href={s.pfad} className="block border-t border-linie py-3 text-[16px] text-tinte">
                {s.titel}
              </Link>
            ))}
          </nav>
        </details>
      )}
    </header>
  );
}
