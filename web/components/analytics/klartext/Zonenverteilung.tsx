/**
 * Zeit je Herzfrequenz-Zone ueber den Zeitraum — als waagrechte Balken je
 * Zone, nebeneinander fuer alle Einheiten, Rad und Laufen. Quelle sind die
 * Zonenminuten der Uhr (garmin_detail), wo sie fehlen die grobe Einordnung
 * ueber den Durchschnittspuls der Einheit — und das steht dabei.
 *
 * Die Gruppen teilen sich die volle Breite: zwei Gruppen heisst zwei gleich
 * breite Spalten, drei heisst drei. Vorher stand ein festes Dreier-Raster,
 * und bei zwei Gruppen blieb das rechte Drittel leer.
 */

import { Kennzahlen } from "./Rahmen";
import { ERKLAERUNG } from "@/lib/erklaerungen";

export type ZonenGruppe = {
  name: string;
  /** Minuten je Zone 1-5. */
  minuten: number[];
  /** Zonengrenzen als Text je Zone, falls bekannt. */
  grenzen?: (string | null)[];
  /** Wie viele Einheiten die Zonenminuten der Uhr lieferten, wie viele geschaetzt wurden. */
  gemessen: number;
  geschaetzt: number;
};

const NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max"];
const FARBE = ["bg-tick", "bg-brand opacity-55", "bg-brand", "bg-amber-500", "bg-rose-500"];
const RASTER: Record<number, string> = { 1: "", 2: "md:grid-cols-2", 3: "md:grid-cols-2 xl:grid-cols-3" };

function dauer(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export default function Zonenverteilung({ gruppen }: { gruppen: ZonenGruppe[] }) {
  const sichtbar = gruppen.filter((g) => g.minuten.some((m) => m > 0));
  if (sichtbar.length === 0) {
    return <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">Noch keine Einheit mit Puls in diesem Zeitraum.</p>;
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
            { label: "Locker (Z1–Z2)", info: ERKLAERUNG.zeitInZonen(), wert: `${locker}`, einheit: "%", notiz: "Richtwert 80 % (Seiler)", ton: locker >= 75 ? "gut" : locker >= 65 ? "warn" : "schlecht" },
            { label: "Mitte (Z3)", wert: `${anteil(2)}`, einheit: "%", notiz: "die Grauzone — wenig Reiz, viel Ermüdung", ton: anteil(2) > 20 ? "warn" : null },
            { label: "Hart (Z4–Z5)", wert: `${hart}`, einheit: "%", notiz: "Richtwert 15–20 %" },
            { label: "Zeit mit Puls", wert: dauer(gesamt), notiz: `${alle.gemessen} Einheiten mit Zonen der Uhr${alle.geschaetzt ? `, ${alle.geschaetzt} nach Ø-Puls geschätzt` : ""}` },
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
                        <span className="tnum font-mono text-[10.5px] uppercase text-faint">Z{i + 1} </span>
                        <span className="text-muted">{NAMEN[i]}</span>
                        {g.grenzen?.[i] ? <span className="tnum block font-mono text-[10px] text-faint">{g.grenzen[i]}</span> : null}
                      </span>
                      <span className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-[2px] bg-surface-2">
                        <span className={`block h-full rounded-[2px] ${FARBE[i]}`} style={{ width: `${Math.max(m > 0 ? 2 : 0, (m / max) * 100)}%` }} />
                      </span>
                      <span className="tnum w-[4.6rem] shrink-0 whitespace-nowrap text-right font-mono text-[11px] text-muted">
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
