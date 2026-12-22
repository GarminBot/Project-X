import Link from "next/link";
import { Sterne } from "@/components/Bewertungen";
import type { Bewertungen } from "@/lib/bewertungen";

/**
 * Das Siegel unten rechts auf der Startseite (Wunsch des Inhabers,
 * 19.10.2026: „unten rechts wie so ein popup … man kann drauf drücken dann
 * kommt man zu den ganzen bewertungen mit text“; aus drei Entwuerfen gewaehlt:
 * C, das dunkle Siegel). Ein Link nach /bewertungen, kein Skript.
 *
 * Dunkel ueber .nacht: die Klasse setzt nur die Tokens neu, Sterne und Text
 * sind dieselben wie im Abschnitt. Die feine Linie (Linie der Nacht) haelt es
 * ueber dunklen Fotos und im dunklen Modus vom Grund ab. Sterne in Tinte,
 * nie in Rot — Rot heisst auf dieser Seite nie „gut“.
 *
 * Solange der Hinweis zum ersten Besuch (components/Hinweis.tsx) offen ist,
 * wartet es — beide sitzen unten rechts (globals.css, .bewertung-schwebt).
 * Ab drei Bewertungen, wie der Abschnitt (app/page.tsx).
 */
function Pfeil() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

export default function BewertungsHinweis({ stand }: { stand: Bewertungen }) {
  const wert = stand.schnitt ?? 0;
  // Ohne .ziffern: unter tabellarischen Ziffern stuende der Punkt auf Ziffernbreite („5 . 0“).
  const schnitt = wert.toFixed(1);
  const anzahl = `${stand.anzahl} ${stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}`;
  return (
    <Link
      href="/bewertungen"
      aria-label={`${schnitt} von 5 Sternen aus ${anzahl} — alle Bewertungen lesen`}
      className="bewertung-schwebt nacht schwebt hebt-sich fixed right-5 bottom-5 z-20 flex items-center gap-4 rounded-[4px] border border-linie bg-nacht py-3.5 pr-5 pl-5 text-tinte max-sm:gap-3 max-sm:py-2.5 max-sm:pr-4 max-sm:pl-4 lg:right-8 lg:bottom-8"
    >
      {/* Auf dem Handy kompakter: in voller Groesse deckte das Siegel im Hero den Untertitel (19.10.2026) und die Balken zum Umschalten (22.12.2026). */}
      <span className="zahl-klein max-sm:text-[34px]">{schnitt}</span>
      <span className="flex flex-col gap-1 max-sm:[&_svg]:size-3">
        <Sterne wert={wert} groesse={14} />
        <span className="inline-flex items-center gap-1.5 text-[13px] text-grau max-sm:text-[12px]">
          {anzahl} <Pfeil />
        </span>
      </span>
    </Link>
  );
}
