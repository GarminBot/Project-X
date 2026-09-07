"use client";

import { useState } from "react";

/**
 * Oeffnet oder schliesst alle Abschnitte der Admin-Seite auf einmal.
 *
 * Die Abschnitte sind native <details> (app/admin/page.tsx, `Karte`); hier
 * wird nur ihr open-Attribut gesetzt — kein Zustand ausserhalb der DOM,
 * nichts, was sich gemerkt werden muesste. Der Knopftext folgt dem LETZTEN
 * KLICK, nicht dem tatsaechlichen Zustand: hat der Admin nach "Alle
 * aufklappen" drei Abschnitte einzeln geschlossen, steht weiter "Alle
 * zuklappen", und genau das tut der Klick dann auch. Den echten Zustand zu
 * spiegeln braeuchte einen Effekt, der die DOM beobachtet — fuer einen Knopf,
 * der in beiden Faellen tut, was draufsteht, ist das zu viel Maschine.
 */
export default function AlleAufklappen() {
  const [alleOffen, setAlleOffen] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        const naechst = !alleOffen;
        document.querySelectorAll<HTMLDetailsElement>("details[data-abschnitt]").forEach((d) => {
          d.open = naechst;
        });
        setAlleOffen(naechst);
      }}
      className="inline-flex shrink-0 items-center rounded-full border border-hairline px-3.5 py-1.5 text-[13px] text-muted transition-transform duration-150 ease-out hover:border-rule hover:text-ink active:scale-[0.97]"
    >
      {alleOffen ? "Alle zuklappen" : "Alle aufklappen"}
    </button>
  );
}
