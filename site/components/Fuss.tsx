import Link from "next/link";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { HAUPT_SEITEN, RECHTS_SEITEN, WEITERE_SEITEN } from "@/lib/navigation";

/**
 * Fusszeile: Wortmarke, die Seiten, die Rechtstexte, der Kontakt. Die
 * Kontaktadresse kommt aus content/kontakt.md, damit sie ohne Code aenderbar
 * ist — heute landet Post an @sniixx.com bei Resend und ist dort lesbar,
 * nach der iCloud-Einrichtung im Postfach des Betreibers.
 */
export default function Fuss() {
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  return (
    <footer className="mt-20 border-t border-linie">
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-5 py-12 sm:px-8 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Wortmarke groesse={22} />
          <p className="max-w-[40ch] text-[14px] leading-[1.55] text-grau">
            Trainingsbegleiter aus Künten AG. Sniixx Intelligence, Einzelfirma, Inhaber Fynn Zumstein.
          </p>
          {mail && (
            <p className="text-[14px] text-grau">
              Fragen?{" "}
              <a href={`mailto:${mail}`} className="text-tinte underline decoration-linie underline-offset-[3px] hover:decoration-current">
                {mail}
              </a>
              {kontakt.hinweis ? ` ${kontakt.hinweis}` : ""}
            </p>
          )}
        </div>
        <nav aria-label="Seiten" className="space-y-2 text-[14px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-grau">Seiten</p>
          {[...HAUPT_SEITEN, ...WEITERE_SEITEN].map((s) => (
            <Link key={s.pfad} href={s.pfad} className="block text-tinte hover:text-akzent">
              {s.titel}
            </Link>
          ))}
          <a href={anmeldenUrl()} className="block text-tinte hover:text-akzent">
            Anmelden
          </a>
        </nav>
        <nav aria-label="Rechtliches" className="space-y-2 text-[14px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-grau">Rechtliches</p>
          {RECHTS_SEITEN.map((s) => (
            <Link key={s.pfad} href={s.pfad} className="block text-tinte hover:text-akzent">
              {s.titel}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
