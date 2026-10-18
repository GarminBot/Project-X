import Link from "next/link";
import Knopf from "./Knopf";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl, registrierenUrl } from "@/lib/app";
import { menueSeiten } from "@/lib/wissen";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Kopfzeile: klebt oben und laesst das Papier durchscheinen (.kopf in
 * globals.css — die eine Stelle mit Glas). Wortmarke links, die Hauptseiten
 * in der Mitte, rechts der Weg ins Konto: "Anmelden" leise, der Probezeit-
 * Knopf voll. Beide zeigen auf die App-Adresse aus lib/app.ts, die Zahl
 * kommt aus lib/zahlen.ts. Die Seiten liefert `menueSeiten()` (lib/wissen.ts):
 * die Hauptseiten, dazu „Wissen“, sobald es einen Artikel gibt — dieselbe
 * Liste wie in der Fusszeile. Mit sechs Punkten rueckte das Menue unter
 * 1280 px enger (gap-4 statt gap-7) — sonst schob es bei 768 und 1024 px die
 * Knoepfe ueber den Rand (gemessen am 13.10.2026: 13 und 21 px seitliches
 * Rollen; mit gap-5 noch 4 und 13 px im Seitenrand).
 *
 * Seit „Über uns“ dazukam (18.10.2026, sieben Punkte) reichte das nicht mehr:
 * gemessen 64 px zu breit bei 768 und 72 px bei 1024, „Über uns“ brach in
 * zwei Zeilen. Deshalb steht das Menue erst ab 1024 px in der Zeile (darunter
 * der Aufklapper wie auf dem Handy), zwischen 1024 und 1279 px mit 14 px
 * Schrift und gap-3, und der Probezeit-Knopf sagt dort nur „Kostenlos
 * testen“ — ab 1280 px wieder alles in voller Groesse.
 *
 * Auf dem Handy stehen die Hauptseiten hinter einem nativen Aufklapper —
 * kein Skript, kein Zustand, per Tastatur bedienbar. Die Eintraege kommen
 * gestaffelt herein (.staffel-auf), das Plus dreht sich zum Kreuz.
 */
export default function Kopf() {
  const seiten = menueSeiten();
  return (
    <header className="kopf">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        <Link href="/" className="shrink-0 rounded-sm" aria-label="Sniixx, zur Startseite">
          <Wortmarke />
        </Link>
        {seiten.length > 0 && (
          <nav aria-label="Hauptnavigation" className="hidden items-center gap-3 whitespace-nowrap text-[14px] font-medium text-grau lg:flex xl:gap-7 xl:text-[15px]">
            {seiten.map((s) => (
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
            <span className="xl:hidden">Kostenlos testen</span>
            <span className="hidden xl:inline">{ZAHLEN.probezeit_tage} Tage kostenlos testen</span>
          </Knopf>
        </div>
      </div>
      {seiten.length > 0 && (
        <details className="border-t border-linie lg:hidden">
          <summary className="mx-auto flex w-full max-w-[1280px] cursor-pointer list-none items-center justify-between px-5 py-3 text-[15px] font-medium text-tinte [&::-webkit-details-marker]:hidden">
            Menü
            <span aria-hidden="true" className="plus text-[22px] font-light leading-none text-grau">
              +
            </span>
          </summary>
          <nav aria-label="Hauptnavigation" className="staffel staffel-auf mx-auto w-full max-w-[1280px] px-5 pb-4">
            {seiten.map((s) => (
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
