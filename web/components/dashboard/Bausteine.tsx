/**
 * Die wiederkehrenden Bauteile der Klartext-Sprache.
 *
 * Zwei Regeln halten sie zusammen:
 *  1. Eine Messung sieht IMMER gleich aus — Ziffern gleicher Breite, Skala mit
 *     beschrifteten Enden, Marke auf der Messkante. Wer eine Zahl sieht, weiss
 *     sofort, woran sie gemessen ist.
 *  2. Was fehlt, bleibt sichtbar leer und sagt WARUM. Ein geschaetzter Wert an
 *     der Stelle einer Messung waere die teuerste Luege, die diese App
 *     erzaehlen koennte.
 */

import type { ReactNode } from "react";

/**
 * Eine waagrechte Messskala mit beschrifteten Enden und einer Marke.
 *
 * Nur die ENDEN tragen Zahlen. Ein voll beschriftetes Raster wuerde die eine
 * Zahl, um die es geht, in Rauschen ertraenken.
 */
export function Skala({
  wert,
  min,
  max,
  anzeige,
  linksLabel,
  rechtsLabel,
  titel,
  hinweis,
}: {
  wert: number | null;
  min: number;
  max: number;
  /** Was an der Marke steht. Ohne Angabe der gerundete Wert. */
  anzeige?: string;
  linksLabel: string;
  rechtsLabel: string;
  titel: string;
  hinweis?: ReactNode;
}) {
  const spanne = Math.max(1e-9, max - min);
  const anteil = wert == null ? null : Math.min(1, Math.max(0, (wert - min) / spanne));

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-[13px] font-medium text-ink">{titel}</span>
        {hinweis ? <span className="text-[13px] text-muted">{hinweis}</span> : null}
      </div>

      <div className="relative h-[2.6rem]">
        {anteil != null && (
          <span
            style={{ left: `${anteil * 100}%` }}
            className="tnum absolute top-0 -translate-x-1/2 whitespace-nowrap font-mono text-[13px] font-medium text-ink"
          >
            {anzeige ?? Math.round(wert as number)}
          </span>
        )}
        {/* Messkante */}
        <div className="absolute left-0 right-0 top-[1.55rem] border-t border-rule">
          {Array.from({ length: 21 }, (_, i) => (
            <span
              key={i}
              style={{ left: `${(i / 20) * 100}%` }}
              className={`absolute top-0 w-px ${i % 5 === 0 ? "h-[4px] bg-tick" : "h-[2px] bg-hairline"}`}
            />
          ))}
          {anteil != null && (
            <span
              style={{ left: `${anteil * 100}%` }}
              className="absolute -top-[11px] h-[15px] w-[2px] -translate-x-1/2 bg-brand"
            />
          )}
        </div>
        <span className="tnum absolute left-0 top-[1.9rem] font-mono text-[10px] text-faint">{linksLabel}</span>
        <span className="tnum absolute right-0 top-[1.9rem] font-mono text-[10px] text-faint">{rechtsLabel}</span>
      </div>

      {anteil == null && (
        <p className="-mt-2 text-[13px] text-muted">Noch kein Wert — sobald Daten da sind, steht die Marke hier.</p>
      )}
    </div>
  );
}

export type BelegZelle = {
  label: string;
  /** Der Messwert. null heisst: es gibt ihn nicht, und das wird gesagt. */
  wert: string | null;
  einheit?: string;
  /** Woher der Wert kommt, wie alt er ist, welche Einheit — eine Zeile. */
  notiz?: string | null;
  /** Steht statt des Werts, wenn er fehlt. Sagt WARUM, nicht nur DASS. */
  leerGrund?: string;
};

/**
 * Die Belegzeile: woraus das Urteil oben entstanden ist.
 *
 * Bewusst KEINE Karten mit Raendern. Haarlinien zwischen den Zellen tragen
 * dieselbe Gruppierung und lassen den Zahlen die Buehne.
 */
export function BelegZeile({ titel, zellen }: { titel: string; zellen: BelegZelle[] }) {
  return (
    <section aria-labelledby="belege-titel" className="rise rise-3 border-t border-hairline pt-4">
      <h2 id="belege-titel" className="mb-3 text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
        {titel}
      </h2>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-0">
        {zellen.map((z, i) => (
          <div
            key={z.label}
            className={i > 0 ? "lg:border-l lg:border-hairline lg:pl-5" : "lg:pr-5"}
          >
            <dt className="mb-1 text-[12.5px] text-muted">{z.label}</dt>
            <dd>
              {z.wert != null ? (
                <span className="flex items-baseline gap-1">
                  <span className="tnum font-[family-name:var(--font-display)] text-[26px] font-medium leading-none text-ink">
                    {z.wert}
                  </span>
                  {z.einheit ? <span className="text-[12.5px] text-muted">{z.einheit}</span> : null}
                </span>
              ) : (
                <span className="inline-block rounded-full border border-hairline px-2.5 py-1 text-[12px] text-muted">
                  {z.leerGrund ?? "Keine Daten"}
                </span>
              )}
              {z.notiz ? <span className="mt-1.5 block text-[12px] leading-snug text-muted">{z.notiz}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Ein Hinweis, der etwas verlangt oder warnt. Kein Kasten mit Farbfläche:
 * ein Steg links, sonst nichts. Die Semantikfarben (Warnung, Gefahr) bleiben
 * strikt von der Personenfarbe getrennt.
 */
export function Hinweis({
  art = "info",
  children,
}: {
  art?: "info" | "warnung" | "gefahr";
  children: ReactNode;
}) {
  const steg =
    art === "gefahr"
      ? "border-rose-500/70"
      : art === "warnung"
        ? "border-amber-500/70"
        : "border-brand/60";
  return (
    <p className={`border-l-2 ${steg} py-0.5 pl-3 text-[13.5px] leading-relaxed text-muted`}>{children}</p>
  );
}
