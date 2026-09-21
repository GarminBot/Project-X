import Link from "next/link";
import Knopf from "./Knopf";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl, registrierenUrl } from "@/lib/app";
import { HAUPT_SEITEN } from "@/lib/navigation";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Kopfzeile: klebt oben und laesst das Papier durchscheinen (.kopf in
 * globals.css — die eine Stelle mit Glas). Wortmarke links, die Hauptseiten
 * in der Mitte, rechts der Weg ins Konto: "Anmelden" leise, der Probezeit-
 * Knopf voll. Beide zeigen auf die App-Adresse aus lib/app.ts, die Zahl
 * kommt aus lib/zahlen.ts.
 *
 * Auf dem Handy stehen die Hauptseiten hinter einem nativen Aufklapper —
 * kein Skript, kein Zustand, per Tastatur bedienbar. Die Eintraege kommen
 * gestaffelt herein (.staffel-auf), das Plus dreht sich zum Kreuz.
 */
export default function Kopf() {
  return (
    <header className="kopf">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        <Link href="/" className="shrink-0 rounded-sm" aria-label="Sniixx, zur Startseite">
          <Wortmarke />
        </Link>
        {HAUPT_SEITEN.length > 0 && (
          <nav aria-label="Hauptnavigation" className="hidden items-center gap-7 text-[15px] font-medium text-grau md:flex">
            {HAUPT_SEITEN.map((s) => (
              <Link key={s.pfad} href={s.pfad} className="link-nav">
                {s.titel}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Knopf href={anmeldenUrl()} art="leise" ohnePfeil className="text-[14px]">
            Anmelden
          </Knopf>
          <Knopf href={registrierenUrl()} className="hidden text-[14px] lg:inline-flex">
            {ZAHLEN.probezeit_tage} Tage kostenlos testen
          </Knopf>
        </div>
      </div>
      {HAUPT_SEITEN.length > 0 && (
        <details className="border-t border-linie md:hidden">
          <summary className="mx-auto flex w-full max-w-[1280px] cursor-pointer list-none items-center justify-between px-5 py-3 text-[15px] font-medium text-tinte [&::-webkit-details-marker]:hidden">
            Menü
            <span aria-hidden="true" className="plus text-[22px] font-light leading-none text-grau">
              +
            </span>
          </summary>
          <nav aria-label="Hauptnavigation" className="staffel staffel-auf mx-auto w-full max-w-[1280px] px-5 pb-4">
            {HAUPT_SEITEN.map((s) => (
              <Link key={s.pfad} href={s.pfad} className="block border-t border-linie py-3.5 text-[18px] font-semibold text-tinte">
                {s.titel}
              </Link>
            ))}
            <div className="pt-4">
              <Knopf href={registrierenUrl()} className="text-[14px]">
                {ZAHLEN.probezeit_tage} Tage kostenlos testen
              </Knopf>
            </div>
          </nav>
        </details>
      )}
    </header>
  );
}
