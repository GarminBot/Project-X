import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArtikelKarten from "@/components/ArtikelKarten";
import Foto from "@/components/Foto";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { SportVerweise } from "@/components/SportKarten";
import { Brotkrumen } from "@/components/Strukturdaten";
import { sportFoto } from "@/components/grafik/Sportarten";
import { kanonisch, registrierenUrl } from "@/lib/app";
import { abschnitte } from "@/lib/kopf";
import { vorschau } from "@/lib/metadaten";
import { SPORT_SEITE } from "@/lib/navigation";
import { slug as anker } from "@/lib/slug";
import type { SportStand } from "@/lib/sportRegeln";
import { SPORT_PFAD, sportAdresse, sportSeite, sportSeiten } from "@/lib/sportarten";
import { alleArtikel } from "@/lib/wissen";
import { ZAHLEN } from "@/lib/zahlen";

// Statischer Export: jede Seite entsteht beim Bauen, unbekannte Adressen gibt es nicht.
export const dynamicParams = false;

export function generateStaticParams() {
  return sportSeiten().map((s) => ({ sport: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ sport: string }> }): Promise<Metadata> {
  const s = sportSeite((await params).sport);
  if (!s) return {};
  const pfad = sportAdresse(s);
  return {
    // Die Vorlage des Layouts hängt „ · Sniixx“ an; lib/sportRegeln.ts hält
    // den Seitentitel so kurz, dass beides ins Suchergebnis passt.
    title: s.seitentitel,
    description: s.beschreibung,
    alternates: { canonical: kanonisch(pfad) },
    openGraph: vorschau(pfad),
  };
}

const VERZUG = (ms: number) => ({ "--verzug": `${ms}ms` }) as React.CSSProperties;

/**
 * Was am Ende der Seite über den Stand der Sportart steht: bei „erprobt“ ein
 * Satz, bei „gebaut“ nichts. Bis zum 13.11.2026 stand bei „gebaut“, die Logik
 * sei noch von niemandem eine Saison lang gefahren; der Inhaber wollte das
 * nirgends mehr („das mit dem noch nicht getestet raus“).
 * tests/sportarten.test.mjs hält fest, dass es nicht zurückkommt.
 */
const STAND_TEXT: Record<SportStand, string | null> = {
  erprobt: "Im Alltag erprobt: In dieser Sportart wird heute mit Sniixx trainiert.",
  gebaut: null,
};

/**
 * Die Seite einer Sportart (seit dem 12.11.2026), aus content/sportarten/.
 *
 * Oben der Titel mit einem Satz und dem einen Knopf, daneben das Foto der
 * Sportart im Hochformat — dasselbe wie auf der Kachel der Startseite, aber
 * nicht als Band über die ganze Breite: die Fotos sind höchstens 800 px
 * breit und wären dort unscharf. Darunter die Abschnitte der Textdatei, je
 * mit der Überschrift links und dem Text rechts. Am Ende der ehrliche Stand,
 * noch einmal der Knopf, passende Wissensartikel und die anderen Sportarten.
 */
export default async function SportSeite({ params }: { params: Promise<{ sport: string }> }) {
  const s = sportSeite((await params).sport);
  if (!s) notFound();
  const { teile } = abschnitte(s.text);
  const artikel = alleArtikel();
  // Nur Artikel, die es gibt, in der Reihenfolge des Kopfs, höchstens drei.
  const weiter = s.artikel.flatMap((a) => artikel.filter((x) => x.slug === a)).slice(0, 3);
  const andere = sportSeiten().filter((x) => x.slug !== s.slug);
  return (
    <>
      <Brotkrumen pfad={sportAdresse(s)} titel={s.titel} />
      <header className="mx-auto grid w-full max-w-[1280px] gap-10 px-5 pb-14 pt-14 sm:px-8 sm:pb-20 sm:pt-20 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:items-end lg:gap-16">
        <div className="max-w-[62ch]">
          <p className="auftritt mb-5 text-[13px] font-semibold uppercase tracking-[0.06em] text-grau">
            <Link href={SPORT_PFAD} className="link text-akzent">
              {SPORT_SEITE.titel}
            </Link>{" "}
            · {s.sportart}
          </p>
          <h1 className="auftritt hyphens-auto text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[60px]" style={VERZUG(60)}>
            {s.titel}
          </h1>
          <p className="auftritt mt-5 max-w-[46ch] text-[18px] leading-[1.5] text-grau sm:text-[21px]" style={VERZUG(120)}>
            {s.untertitel}
          </p>
          <div className="auftritt mt-8 flex flex-wrap items-center gap-x-5 gap-y-3" style={VERZUG(180)}>
            <Knopf href={registrierenUrl()}>{ZAHLEN.probezeit_tage} Tage kostenlos testen</Knopf>
            <p className="text-[14px] text-grau">Ohne Karte. Die Probezeit beginnt nach der Einrichtung.</p>
          </div>
        </div>
        <Foto name={sportFoto(s.sportart)} sizes="(min-width: 1280px) 440px, (min-width: 1024px) 35vw, 100vw" className="auftritt aspect-[3/2] rounded-[16px] lg:aspect-[4/5]" />
      </header>

      {teile.map((t) => (
        <section key={t.titel} id={anker(t.titel)} className="scroll-mt-24 border-t border-linie">
          <div className="mx-auto grid w-full max-w-[1280px] gap-6 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
            <h2 className="hebe max-w-[18ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">{t.titel}</h2>
            <div className="hebe">
              <Markdown text={t.text} />
            </div>
          </div>
        </section>
      ))}

      <section id="stand" className="border-t border-linie">
        <div className="mx-auto grid w-full max-w-[1280px] gap-6 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
          <h2 className="hebe max-w-[18ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">Gut zu wissen</h2>
          <div className="hebe max-w-[62ch] space-y-4">
            {STAND_TEXT[s.stand] && <p className="text-[17px] leading-[1.55] text-grau">{STAND_TEXT[s.stand]}</p>}
            {s.hinweis && <p className="text-[17px] leading-[1.55] text-grau">{s.hinweis}</p>}
            <p className="text-[17px] leading-[1.55] text-grau">Sniixx stellt keine Diagnosen und ersetzt keine Ärztin und keinen Arzt.</p>
            <div className="pt-4">
              <Knopf href={registrierenUrl()}>{ZAHLEN.probezeit_tage} Tage kostenlos testen</Knopf>
            </div>
          </div>
        </div>
      </section>

      {weiter.length > 0 && (
        <section id="weiterlesen" aria-labelledby="weiterlesen-titel" className="border-t border-linie">
          <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
            <h2 id="weiterlesen-titel" className="hebe mb-10 text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:mb-12 sm:text-[36px]">
              Weiterlesen
            </h2>
            <ArtikelKarten liste={weiter} reihe ebene={3} />
          </div>
        </section>
      )}

      <section id="sportarten" aria-labelledby="sportarten-titel" className="border-t border-linie">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
          <h2 id="sportarten-titel" className="hebe mb-8 text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">
            Weitere Sportarten
          </h2>
          <div className="hebe">
            <SportVerweise liste={andere} />
          </div>
        </div>
      </section>
    </>
  );
}
