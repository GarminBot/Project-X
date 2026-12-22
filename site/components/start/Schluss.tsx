import Link from "next/link";
import KiBild from "@/components/KiBild";
import Knopf from "@/components/Knopf";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Der Schluss der Startseite: das Panorama mit dem letzten Satz, darunter
 * das Preisband der Vorlage. Zusammen EIN Block mit EINEM roten Knopf.
 * Jede Zahl kommt aus dem Code der App (lib/zahlen.ts); beide Abos im
 * Vergleich stehen auf /preise.
 */
export default function Schluss({ knopf }: { knopf: string }) {
  const schluss = inhalt("start/schluss.md").kopf;
  const preise = inhalt("preise.md").kopf;
  return (
    <section id="preise" aria-labelledby="schluss-titel" className="mx-auto max-w-[1600px]">
      <div className="relative overflow-clip md:mx-[var(--rand)]">
        <KiBild name="crew" schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        <div className="ueber-foto flex min-h-[460px] flex-col justify-end px-[var(--rand)] pb-9 pt-40 md:px-16 lg:min-h-[600px] lg:pb-14">
          <h2 id="schluss-titel" className="hebe titel-gross max-w-[14ch]">
            {schluss.titel}
          </h2>
          {schluss.untertitel && <p className="hebe mt-4 max-w-[46ch] text-[16px] leading-[1.5] text-[#d6d6d6] sm:text-[18px]">{schluss.untertitel}</p>}
        </div>
      </div>
      <div className="tafel preisband">
        <p className="titel-gross preisband-zahl">
          CHF {chf(ZAHLEN.preis_monat)}
          <small> / Monat</small>
        </p>
        <div>
          <p data-angebot="true" className="text-[16px] leading-[1.5]">
            {preise.untertitel}
          </p>
          <div className="mt-6 pl-1.5">
            <Knopf href={registrierenUrl()}>{schluss.knopf || knopf}</Knopf>
          </div>
          {schluss.hinweis && <p className="mt-5 text-[14px] leading-[1.5] text-grau">{schluss.hinweis}</p>}
          <Link href="/preise" className="link mt-2 inline-block py-2 text-[15px] font-semibold">
            {preise.link || "Alles zu Preisen und Abo"}
          </Link>
        </div>
      </div>
    </section>
  );
}
