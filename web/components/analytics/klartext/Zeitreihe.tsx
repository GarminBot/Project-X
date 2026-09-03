"use client";

/**
 * Eine Zeitreihe in der Sprache des Trainingsbogens: Linien, Punkte, Balken
 * und Flaechen ueber Tagen, Zahlen nur an den Achsen-Enden, und darunter EINE
 * Zeile, die den Tag unter dem Zeiger erklaert — statt einer schwebenden
 * Karte. Der Zeiger folgt Maus wie Finger (Tipp oder Ziehen), ohne Zeiger
 * steht der letzte Tag mit Wert.
 *
 * ZWEI BILDER, EINE WAHRHEIT: wie beim Bogen wird ein breites Bild (ab md)
 * und ein schmales (darunter) gezeichnet, aus denselben Daten. Ein einziges
 * 1000er-Bild auf 360 px zu schrumpfen liesse jede Beschriftung auf vier
 * Pixel zusammenfallen.
 *
 * Alles, was das Bild sagt, steht auch als Text: die Detailzeile ist
 * aria-live, und eine versteckte Tabelle traegt jeden Tag mit jedem Wert.
 * Die Detailtexte kommen fertig vom Server (`detail[i]`) — eine Funktion
 * liesse sich nicht ueber die Server-Client-Grenze reichen, und so rechnet
 * das Bild nichts nach.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { achsenTage, datumPunkt, formatWert, glatterPfad, massstab, netteTicks, pfad, spanne, type Format } from "@/lib/svgChart";
import { farbKlasse, type Farbe } from "./Rahmen";

export type ZeitreiheSerie = {
  name: string;
  werte: (number | null)[];
  art: "linie" | "punkte" | "balken" | "flaeche";
  farbe?: Farbe;
  achse?: "links" | "rechts";
  gestrichelt?: boolean;
  glatt?: boolean;
  /** Fuer die versteckte Tabelle und die Marker: wie der Wert gelesen wird. */
  format?: Format;
};

export type ZeitreiheAchse = { min?: number; max?: number; format?: Format; einheit?: string };

/** Waagrechte Farbflaeche (z.B. Readiness-Zonen), auf der linken Achse. */
export type ZeitreiheBand = { von: number; bis: number; farbe: Farbe; label?: string };

/** Waagrechte Bezugslinie (z.B. FTP, Ziel). */
export type ZeitreiheLinie = { wert: number; label: string; achse?: "links" | "rechts"; farbe?: Farbe };

type Props = {
  tage: string[];
  serien: ZeitreiheSerie[];
  links?: ZeitreiheAchse;
  rechts?: ZeitreiheAchse;
  baender?: ZeitreiheBand[];
  linien?: ZeitreiheLinie[];
  /** Ein Satz je Tag — steht unter dem Bild fuer den Tag unter dem Zeiger. */
  detail: string[];
  /** Fuer die versteckte Tabelle. */
  beschreibung: string;
  /** Index von "heute" (senkrechte Marke), falls in der Reihe. */
  heute?: number | null;
  hoehe?: number;
  /** Wenn gar nichts zu zeichnen ist. */
  leer?: string;
};

export default function Zeitreihe(p: Props) {
  const hatWerte = p.serien.some((s) => s.werte.some((v) => v != null && Number.isFinite(v)));
  const [gewaehlt, setGewaehlt] = useState<number | null>(null);
  const [fest, setFest] = useState(false);

  if (p.tage.length === 0 || !hatWerte) {
    return <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{p.leer ?? "Noch keine Daten in diesem Zeitraum."}</p>;
  }

  // Ohne Zeiger: der letzte Tag, an dem irgendeine Reihe einen Wert hat.
  let standard = p.tage.length - 1;
  while (standard > 0 && !p.serien.some((s) => s.werte[standard] != null)) standard--;
  const aktiv = gewaehlt ?? standard;

  return (
    <div>
      <div className="hidden md:block">
        <Bild {...p} breite={1000} hoehe={p.hoehe ?? 240} rand={{ l: 44, r: p.rechts ? 44 : 14, t: p.links?.einheit || p.rechts?.einheit ? 24 : 14, b: 26 }} maxLabels={8} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>
      <div className="md:hidden">
        <Bild {...p} breite={400} hoehe={Math.round((p.hoehe ?? 240) * 0.85)} rand={{ l: 34, r: p.rechts ? 34 : 8, t: 12, b: 22 }} maxLabels={4} aktiv={aktiv} setGewaehlt={setGewaehlt} fest={fest} setFest={setFest} />
      </div>

      {/* DIE ERKLAERUNG — fertig vom Server, ein Satz je Tag. */}
      <p aria-live="polite" className="mt-2 min-h-[1.5rem] text-[12.5px] leading-snug text-muted">
        <span className="tnum font-mono text-[11px] text-ink">{datumPunkt(p.tage[aktiv])}</span>
        <span className="mx-1.5 text-faint">·</span>
        {p.detail[aktiv] ?? "kein Wert"}
        {fest ? <span className="ml-1.5 text-faint">· festgehalten, nochmals antippen</span> : null}
      </p>

      <div className="sr-only">
        <table>
          <caption>{p.beschreibung}</caption>
          <thead>
            <tr>
              <th>Tag</th>
              {p.serien.map((s) => (
                <th key={s.name}>{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.tage.map((t, i) => (
              <tr key={`${t}-${i}`}>
                <td>{t}</td>
                {p.serien.map((s) => (
                  <td key={s.name}>{formatWert(s.werte[i], s.format)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Bild(
  p: Props & {
    breite: number;
    hoehe: number;
    rand: { l: number; r: number; t: number; b: number };
    maxLabels: number;
    aktiv: number;
    setGewaehlt: (i: number | null) => void;
    fest: boolean;
    setFest: (f: boolean) => void;
  },
) {
  const { breite: W, hoehe: H, rand, tage, serien } = p;
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Nach einem Finger-Tipp feuert der Browser zusaetzlich click — das wuerde
  // die gerade gesetzte Auswahl gleich wieder loesen. Je Bild ein Merker,
  // weil Tipp und click auf demselben SVG landen.
  const letzterTouch = useRef(false);
  const n = tage.length;
  const plotL = rand.l;
  const plotR = W - rand.r;
  const plotT = rand.t;
  const plotB = H - rand.b;
  const schritt = n > 1 ? (plotR - plotL) / (n - 1) : 0;
  const x = (i: number) => (n > 1 ? plotL + i * schritt : (plotL + plotR) / 2);

  const linksSerien = serien.filter((s) => (s.achse ?? "links") === "links");
  const rechtsSerien = serien.filter((s) => s.achse === "rechts");
  const hatBalken = linksSerien.some((s) => s.art === "balken");
  const [lMin0, lMax0] = spanne(
    linksSerien.flatMap((s) => s.werte),
    0.08,
    p.links?.min != null && p.links?.max != null ? [p.links.min, p.links.max] : hatBalken ? [0, 0] : undefined,
  );
  const lMin = p.links?.min ?? (hatBalken ? Math.min(0, lMin0) : lMin0);
  const lMax = p.links?.max ?? lMax0;
  const [rMin0, rMax0] = spanne(rechtsSerien.flatMap((s) => s.werte), 0.08);
  const rMin = p.rechts?.min ?? rMin0;
  const rMax = p.rechts?.max ?? rMax0;
  const yL = massstab(lMin, lMax, plotB, plotT);
  const yR = massstab(rMin, rMax, plotB, plotT);
  const yFuer = (s: ZeitreiheSerie) => (s.achse === "rechts" ? yR : yL);

  const ticksL = netteTicks(lMin, lMax, 4).filter((t) => t >= lMin && t <= lMax);
  const ticksR = p.rechts ? netteTicks(rMin, rMax, 4).filter((t) => t >= rMin && t <= rMax) : [];
  const xTicks = achsenTage(tage, p.maxLabels);
  const balkenBreite = Math.max(1.5, Math.min(18, schritt * 0.7));

  const tagAusClientX = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return p.aktiv;
    const box = svg.getBoundingClientRect();
    if (box.width <= 0) return p.aktiv;
    const xs = ((clientX - box.left) / box.width) * W;
    return Math.max(0, Math.min(n - 1, Math.round((xs - plotL) / (schritt || 1))));
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (p.fest && e.pointerType === "mouse") return;
    if (e.pointerType !== "mouse" && e.buttons === 0) return;
    p.setGewaehlt(tagAusClientX(e.clientX));
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse") return;
    letzterTouch.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // fremde Zeiger-Id (synthetische Ereignisse) — die Auswahl gilt trotzdem
    }
    p.setGewaehlt(tagAusClientX(e.clientX));
    p.setFest(true);
  };
  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (letzterTouch.current) {
      letzterTouch.current = false;
      return;
    }
    if (p.fest) {
      p.setFest(false);
      p.setGewaehlt(null);
    } else {
      p.setGewaehlt(tagAusClientX(e.clientX));
      p.setFest(true);
    }
  };
  const onLeave = () => {
    if (!p.fest) p.setGewaehlt(null);
  };

  const fmtL = (v: number) => formatWert(v, p.links?.format);
  const fmtR = (v: number) => formatWert(v, p.rechts?.format);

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
      onMouseLeave={onLeave}
    >
      {/* Baender (z.B. Readiness-Zonen) — hinter allem */}
      {(p.baender ?? []).map((b, i) => {
        const y1 = yL(Math.min(lMax, Math.max(lMin, b.bis)));
        const y2 = yL(Math.min(lMax, Math.max(lMin, b.von)));
        if (y2 <= y1) return null;
        return (
          <g key={`band${i}`} className={farbKlasse(b.farbe)}>
            <rect x={plotL} y={y1} width={plotR - plotL} height={y2 - y1} fill="currentColor" opacity={0.09} />
            {b.label && W > 500 ? (
              <text x={plotR - 3} y={y1 + 10} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.9}>
                {b.label}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Raster: nur die Ticks der linken Achse, als Haarlinien */}
      {ticksL.map((t) => (
        <g key={`tl${t}`}>
          <line x1={plotL} x2={plotR} y1={yL(t)} y2={yL(t)} stroke="var(--hairline)" strokeWidth={1} />
          <text x={plotL - 6} y={yL(t) + 3.5} textAnchor="end" fontSize={W > 500 ? 10 : 9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
            {fmtL(t)}
          </text>
        </g>
      ))}
      {ticksR.map((t) => (
        <text key={`tr${t}`} x={plotR + 6} y={yR(t) + 3.5} textAnchor="start" fontSize={W > 500 ? 10 : 9} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
          {fmtR(t)}
        </text>
      ))}
      {/* Die Einheit steht ueber der Achse, mit Abstand zum obersten Tick —
          bei einer Achse bis 100 stand "von 100" sonst auf der "100". */}
      {p.links?.einheit && W > 500 ? (
        <text x={plotL - 6} y={plotT - 11} textAnchor="end" fontSize={9} fill="var(--faint)">
          {p.links.einheit}
        </text>
      ) : null}
      {p.rechts?.einheit && W > 500 ? (
        <text x={plotR + 6} y={plotT - 11} textAnchor="start" fontSize={9} fill="var(--faint)">
          {p.rechts.einheit}
        </text>
      ) : null}

      {/* Bezugslinien */}
      {(p.linien ?? []).map((l, i) => {
        const y = (l.achse === "rechts" ? yR : yL)(l.wert);
        if (y < plotT || y > plotB) return null;
        return (
          <g key={`ref${i}`} className={farbKlasse(l.farbe ?? "muted")}>
            <line x1={plotL} x2={plotR} y1={y} y2={y} stroke="currentColor" strokeWidth={1} strokeDasharray="4 3" opacity={0.8} />
            {W > 500 ? (
              <text x={plotL + 4} y={y - 3} fontSize={9} fill="currentColor">
                {l.label}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Balken und Flaechen zuerst, Linien darueber */}
      {serien
        .filter((s) => s.art === "balken" || s.art === "flaeche")
        .map((s, si) => {
          const y = yFuer(s);
          if (s.art === "balken") {
            const y0 = y(Math.max(lMin, 0));
            return (
              <g key={`b${si}`} className={farbKlasse(s.farbe ?? "tick")}>
                {s.werte.map((v, i) =>
                  v == null || !Number.isFinite(v) ? null : (
                    <rect
                      key={i}
                      x={x(i) - balkenBreite / 2}
                      y={Math.min(y(v), y0)}
                      width={balkenBreite}
                      height={Math.max(1, Math.abs(y0 - y(v)))}
                      fill="currentColor"
                      opacity={i === p.aktiv ? 0.9 : 0.5}
                      rx={1}
                    />
                  ),
                )}
              </g>
            );
          }
          const punkte = s.werte.map((v, i) => (v == null || !Number.isFinite(v) ? null : { x: x(i), y: y(v) }));
          const linie = s.glatt ? glatterPfad(punkte) : pfad(punkte);
          // Flaeche: die Linie, am Ende hinunter zur Grundlinie und zurueck.
          const erster = punkte.findIndex((q) => q != null);
          const letzter = punkte.length - 1 - [...punkte].reverse().findIndex((q) => q != null);
          if (erster < 0) return null;
          const flaeche = `${linie} L${x(letzter).toFixed(1)} ${plotB} L${x(erster).toFixed(1)} ${plotB} Z`;
          return (
            <g key={`f${si}`} className={farbKlasse(s.farbe)}>
              <path d={flaeche} fill="currentColor" opacity={0.1} />
              <path d={linie} fill="none" stroke="currentColor" strokeWidth={1.6} />
            </g>
          );
        })}

      {serien
        .filter((s) => s.art === "linie" || s.art === "punkte")
        .map((s, si) => {
          const y = yFuer(s);
          const punkte = s.werte.map((v, i) => (v == null || !Number.isFinite(v) ? null : { x: x(i), y: y(v) }));
          return (
            <g key={`l${si}`} className={farbKlasse(s.farbe)}>
              {s.art === "linie" ? (
                <path
                  d={s.glatt ? glatterPfad(punkte) : pfad(punkte)}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={s.gestrichelt ? 1.4 : 1.8}
                  strokeDasharray={s.gestrichelt ? "5 4" : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
              {s.art === "punkte"
                ? punkte.map((q, i) => (q ? <circle key={i} cx={q.x} cy={q.y} r={W > 500 ? 3 : 2.4} fill="currentColor" opacity={i === p.aktiv ? 1 : 0.55} /> : null))
                : null}
            </g>
          );
        })}

      {/* Heute-Marke */}
      {p.heute != null && p.heute >= 0 && p.heute < n ? (
        <line x1={x(p.heute)} x2={x(p.heute)} y1={plotT} y2={plotB} stroke="var(--rule)" strokeWidth={1} strokeDasharray="2 3" />
      ) : null}

      {/* Der Tag unter dem Zeiger: Lot und Marker auf jeder Linie */}
      <line x1={x(p.aktiv)} x2={x(p.aktiv)} y1={plotT} y2={plotB} stroke="var(--ink)" strokeWidth={1} opacity={0.55} />
      {serien
        .filter((s) => s.art !== "balken")
        .map((s, si) => {
          const v = s.werte[p.aktiv];
          if (v == null || !Number.isFinite(v)) return null;
          return (
            <g key={`m${si}`} className={farbKlasse(s.farbe)}>
              <circle cx={x(p.aktiv)} cy={yFuer(s)(v)} r={W > 500 ? 4 : 3.2} fill="var(--surface)" stroke="currentColor" strokeWidth={2} />
            </g>
          );
        })}

      {/* Achse unten */}
      <line x1={plotL} x2={plotR} y1={plotB} y2={plotB} stroke="var(--rule)" strokeWidth={1} />
      {xTicks.map((t) => (
        <g key={`x${t.index}`}>
          <line x1={x(t.index)} x2={x(t.index)} y1={plotB} y2={plotB + 4} stroke="var(--tick)" strokeWidth={1} />
          <text
            x={x(t.index)}
            y={plotB + (W > 500 ? 16 : 14)}
            textAnchor={t.index === 0 ? "start" : t.index === n - 1 ? "end" : "middle"}
            fontSize={W > 500 ? 10 : 9}
            fill="var(--faint)"
            fontFamily="var(--font-mono, ui-monospace, monospace)"
          >
            {t.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
