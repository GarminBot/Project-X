/**
 * Streudiagramm (aerobe Effizienz: Tempo gegen Puls). Juengere Einheiten
 * dunkler, aeltere blasser, eine gestrichelte Ausgleichsgerade als Richtung.
 * Reines SVG vom Server; jede Einheit traegt ihren Tag und ihre Werte als
 * title und steht in der versteckten Tabelle.
 */

import { massstab, netteTicks, spanne, datumPunkt, formatWert, type Format } from "@/lib/svgChart";

export type StreuPunkt = { x: number; y: number; date: string; titel?: string };

function ausgleich(p: StreuPunkt[]): { a: number; b: number } | null {
  if (p.length < 3) return null;
  const n = p.length;
  const mx = p.reduce((s, q) => s + q.x, 0) / n;
  const my = p.reduce((s, q) => s + q.y, 0) / n;
  const sxx = p.reduce((s, q) => s + (q.x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const sxy = p.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0);
  const b = sxy / sxx;
  return { a: my - b * mx, b };
}

type BildProps = {
  W: number;
  H: number;
  punkte: StreuPunkt[];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  gerade: { a: number; b: number } | null;
  xLabel: string;
  yLabel: string;
  xFormat: Format;
  yFormat: Format;
  yUmgekehrt: boolean;
};

function Bild({ W, H, punkte, xMin, xMax, yMin, yMax, gerade, xLabel, yLabel, xFormat, yFormat, yUmgekehrt }: BildProps) {
  const l = W > 500 ? 48 : 40;
  const r = 12;
  const t = 12;
  const b = W > 500 ? 30 : 26;
  const x = massstab(xMin, xMax, l, W - r);
  const y = yUmgekehrt ? massstab(yMin, yMax, t, H - b) : massstab(yMin, yMax, H - b, t);
  const xT = netteTicks(xMin, xMax, W > 500 ? 6 : 4);
  const yT = netteTicks(yMin, yMax, 4);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" aria-hidden="true">
      {yT.map((v) => (
        <g key={`y${v}`}>
          <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="var(--hairline)" />
          <text x={l - 6} y={y(v) + 3.5} textAnchor="end" fontSize={W > 500 ? 10 : 9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
            {formatWert(v, yFormat)}
          </text>
        </g>
      ))}
      {xT.map((v) => (
        <g key={`x${v}`}>
          <line x1={x(v)} x2={x(v)} y1={H - b} y2={H - b + 4} stroke="var(--tick)" />
          <text x={x(v)} y={H - b + (W > 500 ? 15 : 13)} textAnchor="middle" fontSize={W > 500 ? 10 : 9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
            {formatWert(v, xFormat)}
          </text>
        </g>
      ))}
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="var(--rule)" />
      {gerade ? (
        <line x1={x(xMin)} y1={y(gerade.a + gerade.b * xMin)} x2={x(xMax)} y2={y(gerade.a + gerade.b * xMax)} stroke="var(--muted)" strokeDasharray="4 3" strokeWidth={1} opacity={0.7} />
      ) : null}
      {punkte.map((p, i) => {
        const alter = punkte.length > 1 ? i / (punkte.length - 1) : 1;
        return (
          <circle key={`${p.date}-${i}`} cx={x(p.x)} cy={y(p.y)} r={W > 500 ? 4 : 3} className="text-brand" fill="currentColor" opacity={0.3 + 0.7 * alter}>
            <title>{`${datumPunkt(p.date)}${p.titel ? ` ${p.titel}` : ""}: ${formatWert(p.x, xFormat)} ${xLabel}, ${formatWert(p.y, yFormat)} ${yLabel}`}</title>
          </circle>
        );
      })}
      {W > 500 ? (
        <>
          <text x={W - r} y={H - 4} textAnchor="end" fontSize={9} fill="var(--faint)">
            {xLabel}
          </text>
          <text x={l - 6} y={t - 2} textAnchor="end" fontSize={9} fill="var(--faint)">
            {yLabel}
          </text>
        </>
      ) : null}
    </svg>
  );
}

export default function Streu({
  punkte,
  xLabel,
  yLabel,
  yFormat = "zahl",
  xFormat = "zahl",
  yUmgekehrt = false,
  beschreibung,
  leer,
}: {
  punkte: StreuPunkt[];
  xLabel: string;
  yLabel: string;
  yFormat?: Format;
  xFormat?: Format;
  /** true: kleinere Werte oben (Pace: schneller = hoeher). */
  yUmgekehrt?: boolean;
  beschreibung: string;
  leer?: string;
}) {
  if (punkte.length === 0) {
    return <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{leer ?? "Noch keine Einheit mit Puls und Tempo."}</p>;
  }
  const sortiert = [...punkte].sort((a, b) => a.date.localeCompare(b.date));
  const [xMin, xMax] = spanne(sortiert.map((p) => p.x), 0.1);
  const [yMin, yMax] = spanne(sortiert.map((p) => p.y), 0.1);
  const gerade = ausgleich(sortiert);
  const gemeinsam = { punkte: sortiert, xMin, xMax, yMin, yMax, gerade, xLabel, yLabel, xFormat, yFormat, yUmgekehrt };

  return (
    <div>
      <div className="hidden md:block">
        <Bild W={1000} H={260} {...gemeinsam} />
      </div>
      <div className="md:hidden">
        <Bild W={400} H={220} {...gemeinsam} />
      </div>
      <p className="mt-2 text-[11.5px] text-muted">Dunkel = neuere Einheit, blass = ältere. Die gestrichelte Linie ist die Richtung über alle Punkte.</p>
      <div className="sr-only">
        <table>
          <caption>{beschreibung}</caption>
          <tbody>
            {sortiert.map((p, i) => (
              <tr key={`${p.date}-${i}`}>
                <td>{p.date}</td>
                <td>
                  {formatWert(p.x, xFormat)} {xLabel}
                </td>
                <td>
                  {formatWert(p.y, yFormat)} {yLabel}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
