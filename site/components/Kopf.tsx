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
 * Auf dem Handy faellt die Mitte weg; die Hauptseiten stehen dann in der
 * Fusszeile. Ein aufklappbares Menue braeuchte Zustand und Skript — fuer
 * fuenf Links lohnt sich das nicht, und der Weg ins Konto bleibt sichtbar.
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
    </header>
  );
}
