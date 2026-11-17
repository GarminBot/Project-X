import Link from "next/link";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { MCP_SEITE, RECHTS_SEITEN, SPORT_SEITE } from "@/lib/navigation";
import { menueSeiten } from "@/lib/wissen";
import { ZAHLUNGSARTEN } from "@/lib/zahlungsarten";

/**
 * Fusszeile: Wortmarke, die Seiten, die Rechtstexte, der Kontakt, die
 * Bildnachweise. Die Kontaktadresse kommt aus content/kontakt.md, damit sie
 * ohne Code aenderbar ist. Woher die Fotos kommen, steht auf /ueber#bildnachweise.
 *
 * Kein Name und kein Wohnort des Inhabers, nur „Schweiz“ (Entscheid des
 * Inhabers, 18.10.2026) — beides steht nur in den Rechtstexten,
 * tests/inhaber.test.mjs haelt das fest.
 *
 * Ganz unten die Zahlungsarten als Logos (Entscheid 20.10.2026, Liste in
 * lib/zahlungsarten.ts). Die Haarlinie um jedes Logo braucht es fuer die
 * Nacht: TWINT und Mastercard sind dunkle Kaertchen und verschwaenden sonst
 * im dunklen Grund.
 */
export default function Fuss() {
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  return (
    <footer className="seitenfuss mt-24 border-t border-linie sm:mt-32">
      <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Wortmarke groesse={34} />
            <p className="max-w-[38ch] text-[15px] leading-[1.55] text-grau">Persönliche Trainingspläne aus der Schweiz. Sniixx Intelligence, Einzelfirma.</p>
            {mail && (
              <p className="text-[15px] text-grau">
                Fragen?{" "}
                <a href={`mailto:${mail}`} className="link text-tinte">
                  {mail}
                </a>
                {kontakt.hinweis ? ` ${kontakt.hinweis}` : ""}
              </p>
            )}
          </div>
          <nav aria-label="Seiten" className="space-y-2.5 text-[15px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-grau">Seiten</p>
            {menueSeiten().map((s) => (
              <Link key={s.pfad} href={s.pfad} className="block text-tinte hover:text-akzent">
                {s.titel}
              </Link>
            ))}
            {/* Die Sportarten nur hier, nicht im Menü der Kopfzeile: dort passt kein weiterer Punkt (components/Kopf.tsx). */}
            <Link href={SPORT_SEITE.pfad} className="block text-tinte hover:text-akzent">
              {SPORT_SEITE.titel}
            </Link>
            <Link href={MCP_SEITE.pfad} className="block text-tinte hover:text-akzent">
              {MCP_SEITE.titel}
            </Link>
            <a href={anmeldenUrl()} className="block text-tinte hover:text-akzent">
              Anmelden
            </a>
          </nav>
          <nav aria-label="Rechtliches" className="space-y-2.5 text-[15px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-grau">Rechtliches</p>
            {RECHTS_SEITEN.map((s) => (
              <Link key={s.pfad} href={s.pfad} className="block text-tinte hover:text-akzent">
                {s.titel}
              </Link>
            ))}
            <Link href="/ueber#bildnachweise" className="block text-tinte hover:text-akzent">
              Bildnachweise
            </Link>
          </nav>
        </div>
        <div className="mt-12 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-linie pt-6 text-[13px] text-grau">
          <p>Sniixx Intelligence, Schweiz. Keine medizinische Beratung.</p>
          <p>Die Seite setzt kein Cookie und misst nur, ob jemand kommt.</p>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-grau">
          <p id="zahlungsarten">Bezahlen mit</p>
          <ul aria-labelledby="zahlungsarten" className="flex flex-wrap items-center gap-2">
            {ZAHLUNGSARTEN.map((z) => (
              <li key={z.datei}>
                <img src={`/zahlung/${z.datei}`} alt={z.name} width={38} height={24} loading="lazy" decoding="async" className="block h-6 w-[38px] rounded-[3px] ring-1 ring-linie" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
