"use client";

/**
 * Reiter fuer ein Bild mit mehreren Ansichten (HRV / Schlaf / Ruhepuls,
 * Laufen / Rad, Zeit / Distanz). Die Inhalte kommen fertig vom Server —
 * hier wird nur gewaehlt, welcher gerade sichtbar ist.
 *
 * Alle Ansichten bleiben im DOM (hidden statt entfernt): ein Vorleser kann
 * sie weiterhin lesen, und ein Wechsel zeichnet nichts neu.
 */

import { useState, type ReactNode } from "react";

export default function Reiter({
  reiter,
  standard = 0,
  label,
}: {
  reiter: { name: string; inhalt: ReactNode; hinweis?: string }[];
  standard?: number;
  /** Fuer Vorleser: worum es bei der Auswahl geht ("Ansicht"). */
  label: string;
}) {
  const [aktiv, setAktiv] = useState(Math.min(standard, Math.max(0, reiter.length - 1)));
  if (reiter.length === 0) return null;
  return (
    <div>
      <div role="tablist" aria-label={label} className="mb-3 inline-flex flex-wrap gap-1 rounded-full border border-hairline p-0.5">
        {reiter.map((r, i) => (
          <button
            key={r.name}
            role="tab"
            type="button"
            aria-selected={i === aktiv}
            onClick={() => setAktiv(i)}
            className={[
              "rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150",
              i === aktiv ? "bg-ink text-[color:var(--background)]" : "text-muted hover:text-ink",
            ].join(" ")}
          >
            {r.name}
          </button>
        ))}
      </div>
      {reiter.map((r, i) => (
        <div key={r.name} role="tabpanel" hidden={i !== aktiv}>
          {r.hinweis ? <p className="mb-2 text-[12px] text-muted">{r.hinweis}</p> : null}
          {/* Eigener Behaelter: der Inhalt kommt als fertiges Element vom Server.
              Laege er neben dem Hinweis direkt im Kinder-Array, konnte React beim
              Abgleich nach einem Hot-Reload einen Key dafuer verlangen. */}
          <div>{r.inhalt}</div>
        </div>
      ))}
    </div>
  );
}
