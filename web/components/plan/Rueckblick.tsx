"use client";

/**
 * Die letzten Einheiten: geplant gegen gemacht, und ein Klick zeigt die
 * Einheit ganz — dieselbe Karte wie auf dem Dashboard.
 *
 * WARUM KLICKBAR: die Liste sagte bisher nur "Longrun → Kuenten - Longrun,
 * gemacht". Was der Coach dazu gesagt hat, stand nirgends auf dieser Seite,
 * obwohl es nach jeder Einheit geschrieben wird. Wer wissen wollte, wie eine
 * Einheit gelaufen ist, musste ins Dashboard oder in den Chat.
 *
 * DIE ZEILEN KOMMEN FERTIG VON DER SEITE, genau wie beim Dashboard: dort ist
 * die Quelle bekannt (Garmin, Strava, manuell), hier wird nichts nachgerechnet.
 * Ein Tag ohne Aufzeichnung hat keine Karte — dann gibt es schlicht nichts zu
 * zeigen, und ein leeres Aufklappen waere schlechter als kein Klick.
 *
 * ── AUF DEM HANDY STEHT DAS DATUM UEBER DER ZEILE, NICHT DANEBEN ──────────
 *
 * Das dreispaltige Raster [Datum | Inhalt | Ergebnis] traegt am Rechner: die
 * Daten stehen untereinander in einer Spalte, das Auge findet den Tag sofort.
 * Bei 390 px kostet es dagegen 74 px fuer das Datum und bis zu 90 px fuer das
 * Ergebniswort — dem Inhalt bleiben rund 150 px. Gemessen hiess das: die
 * Aufzeichnungszeile brauchte drei Zeilen, die Einordnung des Coachs vier.
 *
 * Deshalb wandert das Datum dort ueber die Zeile und der Inhalt bekommt die
 * volle Breite. Beide Fassungen stehen im Markup und werden per hidden/sm:
 * umgeschaltet — kein Media-Query-Zustand, kein Flackern beim Hydrieren, und
 * die aufgeklappte Karte ist fuer beide dieselbe.
 *
 * Und in BEIDEN faellt die Wiederholung weg: das Datum steht nur noch beim
 * ersten Eintrag eines Tages. Drei Zeilen mit "Mi., 02.09." untereinander
 * sagen nichts, was die erste nicht schon gesagt haette.
 */

import { useState } from "react";

export type RueckblickEinheit = {
  /** Titel der Aufzeichnung, wie sie im Gerät heisst. */
  titel: string;
  /** Fertige Detailzeilen — Distanz, Dauer, Tempo, Puls, Quelle. */
  zeilen: string[];
  /** Die Einordnung des Coachs, ungekürzt. */
  note?: string | null;
  /** Name des Coachs, wie ihn der Athlet gewählt hat. */
  coachName: string;
  link?: { href: string; text: string } | null;
};

export type RueckblickZeile = {
  date: string;
  datumLabel: string;
  planned: string;
  actual: string | null;
  note?: string | null;
  outcome: string;
  einheiten: RueckblickEinheit[];
};

const WORT: Record<string, { text: string; klasse: string }> = {
  gemacht: { text: "gemacht", klasse: "text-emerald-700 dark:text-emerald-400" },
  ausgefallen: { text: "ausgefallen", klasse: "text-rose-600 dark:text-rose-400" },
  teilweise: { text: "teilweise", klasse: "text-amber-700 dark:text-amber-400" },
  "trotzdem trainiert": { text: "trotzdem trainiert", klasse: "text-amber-700 dark:text-amber-400" },
  ruhetag: { text: "Ruhetag", klasse: "text-faint" },
};

export default function Rueckblick({ zeilen }: { zeilen: RueckblickZeile[] }) {
  const [offen, setOffen] = useState<string | null>(null);

  return (
    <ol className="divide-y divide-hairline border-t border-hairline">
      {zeilen.map((a, i) => {
        const key = `${a.date}-${i}`;
        const aktiv = offen === key;
        const wort = WORT[a.outcome] ?? { text: a.outcome, klasse: "text-muted" };
        const klickbar = a.einheiten.length > 0;

        // Das Datum nur beim ersten Eintrag seines Tages — in beiden Fassungen.
        const ersterDesTages = i === 0 || zeilen[i - 1].date !== a.date;
        const titelKlasse = [
          "text-[13.5px] leading-5",
          a.outcome === "ausgefallen" ? "text-muted line-through decoration-hairline" : "text-ink",
        ].join(" ");

        const inhalt = (
          <>
            {/* ── HANDY: Datum ueber der Zeile, Inhalt ueber die volle Breite ── */}
            <span className="block w-full text-left sm:hidden">
              {ersterDesTages ? (
                <span className="tnum mb-1 block font-mono text-[11px] leading-4 text-faint">{a.datumLabel}</span>
              ) : null}
              <span className="flex items-baseline justify-between gap-3">
                <span className={titelKlasse}>{a.planned}</span>
                <span className={`shrink-0 text-[11.5px] leading-5 ${wort.klasse}`}>{wort.text}</span>
              </span>
              {a.actual ? <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">→ {a.actual}</span> : null}
              {a.note ? <span className="mt-0.5 block text-[12.5px] italic leading-snug text-muted">„{a.note}“</span> : null}
            </span>

            {/* ── AB sm: das Raster, in dem die Daten eine Spalte bilden ────── */}
            <span className="hidden w-full grid-cols-[4.6rem_minmax(0,1fr)_auto] items-start gap-x-3 text-left sm:grid">
              <span className="tnum font-mono text-[11px] leading-5 text-faint">
                {ersterDesTages ? a.datumLabel : ""}
              </span>
              <span className="min-w-0">
                <span className={`block ${titelKlasse}`}>{a.planned}</span>
                {a.actual ? <span className="block text-[12.5px] text-muted">→ {a.actual}</span> : null}
                {a.note ? <span className="block text-[12.5px] italic text-muted">„{a.note}“</span> : null}
              </span>
              <span className={`text-[11.5px] leading-5 ${wort.klasse}`}>{wort.text}</span>
            </span>
          </>
        );

        return (
          <li key={key}>
            {klickbar ? (
              <button
                type="button"
                onClick={() => setOffen(aktiv ? null : key)}
                aria-expanded={aktiv}
                className="-mx-2 block w-full rounded-[5px] px-2 py-2.5 transition-colors hover:bg-surface-2"
              >
                {inhalt}
              </button>
            ) : (
              <div className="px-0 py-2.5">{inhalt}</div>
            )}

            {aktiv ? (
              <div className="mb-3 space-y-3">
                {a.einheiten.map((e, j) => (
                  <Karte key={j} e={e} />
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Karte({ e }: { e: RueckblickEinheit }) {
  return (
    <div className="rounded-[8px] border border-hairline bg-surface px-4 py-3">
      <h4 className="font-[family-name:var(--font-display)] text-[16px] font-medium leading-tight text-ink">{e.titel}</h4>
      {e.zeilen.length > 0 ? (
        <p className="tnum mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-muted">
          {e.zeilen.map((z, i) => (
            <span key={i}>{z}</span>
          ))}
        </p>
      ) : null}
      {e.note ? (
        <p className="mt-2 border-l-2 border-brand/60 py-0.5 pl-3 text-[13px] leading-relaxed text-muted">
          <span className="font-medium text-ink">{e.coachName}: </span>
          {e.note}
        </p>
      ) : (
        <p className="mt-2 text-[12.5px] text-faint">Der Coach hat zu dieser Einheit nichts geschrieben.</p>
      )}
      {e.link ? (
        <p className="mt-2 text-[12px]">
          <a href={e.link.href} className="text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
            {e.link.text}
          </a>
        </p>
      ) : null}
    </div>
  );
}
