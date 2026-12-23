"use client";

import { useState } from "react";
import { Abschnitt, Kennzahlen } from "@/components/analytics/klartext/Rahmen";
import { PCT_LTHR } from "@/components/analytics/klartext/ZonenHeute";
import { ausGarminDaten, EIGENE_ANGABEN, quellenAusNamen, vereineQuellen } from "@/lib/garminNennung";
import { fmtZeit, parseDezimal, parseZeit } from "@/lib/werkzeuge";

/**
 * Die Lauf-Rechner der ersten Stunde (Pace, Zonen, Prognose) und die
 * Bausteine, die alle Rechner auf /tools teilen (Feld, eingabe, Hinweistext).
 * Rein clientseitig — kein Aufruf nach draussen. Die Rechnung selbst liegt in
 * lib/werkzeuge.ts, hier steht nur Eingabe und Anzeige.
 *
 * Die Zonen rechnen mit denselben Prozenten vom Schwellenpuls wie die
 * Analyse-Seite (PCT_LTHR): eine Regel, zwei Stellen. Vorher stand hier
 * eine zweite Zonenrechnung ueber den Maximalpuls (220 minus Alter), die
 * dem Referenzdokument widerspricht — Abschnitt 2 arbeitet mit der
 * Schwelle, nicht mit dem Maximum.
 */

export const eingabe =
  "feld-klein";

export function Feld({ label, hilfe, children }: { label: string; hilfe?: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[12.5px] text-muted">{label}</span>
      {children}
      {hilfe && <span className="mt-1 block text-[12px] text-faint">{hilfe}</span>}
    </label>
  );
}

export function Hinweistext({ children }: { children: React.ReactNode }) {
  return <p className="text-[12.5px] text-faint">{children}</p>;
}

/** Die Fussnote unter einem Rechner: Grenze der Rechnung, Herkunft der Regel. */
export function Fussnote({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 max-w-[72ch] text-[12.5px] text-faint">{children}</p>;
}

/**
 * Garmin als Quelle eines Rechners, solange ein vorbelegter Wert von dort im
 * Feld steht. Wer die Zahl aendert, rechnet mit seiner eigenen — dann faellt die
 * Angabe weg. "Teilweise", weil Dauer, Steigung und Co. immer von ihm kommen.
 */
export function vorbelegtVon(...felder: { quelle: string | null; unveraendert: boolean }[]): string | null {
  return ausGarminDaten(vereineQuellen(EIGENE_ANGABEN, quellenAusNamen(felder.filter((f) => f.unveraendert).map((f) => f.quelle))));
}

export function PaceRechner() {
  const [dist, setDist] = useState("10");
  const [time, setTime] = useState("55:00");

  const km = parseDezimal(dist);
  const secs = parseZeit(time);
  const valid = km != null && km > 0 && secs !== null;

  return (
    <Abschnitt id="pace" titel="Pace" satz="Distanz und Zeit ergeben Pace, Tempo und den 5-km-Schnitt.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Distanz in km">
          <input value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Zeit" hilfe="h:mm:ss oder mm:ss">
          <input value={time} onChange={(e) => setTime(e.target.value)} className={eingabe} placeholder="55:00" />
        </Feld>
      </div>
      <div className="mt-5">
        {valid ? (
          <Kennzahlen
            zellen={[
              { label: "Pace", wert: fmtZeit(secs / km), einheit: "min/km" },
              { label: "Tempo", wert: ((km / secs) * 3600).toFixed(1), einheit: "km/h" },
              { label: "5 km", wert: fmtZeit((secs / km) * 5), notiz: "bei gleichem Tempo" },
            ]}
          />
        ) : (
          <Hinweistext>Distanz und Zeit eingeben, z.B. 10 km in 55:00.</Hinweistext>
        )}
      </div>
    </Abschnitt>
  );
}

const ZONEN = [
  { name: "Zone 1", rolle: "Regeneration", desc: "ganz locker, Erholung" },
  { name: "Zone 2", rolle: "Grundlage", desc: "hier läufst du die meisten Kilometer" },
  { name: "Zone 3", rolle: "Grauzone", desc: "zügig, aber selten das Ziel" },
  { name: "Zone 4", rolle: "Schwelle", desc: "Tempowechsel und Wettkampf" },
  { name: "Zone 5", rolle: "VO2max", desc: "kurze Spitzen, sparsam einsetzen" },
];

/** Die fuenf Zonen aus dem Schwellenpuls — dieselben Prozente wie unter Analyse. */
function zonenGrenzen(lthr: number): { von: number | null; bis: number | null }[] {
  const z1 = Math.round(lthr * PCT_LTHR.z1);
  const z2 = Math.round(lthr * PCT_LTHR.z2);
  const z3 = Math.round(lthr * PCT_LTHR.z3);
  const z4 = Math.round(lthr * PCT_LTHR.z4);
  return [
    { von: null, bis: z1 },
    { von: z1 + 1, bis: z2 },
    { von: z2 + 1, bis: z3 },
    { von: z3 + 1, bis: z4 },
    { von: z4 + 1, bis: null },
  ];
}

export type ZonenDisziplin = { label: string; lthr: number | null; herkunft: string | null };

/**
 * Herzfrequenz-Zonen. Mit MEHREREN Disziplinen (Triathlon: Laufen und Rad
 * haben je eine eigene Schwelle) waehlt ein Menue, welche vorbelegt wird —
 * die Rechnung ist dieselbe.
 */
export function ZonenRechner({ disziplinen }: { disziplinen: ZonenDisziplin[] }) {
  const [wahl, setWahl] = useState(0);
  const d = disziplinen[Math.min(wahl, disziplinen.length - 1)] ?? { label: "", lthr: null, herkunft: null };
  const [lthr, setLthr] = useState(d.lthr ? String(d.lthr) : "");
  const wert = parseInt(lthr, 10);
  const valid = !Number.isNaN(wert) && wert >= 100 && wert <= 220;
  const vorbelegt = d.lthr != null && String(d.lthr) === lthr;

  return (
    <Abschnitt
      id="zonen"
      titel="Herzfrequenz-Zonen"
      meta={vorbelegt && d.herkunft ? `Schwellenpuls ${d.herkunft}` : undefined}
      satz="Fünf Zonen aus deinem Schwellenpuls, nach derselben Regel wie unter Analyse."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {disziplinen.length > 1 ? (
          <Feld label="Disziplin">
            <select
              value={wahl}
              onChange={(e) => {
                const i = Number(e.target.value);
                setWahl(i);
                const n = disziplinen[i];
                setLthr(n?.lthr ? String(n.lthr) : "");
              }}
              className={eingabe}
            >
              {disziplinen.map((x, i) => (
                <option key={x.label} value={i}>
                  {x.label}
                </option>
              ))}
            </select>
          </Feld>
        ) : null}
        <Feld
          label="Schwellenpuls in bpm"
          hilfe="Kennst du ihn nicht: 30 Minuten so schnell wie gleichmässig möglich, der Durchschnittspuls der letzten 20 Minuten ist die Schwelle."
        >
          <input value={lthr} onChange={(e) => setLthr(e.target.value)} inputMode="numeric" className={eingabe} placeholder="z.B. 172" />
        </Feld>
      </div>
      <div className="mt-5">
        {valid ? (
          <ol className="divide-y divide-hairline border-t border-hairline">
            {zonenGrenzen(wert).map((g, i) => (
              <li key={ZONEN[i].name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5">
                <div className="min-w-0 flex-1 basis-[14rem]">
                  <span className="text-[13.5px] text-ink">
                    {ZONEN[i].name} · {ZONEN[i].rolle}
                  </span>
                  <span className="block text-[12.5px] text-muted">{ZONEN[i].desc}</span>
                </div>
                <span className="tnum font-[family-name:var(--font-display)] text-[17px] font-semibold text-ink">
                  {g.von == null ? `bis ${g.bis}` : g.bis == null ? `ab ${g.von}` : `${g.von}–${g.bis}`}
                  <span className="ml-1 text-[12px] font-normal text-muted">bpm</span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <Hinweistext>Einen Schwellenpuls zwischen 100 und 220 eingeben.</Hinweistext>
        )}
      </div>
    </Abschnitt>
  );
}

const ZIELE = [
  { label: "5 km", km: 5 },
  { label: "10 km", km: 10 },
  { label: "Halbmarathon", km: 21.0975 },
  { label: "Marathon", km: 42.195 },
];

export function PrognoseRechner() {
  const [dist, setDist] = useState("5");
  const [time, setTime] = useState("28:00");
  const [ziel, setZiel] = useState(10);

  const km = parseDezimal(dist);
  const secs = parseZeit(time);
  const valid = km != null && km > 0 && secs !== null;
  // Riegel: T2 = T1 x (D2/D1)^1.06 — eine bewaehrte Naeherung fuer Ausdauerlaeufe.
  const prognose = valid ? secs * Math.pow(ziel / km, 1.06) : 0;
  const zielLabel = ZIELE.find((z) => z.km === ziel)?.label ?? `${ziel} km`;

  return (
    <Abschnitt id="prognose" titel="Prognose" satz="Aus einer bekannten Zeit die Zeit auf einer anderen Distanz, nach Riegel.">
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Bekannte Distanz in km">
          <input value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Deine Zeit" hilfe="eine Bestzeit der letzten Wochen">
          <input value={time} onChange={(e) => setTime(e.target.value)} className={eingabe} placeholder="28:00" />
        </Feld>
        <Feld label="Ziel-Distanz">
          <select value={ziel} onChange={(e) => setZiel(Number(e.target.value))} className={eingabe}>
            {ZIELE.map((z) => (
              <option key={z.label} value={z.km}>
                {z.label}
              </option>
            ))}
          </select>
        </Feld>
      </div>
      <div className="mt-5">
        {valid ? (
          <Kennzahlen
            zellen={[
              { label: zielLabel, wert: fmtZeit(prognose), notiz: "Prognose nach Riegel" },
              { label: "Pace dafür", wert: fmtZeit(prognose / ziel), einheit: "min/km" },
            ]}
          />
        ) : (
          <Hinweistext>Eine kürzliche Bestzeit eingeben, z.B. 5 km in 28:00.</Hinweistext>
        )}
        <Fussnote>
          Die Formel setzt voraus, dass du für die Ziel-Distanz passend trainiert hast — sie rechnet die Zeit hoch, nicht die Ausdauer.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}
