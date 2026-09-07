/**
 * Die Bauteile der Analyse-Seite in der Klartext-Sprache des Dashboards:
 * Haarlinien statt Karten, eine Ueberschrift in Kapitaelchen, rechts die
 * Herkunft und der Zeitraum, darunter ein Satz, der sagt, was das Bild
 * zeigt. Zahlen gross in der Display-Schrift, Beschriftungen leise.
 *
 * Alles hier ist Server-tauglich: keine Zustaende, keine Effekte. Was
 * angetippt werden soll, liegt in eigenen Client-Komponenten daneben.
 */

import type { ReactNode } from "react";
import { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";

export function Abschnitt({
  id,
  titel,
  meta,
  satz,
  info,
  children,
}: {
  id: string;
  titel: string;
  /** Das "i" neben dem Titel: wie die Zahlen dieses Abschnitts entstehen. */
  info?: ErklaerungText | null;
  /** Rechts in der Kopfzeile: Quellen, Zeitraum, Stand. */
  meta?: ReactNode;
  /** Ein Satz unter der Kopfzeile: was das Bild zeigt, woran es gemessen ist. */
  satz?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-hairline pt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
          <MitErklaerung info={info} zu={titel}>
            {titel}
          </MitErklaerung>
        </h2>
        {meta ? <p className="text-[11px] text-faint">{meta}</p> : null}
      </div>
      {satz ? <p className="mb-3 max-w-[80ch] text-[13px] leading-snug text-muted">{satz}</p> : null}
      {children}
    </section>
  );
}

/** Kapitel-Ueberschrift ueber mehreren Abschnitten ("Leistung", "Erholung"). */
export function Kapitel({ titel, satz }: { titel: string; satz?: string }) {
  return (
    <div className="pt-6">
      <h2 className="font-[family-name:var(--font-display)] text-[22px] font-medium leading-tight tracking-[-0.01em] text-ink">{titel}</h2>
      {satz ? <p className="mt-1 max-w-[80ch] text-[13px] text-muted">{satz}</p> : null}
    </div>
  );
}

export type Ton = "gut" | "warn" | "schlecht";

export function tonKlasse(ton?: Ton | null): string {
  return ton === "gut"
    ? "text-emerald-600 dark:text-emerald-400"
    : ton === "warn"
      ? "text-amber-600 dark:text-amber-400"
      : ton === "schlecht"
        ? "text-rose-600 dark:text-rose-400"
        : "text-ink";
}

export type Kennzahl = {
  label: string;
  /** null heisst: gibt es nicht, und das wird gesagt. */
  wert: string | null;
  einheit?: string;
  notiz?: string | null;
  leerGrund?: string;
  /** Wort statt Zahl (kleiner gesetzt). */
  art?: "wort";
  ton?: Ton | null;
  /** Das "i" neben der Beschriftung — nur fuer hergeleitete Zahlen. */
  info?: ErklaerungText | null;
};

/**
 * Eine Reihe von Kennzahlen — dieselbe Zelle wie in der Belegzeile des
 * Dashboards: Beschriftung, grosse Zahl mit Einheit, eine Notiz. Ab lg mit
 * Trennlinien, darunter zwei bis drei Spalten.
 */
export function Kennzahlen({ zellen, klein = false }: { zellen: Kennzahl[]; klein?: boolean }) {
  return (
    <dl
      className={[
        "grid gap-x-5 gap-y-5",
        // Die kleinen Zellen stehen in einer Drittel-Spalte (Heute-Block): bei
        // 768 px liefen dort drei Spalten ineinander ("CTL/Wo" auf "1.16").
        // Deshalb zwei Spalten bis xl, erst dann so viele, wie Platz haben.
        klein
          ? "grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] xl:gap-x-0"
          : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] lg:gap-x-0",
      ].join(" ")}
    >
      {zellen.map((z, i) => (
        <div key={z.label} className={klein ? (i > 0 ? "xl:border-l xl:border-hairline xl:pl-4" : "xl:pr-4") : i > 0 ? "lg:border-l lg:border-hairline lg:pl-5" : "lg:pr-5"}>
          <dt className="mb-1 text-[12.5px] text-muted">
            <MitErklaerung info={z.info} zu={z.label}>
              {z.label}
            </MitErklaerung>
          </dt>
          <dd>
            {z.wert != null ? (
              <span className="flex items-baseline gap-1">
                <span
                  className={[
                    "font-[family-name:var(--font-display)] font-medium",
                    z.art === "wort" ? "text-[19px] leading-tight" : klein ? "tnum text-[22px] leading-none" : "tnum text-[26px] leading-none",
                    tonKlasse(z.ton),
                  ].join(" ")}
                >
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
  );
}

export type Farbe = "brand" | "brandLeicht" | "ink" | "muted" | "tick" | "amber" | "rose" | "sky";

/** Text-/Strichfarbe eines Diagramm-Elements — ueber currentColor, damit hell und dunkel aus den Tokens kommen. */
export function farbKlasse(f: Farbe | undefined): string {
  switch (f) {
    case "ink":
      return "text-ink";
    case "muted":
      return "text-muted";
    case "tick":
      return "text-tick";
    case "amber":
      return "text-amber-600 dark:text-amber-400";
    case "rose":
      return "text-rose-600 dark:text-rose-400";
    case "sky":
      return "text-sky-600 dark:text-sky-400";
    case "brandLeicht":
      return "text-brand opacity-50";
    default:
      return "text-brand";
  }
}

/** Legende: ein Farbtupfer und ein Wort, so oft wie noetig. */
export function Legende({ eintraege }: { eintraege: { farbe: Farbe; label: string; art?: "linie" | "punkt" | "balken" | "gestrichelt" }[] }) {
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
      {eintraege.map((e) => (
        <span key={e.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`inline-flex h-2.5 w-4 items-center ${farbKlasse(e.farbe)}`}>
            {e.art === "punkt" ? (
              <span className="mx-auto inline-block h-2 w-2 rounded-full bg-current" />
            ) : e.art === "balken" ? (
              <span className="inline-block h-2.5 w-full rounded-[2px] bg-current opacity-60" />
            ) : e.art === "gestrichelt" ? (
              <span className="inline-block w-full border-t-2 border-dashed border-current" />
            ) : (
              <span className="inline-block w-full border-t-2 border-current" />
            )}
          </span>
          {e.label}
        </span>
      ))}
    </p>
  );
}

/** Der ehrliche Leerzustand: sagt, was fehlt und woher es kaeme. */
export function Leer({ text }: { text: string }) {
  return <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{text}</p>;
}
