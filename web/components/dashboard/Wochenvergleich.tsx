/**
 * Die letzten sieben Tage gegen die sieben davor — fuenf Zahlen in derselben
 * Sprache wie die Belegzeile: die Zahl gross, der Vorwert und die Differenz
 * daneben, Haarlinien statt Karten.
 */

import type { Wochenvergleich } from "@/lib/wochenvergleich";

function kurzDatum(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

export default function WochenvergleichZeile({ vergleich }: { vergleich: Wochenvergleich }) {
  return (
    <section aria-labelledby="wochen-titel" className="rise rise-3 border-t border-hairline pt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="wochen-titel" className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
          Letzte 7 Tage
        </h2>
        <p className="text-[11px] text-faint">
          {kurzDatum(vergleich.von)} bis {kurzDatum(vergleich.bis)} · gegen die 7 Tage davor
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-0">
        {vergleich.kennzahlen.map((k, i) => (
          <div key={k.label} className={i > 0 ? "lg:border-l lg:border-hairline lg:pl-5" : "lg:pr-5"}>
            <dt className="mb-1 text-[12.5px] text-muted">{k.label}</dt>
            <dd>
              {k.wert != null ? (
                <span className="flex items-baseline gap-1">
                  <span className="tnum font-[family-name:var(--font-display)] text-[26px] font-medium leading-none text-ink">
                    {k.wert}
                  </span>
                  {k.einheit ? <span className="text-[12.5px] text-muted">{k.einheit}</span> : null}
                </span>
              ) : (
                <span className="inline-block rounded-full border border-hairline px-2.5 py-1 text-[12px] text-muted">
                  Keine Einheit dieser Art
                </span>
              )}
              {(k.vorher || k.delta) && (
                <span className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-[12px] leading-snug">
                  {k.vorher && <span className="text-muted">{k.vorher}</span>}
                  {k.delta && (
                    <span className={`tnum font-mono ${k.deltaTon === "gut" ? "text-brand" : "text-faint"}`}>{k.delta}</span>
                  )}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
