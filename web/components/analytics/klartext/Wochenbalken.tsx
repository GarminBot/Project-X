"use client";

/**
 * Gestapelte Wochenbalken (Volumen je Sportart, Einheiten je Sportart), mit
 * Umschalter zwischen Ansichten (Zeit / Distanz / Einheiten) und einer
 * Erklaerungszeile fuer die Woche unter dem Zeiger. Eine Akzentfarbe in
 * Stufen, wie im Rhythmus der letzten sieben Tage auf dem Dashboard.
 *
 * DAS TAGESRASTER DARUNTER: mit `raster` bekommt jede Woche unter ihrem
 * Balken sieben Felder, Montag oben, Sonntag unten — dunkler heisst laenger
 * trainiert. Dieselbe Spalte ist dieselbe Woche, deshalb liegt das Raster
 * IM Bild der Balken und nicht daneben: man sieht, aus welchen Tagen ein
 * Wochenvolumen besteht, und eine Luecke im Muster steht direkt unter der
 * Woche, in der sie fehlt. Vorher stand die Konsistenz als eigenes, kleines
 * Bild allein im Nirgendwo.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { datumPunkt, netteTicks } from "@/lib/svgChart";
import { farbKlasse, type Farbe } from "./Rahmen";

export type BalkenSegment = { name: string; wert: number; farbe: Farbe };
export type BalkenGruppe = { label: string; kurz: string; segmente: BalkenSegment[] };
export type BalkenAnsicht = { name: string; einheit: string; gruppen: BalkenGruppe[]; nachkomma?: number };
export type RasterTag = { date: string; minutes: number; level: 0 | 1 | 2 | 3 | 4 };
/** Die sieben Tage einer Woche (Mo–So), an derselben Stelle wie die Balkengruppe. */
export type RasterWoche = { tage: RasterTag[] };

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const STUFEN = [0, 0.28, 0.5, 0.75, 1];

function fmt(v: number, nachkomma = 1): string {
  return (Math.round(v * 10 ** nachkomma) / 10 ** nachkomma).toLocaleString("de-CH", { minimumFractionDigits: nachkomma, maximumFractionDigits: nachkomma });
}

export default function Wochenbalken({
  ansichten,
  beschreibung,
  leer,
  raster,
  heute,
}: {
  ansichten: BalkenAnsicht[];
  beschreibung: string;
  leer?: string;
  raster?: RasterWoche[];
  /** Heutiger Tag (ISO) — fuer die Umrandung im Raster und die Zaehlung "von N Tagen". */
  heute?: string;
}) {
  const [ansicht, setAnsicht] = useState(0);
  const [gewaehlt, setGewaehlt] = useState<number | null>(null);
  const [fest, setFest] = useState(false);
  const a = ansichten[Math.min(ansicht, ansichten.length - 1)];
  if (!a) return null;
  const n = a.gruppen.length;
  const summen = a.gruppen.map((g) => g.segmente.reduce((s, x) => s + x.wert, 0));
  if (n === 0 || summen.every((s) => s === 0)) {
    return <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{leer ?? "Noch keine Einheiten in diesem Zeitraum."}</p>;
  }
  let standard = n - 1;
  while (standard > 0 && summen[standard] === 0) standard--;
  const aktiv = gewaehlt ?? standard;
  const legende = [...new Map(a.gruppen.flatMap((g) => g.segmente).map((s) => [s.name, s.farbe])).entries()];
  const rasterOk = raster && raster.length === n ? raster : undefined;
  const bisHeute = (t: RasterTag) => !heute || t.date <= heute;
  const tageText = (i: number): string => {
    const w = rasterOk?.[i];
    if (!w) return "";
    const vergangen = w.tage.filter(bisHeute);
    const trainiert = vergangen.filter((t) => t.minutes > 0);
    if (vergangen.length === 0) return "";
    const liste = trainiert.map((t) => `${WOCHENTAGE[(new Date(`${t.date}T12:00:00Z`).getUTCDay() + 6) % 7]} ${t.minutes} Min`).join(", ");
    return ` · ${trainiert.length} von ${vergangen.length} Tagen trainiert${liste ? ` (${liste})` : ""}`;
  };
  const detailText = (i: number) => {
    const g = a.gruppen[i];
    const teile = g.segmente.filter((s) => s.wert > 0).map((s) => `${s.name} ${fmt(s.wert, a.nachkomma)} ${a.einheit}`);
    return `${g.label}: ${teile.length ? `${teile.join(" · ")} — zusammen ${fmt(summen[i], a.nachkomma)} ${a.einheit}` : "nichts aufgezeichnet"}${tageText(i)}`;
  };
  const alleTage = rasterOk ? rasterOk.flatMap((w) => w.tage).filter(bisHeute) : [];
  const trainingsTage = alleTage.filter((t) => t.minutes > 0).length;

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
        <Bild ansicht={a} summen={summen} raster={rasterOk} heute={heute} breite={1000} hoehe={220} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>
      <div className="md:hidden">
        <Bild ansicht={a} summen={summen} raster={rasterOk} heute={heute} breite={400} hoehe={190} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>
      <p aria-live="polite" className="mt-2 min-h-[1.5rem] text-[12.5px] leading-snug text-muted">
        {detailText(aktiv)}
        {fest ? <span className="ml-1.5 text-faint">· festgehalten, nochmals antippen</span> : null}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
        {legende.map(([name, farbe]) => (
          <span key={name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-[2px] bg-current ${farbKlasse(farbe)}`} />
            {name}
          </span>
        ))}
        {rasterOk ? (
          <span className="flex items-center gap-1.5 text-faint">
            <span className="mr-1 text-muted">Tage darunter:</span>
            weniger
            {STUFEN.map((o, i) => (
              <span key={i} aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-[2px] ${i === 0 ? "bg-surface-2" : "bg-brand"}`} style={{ opacity: i === 0 ? 1 : o }} />
            ))}
            mehr
            <span className="ml-2 text-muted">
              {trainingsTage} von {alleTage.length} Tagen mit Training
            </span>
          </span>
        ) : null}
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
  raster?: RasterWoche[];
  heute?: string;
  breite: number;
  hoehe: number;
  aktiv: number;
  setGewaehlt: (i: number | null) => void;
  fest: boolean;
  setFest: (f: boolean) => void;
}) {
  const { breite: W, hoehe: H, ansicht: a, summen, raster, heute } = p;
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

  // Das Raster unter der Achse: sieben Reihen je Woche, in derselben Spalte
  // wie der Balken. Das Bild wird dafuer nach unten laenger.
  const rh = gross ? 11 : 8;
  const rg = 2;
  const rasterTop = H + 6;
  const rasterH = raster ? 7 * (rh + rg) : 0;
  const gesamtH = raster ? rasterTop + rasterH + 2 : H;
  const zw = Math.max(bw, Math.min(spalte * 0.8, 44));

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
      viewBox={`0 0 ${W} ${gesamtH}`}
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
          <text x={l - 5} y={y(v) + 3.5} textAnchor="end" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
            {fmt(v, v % 1 === 0 ? 0 : 1)}
          </text>
        </g>
      ))}
      {a.gruppen.map((g, i) => {
        let stapel = 0;
        const x = xMitte(i) - bw / 2;
        return (
          <g key={g.label} opacity={i === p.aktiv ? 1 : 0.8}>
            {i === p.aktiv ? <rect x={l + spalte * i} y={t - 4} width={spalte} height={gesamtH - (t - 4) - 2} fill="var(--ink)" opacity={0.05} /> : null}
            {g.segmente.map((s) => {
              if (s.wert <= 0) return null;
              const y1 = y(stapel + s.wert);
              const y0 = y(stapel);
              stapel += s.wert;
              return <rect key={s.name} x={x} y={y1} width={bw} height={Math.max(1, y0 - y1)} className={farbKlasse(s.farbe)} fill="currentColor" stroke="var(--surface)" strokeWidth={1} />;
            })}
            {summen[i] > 0 && (gross || i === p.aktiv) ? (
              <text x={xMitte(i)} y={y(summen[i]) - 4} textAnchor="middle" fontSize={schrift} fill="var(--muted)" fontFamily="var(--font-mono, ui-monospace, monospace)">
                {fmt(summen[i], a.nachkomma)}
              </text>
            ) : null}
            {i % labelJede === 0 || i === n - 1 ? (
              <text x={xMitte(i)} y={H - b + (gross ? 15 : 13)} textAnchor="middle" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
                {g.kurz}
              </text>
            ) : null}
          </g>
        );
      })}
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="var(--rule)" />

      {/* Das Tagesraster: eine Reihe je Wochentag, eine Spalte je Woche */}
      {raster ? (
        <g>
          {WOCHENTAGE.map((w, d) =>
            d % 2 === 0 ? (
              <text key={w} x={l - 5} y={rasterTop + d * (rh + rg) + rh * 0.82} textAnchor="end" fontSize={9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
                {w}
              </text>
            ) : null,
          )}
          {raster.map((woche, i) =>
            woche.tage.map((tag, d) => {
              const zukunft = heute != null && tag.date > heute;
              const istHeute = tag.date === heute;
              return (
                <rect
                  key={tag.date}
                  x={xMitte(i) - zw / 2}
                  y={rasterTop + d * (rh + rg)}
                  width={zw}
                  height={rh}
                  rx={2}
                  className={tag.level === 0 ? "" : "text-brand"}
                  fill={tag.level === 0 ? "var(--surface-2)" : "currentColor"}
                  opacity={zukunft ? 0.35 : tag.level === 0 ? 1 : STUFEN[tag.level]}
                  stroke={istHeute ? "var(--ink)" : "none"}
                  strokeWidth={istHeute ? 1 : 0}
                >
                  <title>{`${datumPunkt(tag.date)}: ${tag.minutes > 0 ? `${tag.minutes} Min` : zukunft ? "noch offen" : "kein Training"}`}</title>
                </rect>
              );
            }),
          )}
        </g>
      ) : null}
    </svg>
  );
}
