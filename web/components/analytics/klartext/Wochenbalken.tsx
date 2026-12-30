"use client";

/**
 * Gestapelte Wochenbalken (Volumen je Sportart, Einheiten je Sportart), mit
 * Umschalter zwischen Ansichten (Zeit / Distanz / Einheiten) und einer
 * Erklaerungszeile fuer die Woche unter dem Zeiger. Eine Akzentfarbe in
 * Stufen, wie im Rhythmus der letzten sieben Tage auf dem Dashboard.
 *
 * Ein Tagesraster unter den Balken (sieben Felder je Woche) gab es kurz —
 * dem Nutzer war es zu unuebersichtlich. Die Konsistenz steht seither als
 * eine Zahl in der Kopfzeile des Abschnitts ("49 von 84 Tagen mit Training").
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { netteTicks } from "@/lib/svgChart";
import { farbKlasse, type Farbe } from "./Rahmen";

export type BalkenSegment = { name: string; wert: number; farbe: Farbe };
export type BalkenGruppe = { label: string; kurz: string; segmente: BalkenSegment[] };
/** `jeSportart`: ueber mehrere Sportarten steht keine Summe (Kilometer, R-153). Der Stapel zeigt die Anteile. */
export type BalkenAnsicht = { name: string; einheit: string; gruppen: BalkenGruppe[]; nachkomma?: number; jeSportart?: boolean };

/** Darf ueber dieser Gruppe eine Summe stehen? */
export const mitSumme = (a: Pick<BalkenAnsicht, "jeSportart">, g: Pick<BalkenGruppe, "segmente">): boolean =>
  !a.jeSportart || g.segmente.filter((s) => s.wert > 0).length < 2;

function fmt(v: number, nachkomma = 1): string {
  return (Math.round(v * 10 ** nachkomma) / 10 ** nachkomma).toLocaleString("de-CH", { minimumFractionDigits: nachkomma, maximumFractionDigits: nachkomma });
}

export default function Wochenbalken({ ansichten, beschreibung, leer }: { ansichten: BalkenAnsicht[]; beschreibung: string; leer?: string }) {
  const [ansicht, setAnsicht] = useState(0);
  const [gewaehlt, setGewaehlt] = useState<number | null>(null);
  const [fest, setFest] = useState(false);
  const a = ansichten[Math.min(ansicht, ansichten.length - 1)];
  if (!a) return null;
  const n = a.gruppen.length;
  const summen = a.gruppen.map((g) => g.segmente.reduce((s, x) => s + x.wert, 0));
  if (n === 0 || summen.every((s) => s === 0)) {
    return <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{leer ?? "Noch keine Einheiten in diesem Zeitraum."}</p>;
  }
  let standard = n - 1;
  while (standard > 0 && summen[standard] === 0) standard--;
  const aktiv = gewaehlt ?? standard;
  const legende = [...new Map(a.gruppen.flatMap((g) => g.segmente).map((s) => [s.name, s.farbe])).entries()];
  const detailText = (i: number) => {
    const g = a.gruppen[i];
    const teile = g.segmente.filter((s) => s.wert > 0).map((s) => `${s.name} ${fmt(s.wert, a.nachkomma)} ${a.einheit}`);
    const zusammen = mitSumme(a, g) ? ` — zusammen ${fmt(summen[i], a.nachkomma)} ${a.einheit}` : "";
    return `${g.label}: ${teile.length ? `${teile.join(" · ")}${zusammen}` : "nichts aufgezeichnet"}`;
  };

  return (
    <div>
      {ansichten.length > 1 ? (
        <div role="tablist" aria-label="Ansicht" className="mb-3 inline-flex gap-1 rounded-full border border-hairline p-0.5">
          {ansichten.map((x, i) => (
            <button
              key={x.name}
              role="tab"
              type="button"
              aria-selected={i === ansicht}
              onClick={() => setAnsicht(i)}
              className={["rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150", i === ansicht ? "bg-ink text-[color:var(--background)]" : "text-muted hover:text-ink"].join(" ")}
            >
              {x.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="hidden md:block">
        <Bild ansicht={a} summen={summen} breite={1000} hoehe={240} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>
      <div className="md:hidden">
        <Bild ansicht={a} summen={summen} breite={400} hoehe={190} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>
      <p aria-live="polite" className="mt-2 min-h-[1.5rem] text-[12.5px] leading-snug text-muted">
        {detailText(aktiv)}
        {fest ? <span className="ml-1.5 text-faint">· festgehalten, nochmals antippen</span> : null}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
        {legende.map(([name, farbe]) => (
          <span key={name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-[2px] bg-current ${farbKlasse(farbe)}`} />
            {name}
          </span>
        ))}
      </p>
      <div className="sr-only">
        <table>
          <caption>{beschreibung}</caption>
          <tbody>
            {a.gruppen.map((g, i) => (
              <tr key={g.label}>
                <td>{detailText(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Bild(p: {
  ansicht: BalkenAnsicht;
  summen: number[];
  breite: number;
  hoehe: number;
  aktiv: number;
  setGewaehlt: (i: number | null) => void;
  fest: boolean;
  setFest: (f: boolean) => void;
}) {
  const { breite: W, hoehe: H, ansicht: a, summen } = p;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const letzterTouch = useRef(false);
  const gross = W > 500;
  const n = a.gruppen.length;
  const l = gross ? 40 : 30;
  const r = 8;
  const t = 18;
  const b = gross ? 26 : 22;
  const plotW = W - l - r;
  const spalte = plotW / n;
  const bw = Math.max(4, Math.min(44, spalte * 0.62));
  const max = Math.max(1, ...summen) * 1.12;
  const y = (v: number) => H - b - (v / max) * (H - b - t);
  const ticks = netteTicks(0, max, 3).filter((v) => v <= max);
  const xMitte = (i: number) => l + spalte * i + spalte / 2;

  const indexAus = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return p.aktiv;
    const box = svg.getBoundingClientRect();
    const xs = ((clientX - box.left) / box.width) * W;
    return Math.max(0, Math.min(n - 1, Math.floor((xs - l) / spalte)));
  };
  const labelJede = gross ? Math.ceil(n / 12) : Math.ceil(n / 5);
  const schrift = gross ? 10 : 9;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full select-none"
      style={{ touchAction: "pan-y" }}
      aria-hidden="true"
      onPointerMove={(e: ReactPointerEvent<SVGSVGElement>) => {
        if (p.fest && e.pointerType === "mouse") return;
        if (e.pointerType !== "mouse" && e.buttons === 0) return;
        p.setGewaehlt(indexAus(e.clientX));
      }}
      onPointerDown={(e: ReactPointerEvent<SVGSVGElement>) => {
        if (e.pointerType === "mouse") return;
        letzterTouch.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* fremde Zeiger-Id */
        }
        p.setGewaehlt(indexAus(e.clientX));
        p.setFest(true);
      }}
      onClick={(e) => {
        if (letzterTouch.current) {
          letzterTouch.current = false;
          return;
        }
        if (p.fest) {
          p.setFest(false);
          p.setGewaehlt(null);
        } else {
          p.setGewaehlt(indexAus(e.clientX));
          p.setFest(true);
        }
      }}
      onMouseLeave={() => {
        if (!p.fest) p.setGewaehlt(null);
      }}
    >
      {ticks.map((v) => (
        <g key={v}>
          <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="var(--hairline)" />
          <text x={l - 5} y={y(v) + 3.5} textAnchor="end" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-sans, system-ui, sans-serif)">
            {fmt(v, v % 1 === 0 ? 0 : 1)}
          </text>
        </g>
      ))}
      {a.gruppen.map((g, i) => {
        let stapel = 0;
        const x = xMitte(i) - bw / 2;
        return (
          <g key={g.label} opacity={i === p.aktiv ? 1 : 0.8}>
            {i === p.aktiv ? <rect x={l + spalte * i} y={t - 4} width={spalte} height={H - t - b + 4} fill="var(--ink)" opacity={0.05} /> : null}
            {g.segmente.map((s) => {
              if (s.wert <= 0) return null;
              const y1 = y(stapel + s.wert);
              const y0 = y(stapel);
              stapel += s.wert;
              return <rect key={s.name} x={x} y={y1} width={bw} height={Math.max(1, y0 - y1)} className={farbKlasse(s.farbe)} fill="currentColor" stroke="var(--surface)" strokeWidth={1} />;
            })}
            {summen[i] > 0 && mitSumme(a, g) && (gross || i === p.aktiv) ? (
              <text x={xMitte(i)} y={y(summen[i]) - 4} textAnchor="middle" fontSize={schrift} fill="var(--muted)" fontFamily="var(--font-sans, system-ui, sans-serif)">
                {fmt(summen[i], a.nachkomma)}
              </text>
            ) : null}
            {i % labelJede === 0 || i === n - 1 ? (
              <text x={xMitte(i)} y={H - b + (gross ? 15 : 13)} textAnchor="middle" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-sans, system-ui, sans-serif)">
                {g.kurz}
              </text>
            ) : null}
          </g>
        );
      })}
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="var(--rule)" />
    </svg>
  );
}
