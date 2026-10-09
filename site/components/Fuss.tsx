import Link from "next/link";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { HAUPT_SEITEN, RECHTS_SEITEN, WEITERE_SEITEN } from "@/lib/navigation";
import { alleArtikel } from "@/lib/wissen";

/**
 * Fusszeile: Wortmarke, die Seiten, die Rechtstexte, der Kontakt, die
 * Bildnachweise. Die Kontaktadresse kommt aus content/kontakt.md, damit sie
 * ohne Code aenderbar ist. Die Fotos sind von Unsplash; die Namen stehen
 * auf /ueber und in public/fotos/QUELLEN.md — die Lizenz verlangt es nicht,
 * aber wer ein Bild geschenkt bekommt, sagt danke.
 */
export default function Fuss() {
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  return (
    <footer className="mt-24 border-t border-linie sm:mt-32">
      <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Wortmarke groesse={34} />
            <p className="max-w-[38ch] text-[15px] leading-[1.55] text-grau">Trainingsbegleiter aus Künten AG. Sniixx Intelligence, Einzelfirma, Inhaber Fynn Zumstein.</p>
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
            {[...HAUPT_SEITEN, ...WEITERE_SEITEN, ...(alleArtikel().length ? [{ pfad: "/wissen", titel: "Wissen" }] : [])].map((s) => (
              <Link key={s.pfad} href={s.pfad} className="block text-tinte hover:text-akzent">
                {s.titel}
              </Link>
            ))}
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
          <p>Sniixx Intelligence, Künten. Keine medizinische Beratung.</p>
          <p>Die Seite setzt kein Cookie und misst nur, ob jemand kommt.</p>
        </div>
      </div>
    </footer>
  );
}
