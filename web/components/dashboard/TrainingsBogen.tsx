/**
 * Der Trainingsbogen als Bild: gemessene Fitness links, Prognose rechts, die
 * Wochenlast als Balken, Aufbau/Peak/Taper als Baender, das Rennen als Linie.
 *
 * SVG von Hand, keine Diagramm-Bibliothek: die Seite spricht die Sprache
 * ihrer Achse (Haarlinien, Teilstriche, eine Akzentfarbe), und die
 * Farben kommen aus den Tokens, damit hell und dunkel stimmen.
 *
 * MASCHINENLESBAR: Kennzahlen stehen als Text ueber dem Bild, die Wochen als
 * versteckte Tabelle darunter. Das Bild selbst ist aria-hidden.
 */

import type { Trainingsbogen } from "@/lib/trainingsbogen";

const W = 1000;
const H = 300;
const L = 38;
const R = 14;
const T = 30;
const B = 34;

function tageZwischen(von: string, bis: string): number {
  const [j1, m1, t1] = von.split("-").map(Number);
  const [j2, m2, t2] = bis.split("-").map(Number);
  return Math.round((Date.UTC(j2, m2 - 1, t2) - Date.UTC(j1, m1 - 1, t1)) / 86_400_000);
}

function kurzDatum(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

const BAND_FARBE: Record<string, string> = {
  aufbau: "color-mix(in srgb, var(--brand) 9%, transparent)",
  peak: "color-mix(in srgb, #d97706 11%, transparent)",
  taper: "color-mix(in srgb, #e11d48 9%, transparent)",
};
const BAND_TEXT: Record<string, string> = {
  aufbau: "var(--brand)",
  peak: "#b45309",
  taper: "#be123c",
};

export default function TrainingsBogen({ bogen }: { bogen: Trainingsbogen }) {
  const tage = Math.max(1, tageZwischen(bogen.von, bogen.bis));
  const plotW = W - L - R;
  const plotH = H - T - B;
  const x = (iso: string) => L + (tageZwischen(bogen.von, iso) / tage) * plotW;

  const alleCtl = [...bogen.vergangen, ...bogen.prognose].map((p) => p.ctl);
  const ctlMax = Math.max(30, Math.ceil((Math.max(...alleCtl) * 1.15) / 15) * 15);
  const y = (v: number) => T + plotH - (v / ctlMax) * plotH;
  const lastMax = Math.max(1, ...bogen.wochen.map((w) => w.last));
  const balkenH = (v: number) => (v / lastMax) * plotH * 0.42;
  const wocheBreite = (7 / tage) * plotW;

  const pfad = (punkte: { date: string; ctl: number }[]) =>
    punkte.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date).toFixed(1)},${y(p.ctl).toFixed(1)}`).join(" ");

  const anschluss = bogen.vergangen[bogen.vergangen.length - 1];
  const prognosePfad = pfad(anschluss ? [anschluss, ...bogen.prognose] : bogen.prognose);

  const yTicks: number[] = [];
  for (let v = 0; v <= ctlMax; v += 15) yTicks.push(v);

  const rampText =
    bogen.rampProWoche === 0 ? "±0" : `${bogen.rampProWoche > 0 ? "+" : "−"}${Math.abs(bogen.rampProWoche).toFixed(1)}`;
  const diff = Math.round((bogen.ctlHeute - bogen.ctlStart) * 10) / 10;

  return (
    <section aria-labelledby="bogen-titel" className="rise rise-3 border-t border-hairline pt-5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="bogen-titel" className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
          Trainingsbogen
        </h2>
        <p className="text-[11px] text-faint">
          Fitness ist die 42-Tage-Last (CTL), gemessen · Prognose aus dem Plan
          {bogen.annahmeAb ? `, ab ${kurzDatum(bogen.annahmeAb)} fortgeschrieben` : ""}
        </p>
      </div>

      {/* Die Aussage als Satz — was das Bild zeigt, in Zahlen. */}
      <p className="tnum text-[14px] text-ink">
        Letzte {Math.round(tageZwischen(bogen.von, bogen.heute) / 7)} Wochen:{" "}
        <span className="font-medium">{bogen.ctlStart.toFixed(1)} → {bogen.ctlHeute.toFixed(1)}</span>{" "}
        <span className="text-muted">
          ({diff >= 0 ? "+" : "−"}
          {Math.abs(diff).toFixed(1)}, {rampText} pro Woche)
        </span>
        {bogen.spitze && bogen.spitze.date !== bogen.heute && (
          <>
            {" "}
            · Spitze laut Plan <span className="font-medium">{bogen.spitze.ctl.toFixed(1)}</span>{" "}
            <span className="text-muted">am {kurzDatum(bogen.spitze.date)}</span>
          </>
        )}
        {bogen.rennen && (
          <>
            {" "}
            · <span className="text-muted">{bogen.rennen.name} am {kurzDatum(bogen.rennen.date)}</span>
          </>
        )}
      </p>

      {/* Auf dem Handy rollt der Bogen in seinem eigenen Rahmen statt auf
          eine Breite zu schrumpfen, in der HEUTE, Baender und Wochen nicht
          mehr lesbar sind — die Seite selbst rollt nie seitlich. */}
      <div className="mt-3 overflow-x-auto overscroll-x-contain">
      <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[40rem]" style={{ fontFamily: "var(--font-mono)" }}>
        {/* Baender */}
        {bogen.baender.map((b) => {
          const x1 = x(b.von);
          const x2 = Math.min(W - R, x(b.bis) + wocheBreite / 7);
          return (
            <g key={b.art}>
              <rect x={x1} y={T} width={Math.max(0, x2 - x1)} height={plotH} style={{ fill: BAND_FARBE[b.art] }} />
              {x2 - x1 > 40 && (
                <text x={(x1 + x2) / 2} y={T + 14} textAnchor="middle" fontSize="10.5" style={{ fill: BAND_TEXT[b.art], fontWeight: 500 }}>
                  {b.label.toUpperCase()}
                </text>
              )}
            </g>
          );
        })}

        {/* Raster + y-Beschriftung */}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--hairline)" }} strokeWidth={1} />
            <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" style={{ fill: "var(--faint)" }}>
              {v}
            </text>
          </g>
        ))}

        {/* Wochenlast als Balken */}
        {bogen.wochen.map((w) => {
          const bx = x(w.start) + wocheBreite * 0.12;
          const bw = wocheBreite * 0.76;
          const bh = balkenH(w.last);
          const gemessen = w.art === "ist" || w.art === "laufend";
          return (
            <rect
              key={w.start}
              x={bx}
              y={T + plotH - bh}
              width={Math.max(2, bw)}
              height={bh}
              rx={2}
              style={{
                fill: gemessen ? "var(--tick)" : w.erholung ? "var(--hairline)" : "color-mix(in srgb, var(--brand) 38%, transparent)",
                stroke: w.art === "angenommen" ? "var(--tick)" : "none",
                strokeDasharray: w.art === "angenommen" ? "3 3" : undefined,
                opacity: gemessen ? 0.55 : 1,
              }}
            />
          );
        })}

        {/* Fitness: gemessen durchgezogen, Prognose gestrichelt */}
        <path d={pfad(bogen.vergangen)} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={2.2} strokeLinejoin="round" />
        {bogen.prognose.length > 0 && (
          <path d={prognosePfad} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
        )}

        {/* Heute */}
        <line x1={x(bogen.heute)} x2={x(bogen.heute)} y1={T - 4} y2={T + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.5} />
        <text x={x(bogen.heute)} y={T - 9} textAnchor="middle" fontSize="10" style={{ fill: "var(--ink)", fontWeight: 600 }}>
          HEUTE
        </text>
        {anschluss && (
          <circle cx={x(anschluss.date)} cy={y(anschluss.ctl)} r={4} style={{ fill: "var(--brand)" }} />
        )}

        {/* Rennen */}
        {bogen.rennen && (
          <>
            <line x1={x(bogen.rennen.date)} x2={x(bogen.rennen.date)} y1={T - 4} y2={T + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.2} strokeDasharray="4 3" />
            <text x={x(bogen.rennen.date)} y={T - 9} textAnchor="end" fontSize="10" style={{ fill: "var(--ink)", fontWeight: 600 }}>
              RENNEN · {kurzDatum(bogen.rennen.date).toUpperCase()}
            </text>
          </>
        )}

        {/* Spitze */}
        {bogen.spitze && bogen.spitze.date !== bogen.heute && (
          <>
            <circle cx={x(bogen.spitze.date)} cy={y(bogen.spitze.ctl)} r={3.5} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={1.5} />
            <text x={x(bogen.spitze.date)} y={y(bogen.spitze.ctl) - 8} textAnchor="middle" fontSize="10" style={{ fill: "var(--brand)", fontWeight: 600 }}>
              {bogen.spitze.ctl.toFixed(1)}
            </text>
          </>
        )}

        {/* x-Achse */}
        <line x1={L} x2={W - R} y1={T + plotH} y2={T + plotH} style={{ stroke: "var(--rule)" }} strokeWidth={1} />
        {bogen.wochen.map((w, i) => (
          <g key={`x${w.start}`}>
            <line x1={x(w.start)} x2={x(w.start)} y1={T + plotH} y2={T + plotH + 4} style={{ stroke: "var(--tick)" }} strokeWidth={1} />
            {(bogen.wochen.length <= 10 || i % 2 === 0) && (
              <text x={x(w.start) + wocheBreite / 2} y={T + plotH + 17} textAnchor="middle" fontSize="10" style={{ fill: "var(--faint)" }}>
                {kurzDatum(w.start)}
              </text>
            )}
          </g>
        ))}
      </svg>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-[2px] w-4 bg-brand" /> Fitness bisher
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-[2px] w-4 border-t-2 border-dashed border-brand" /> Prognose
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-tick opacity-60" /> Wochenlast gemessen
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-brand/40" /> geplant
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] border border-dashed border-tick" /> angenommen
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-hairline" /> Entlastungswoche
        </span>
      </div>

      {/* Die Wochen als Text — fuer Vorleser und andere Programme. */}
      <table className="sr-only">
        <caption>Wochenlast und Fitness</caption>
        <thead>
          <tr>
            <th>Woche ab</th>
            <th>Last</th>
            <th>Art</th>
          </tr>
        </thead>
        <tbody>
          {bogen.wochen.map((w) => (
            <tr key={w.start}>
              <td>{w.start}</td>
              <td>{w.last}</td>
              <td>
                {w.art}
                {w.erholung ? ", Entlastung" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
