// Das Trainings-Wissenschafts-Referenzdokument, in der App lesbar — und
// daneben das Athletinnen-Delta (RF-01 bis RF-16), das sonst nur der Coach
// ueber consult_framework erreicht.
//
// Warum in der App: /profil verlinkte frueher auf eine private GitHub-URL,
// die fuer jeden Tester ausser dem Besitzer auf einer 404-Seite endete —
// genau dort, wo die App erklaert, dass ihre Trainingslogik nicht aus dem
// Bauch des Modells kommt. Der Text liegt als Modul im Code
// (lib/frameworkDoc.ts, von dort speist sich auch der Coach-Kontext).
//
// Gerendert wird Markdown durch lib/markdownLeicht.ts: die Regel-Tabellen
// (349 Zeilen im Hauptdokument) standen vorher als rohe Pipes in einem <pre>.

import { athletinnenSections, frameworkSections, type FrameworkSection } from "@/lib/frameworkDoc";
import MarkdownLeicht from "@/components/framework/MarkdownLeicht";
import { Abschnitt } from "@/components/analytics/klartext/Rahmen";

export const metadata = { title: "Trainingswissenschaft" };

type Dokument = "haupt" | "athletinnen";

const DOKUMENTE: Record<
  Dokument,
  { label: string; eyebrow: string; sections: () => FrameworkSection[]; regel: RegExp; rest: string }
> = {
  haupt: {
    label: "Hauptdokument",
    eyebrow: "Trainingswissenschaft · Hauptdokument",
    sections: frameworkSections,
    regel: /^\|\s*(R-\d+)\s*\|/gm,
    rest: " — Zonen, Periodisierung, Tapering, Erholung und Ernährung. Bei jeder Planung liest dein Coach genau diesen Text.",
  },
  athletinnen: {
    label: "Athletinnen",
    eyebrow: "Trainingswissenschaft · Athletinnen-Ergänzung",
    sections: athletinnenSections,
    regel: /^\|\s*(RF-\d+)\s*\|/gm,
    rest: " — was für Athletinnen anders gilt: Zyklus, Energieverfügbarkeit, Verletzungsprävention. Ergänzt das Hauptdokument, ersetzt es nicht.",
  },
};

/** Zaehlt die Regel-IDs im Register, jede genau einmal. */
function regelAnzahl(sections: FrameworkSection[], muster: RegExp): number {
  const ids = new Set<string>();
  for (const s of sections) for (const m of s.inhalt.matchAll(muster)) ids.add(m[1]);
  return ids.size;
}

const textlink = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";

export default async function FrameworkPage({ searchParams }: { searchParams: Promise<{ dokument?: string }> }) {
  const { dokument } = await searchParams;
  const aktiv: Dokument = dokument === "athletinnen" ? "athletinnen" : "haupt";
  const doc = DOKUMENTE[aktiv];
  const sections = doc.sections();
  const regeln = regelAnzahl(sections, doc.regel);

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      <header className="rise rise-1 space-y-4">
        <p className="text-[12.5px] text-muted">{doc.eyebrow}</p>
        <h1 className="max-w-[28ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:max-w-[36ch] sm:text-[40px]">
          <span className="text-brand underline decoration-dotted decoration-[color:var(--brand-line)] underline-offset-[6px]">
            {regeln} Regeln
          </span>
          <span className="text-muted">{doc.rest}</span>
        </h1>
        <nav aria-label="Dokument" className="flex flex-wrap gap-2 pt-1">
          {(Object.keys(DOKUMENTE) as Dokument[]).map((k) => {
            const ist = k === aktiv;
            return (
              <a
                key={k}
                href={k === "haupt" ? "/framework" : `/framework?dokument=${k}`}
                aria-current={ist ? "page" : undefined}
                className={[
                  "inline-flex items-center rounded-full px-4 py-1.5 text-[13px] transition-transform duration-150 ease-out active:scale-[0.97]",
                  ist
                    ? "border border-transparent bg-brand-tint font-semibold text-ink"
                    : "border border-hairline text-muted hover:border-rule hover:text-ink",
                ].join(" ")}
              >
                {DOKUMENTE[k].label}
              </a>
            );
          })}
        </nav>
      </header>

      <div className="rise rise-2">
        <Abschnitt id="inhalt" titel="Inhalt" meta={`${sections.length} Abschnitte`}>
          {/* Zwei Listen statt eines Rasters: so laeuft die Nummerierung spaltenweise
              (0-9 links, 10-18 rechts) statt zeilenweise (0 links, 1 rechts). */}
          <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
            {[sections.slice(0, Math.ceil(sections.length / 2)), sections.slice(Math.ceil(sections.length / 2))].map((spalte, k) => (
              <ol key={k} className="space-y-1.5">
                {spalte.map((s) => (
                  <li key={s.nummer} className="flex gap-3 text-[13.5px] leading-snug">
                    <span className="tnum w-6 shrink-0 text-faint">{s.nummer}.</span>
                    <a href={`#abschnitt-${s.nummer}`} className="text-ink underline decoration-hairline underline-offset-[3px] hover:decoration-[color:var(--rule)]">
                      {s.titel}
                    </a>
                  </li>
                ))}
              </ol>
            ))}
          </div>
        </Abschnitt>
      </div>

      <div className="rise rise-3 space-y-9">
        {sections.map((s) => (
          <section key={s.nummer} id={`abschnitt-${s.nummer}`} className="scroll-mt-24 border-t border-hairline pt-6">
            <p className="text-[12.5px] text-muted">Abschnitt {s.nummer}</p>
            <h2 className="mt-1 max-w-[40ch] font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink">
              {s.titel}
            </h2>
            <div className="mt-4">
              {/* Die eigene "## N. Titel"-Zeile raus, sonst steht die Ueberschrift doppelt. */}
              <MarkdownLeicht text={s.inhalt.replace(/^\s*##\s.*\n/, "").trim()} />
            </div>
            <p className="mt-5">
              <a href="#inhalt" className={textlink}>
                ↑ Zum Inhalt
              </a>
            </p>
          </section>
        ))}
      </div>

      <p className="border-t border-hairline pt-5 text-[12.5px] text-faint">
        Keine medizinische Beratung. Bei Schmerzen oder Krankheitssymptomen gilt der Arztbesuch, nicht dieser Text.
      </p>
    </div>
  );
}
