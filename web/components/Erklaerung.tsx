"use client";

/**
 * Das "i" neben einer Zahl: tippen zeigt, wie sie zustande kommt.
 *
 * EIN Baustein fuer alle Seiten. Was er zusagt:
 *   - Kein Layoutsprung: der Knopf ist 15 px gross und sitzt in der
 *     Beschriftungszeile, die Erklaerung liegt `position: fixed` ueber der
 *     Seite und verschiebt nichts — die Zahl bleibt, wo sie ist.
 *   - Tippen, nicht Hover (auf dem Handy gibt es kein Hover). Schliessen per
 *     Tipp daneben, per Escape, per Scrollen (sonst stuende die Karte am
 *     falschen Ort) und ueber den Knopf selbst.
 *   - Tastatur: der Knopf ist ein echter <button> mit aria-expanded und
 *     aria-controls; Escape schliesst, der Fokus bleibt auf dem Knopf.
 *   - Schmales Display: die Karte ist hoechstens so breit wie der Bildschirm
 *     minus Rand und wird nach links verschoben, statt rechts hinauszulaufen.
 *   - Zurueckhaltend, aber findbar: gedaempfte Farbe (--muted, Kontrast ueber
 *     7:1 auf hellem und dunklem Grund), kein ausgegrauter Punkt.
 *
 * Die TEXTE stehen in lib/erklaerungen.ts und sind aus der jeweiligen
 * Rechnung abgeleitet — nicht hier, damit Text und Code an einer Stelle
 * nebeneinanderliegen und ein Umbau der Formel den Text mitnimmt.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type ErklaerungText = {
  /** Kurzer Titel der Karte, meist die Bezeichnung der Zahl. */
  titel: string;
  /** Die Herleitung in Klartext. Absaetze ueber "\n\n". */
  text: string;
  /** Woher die Rechnung kommt (Datei / Funktion) — fuer den Athleten, der nachlesen will. */
  quelle?: string;
};

type Lage = { top?: number; bottom?: number; left: number; breite: number };

const RAND = 12;
const BREITE_MAX = 352;

function lageFuer(rect: DOMRect): Lage {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const breite = Math.min(BREITE_MAX, vw - 2 * RAND);
  // Linksbuendig unter dem Knopf, aber nie ueber den rechten Rand hinaus.
  const left = Math.max(RAND, Math.min(rect.left - 6, vw - breite - RAND));
  // Im unteren Drittel des Bildschirms oeffnet die Karte nach oben — gemessen
  // wird nichts, deshalb keine setState-Kaskade nach dem Rendern.
  if (rect.bottom > vh * 0.62) return { bottom: vh - rect.top + 6, left, breite };
  return { top: rect.bottom + 6, left, breite };
}

export default function Erklaerung({ zu, text, quelle, titel }: { zu: string } & Partial<ErklaerungText> & { text: string }) {
  const id = useId();
  const knopf = useRef<HTMLButtonElement>(null);
  const karte = useRef<HTMLDivElement>(null);
  const [lage, setLage] = useState<Lage | null>(null);
  const offen = lage != null;

  useEffect(() => {
    if (!offen) return;
    const zu = () => setLage(null);
    const tipp = (e: PointerEvent) => {
      const ziel = e.target as Node | null;
      if (karte.current?.contains(ziel) || knopf.current?.contains(ziel)) return;
      zu();
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        zu();
        knopf.current?.focus();
      }
    };
    document.addEventListener("pointerdown", tipp, true);
    document.addEventListener("keydown", taste, true);
    window.addEventListener("scroll", zu, true);
    window.addEventListener("resize", zu);
    return () => {
      document.removeEventListener("pointerdown", tipp, true);
      document.removeEventListener("keydown", taste, true);
      window.removeEventListener("scroll", zu, true);
      window.removeEventListener("resize", zu);
    };
  }, [offen]);

  const umschalten = () => {
    if (offen) return setLage(null);
    const rect = knopf.current?.getBoundingClientRect();
    if (rect) setLage(lageFuer(rect));
  };

  return (
    <>
      <button
        ref={knopf}
        type="button"
        onClick={umschalten}
        aria-label={`Erklärung: ${zu}`}
        aria-expanded={offen}
        aria-controls={offen ? id : undefined}
        className="ml-1.5 inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border border-current align-[-2px] font-serif text-[10px] font-semibold italic leading-none text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        i
      </button>
      {offen ? (
        <div
          ref={karte}
          id={id}
          role="dialog"
          aria-label={`Erklärung: ${zu}`}
          style={{ position: "fixed", top: lage.top, bottom: lage.bottom, left: lage.left, width: lage.breite, zIndex: 60 }}
          className="max-h-[70vh] overflow-y-auto rounded-[8px] border border-hairline bg-surface p-3 text-left text-[12.5px] leading-snug text-ink shadow-[0_8px_28px_rgba(0,0,0,0.16)]"
        >
          <div className="mb-1.5 flex items-start justify-between gap-3">
            <p className="text-[12.5px] font-medium">{titel ?? zu}</p>
            <button
              type="button"
              onClick={() => setLage(null)}
              aria-label="Erklärung schliessen"
              className="-mr-1 -mt-1 rounded px-1.5 py-0.5 text-[12px] text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            >
              ×
            </button>
          </div>
          {text.split("\n\n").map((abs, i) => (
            <p key={i} className={i > 0 ? "mt-1.5 text-muted" : "text-muted"}>
              {abs}
            </p>
          ))}
          {quelle ? <p className="mt-2 font-mono text-[10.5px] text-faint">{quelle}</p> : null}
        </div>
      ) : null}
    </>
  );
}

/** Beschriftung plus "i" in einer Zeile — fuer dt-Zeilen und Titel. */
export function MitErklaerung({ children, info, zu }: { children: ReactNode; info?: ErklaerungText | null; zu: string }) {
  if (!info) return <>{children}</>;
  return (
    <span className="inline-flex items-center">
      {children}
      <Erklaerung zu={zu} titel={info.titel} text={info.text} quelle={info.quelle} />
    </span>
  );
}
