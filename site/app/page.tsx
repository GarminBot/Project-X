import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import Faq from "@/components/Faq";
import Markdown from "@/components/Markdown";
import Platzhalter from "@/components/Platzhalter";
import Preise from "@/components/Preise";
import { registrierenUrl } from "@/lib/app";
import { startFragen } from "@/lib/faq";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite, eine lange Seite in der Reihenfolge aus
 * AUFTRAG-MARKETING-SEITE.md, Abschnitt 3. Jeder Abschnitt ist eine
 * Markdown-Datei unter content/start/ (Preise, FAQ und der Gruender-Text
 * kommen aus den Dateien der Unterseiten — eine Quelle), das Layout steht
 * hier. Die Bildflaechen sind Platzhalter bis Phase 2.
 */
export function generateMetadata(): Metadata {
  const { kopf } = inhalt("start/hero.md");
  return {
    title: { absolute: kopf.titel ? `Sniixx — ${kopf.titel}` : "Sniixx" },
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: "/" },
  };
}

const WEITER = "inline-block text-[16px] font-bold text-tinte underline decoration-linie underline-offset-[4px] hover:decoration-current";

export default function StartSeite() {
  const hero = inhalt("start/hero.md");
  const geraete = inhalt("start/geraete.md").kopf;
  const fakten = abschnitte(inhalt("start/fakten.md").text);
  const problem = inhalt("start/problem.md");
  const schritte = inhalt("start/schritte.md");
  const unterschiede = inhalt("start/unterschiede.md");
  const funktionen = inhalt("start/funktionen.md");
  const sportarten = inhalt("start/sportarten.md");
  const wissenschaft = inhalt("start/wissenschaft.md");
  const daten = inhalt("start/daten.md");
  const preise = inhalt("preise.md");
  const fragen = startFragen();
  const gruender = abschnitte(inhalt("ueber.md").text).teile.find((t) => t.titel === "Wer dahinter steht" && t.text.trim().length > 0);
  const schluss = inhalt("start/schluss.md").kopf;
  const knopf = hero.kopf.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;

  return (
    <>
      {/* 2. Hero */}
      <section className="mx-auto w-full max-w-[1200px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        <div className="grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-end md:gap-14">
          <div>
            {hero.kopf.kicker && (
              <p className="mb-5 text-[13px] font-medium uppercase tracking-[0.08em] text-grau">{hero.kopf.kicker}</p>
            )}
            <h1 className="max-w-[16ch] text-[40px] font-extrabold leading-[1.0] tracking-[-0.03em] text-tinte sm:text-[56px] lg:text-[68px]">
              {hero.kopf.titel}
            </h1>
            {hero.kopf.untertitel && (
              <p className="mt-6 max-w-[42ch] text-[18px] leading-[1.45] text-grau sm:text-[20px]">{hero.kopf.untertitel}</p>
            )}
            <div className="mt-7">
              <a
                href={registrierenUrl()}
                className="inline-block rounded-full bg-akzent px-6 py-3.5 text-[16px] font-bold text-akzent-text hover:opacity-90"
              >
                {knopf}
              </a>
              {hero.kopf.hinweis && <p className="mt-3 text-[14px] text-grau">{hero.kopf.hinweis}</p>}
            </div>
          </div>
          <Platzhalter text="Screenshot, Phase 2 — das Dashboard auf dem Handy, hell und dunkel" verhaeltnis="aspect-[9/13]" className="hidden max-w-[360px] md:flex" />
        </div>
        {hero.text && (
          <div className="mt-10">
            <Markdown text={hero.text} />
          </div>
        )}
      </section>

      {/* 3. Vertrauensstreifen: Geraete mit Stand, drei Fakten */}
      <section className="border-t border-linie">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap gap-x-10 gap-y-2 px-5 py-4 text-[14px] leading-[1.5] text-grau sm:px-8">
          {geraete.im_einsatz && (
            <p>
              <span className="font-semibold text-tinte">Im Einsatz</span> {geraete.im_einsatz}
            </p>
          )}
          {geraete.vorbereitet && (
            <p>
              <span className="font-semibold text-tinte">Vorbereitet</span> {geraete.vorbereitet}
            </p>
          )}
        </div>
      </section>
      {fakten.teile.length > 0 && (
        <section className="border-y border-linie">
          <div className="mx-auto grid w-full max-w-[1200px] md:grid-cols-3">
            {fakten.teile.map((f, i) => (
              <div
                key={f.titel}
                className={["px-5 py-5 sm:px-8", i > 0 ? "border-t border-linie md:border-l md:border-t-0" : ""].join(" ")}
              >
                <p className="text-[15px] font-bold text-tinte">{f.titel}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-grau">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Das Problem */}
      <Abschnitt id="problem" kicker={problem.kopf.kicker} titel={problem.kopf.titel} ohneLinie>
        <div className="grid gap-8 md:grid-cols-2 md:gap-14">
          <Markdown text={problem.text} />
          <Platzhalter text={problem.kopf.grafik || "Grafik, Phase 2"} verhaeltnis="aspect-[16/9]" className="self-start" />
        </div>
      </Abschnitt>

      {/* 5. Vier Schritte — eine echte Reihenfolge, deshalb nummeriert */}
      <Abschnitt id="so-funktioniert-es" kicker={schritte.kopf.kicker} titel={schritte.kopf.titel}>
        <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {abschnitte(schritte.text).teile.map((s, i) => (
            <li key={s.titel} className="border-t border-tinte pt-4">
              <p className="ziffern text-[13px] font-medium text-grau">{i + 1}</p>
              <h3 className="mt-2 text-[20px] font-bold leading-snug tracking-[-0.01em] text-tinte">{s.titel}</h3>
              <div className="mt-3 [&_p]:text-[16px]">
                <Markdown text={s.text} />
              </div>
              <Platzhalter text={`Screenshot, Phase 2 — Schritt ${i + 1}`} className="mt-5" />
            </li>
          ))}
        </ol>
      </Abschnitt>

      {/* 6. Was anders ist — drei Absaetze, Text und Grafik wechseln die Seite */}
      <Abschnitt id="was-anders-ist" kicker={unterschiede.kopf.kicker} titel={unterschiede.kopf.titel}>
        <div>
          {abschnitte(unterschiede.text).teile.map((u, i) => (
            <div key={u.titel} className="grid gap-6 border-t border-linie py-10 first:border-t-0 first:pt-0 md:grid-cols-2 md:gap-14">
              <div className={i % 2 === 1 ? "md:order-2" : ""}>
                <h3 className="max-w-[28ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{u.titel}</h3>
                <div className="mt-4">
                  <Markdown text={u.text} />
                </div>
              </div>
              <Platzhalter
                text={i === 0 ? "Grafik, Phase 2 — der Datenfluss" : i === 1 ? "Screenshot, Phase 2 — dieselbe Zahl in App und Chat" : "Screenshot, Phase 2 — ein Chat-Ausschnitt mit einer Planänderung"}
                verhaeltnis="aspect-[16/10]"
                className="self-start"
              />
            </div>
          ))}
        </div>
      </Abschnitt>

      {/* 7. Funktionen — sechs Karten, jede verlinkt auf ihren Abschnitt */}
      <Abschnitt id="funktionen" kicker={funktionen.kopf.kicker} titel={funktionen.kopf.titel}>
        <div className="grid gap-px border border-linie bg-linie md:grid-cols-2 lg:grid-cols-3">
          {abschnitte(funktionen.text).teile.map((k) => (
            <div key={k.titel} className="flex flex-col bg-papier p-6">
              <Platzhalter text={`Bild, Phase 2 — ${k.titel}`} verhaeltnis="aspect-[16/10]" />
              <h3 className="mt-5 text-[20px] font-bold leading-snug tracking-[-0.01em] text-tinte">{k.titel}</h3>
              <div className="mt-2 flex-1 [&_p]:text-[16px]">
                <Markdown text={k.text} />
              </div>
              <Link href={`/funktionen#${slug(k.titel)}`} className="mt-5 text-[15px] font-bold text-tinte underline decoration-linie underline-offset-[4px] hover:decoration-current">
                Mehr zu {k.titel}
              </Link>
            </div>
          ))}
        </div>
      </Abschnitt>

      {/* 8. Fuer wen */}
      <Abschnitt id="fuer-wen" kicker={sportarten.kopf.kicker} titel={sportarten.kopf.titel}>
        <div className="grid gap-8 md:grid-cols-2 md:gap-14">
          <Markdown text={sportarten.text} />
          <Platzhalter text={sportarten.kopf.grafik || "Grafik, Phase 2"} verhaeltnis="aspect-[4/3]" className="self-start" />
        </div>
      </Abschnitt>

      {/* 9. Die Wissenschaft dahinter */}
      <Abschnitt id="wissenschaft" kicker={wissenschaft.kopf.kicker} titel={wissenschaft.kopf.titel}>
        <div className="grid gap-8 md:grid-cols-2 md:gap-14">
          <div className="space-y-6">
            <Markdown text={wissenschaft.text} />
            <Link href="/wissenschaft" className={WEITER}>
              {wissenschaft.kopf.link || "Mehr zur Wissenschaft"}
            </Link>
          </div>
          <Platzhalter text={wissenschaft.kopf.grafik || "Grafik, Phase 2"} verhaeltnis="aspect-[16/10]" className="self-start" />
        </div>
      </Abschnitt>

      {/* 10. Deine Daten */}
      <Abschnitt id="daten" kicker={daten.kopf.kicker} titel={daten.kopf.titel}>
        <div className="space-y-6">
          <Markdown text={daten.text} />
          <Link href="/datenschutz" className={WEITER}>
            {daten.kopf.link || "Zur Datenschutzerklärung"}
          </Link>
        </div>
      </Abschnitt>

      {/* 11. Preise — die Zahlen kommen aus dem Code */}
      <Abschnitt id="preise" kicker={preise.kopf.kicker} titel={preise.kopf.titel} einleitung={preise.kopf.untertitel}>
        <div className="space-y-6">
          <Preise />
          <Link href="/preise" className={WEITER}>
            {preise.kopf.link || "Alles zu Preisen und Abo"}
          </Link>
        </div>
      </Abschnitt>

      {/* 12. FAQ, die acht haeufigsten */}
      <Abschnitt id="fragen" kicker="Fragen" titel="Was vorher gefragt wird.">
        <div className="space-y-6">
          <Faq fragen={fragen} />
          <Link href="/faq" className={WEITER}>
            Alle Fragen und Antworten
          </Link>
        </div>
      </Abschnitt>

      {/* 13. Wer dahinter steht — erst, wenn der Text da ist (M9) */}
      {gruender && (
        <Abschnitt id="wer-dahinter-steht" kicker="Wer dahinter steht" titel={gruender.titel}>
          <div className="space-y-6">
            <Markdown text={gruender.text} />
            <Link href="/ueber" className={WEITER}>
              Mehr über Sniixx
            </Link>
          </div>
        </Abschnitt>
      )}

      {/* 14. Schluss */}
      <section className="border-t border-linie bg-toenung">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-16 sm:px-8 sm:py-24">
          <h2 className="max-w-[20ch] text-[32px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[48px]">{schluss.titel}</h2>
          {schluss.untertitel && <p className="mt-5 max-w-[48ch] text-[18px] leading-[1.5] text-grau sm:text-[20px]">{schluss.untertitel}</p>}
          <div className="mt-8">
            <a href={registrierenUrl()} className="inline-block rounded-full bg-akzent px-6 py-3.5 text-[16px] font-bold text-akzent-text hover:opacity-90">
              {schluss.knopf || knopf}
            </a>
            {schluss.hinweis && <p className="mt-3 text-[14px] text-grau">{schluss.hinweis}</p>}
          </div>
        </div>
      </section>
    </>
  );
}
