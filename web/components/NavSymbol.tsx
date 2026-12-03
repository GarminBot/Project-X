/**
 * Die Symbole der Navigation — je Ziel eins, nach Pfad; dazu "mehr" für den
 * Knopf, der die Liste öffnet (kein Pfad, er führt nirgends hin).
 *
 * Für die Plätze der Leiste gibt es zwei Fassungen wie bei TikTok und
 * Instagram: Umriss für die anderen, gefüllt für die Seite, auf der man ist.
 * Die Einträge der Liste hinter «Mehr» brauchen nur den Umriss. Der Coach
 * steht immer weiss auf seinem roten Knopf und hat keine gefüllte Fassung.
 *
 * Ohne Zustand: Leiste und Liste (components/MehrMenue.tsx) zeichnen dieselben
 * Symbole. Die Beschriftungen stehen NICHT hier, sondern in lib/appMenue.ts.
 */

import type { ReactNode } from "react";

type Props = { href: string; gefuellt?: boolean; className?: string };

const UMRISS = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export default function NavSymbol({ href, gefuellt = false, className }: Props) {
  const svg = (inhalt: ReactNode, voll = false) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...(voll ? { fill: "currentColor" } : UMRISS)}>
      {inhalt}
    </svg>
  );

  switch (href) {
    case "/":
      // Haus mit Tür; gefüllt ist die Tür ausgespart.
      return gefuellt
        ? svg(<path fillRule="evenodd" d="M12.62 3.3a1 1 0 0 0-1.24 0l-7.9 6.25a1.3 1.3 0 0 0-.48 1V19A2.6 2.6 0 0 0 5.6 21.6h12.8A2.6 2.6 0 0 0 21 19v-8.45a1.3 1.3 0 0 0-.48-1zM10.8 15.2a.8.8 0 0 0-.8.8v5.6h4V16a.8.8 0 0 0-.8-.8z" />, true)
        : svg(<path d="M4 10.4 12 4l8 6.4V19a1.6 1.6 0 0 1-1.6 1.6H14v-4.6a.8.8 0 0 0-.8-.8h-2.4a.8.8 0 0 0-.8.8v4.6H5.6A1.6 1.6 0 0 1 4 19z" />);
    case "/plan":
      // Kalenderblatt; gefüllt mit ausgesparter Kopflinie.
      return gefuellt
        ? svg(
            <>
              <path fillRule="evenodd" d="M6.1 4.4A2.6 2.6 0 0 0 3.5 7v11.4A2.6 2.6 0 0 0 6.1 21h11.8a2.6 2.6 0 0 0 2.6-2.6V7a2.6 2.6 0 0 0-2.6-2.6zM3.5 9.1h17v1.6h-17z" />
              <path d="M8 2.8v3.6M16 2.8v3.6" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
            </>,
            true,
          )
        : svg(
            <>
              <rect x="3.5" y="5" width="17" height="15.5" rx="2.6" />
              <path d="M3.5 9.9h17M8 3v4M16 3v4" />
            </>,
          );
    case "/coach":
      // Sprechblase — weiss auf dem roten Knopf, deshalb etwas kräftiger.
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...UMRISS} strokeWidth={2.1}>
          <path d="M5.6 4.8h12.8a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1-1.6 1.6H11l-4.3 3.3a.45.45 0 0 1-.7-.36V16.4h-.4A1.6 1.6 0 0 1 4 14.8V6.4a1.6 1.6 0 0 1 1.6-1.6Z" />
        </svg>
      );
    case "/analytics": {
      // Drei steigende Säulen; gefüllt mit derselben Kontur, damit sie beim
      // Wechsel nicht schmaler werden.
      const saeulen = (
        <>
          <rect x="4" y="12.5" width="4" height="8" rx="1.2" />
          <rect x="10" y="8" width="4" height="12.5" rx="1.2" />
          <rect x="16" y="3.5" width="4" height="17" rx="1.2" />
        </>
      );
      return gefuellt ? (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...UMRISS} fill="currentColor">
          {saeulen}
        </svg>
      ) : (
        svg(saeulen)
      );
    }
    case "mehr":
      // Der Knopf «Mehr»: drei Striche (☰). Ein Strich hat keine Fläche — die
      // aktive Fassung (Liste offen oder eine ihrer Seiten) ist kräftiger.
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...UMRISS} strokeWidth={gefuellt ? 2.6 : 1.8}>
          <path d="M4 6.5h16M4 12h16M4 17.5h16" />
        </svg>
      );

    // ── Die Einträge der Liste hinter «Mehr» ───────────────────────────
    case "/profil":
      return svg(
        <>
          <circle cx="12" cy="8.2" r="3.7" />
          <path d="M4.8 20.4c.5-3.6 3.5-5.95 7.2-5.95s6.7 2.35 7.2 5.95" />
        </>,
      );

    case "/freunde":
      return svg(
        <>
          <circle cx="9" cy="8.4" r="3.2" />
          <path d="M3.4 19.6c.45-3.15 2.75-5.1 5.6-5.1s5.15 1.95 5.6 5.1" />
          <path d="M15.6 5.5a3.2 3.2 0 0 1 0 5.8M17.4 14.8c1.85.65 3 2.3 3.25 4.8" />
        </>,
      );
    case "/ernaehrung":
      // Gabel und Messer.
      return svg(
        <>
          <path d="M6.5 3v5.6a2.5 2.5 0 0 0 5 0V3M9 3v18" />
          <path d="M17.5 21V3c-1.9 1.1-3 3.4-3 6.6v3.9h3" />
        </>,
      );
    case "/verbindungen":
      // Uhr am Band: Geräte und Daten-Apps.
      return svg(
        <>
          <rect x="6.5" y="6.5" width="11" height="11" rx="3" />
          <path d="M9 6.5 9.6 3h4.8l.6 3.5M9 17.5l.6 3.5h4.8l.6-3.5M12 9.6V12l1.6 1.1" />
        </>,
      );
    case "/ki":
      // Funken: Sniixx in KI-Apps.
      return svg(
        <>
          <path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z" />
          <path d="M18 14.5l.75 2.05 2.05.75-2.05.75L18 20.1l-.75-2.05-2.05-.75 2.05-.75z" />
        </>,
      );
    case "/abo":
      // Karte.
      return svg(
        <>
          <rect x="3" y="5.5" width="18" height="13" rx="2.4" />
          <path d="M3 9.9h18M6.6 14.9h4" />
        </>,
      );
    case "/tools":
      // Rechner.
      return svg(
        <>
          <rect x="5" y="3" width="14" height="18" rx="2.4" />
          <path d="M8.5 7.4h7" />
          <path d="M9 12h.01M12 12h.01M15 12h.01M9 15.8h.01M12 15.8h.01M15 15.8h.01" strokeWidth={2.4} />
        </>,
      );
    case "/runclubs":
      // Fahne.
      return svg(<path d="M5.5 21V3.8M5.5 4.4c2.9-1.5 5.4 1.5 8.3 0 1.9-1 3.6-.85 4.7-.3v8.3c-1.1-.55-2.8-.7-4.7.3-2.9 1.5-5.4-1.5-8.3 0" />);
    case "/admin":
      // Schild.
      return svg(<path d="M12 3.2 5 6v5.6c0 4.3 2.9 7.55 7 9.2 4.1-1.65 7-4.9 7-9.2V6z" />);
    default:
      return svg(<circle cx="12" cy="12" r="7.5" />);
  }
}
