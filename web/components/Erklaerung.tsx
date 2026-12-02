"use client";

/**
 * Das "i" neben einer Zahl: tippen zeigt, wie sie zustande kommt.
 *
 * EIN Baustein fuer alle Seiten. Was er zusagt:
 *   - Kein Layoutsprung: der Knopf ist 15 px gross und sitzt in der
 *     Beschriftungszeile, die Erklaerung liegt ueber der Seite und verschiebt
 *     nichts — die Zahl bleibt, wo sie ist.
 *   - Sie steht IMMER vollstaendig im Bild und IMMER ueber allem anderen.
 *   - Tippen, nicht Hover (auf dem Handy gibt es kein Hover). Schliessen per
 *     Tipp daneben, per Escape und ueber den Knopf selbst.
 *   - Tastatur: der Knopf ist ein echter <button> mit aria-expanded und
 *     aria-controls; Escape schliesst, der Fokus bleibt auf dem Knopf.
 *
 * ── WARUM EIN PORTAL, UND ZWAR ZWINGEND ───────────────────────────────────
 *
 * Am 17.09.2026 gemeldet: "kann man meist nicht lesen, weil es einen
 * transparenten Hintergrund hat, und es wird irgendwo angezeigt und auf dem
 * Handy teils abgeschnitten." Drei Symptome, EINE Ursache.
 *
 * Die Karte hing im DOM unter `<section class="rise">`. Diese Klasse animiert
 * `transform: translateY(8px) -> 0` mit `forwards` — der Endzustand bleibt
 * also als `transform: matrix(1,0,0,1,0,0)` stehen. Sichtbar ist das nichts,
 * fuer CSS ist es alles: **ein Element mit transform wird zum Bezugsrahmen
 * fuer `position: fixed` und oeffnet einen eigenen Stapelkontext.** Damit
 *   - wurden top/left relativ zu diesem Abschnitt gerechnet statt zum
 *     Viewport (gemessen: 304 px zu tief) — "wird irgendwo angezeigt";
 *   - galt `z-index: 60` nur INNERHALB des Abschnitts, andere Abschnitte lagen
 *     darueber — die Karte schien durchsichtig, tatsaechlich lag der
 *     Seiteninhalt davor;
 *   - lief sie unten aus dem Bild — "abgeschnitten".
 *
 * Ein Portal an `document.body` nimmt die Karte aus jedem fremden Bezugsrahmen
 * heraus. Die `rise`-Animation bleibt unangetastet: sie ist richtig, sie war
 * nur der falsche Ort zum Verankern.
 *
 * ── HANDY: EIN BLATT, KEINE SCHWEBENDE KARTE ──────────────────────────────
 *
 * Unter 640 px liegt die Erklaerung als Blatt am unteren Rand — volle Breite,
 * feste Stelle, immer im Bild. Eine schwebende Karte muss auf einem schmalen
 * Display ohnehin fast die ganze Breite einnehmen; sie dann noch am Knopf
 * auszurichten bringt nichts und kostet genau die Raender, an denen sie
 * abgeschnitten wurde. Ab 640 px bleibt sie beim Knopf, weil dort der Bezug
 * zur Zahl die nuetzlichere Information ist.
 *
 * Die TEXTE stehen in lib/erklaerungen.ts und sind aus der jeweiligen
 * Rechnung abgeleitet — nicht hier, damit Text und Code an einer Stelle
 * nebeneinanderliegen und ein Umbau der Formel den Text mitnimmt.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { lageFuer, gleicheLage, type Lage } from "@/lib/erklaerungLage";

export type ErklaerungText = {
  /** Kurzer Titel der Karte, meist die Bezeichnung der Zahl. */
  titel: string;
  /** Die Herleitung in Klartext. Absaetze ueber "\n\n". */
  text: string;
  /** Woher die Rechnung kommt (Datei / Funktion) — fuer den Athleten, der nachlesen will. */
  quelle?: string;
};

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
    // BEIM SCROLLEN NACHFUEHREN, NICHT SCHLIESSEN. Vorher schloss jedes
    // Scroll-Ereignis die Karte — richtig gemeint (sie haengt am Knopf und
    // stuende sonst am falschen Ort), in der Wirkung aber: wer scrollt und
    // gleich danach tippt, dessen Karte ging sofort wieder zu. Beim
    // Traegheitsscrollen eines Touchpads ist das der Normalfall, und im Test
    // liess sich genau das reproduzieren (zwei von sieben Knoepfen oeffneten
    // nicht). Jetzt wandert sie mit; erst wenn der Knopf aus dem Bild ist,
    // schliesst sie.
    let frame = 0;
    const nachfuehren = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = knopf.current?.getBoundingClientRect();
        if (!rect) return zu();
        if (rect.bottom < 0 || rect.top > window.innerHeight) return zu();
        const neu = lageFuer(rect, window.innerWidth, window.innerHeight);
        // Nur setzen, wenn sich wirklich etwas aendert — sonst rendert das
        // Blatt (dessen Lage fest ist) bei jedem Frame neu.
        setLage((alt) => (alt && gleicheLage(alt, neu) ? alt : neu));
      });
    };
    document.addEventListener("pointerdown", tipp, true);
    document.addEventListener("keydown", taste, true);
    window.addEventListener("resize", nachfuehren);
    window.addEventListener("scroll", nachfuehren, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", tipp, true);
      document.removeEventListener("keydown", taste, true);
      window.removeEventListener("resize", nachfuehren);
      window.removeEventListener("scroll", nachfuehren, true);
    };
  }, [offen]);

  const umschalten = () => {
    if (offen) return setLage(null);
    const rect = knopf.current?.getBoundingClientRect();
    if (rect) setLage(lageFuer(rect, window.innerWidth, window.innerHeight));
  };

  // RADIUS UND SCROLLEN LIEGEN AUF ZWEI ELEMENTEN: stehen sie zusammen auf
  // einem, zeichnet der Browser die Bildlaufleiste rechteckig in die
  // Border-Box und schneidet die Ecken ab (derselbe Fehler wie in der
  // Aktivitaets-Detailkarte, am 17.09.2026 gemeldet).
  const inhalt = lage ? (
    <>
      {/* Beim Blatt eine leichte Abdunklung: sie trennt die Erklaerung vom
          Inhalt und macht den Tipp daneben zu einer sichtbaren Flaeche. */}
      {lage.art === "blatt" ? <div className="fixed inset-0 z-[60] bg-black/40" aria-hidden /> : null}
      <div
        ref={karte}
        id={id}
        role="dialog"
        aria-label={`Erklärung: ${zu}`}
        style={
          lage.art === "blatt"
            ? { position: "fixed", left: 0, right: 0, bottom: 0, maxHeight: "80vh", zIndex: 61 }
            : { position: "fixed", top: lage.top, bottom: lage.bottom, left: lage.left, width: lage.breite, maxHeight: lage.maxHoehe, zIndex: 61 }
        }
        className={[
          "flex flex-col overflow-hidden border border-surface-border bg-surface text-left text-[12.5px] leading-snug text-ink",
          // Deutlich abgesetzt: auf hellem Grund traegt der Schatten, auf
          // dunklem der Rand — weiss auf #faf7f6 bzw. #231715 auf #1a0f0e ist
          // fuer sich genommen kaum ein Unterschied.
          "shadow-[0_10px_36px_rgba(0,0,0,0.24)] ring-1 ring-black/5 dark:ring-white/10",
          lage.art === "blatt" ? "rounded-t-[14px]" : "rounded-[10px]",
        ].join(" ")}
      >
        {/* Das Blatt endet am unteren Bildschirmrand: auf dem iPhone
            (viewportFit "cover", app/layout.tsx) haelt das Polster den
            letzten Satz ueber dem Home-Balken. */}
        <div className={`min-h-0 overflow-y-auto p-3.5 ${lage.art === "blatt" ? "pb-[calc(0.875rem+env(safe-area-inset-bottom))]" : ""}`}>
          <div className="mb-1.5 flex items-start justify-between gap-3">
            <p className="text-[12.5px] font-medium">{titel ?? zu}</p>
            <button
              type="button"
              onClick={() => setLage(null)}
              aria-label="Erklärung schliessen"
              // Auf dem Handy eine echte Trefferflaeche statt eines 12-px-Kreuzes.
              className="-mr-1.5 -mt-1.5 rounded px-2 py-1 text-[15px] leading-none text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand sm:text-[12px]"
            >
              ×
            </button>
          </div>
          {text.split("\n\n").map((abs, i) => (
            <p key={i} className={i > 0 ? "mt-1.5 text-muted" : "text-muted"}>
              {abs}
            </p>
          ))}
          {quelle ? <p className="mt-2 text-[11px] text-faint">{quelle}</p> : null}
        </div>
      </div>
    </>
  ) : null;

  return (
    <>
      <button
        ref={knopf}
        type="button"
        onClick={umschalten}
        aria-label={`Erklärung: ${zu}`}
        aria-expanded={offen}
        aria-controls={offen ? id : undefined}
        // SICHTBAR 15 px, TREFFBAR 33 px: der Punkt soll in der
        // Beschriftungszeile leise bleiben, aber ein Finger trifft keine
        // 15-px-Flaeche. Das unsichtbare ::after vergroessert nur die
        // Trefferflaeche und veraendert das Layout nicht (absolut positioniert).
        className="relative ml-1.5 inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border border-current align-[-2px] font-serif text-[10px] font-semibold italic leading-none text-muted after:absolute after:-inset-[9px] after:content-[''] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        i
      </button>
      {/* AN document.body, nicht hier: siehe der Kopf dieser Datei. Ohne das
          verankert der naechste Vorfahre mit transform die Karte bei sich. */}
      {inhalt && typeof document !== "undefined" ? createPortal(inhalt, document.body) : null}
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
