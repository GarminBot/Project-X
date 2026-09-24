/**
 * Die oeffentliche Startseite.
 *
 * Sie ist die einzige Seite, die jemand OHNE Konto zu sehen bekommt — bis
 * hierher endete jeder Weg ausser /login an der Anmeldemaske. Ihr Text liegt
 * deshalb nicht hier, sondern in content/landing.md: so kann der Betreiber
 * ihn direkt auf GitHub im Browser aendern, ohne Code anzufassen und ohne
 * einen Baukasten daneben zu stellen.
 *
 * Gerendert wird mit demselben Markdown-Leser wie /framework
 * (lib/markdownLeicht.ts) — bewusst kein zweiter Renderer. Zwei Aufloesungen
 * derselben Sache laufen in diesem Projekt regelmaessig auseinander, und der
 * Fehler faellt dann nur auf einer der beiden Seiten auf.
 *
 * Die Seite liest KEINE Athletendaten. Sie ruft weder requireExistingUser()
 * noch getCurrentUser() — damit kann sie per Konstruktion nichts ausplaudern,
 * und der Proxy laesst sie ueber einen exakten Eintrag durch (nicht ueber ein
 * Praefix, das benachbarte Pfade mit oeffnen wuerde).
 */

import type { Metadata } from "next";
import MarkdownLeicht from "@/components/framework/MarkdownLeicht";
import { landingSeite } from "@/lib/landingDoc";
import { zielErlaubt } from "@/lib/markdownLeicht";

const knopfPrimaer =
  "inline-flex items-center justify-center rounded-full bg-brand px-5 py-2.5 text-[13.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97]";
const knopfLeise =
  "inline-flex items-center justify-center rounded-full border border-hairline px-5 py-2.5 text-[13.5px] text-ink transition-colors hover:border-rule";

export function generateMetadata(): Metadata {
  const { kopf } = landingSeite();
  return {
    // Der Produktname kommt aus der Vorlage im Layout ("%s — Sniixx"). Hier
    // steht nur, worum es auf DIESER Seite geht.
    title: kopf.titel || "Start",
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: "/start" },
  };
}

/** Ein Knopf, sofern Beschriftung UND ein erlaubtes Ziel vorliegen. */
function Knopf({ text, ziel, klasse }: { text: string; ziel: string; klasse: string }) {
  // Dieselbe Zielpruefung wie fuer Links im Fliesstext. Ein Tippfehler im
  // Kopf der Textdatei soll keinen Knopf erzeugen, der ins Leere fuehrt —
  // und erst recht kein javascript:-Ziel.
  if (!text.trim() || !zielErlaubt(ziel)) return null;
  const extern = !ziel.startsWith("/") && !ziel.startsWith("#");
  return (
    <a href={ziel} rel={extern ? "noreferrer" : undefined} className={klasse}>
      {text}
    </a>
  );
}

export default function StartSeite() {
  const { kopf, text } = landingSeite();

  return (
    // Schmaler als der uebrige Seiteninhalt (der geht ueber die volle
    // Breite): der Markdown-Leser deckelt Absaetze auf 72 Zeichen, eine
    // 64rem-Spalte laesst rechts daneben ein leeres Drittel stehen, waehrend
    // die Tabelle die volle Breite nimmt — Text und Tabelle standen dadurch
    // unterschiedlich weit. 46rem ist die gemeinsame Breite.
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-5">
        {/* "Sniixx Coach" ist der Name nach aussen (24.09.2026). Googles
            Markenpruefung verlangt ihn auf der Startseite, gleich wie im
            Anmeldefenster; tests/marke.test.mjs haelt beide Startseiten dabei. */}
        <p className="text-[12.5px] text-muted">Sniixx Coach · Trainingsbegleiter</p>
        {kopf.titel && (
          <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:max-w-[30ch] sm:text-[44px]">
            {kopf.titel}
          </h1>
        )}
        {kopf.untertitel && (
          <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">{kopf.untertitel}</p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Knopf text={kopf.knopf} ziel={kopf.knopfZiel} klasse={knopfPrimaer} />
          <Knopf text={kopf.knopf2} ziel={kopf.knopf2Ziel} klasse={knopfLeise} />
        </div>
      </header>

      <div className="rise rise-2 border-t border-hairline pt-2">
        <MarkdownLeicht text={text} />
      </div>

      <div className="rise rise-3 border-t border-hairline pt-6">
        <div className="flex flex-wrap gap-2">
          <Knopf text={kopf.knopf} ziel={kopf.knopfZiel} klasse={knopfPrimaer} />
          <Knopf text={kopf.knopf2} ziel={kopf.knopf2Ziel} klasse={knopfLeise} />
        </div>
      </div>
    </div>
  );
}
