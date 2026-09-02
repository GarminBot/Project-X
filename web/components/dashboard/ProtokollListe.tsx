"use client";

/**
 * Die scrollbare Liste des Protokolls — mit dem Sprung zu "jetzt".
 *
 * Vorher begann die Liste oben, beim ersten Eintrag des Tages, und der Athlet
 * scrollte jedes Mal bis zur Gegenwart. Jetzt steht beim Oeffnen der
 * Jetzt-Strich im unteren Drittel: was war, darueber; was kommt, darunter.
 *
 * Sofort im Effekt, nicht erst im naechsten Frame: der Verlauf ist
 * serverseitig gerendert, die Hoehen stehen also schon — und ein Tab im
 * Hintergrund zeichnet keine Frames (die Lehre aus CoachChat.tsx).
 */

import { useEffect, useRef, type ReactNode } from "react";

export default function ProtokollListe({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);

  // NUR beim Einhaengen: die Seite laedt sich alle fuenf Minuten neu
  // (LiveAktualisierung), und ein Effekt ohne Abhaengigkeiten haette dann
  // jedes Mal zu "jetzt" zurueckgesprungen — wer gerade den Morgenbericht
  // oben liest, verloere die Stelle.
  useEffect(() => {
    const ol = ref.current;
    if (!ol) return;
    const jetzt = ol.querySelector<HTMLElement>("[data-jetzt]");
    if (!jetzt) {
      ol.scrollTop = ol.scrollHeight;
      return;
    }
    ol.scrollTop = Math.max(0, jetzt.offsetTop - ol.clientHeight * 0.62);
  }, []);

  return (
    <ol ref={ref} className="protokoll-scroll relative mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-2">
      {children}
    </ol>
  );
}
