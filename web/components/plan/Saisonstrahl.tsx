/**
 * Der Saisonstrahl: die naechsten Wochen als Linie, darauf jeder Wettkampf
 * und jedes Trainingslager an seinem Tag, davor das Taper-Fenster der A- und
 * B-Wettkaempfe als Band. Heute ist die Marke, von der aus man liest.
 *
 * Server-tauglich, keine Zustaende: das Bild ist eine Aussage, keine
 * Bedienung. Die Termine stehen darunter als Liste mit allem, was man tun
 * kann — hier steht nur, WANN sie sind.
 */

import type { Saisonstrahl as StrahlDaten } from "@/lib/planKlartext";
import { kurzDatum } from "@/lib/planKlartext";

export default function Saisonstrahl({ strahl }: { strahl: StrahlDaten }) {
  const W = 1000;
  const H = 96;
  const L = 12;
  const R = 12;
  const y = 58;
  const x = (anteil: number) => L + anteil * (W - L - R);

  // Beschriftungen wechseln oben/unten ab, damit nahe Termine nicht
  // ineinanderlaufen.
  const beschriftet: (StrahlDaten["marker"][number] & { px: number; oben: boolean })[] = [];
  for (const m of strahl.marker) {
    const px = x(m.x);
    const vorige = beschriftet[beschriftet.length - 1];
    const oben = vorige && px - vorige.px < 90 ? !vorige.oben : true;
    beschriftet.push({ ...m, px, oben });
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" aria-hidden="true">
      {/* Taper-Fenster zuerst, damit die Marken darueber liegen. */}
      {beschriftet.map((m) =>
        m.taperVon != null ? (
          <rect key={`t-${m.id}`} x={x(m.taperVon)} y={y - 9} width={Math.max(2, m.px - x(m.taperVon))} height={18} rx={3} className="fill-brand" opacity={0.14} />
        ) : null,
      )}
      {beschriftet.map((m) =>
        m.kind === "trainingslager" && m.endDate ? (
          <rect key={`l-${m.id}`} x={m.px} y={y - 9} width={Math.max(3, ((m.endDate ? tage(m.date, m.endDate) : 0) / strahl.tageGesamt) * (W - L - R))} height={18} rx={3} className="fill-sky-500" opacity={0.18} />
        ) : null,
      )}

      {/* Die Linie mit Monatsgrenzen. */}
      <line x1={L} x2={W - R} y1={y} y2={y} className="stroke-rule" strokeWidth={1.2} />
      {strahl.monate.map((mo) => (
        <g key={mo.label + mo.x}>
          <line x1={x(mo.x)} x2={x(mo.x)} y1={y - 5} y2={y + 5} className="stroke-tick" strokeWidth={1} />
          <text x={x(mo.x) + 4} y={H - 6} fontSize={10.5} className="fill-faint">
            {mo.label}
          </text>
        </g>
      ))}

      {/* Heute */}
      <line x1={x(strahl.heuteX)} x2={x(strahl.heuteX)} y1={y - 22} y2={y + 14} className="stroke-ink" strokeWidth={1.5} />
      <text x={x(strahl.heuteX)} y={y - 27} fontSize={10.5} textAnchor="middle" className="fill-ink" fontWeight={500}>
        heute
      </text>

      {/* Termine */}
      {beschriftet.map((m) => {
        const vorbei = m.tage < 0;
        const ist = m.kind === "trainingslager" ? "lager" : m.prio;
        const ty = m.oben ? y - 16 : y + 24;
        return (
          <g key={m.id} opacity={vorbei ? 0.45 : 1}>
            {ist === "A" ? (
              <circle cx={m.px} cy={y} r={7} className="fill-brand" />
            ) : ist === "B" ? (
              <circle cx={m.px} cy={y} r={6} fill="var(--background)" strokeWidth={2} className="stroke-brand" />
            ) : ist === "lager" ? (
              <rect x={m.px - 4} y={y - 4} width={8} height={8} rx={1.5} className="fill-sky-500" />
            ) : (
              <circle cx={m.px} cy={y} r={3.5} className="fill-tick" />
            )}
            {ist === "A" ? (
              <text x={m.px} y={y + 3.5} fontSize={9} textAnchor="middle" fontWeight={600} className="fill-[color:var(--brand-foreground)]">
                A
              </text>
            ) : null}
            <text x={m.px} y={ty} fontSize={10.5} textAnchor="middle" className={ist === "A" ? "fill-ink" : "fill-muted"} fontWeight={ist === "A" ? 500 : 400}>
              {kuerze(m.name, 22)}
            </text>
            <text x={m.px} y={ty + (m.oben ? -11 : 12)} fontSize={9.5} textAnchor="middle" className="tnum fill-faint">
              {kurzDatum(m.date)}
              {m.kind === "trainingslager" && m.endDate ? `–${kurzDatum(m.endDate)}` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function tage(von: string, bis: string): number {
  const [j1, m1, t1] = von.split("-").map(Number);
  const [j2, m2, t2] = bis.split("-").map(Number);
  return Math.max(0, Math.round((Date.UTC(j2, m2 - 1, t2) - Date.UTC(j1, m1 - 1, t1)) / 86_400_000));
}

function kuerze(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}
