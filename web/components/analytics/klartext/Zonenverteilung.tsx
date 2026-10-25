/**
 * Zeit je Zone ueber den Zeitraum — als waagrechte Balken je Zone,
 * nebeneinander fuer alle Einheiten, Rad und Laufen. Mit Umschalter zwischen
 * PULS-Zonen und PACE-Zonen (seit dem 21.09.2026, vom Nutzer gewuenscht:
 * "damit man sieht, wie lange man in welcher Pace-Zone gelaufen ist").
 *
 * Puls: Quelle sind die Zonenminuten der Uhr (garmin_detail), wo sie fehlen
 * die grobe Einordnung ueber den Durchschnittspuls der Einheit — und das
 * steht dabei. Pace: die Runden der Uhr (lib/paceZonen.ts), wo sie fehlen
 * die Ø-Pace der ganzen Einheit, ebenso gekennzeichnet. Beide Ansichten
 * sind DASSELBE Bild mit anderen Zahlen: die Zonen heissen gleich, die
 * Balken liegen gleich, nur die Grenzen und die Quelle wechseln.
 *
 * Seit dem 25.10.2026 je nach Sportart (lib/sportreihe.ts): die Gruppen nach
 * "Alle Einheiten" in der Folge des Profils, und fuer wen Rad vor Laufen
 * kommt, steht "Leistung" (die Watt-Zonen der Uhr) vor "Pace".
 *
 * Die Gruppen teilen sich die volle Breite: zwei Gruppen heisst zwei gleich
 * breite Spalten, drei heisst drei. Vorher stand ein festes Dreier-Raster,
 * und bei zwei Gruppen blieb das rechte Drittel leer.
 */

import type { ReactNode } from "react";
import type { ErklaerungText } from "@/components/Erklaerung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { Kennzahlen } from "./Rahmen";
import Reiter from "./Reiter";

export type ZonenGruppe = {
  name: string;
  /** Minuten je Zone 1-5. */
  minuten: number[];
  /** Zonengrenzen als Text je Zone, falls bekannt. */
  grenzen?: (string | null)[];
  /** Wie viele Einheiten die Zonenminuten der Uhr (bzw. ihre Runden) lieferten, wie viele geschaetzt wurden. */
  gemessen: number;
  geschaetzt: number;
};

/** Die Pace-Ansicht: ihre Gruppen, ihr Leerzustand (der Grund ist je nach Lage ein anderer), ein Hinweis unter dem Reiter. */
export type PaceAnsicht = { gruppen: ZonenGruppe[]; leer: string; hinweis?: string };

const NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max"];
// Eine steigende Rot-Skala wie in Leistungsprofil.tsx: je haerter, desto
// voller; Z1 grau.
const FARBE = ["bg-tick", "bg-brand/30", "bg-brand/55", "bg-brand/80", "bg-brand-fill"];
const RASTER: Record<number, string> = { 1: "", 2: "md:grid-cols-2", 3: "md:grid-cols-2 xl:grid-cols-3" };

function dauer(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

const anzahl = (n: number, einzahl: string, mehrzahl: string) => `${n} ${n === 1 ? einzahl : mehrzahl}`;

/** Das Bild fuer EINE Zonenart — Kennzahlen oben, Balken je Gruppe darunter. */
function Bild({ gruppen, zeitLabel, quelle, info, leer }: { gruppen: ZonenGruppe[]; zeitLabel: string; quelle: (g: ZonenGruppe) => string; info: ErklaerungText; leer: string }) {
  const sichtbar = gruppen.filter((g) => g.minuten.some((m) => m > 0));
  if (sichtbar.length === 0) {
    return <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{leer}</p>;
  }
  const alle = sichtbar[0];
  const gesamt = alle.minuten.reduce((s, m) => s + m, 0);
  const anteil = (i: number) => (gesamt > 0 ? Math.round((alle.minuten[i] / gesamt) * 100) : 0);
  const locker = anteil(0) + anteil(1);
  const hart = anteil(3) + anteil(4);

  return (
    <div>
      <div className="mb-5">
        <Kennzahlen
          zellen={[
            { label: "Locker (Z1–Z2)", info, wert: `${locker}`, einheit: "%", notiz: "Richtwert 80 % (Seiler)", ton: locker >= 75 ? "gut" : locker >= 65 ? "warn" : "schlecht" },
            { label: "Mitte (Z3)", wert: `${anteil(2)}`, einheit: "%", notiz: "die Grauzone — wenig Reiz, viel Ermüdung", ton: anteil(2) > 20 ? "warn" : null },
            { label: "Hart (Z4–Z5)", wert: `${hart}`, einheit: "%", notiz: "Richtwert 15–20 %" },
            { label: zeitLabel, wert: dauer(gesamt), notiz: quelle(alle) },
          ]}
        />
      </div>
      <div className={`grid gap-x-10 gap-y-6 ${RASTER[Math.min(3, sichtbar.length)]}`}>
        {sichtbar.map((g) => {
          const summe = g.minuten.reduce((s, m) => s + m, 0);
          const max = Math.max(1, ...g.minuten);
          return (
            <div key={g.name}>
              <p className="mb-2 text-[12.5px] font-medium text-ink">
                {g.name} <span className="font-normal text-muted">· {dauer(summe)}</span>
              </p>
              <ol className="space-y-2">
                {g.minuten.map((m, i) => {
                  const pct = summe > 0 ? Math.round((m / summe) * 100) : 0;
                  return (
                    <li key={i} className="flex items-center gap-3 text-[12px]">
                      <span className="w-[7rem] shrink-0 leading-tight">
                        <span className="tnum text-[10.5px] uppercase text-faint">Z{i + 1} </span>
                        <span className="text-muted">{NAMEN[i]}</span>
                        {g.grenzen?.[i] ? <span className="tnum block text-[10px] text-faint">{g.grenzen[i]}</span> : null}
                      </span>
                      <span className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-[2px] bg-surface-2">
                        <span className={`block h-full rounded-[2px] ${FARBE[i]}`} style={{ width: `${Math.max(m > 0 ? 2 : 0, (m / max) * 100)}%` }} />
                      </span>
                      <span className="tnum w-[4.6rem] shrink-0 whitespace-nowrap text-right text-[11px] text-muted">
                        {pct} %<span className="block text-[9.5px] text-faint">{dauer(m)}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Zonenverteilung({
  gruppen,
  pace,
  leistung,
  radZuerst = false,
}: {
  gruppen: ZonenGruppe[];
  pace?: PaceAnsicht;
  /** Die Watt-Zonen als fertiger Inhalt (LeistungsZonen) — nur, wenn es sie gibt oder Rad die eigene Sportart ist. */
  leistung?: { inhalt: ReactNode; hinweis?: string };
  radZuerst?: boolean;
}) {
  const puls = (
    <Bild
      gruppen={gruppen}
      zeitLabel="Zeit mit Puls"
      quelle={(g) => `${anzahl(g.gemessen, "Einheit", "Einheiten")} mit Zonen der Uhr${g.geschaetzt ? `, ${g.geschaetzt} nach Ø-Puls geschätzt` : ""}`}
      info={ERKLAERUNG.zeitInZonen()}
      leer="Noch keine Einheit mit Puls in diesem Zeitraum."
    />
  );
  if (!pace && !leistung) return puls;
  const tempo = pace && (
    <Bild
      gruppen={pace.gruppen}
      zeitLabel="Zeit mit Tempo"
      quelle={(g) => `${anzahl(g.gemessen, "Lauf", "Läufe")} aus den Runden der Uhr${g.geschaetzt ? `, ${g.geschaetzt} nach Ø-Pace geschätzt` : ""}`}
      info={ERKLAERUNG.zeitInPaceZonen()}
      leer={pace.leer}
    />
  );
  // Alle Ansichten bleiben im DOM (Reiter blendet aus statt zu entfernen):
  // ein Vorleser liest alle, ein Wechsel zeichnet nichts neu.
  const paceReiter = pace ? [{ name: "Pace", inhalt: tempo, hinweis: pace.hinweis }] : [];
  const leistungReiter = leistung ? [{ name: "Leistung", inhalt: leistung.inhalt, hinweis: leistung.hinweis }] : [];
  return (
    <Reiter
      label="Zonenart"
      reiter={[{ name: "Puls", inhalt: puls }, ...(radZuerst ? [...leistungReiter, ...paceReiter] : [...paceReiter, ...leistungReiter])]}
    />
  );
}
