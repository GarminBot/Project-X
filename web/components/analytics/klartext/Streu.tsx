"use client";

/**
 * Streudiagramm (aerobe Oekonomie: Tempo gegen Puls). Juengere Einheiten
 * dunkler, aeltere blasser, eine gestrichelte Ausgleichsgerade als Richtung.
 *
 * ANKLICKBAR wie die Zeitreihe: der Zeiger waehlt die naechste Einheit
 * (Maus: ueberfahren, Finger: tippen oder ziehen), ein Klick haelt sie fest.
 * Die gewaehlte Einheit traegt ihren Wert im Bild und steht darunter als
 * Satz — welche Einheit das war, mit Tempo und Puls. Ohne Zeiger ist es die
 * neueste.
 *
 * Eine Einheit mit `ungeprueft` steht als offener Kreis da und zaehlt nicht zur Geraden: ihr Puls
 * traegt kein Urteil (lib/pulsPruefung.ts, R-130).
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { massstab, netteTicks, spanne, datumPunkt, formatWert, type Format } from "@/lib/svgChart";

export type StreuPunkt = { x: number; y: number; date: string; titel?: string; ungeprueft?: string | null };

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

type Gemeinsam = {
  punkte: StreuPunkt[];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  gerade: { a: number; b: number } | null;
  xLabel: string;
  yLabel: string;
  xEinheit: string;
  yEinheit: string;
  xFormat: Format;
  yFormat: Format;
  yUmgekehrt: boolean;
  aktiv: number;
  setGewaehlt: (i: number | null) => void;
  fest: boolean;
  setFest: (f: boolean) => void;
};

function Bild({ W, H, punkte, xMin, xMax, yMin, yMax, gerade, xLabel, yLabel, xEinheit, yEinheit, xFormat, yFormat, yUmgekehrt, aktiv, setGewaehlt, fest, setFest }: Gemeinsam & { W: number; H: number }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const letzterTouch = useRef(false);
  const gross = W > 500;
  const l = gross ? 48 : 40;
  const r = 12;
  const t = 12;
  const b = gross ? 30 : 26;
  const x = massstab(xMin, xMax, l, W - r);
  const y = yUmgekehrt ? massstab(yMin, yMax, t, H - b) : massstab(yMin, yMax, H - b, t);
  const xT = netteTicks(xMin, xMax, gross ? 6 : 4);
  const yT = netteTicks(yMin, yMax, 4);
  const schrift = gross ? 10 : 9;

  // Die naechste Einheit zum Zeiger — in Bild-Einheiten, damit Breite und
  // Hoehe gleich zaehlen.
  const naechster = (clientX: number, clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return aktiv;
    const box = svg.getBoundingClientRect();
    if (box.width <= 0) return aktiv;
    const f = W / box.width;
    const px = (clientX - box.left) * f;
    const py = (clientY - box.top) * f;
    let best = aktiv;
    let bestD = Infinity;
    punkte.forEach((p, i) => {
      const d = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (fest && e.pointerType === "mouse") return;
    if (e.pointerType !== "mouse" && e.buttons === 0) return;
    setGewaehlt(naechster(e.clientX, e.clientY));
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse") return;
    letzterTouch.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* fremde Zeiger-Id */
    }
    setGewaehlt(naechster(e.clientX, e.clientY));
    setFest(true);
  };
  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (letzterTouch.current) {
      letzterTouch.current = false;
      return;
    }
    if (fest) {
      setFest(false);
      setGewaehlt(null);
    } else {
      setGewaehlt(naechster(e.clientX, e.clientY));
      setFest(true);
    }
  };

  const a = punkte[aktiv];
  const wertText = a ? `${formatWert(a.y, yFormat)} ${yEinheit} · ${formatWert(a.x, xFormat)} ${xEinheit}` : "";
  const bw = wertText.length * schrift * 0.62 + 8;
  const ax = a ? x(a.x) : 0;
  const ay = a ? y(a.y) : 0;
  const rechts = ax < W - r - bw - 12;
  const lx = rechts ? ax + 9 : ax - 9 - bw;
  const ly = Math.min(H - b - 8, Math.max(t + 6, ay));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full select-none"
      style={{ touchAction: "pan-y" }}
      aria-hidden="true"
      onPointerMove={onMove}
      onPointerDown={onDown}
      onClick={onClick}
      onMouseLeave={() => {
        if (!fest) setGewaehlt(null);
      }}
    >
      {yT.map((v) => (
        <g key={`y${v}`}>
          <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="var(--hairline)" />
          <text x={l - 6} y={y(v) + 3.5} textAnchor="end" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-sans, system-ui, sans-serif)">
            {formatWert(v, yFormat)}
          </text>
        </g>
      ))}
      {xT.map((v) => (
        <g key={`x${v}`}>
          <line x1={x(v)} x2={x(v)} y1={H - b} y2={H - b + 4} stroke="var(--tick)" />
          <text x={x(v)} y={H - b + (gross ? 15 : 13)} textAnchor="middle" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-sans, system-ui, sans-serif)">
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
        const flaeche = p.ungeprueft ? { fill: "none", stroke: "currentColor", strokeWidth: 1.25 } : { fill: "currentColor" };
        return <circle key={`${p.date}-${i}`} cx={x(p.x)} cy={y(p.y)} r={gross ? 4 : 3} className="text-brand" {...flaeche} opacity={i === aktiv ? 1 : 0.25 + 0.6 * alter} />;
      })}
      {a ? (
        <g className="text-brand">
          <line x1={ax} x2={ax} y1={t} y2={H - b} stroke="var(--ink)" strokeWidth={1} opacity={0.35} />
          <line x1={l} x2={W - r} y1={ay} y2={ay} stroke="var(--ink)" strokeWidth={1} opacity={0.35} />
          <circle cx={ax} cy={ay} r={gross ? 6 : 5} fill="var(--surface)" stroke="currentColor" strokeWidth={2} />
          <rect x={lx} y={ly - schrift * 0.75} width={bw} height={schrift + 4} rx={2} fill="var(--surface)" opacity={0.92} />
          <text x={lx + 4} y={ly + 3.5} fontSize={schrift} fill="currentColor" fontFamily="var(--font-sans, system-ui, sans-serif)" fontWeight={600}>
            {wertText}
          </text>
        </g>
      ) : null}
      {gross ? (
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
  xEinheit = "",
  yEinheit = "",
  yFormat = "zahl",
  xFormat = "zahl",
  yUmgekehrt = false,
  beschreibung,
  leer,
}: {
  punkte: StreuPunkt[];
  xLabel: string;
  yLabel: string;
  /** Einheiten fuer die Erklaerungszeile ("bpm", "min/km"). */
  xEinheit?: string;
  yEinheit?: string;
  yFormat?: Format;
  xFormat?: Format;
  /** true: kleinere Werte oben (Pace: schneller = hoeher). */
  yUmgekehrt?: boolean;
  beschreibung: string;
  leer?: string;
}) {
  const [gewaehlt, setGewaehlt] = useState<number | null>(null);
  const [fest, setFest] = useState(false);
  if (punkte.length === 0) {
    return <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{leer ?? "Noch keine Einheit mit Puls und Tempo."}</p>;
  }
  const sortiert = [...punkte].sort((a, b) => a.date.localeCompare(b.date));
  const [xMin, xMax] = spanne(sortiert.map((p) => p.x), 0.1);
  const [yMin, yMax] = spanne(sortiert.map((p) => p.y), 0.1);
  const gerade = ausgleich(sortiert.filter((p) => !p.ungeprueft));
  const aktiv = Math.min(gewaehlt ?? sortiert.length - 1, sortiert.length - 1);
  const gemeinsam: Gemeinsam = { punkte: sortiert, xMin, xMax, yMin, yMax, gerade, xLabel, yLabel, xEinheit, yEinheit, xFormat, yFormat, yUmgekehrt, aktiv, setGewaehlt, fest, setFest };
  const a = sortiert[aktiv];

  return (
    <div>
      {/* Ueber die volle Breite und hoeher — die kleinen Zahlen an den Achsen
          waren in der halben Spalte kaum lesbar. */}
      <div className="hidden md:block">
        <Bild W={1000} H={340} {...gemeinsam} />
      </div>
      <div className="md:hidden">
        <Bild W={400} H={240} {...gemeinsam} />
      </div>
      <p aria-live="polite" className="mt-2 min-h-[1.5rem] text-[12.5px] leading-snug text-muted">
        <span className="tnum text-[11px] text-ink">{datumPunkt(a.date)}</span>
        <span className="mx-1.5 text-faint">·</span>
        {a.titel ? <span className="text-ink">{a.titel}</span> : null}
        {a.titel ? <span className="mx-1.5 text-faint">·</span> : null}
        {formatWert(a.y, yFormat)} {yEinheit} bei {formatWert(a.x, xFormat)} {xEinheit}
        {a.ungeprueft ? <span className="ml-1.5">· Puls nicht geprüft: {a.ungeprueft}</span> : null}
        {fest ? <span className="ml-1.5 text-faint">· festgehalten, nochmals antippen</span> : null}
      </p>
      {/* Als Legende statt als Satz (06.11.2026): die Erklaerung, wie man die
          Wolke liest, steht im "i" des Abschnitts (ERKLAERUNG.oekonomie). */}
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-brand" />
          neuere Einheit
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-brand opacity-35" />
          ältere
        </span>
        {sortiert.some((p) => p.ungeprueft) ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full border border-brand" />
            Puls nicht geprüft, zählt nicht mit
          </span>
        ) : null}
        {gerade ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-muted" />
            Richtung
          </span>
        ) : null}
      </p>
      <div className="sr-only">
        <table>
          <caption>{beschreibung}</caption>
          <tbody>
            {sortiert.map((p, i) => (
              <tr key={`${p.date}-${i}`}>
                <td>{p.date}</td>
                <td>{p.titel ?? ""}</td>
                <td>
                  {formatWert(p.x, xFormat)} {xLabel}
                  {p.ungeprueft ? " (nicht geprüft)" : ""}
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
