import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArtikelKarten from "@/components/ArtikelKarten";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { SportVerweise } from "@/components/SportKarten";
import { Brotkrumen } from "@/components/Strukturdaten";
import { UnterseiteKopf } from "@/components/Unterseite";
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
 * Oben der Seitenkopf mit dem Foto der Sportart (dasselbe wie auf der
 * Startseite) und dem einen Knopf. Darunter die Abschnitte der Textdatei,
 * weiss und schwarz im Wechsel: der Titel links, der Text auf der Achse; ein
 * Abschnitt mit Tabelle nimmt die ganze Breite. Am Ende der ehrliche Stand,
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
  // Weiss beginnt; was danach kommt, wechselt weiter ab.
  const hell = (i: number) => i % 2 === 0;
  const probe = `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;
  return (
    <>
      <Brotkrumen pfad={sportAdresse(s)} titel={s.titel} />
      <UnterseiteKopf
        kopf={{ titel: s.titel, untertitel: s.untertitel }}
        foto={sportFoto(s.sportart)}
        oben={
          <Link href={SPORT_PFAD} className="link">
            {SPORT_SEITE.titel}
          </Link>
        }
      >
        <Knopf href={registrierenUrl()}>{probe}</Knopf>
      </UnterseiteKopf>

      {teile.map((t, i) => (
        <section key={t.titel} id={anker(t.titel)} className={["raum scroll-mt-16", hell(i) ? "hell" : ""].join(" ")}>
          {/^\|/m.test(t.text) ? (
            <div className="breit">
              <h2 className="hebe titel-riese">{t.titel}</h2>
              <div className="hebe mt-7 sm:mt-12 [&_p]:text-[18px]">
                <Markdown text={t.text} className="space-y-6" />
              </div>
            </div>
          ) : (
            <div className="breit">
              <div className="reihe">
                <h2 className="hebe titel-reihe">{t.titel}</h2>
                <div className="hebe">
                  <Markdown text={t.text} />
                </div>
              </div>
            </div>
          )}
        </section>
      ))}

      <section id="stand" className={["raum", hell(teile.length) ? "hell" : ""].join(" ")}>
        <div className="breit">
          <div className="reihe">
            <h2 className="hebe titel-reihe">Gut zu wissen</h2>
            <div className="hebe max-w-[62ch] space-y-4 text-[17px] leading-[1.55] text-grau">
              {STAND_TEXT[s.stand] && <p>{STAND_TEXT[s.stand]}</p>}
              {s.hinweis && <p>{s.hinweis}</p>}
              <p>Sniixx stellt keine Diagnosen und ersetzt keine Ärztin und keinen Arzt.</p>
              <p>Ohne Karte. Die Probezeit beginnt nach der Einrichtung.</p>
              <Knopf href={registrierenUrl()} className="ml-[6px] mt-3">
                {probe}
              </Knopf>
            </div>
          </div>
        </div>
      </section>

      {weiter.length > 0 && (
        <section id="weiterlesen" aria-labelledby="weiterlesen-titel" className={["raum", hell(teile.length + 1) ? "hell" : ""].join(" ")}>
          <div className="breit">
            <h2 id="weiterlesen-titel" className="hebe titel-riese mb-8 sm:mb-14">
              Weiterlesen
            </h2>
          </div>
          <ArtikelKarten liste={weiter} ebene={3} lamellen />
        </section>
      )}

      <section id="sportarten" aria-labelledby="sportarten-titel" className={["raum", hell(teile.length + (weiter.length > 0 ? 2 : 1)) ? "hell" : ""].join(" ")}>
        <div className="breit">
          <h2 id="sportarten-titel" className="hebe titel-riese mb-8 sm:mb-12">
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
