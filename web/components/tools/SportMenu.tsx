"use client";

/**
 * Das Sportart-Menue auf /tools: eine Zeile mit allen neun Sportarten, die
 * Hauptsportart des Athleten vorausgewaehlt (mit Marke), die anderen
 * anklickbar. Die Rechner je Sportart kommen fertig vom Server; hier wird
 * nur gewaehlt, welcher Satz sichtbar ist.
 *
 * Alle Saetze bleiben im DOM (hidden statt entfernt): ein Wechsel und
 * zurueck verliert keine Eingabe, und ein Vorleser kann alles lesen.
 */

import { useState, type ReactNode } from "react";

export default function SportMenu({
  sportarten,
  standard,
}: {
  sportarten: { id: string; label: string; inhalt: ReactNode; anzahl: number; eigene: boolean }[];
  standard: string;
}) {
  const [aktiv, setAktiv] = useState(sportarten.some((s) => s.id === standard) ? standard : (sportarten[0]?.id ?? ""));
  if (sportarten.length === 0) return null;
  return (
    <div>
      <div role="tablist" aria-label="Sportart" className="flex flex-wrap gap-1.5">
        {sportarten.map((s) => (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={s.id === aktiv}
            onClick={() => setAktiv(s.id)}
            className={[
              "rounded-full border px-3 py-1.5 text-[12.5px] transition-colors duration-150",
              s.id === aktiv
                ? "border-ink bg-ink text-[color:var(--background)]"
                : "border-hairline text-muted hover:border-rule hover:text-ink",
            ].join(" ")}
          >
            {s.label}
            {s.eigene ? (
              <span aria-hidden="true" className={["ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle", s.id === aktiv ? "bg-[color:var(--background)]" : "bg-brand"].join(" ")} />
            ) : null}
            {s.eigene ? <span className="sr-only"> (deine Sportart)</span> : null}
          </button>
        ))}
      </div>
      {sportarten.map((s) => (
        <div key={s.id} role="tabpanel" hidden={s.id !== aktiv} className="mt-6 space-y-9">
          {s.inhalt}
        </div>
      ))}
    </div>
  );
}
