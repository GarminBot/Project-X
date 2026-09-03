/**
 * Konsistenz als Raster: eine Zelle je Tag, Wochen als Spalten, Montag oben.
 * Die Faerbung ist EINE Farbe in Stufen (Minuten je Tag) — genau wie die
 * Sport-Balken der Wochenansicht. Jede Zelle traegt ihren Tag und ihre
 * Minuten als title, die versteckte Liste nennt jede Woche.
 */

import type { HeatmapCell } from "@/lib/analyticsShaping";
import { datumKurz, datumPunkt } from "@/lib/svgChart";

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

export default function Heatmap({ spalten, heute }: { spalten: HeatmapCell[][]; heute: string }) {
  const wochen = spalten.length;
  if (wochen === 0) return null;
  const z = 14; // Zellgroesse
  const l = 24; // links: Wochentage
  const t = 16; // oben: Monate
  const W = l + wochen * z;
  const H = t + 7 * z;

  // Monatsname ueber der ersten Spalte, in der der Monat wechselt.
  const monate: { x: number; label: string }[] = [];
  let letzterMonat = "";
  spalten.forEach((woche, wi) => {
    const m = woche[0]?.date.slice(0, 7);
    if (m && m !== letzterMonat) {
      monate.push({ x: l + wi * z, label: MONATE[Number(m.slice(5, 7)) - 1] });
      letzterMonat = m;
    }
  });

  const gesamt = spalten.flat().filter((c) => c.minutes > 0).length;
  const tage = spalten.flat().filter((c) => c.date <= heute).length;

  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: `${W * 2.4}px`, maxWidth: "100%" }} className="block h-auto" aria-hidden="true">
          {monate.map((m, i) => {
            // Ein Monatsname direkt neben dem vorigen wuerde ihn ueberdecken.
            const vorheriger = monate[i - 1];
            if (vorheriger && m.x - vorheriger.x < 3 * z) return null;
            return (
              <text key={m.label + m.x} x={m.x} y={t - 5} fontSize={9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
                {m.label}
              </text>
            );
          })}
          {WOCHENTAGE.map((w, i) =>
            i % 2 === 0 ? (
              <text key={w} x={l - 5} y={t + i * z + z * 0.72} textAnchor="end" fontSize={9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
                {w}
              </text>
            ) : null,
          )}
          {spalten.map((woche, wi) =>
            woche.map((c, di) => {
              const zukunft = c.date > heute;
              const opacity = c.level === 0 ? 1 : [0, 0.28, 0.5, 0.75, 1][c.level];
              return (
                <rect
                  key={c.date}
                  x={l + wi * z + 1}
                  y={t + di * z + 1}
                  width={z - 2}
                  height={z - 2}
                  rx={2}
                  className={c.level === 0 ? "" : "text-brand"}
                  fill={c.level === 0 ? "var(--surface-2)" : "currentColor"}
                  opacity={zukunft ? 0.25 : opacity}
                  stroke={c.date === heute ? "var(--ink)" : "none"}
                  strokeWidth={c.date === heute ? 1 : 0}
                >
                  <title>{`${datumKurz(c.date)}: ${c.minutes > 0 ? `${c.minutes} Min` : "kein Training"}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11.5px] text-muted">
        <span>
          {gesamt} von {tage} Tagen mit Training
        </span>
        <span className="flex items-center gap-1.5 text-faint">
          weniger
          {[0, 0.28, 0.5, 0.75, 1].map((o, i) => (
            <span key={i} aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-[2px] ${i === 0 ? "bg-surface-2" : "bg-brand"}`} style={{ opacity: i === 0 ? 1 : o }} />
          ))}
          mehr
        </span>
      </p>
      <ul className="sr-only">
        {spalten.map((woche) => (
          <li key={woche[0]?.date}>
            Woche ab {datumPunkt(woche[0]?.date ?? "")}: {woche.filter((c) => c.minutes > 0).map((c) => `${datumPunkt(c.date)} ${c.minutes} Min`).join(", ") || "kein Training"}
          </li>
        ))}
      </ul>
    </div>
  );
}
