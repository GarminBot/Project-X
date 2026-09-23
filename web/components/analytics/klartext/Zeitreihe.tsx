"use client";

/**
 * Eine Zeitreihe in der Sprache des Trainingsbogens: Linien, Punkte, Balken
 * und Flaechen ueber Tagen, Zahlen an den Achsen-Enden, und darunter EINE
 * Zeile, die den Tag unter dem Zeiger erklaert — statt einer schwebenden
 * Karte. Der Zeiger folgt Maus wie Finger (Tipp oder Ziehen), ohne Zeiger
 * steht der letzte Tag mit Wert.
 *
 * WERTE IM BILD: eine Reihe kann ihren aktuellen Wert am Linienende tragen
 * (`endWert`) und beim Zeiger den Wert neben dem Marker zeigen
 * (`markerWert`) — so liest man die Trainingslast ab, ohne die Zeile unter
 * dem Bild zu suchen. Liegen zwei Werte uebereinander, schiebt `entzerre`
 * sie auseinander.
 *
 * GESTAPELTE BALKEN: Reihen mit demselben `stapel`-Schluessel stapeln sich
 * (die erste unten) — die Nacht als Tief, REM, Leicht, Wach. Balken mit
 * `achse: "eigen"` haben ihren eigenen Massstab in der unteren Bildhaelfte
 * und keine Achse: die Tageslast als Hintergrund, waehrend die Linien die
 * volle Hoehe bekommen.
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
import { achsenTage, datumPunkt, entzerre, formatWert, glatterPfad, massstab, netteTicks, netteZeitTicks, pfad, spanne, stapleWerte, type Format } from "@/lib/svgChart";
import { farbKlasse, type Farbe } from "./Rahmen";

export type ZeitreiheSerie = {
  name: string;
  /** Kurzname fuer die Beschriftung im Bild ("Fitness" statt "Fitness (CTL)"). */
  kurz?: string;
  werte: (number | null)[];
  art: "linie" | "punkte" | "balken" | "flaeche";
  farbe?: Farbe;
  /** "eigen": nur fuer Balken — eigener Massstab in der unteren Bildhaelfte, keine Achse. */
  achse?: "links" | "rechts" | "eigen";
  gestrichelt?: boolean;
  glatt?: boolean;
  /** Fuer die versteckte Tabelle und die Marker: wie der Wert gelesen wird. */
  format?: Format;
  /**
   * Einheit hinter dem Wert im Bild ("min/km", "bpm"). Ohne Angabe die
   * Einheit der Achse, auf der die Reihe liegt; "" unterdrueckt sie.
   */
  einheit?: string;
  /** Balken mit demselben Schluessel stapeln sich, die erste Reihe unten. */
  stapel?: string;
  /** Den letzten Wert am Linienende ins Bild schreiben. */
  endWert?: boolean;
  /**
   * Beim Zeiger den Wert neben dem Marker zeigen — bei Linien und Punkten
   * neben dem Kreis, bei Balken neben dem Balken (gestapelt: neben jeder
   * Schicht, mit ihrem Namen).
   */
  markerWert?: boolean;
};

export type ZeitreiheAchse = {
  min?: number;
  max?: number;
  format?: Format;
  einheit?: string;
  /**
   * Platz fuer "h:mm:ss" an der Achse reservieren, auch wenn DIESE Reihe keine
   * Stunde erreicht — damit uebereinander gestapelte Bilder (5 km bis
   * Marathon) buendig anfangen. Ohne Angabe entscheidet die Reihe selbst.
   */
  stunden?: boolean;
};

/** Waagrechte Farbflaeche (z.B. Readiness-Zonen), auf der linken Achse. */
export type ZeitreiheBand = { von: number; bis: number; farbe: Farbe; label?: string };

/** Waagrechte Bezugslinie (z.B. FTP, Ziel). Ohne Label nur die Linie. */
export type ZeitreiheLinie = { wert: number; label?: string; achse?: "links" | "rechts"; farbe?: Farbe };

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
  const hatEndWerte = p.serien.some((s) => s.endWert);
  // "3:59:17" ist auf der schmalen Zeichnung breiter als der Vorgaberand — ohne
  // das waere der Endwert dort angeschnitten (SVG clippt am viewBox-Rand).
  const endDauer = p.serien.some((s) => s.endWert && s.format === "dauer");
  // Dasselbe links: "1:44:30" an der Achse ist breiter als der Vorgaberand
  // (44 bzw. 34) — der viewBox schnitt die Stunde ab, und am Halbmarathon
  // stand ":44:30" (gesehen am 23.09.2026, bei Garmins Prognose genauso).
  const stundenLinks = p.links?.format === "dauer" && (p.links.stunden ?? p.serien.some((s) => (s.achse ?? "links") === "links" && s.werte.some((v) => v != null && v >= 3600)));
  const hatEinheit = Boolean(p.links?.einheit || p.rechts?.einheit);

  return (
    <div>
      <div className="hidden md:block">
        <Bild
          {...p}
          breite={1000}
          hoehe={p.hoehe ?? 240}
          rand={{ l: stundenLinks ? 58 : 44, r: hatEndWerte ? 104 : p.rechts ? 48 : 14, t: hatEinheit ? 24 : 14, b: 26 }}
          maxLabels={8}
          aktiv={aktiv}
          setGewaehlt={setGewaehlt}
          fest={fest}
          setFest={setFest}
        />
      </div>
      <div className="md:hidden">
        <Bild
          {...p}
          breite={400}
          hoehe={Math.round((p.hoehe ?? 240) * 0.85)}
          rand={{ l: stundenLinks ? 48 : 34, r: hatEndWerte ? (endDauer ? 56 : 40) : p.rechts ? 34 : 8, t: 12, b: 22 }}
          maxLabels={4}
          aktiv={aktiv}
          setGewaehlt={setGewaehlt}
          fest={fest}
          setFest={setFest}
        />
      </div>

      {/* DIE ERKLAERUNG — fertig vom Server, ein Satz je Tag. */}
      <p aria-live="polite" className="mt-2 min-h-[1.5rem] text-[12.5px] leading-snug text-muted">
        <span className="tnum font-mono text-[11px] text-ink">{datumPunkt(p.tage[aktiv])}</span>
        <span className="mx-1.5 text-faint">·</span>
        {p.detail[aktiv] || "kein Wert"}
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

/** Ungefaehre Textbreite in Bild-Einheiten bei Monospace — fuer den Untergrund eines Werts. */
function textBreite(text: string, fontSize: number): number {
  return text.length * fontSize * 0.62 + 8;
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
  const gross = W > 500;

  // Stapel: je Schluessel die Basis unter jeder Reihe und die Tagessummen —
  // die Summen bestimmen die Achse, nicht die einzelnen Schichten.
  const stapelSchluessel = [...new Set(serien.filter((s) => s.art === "balken" && s.stapel).map((s) => s.stapel as string))];
  const stapel = new Map<string, { reihen: ZeitreiheSerie[]; basis: number[][]; summen: (number | null)[] }>();
  for (const k of stapelSchluessel) {
    const reihen = serien.filter((s) => s.art === "balken" && s.stapel === k);
    const { basis, summen } = stapleWerte(reihen.map((s) => s.werte));
    stapel.set(k, { reihen, basis, summen });
  }
  const basisVon = (s: ZeitreiheSerie, i: number): number => {
    if (!s.stapel) return 0;
    const st = stapel.get(s.stapel);
    if (!st) return 0;
    const k = st.reihen.indexOf(s);
    return k >= 0 ? st.basis[k][i] : 0;
  };
  const achseVon = (s: ZeitreiheSerie): "links" | "rechts" | "eigen" => s.achse ?? "links";
  const spanneWerte = (achse: "links" | "rechts"): (number | null)[] => {
    const out: (number | null)[] = [];
    const gesehen = new Set<string>();
    for (const s of serien) {
      if (achseVon(s) !== achse) continue;
      if (s.art === "balken" && s.stapel) {
        if (gesehen.has(s.stapel)) continue;
        gesehen.add(s.stapel);
        out.push(...(stapel.get(s.stapel)?.summen ?? []));
      } else out.push(...s.werte);
    }
    return out;
  };

  const linksSerien = serien.filter((s) => achseVon(s) === "links");
  const rechtsSerien = serien.filter((s) => achseVon(s) === "rechts");
  const eigenSerien = serien.filter((s) => achseVon(s) === "eigen" && s.art === "balken");
  const hatBalkenL = linksSerien.some((s) => s.art === "balken");
  const hatBalkenR = rechtsSerien.some((s) => s.art === "balken");
  const [lMin0, lMax0] = spanne(spanneWerte("links"), 0.08, p.links?.min != null && p.links?.max != null ? [p.links.min, p.links.max] : hatBalkenL ? [0, 0] : undefined);
  const lMin = p.links?.min ?? (hatBalkenL ? Math.min(0, lMin0) : lMin0);
  const lMax = p.links?.max ?? lMax0;
  const [rMin0, rMax0] = spanne(spanneWerte("rechts"), 0.08, hatBalkenR ? [0, 0] : undefined);
  const rMin = p.rechts?.min ?? (hatBalkenR ? Math.min(0, rMin0) : rMin0);
  const rMax = p.rechts?.max ?? rMax0;
  const yL = massstab(lMin, lMax, plotB, plotT);
  const yR = massstab(rMin, rMax, plotB, plotT);
  // Eigener Massstab fuer Hintergrund-Balken: vom Boden bis 55 % der Hoehe.
  const eigenMax = Math.max(1, ...eigenSerien.flatMap((s) => s.werte.map((v) => v ?? 0)));
  const yE = massstab(0, eigenMax, plotB, plotB - (plotB - plotT) * 0.55);
  const yFuer = (s: ZeitreiheSerie) => (achseVon(s) === "rechts" ? yR : achseVon(s) === "eigen" ? yE : yL);
  const minFuer = (s: ZeitreiheSerie) => (achseVon(s) === "rechts" ? rMin : achseVon(s) === "eigen" ? 0 : lMin);

  // Zeiten (Format "dauer") bekommen Schritte in Sekunden und Minuten statt
  // 1-2-5: eine Marathon-Achse mit "3:55:50" liest niemand.
  const tickerL = p.links?.format === "dauer" ? netteZeitTicks : netteTicks;
  const tickerR = p.rechts?.format === "dauer" ? netteZeitTicks : netteTicks;
  const ticksL = tickerL(lMin, lMax, 4).filter((t) => t >= lMin && t <= lMax);
  const ticksR = p.rechts ? tickerR(rMin, rMax, 4).filter((t) => t >= rMin && t <= rMax) : [];
  const xTicks = achsenTage(tage, p.maxLabels);
  const balkenBreite = Math.max(1.5, Math.min(18, schritt * 0.7));
  const schrift = gross ? 10 : 9;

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

  // ── Werte im Bild ────────────────────────────────────────────────────────
  // Am Linienende: Name und letzter Wert, auseinandergeschoben, wenn sie
  // sich ueberdecken. Beim Zeiger: der Wert neben jedem Marker.
  const endReihen = serien.filter((s) => s.endWert && s.art !== "balken");
  const endInfo = endReihen.map((s) => {
    let i = s.werte.length - 1;
    while (i >= 0 && (s.werte[i] == null || !Number.isFinite(s.werte[i] as number))) i--;
    if (i < 0) return null;
    const v = s.werte[i] as number;
    return { s, i, v, y: yFuer(s)(v) };
  });
  const endYs = entzerre(
    endInfo.map((e) => e?.y ?? null),
    gross ? 12 : 10,
    plotT + 4,
    plotB - 2,
  );
  // Die Einheit hinter einem Wert im Bild: die der Reihe, sonst die der Achse.
  const einheitVon = (s: ZeitreiheSerie): string => {
    if (s.einheit != null) return s.einheit;
    const a = achseVon(s);
    return (a === "rechts" ? p.rechts?.einheit : a === "links" ? p.links?.einheit : "") ?? "";
  };
  const mitEinheit = (s: ZeitreiheSerie, v: number): string => {
    const e = einheitVon(s);
    return e ? `${formatWert(v, s.format)} ${e}` : formatWert(v, s.format);
  };
  const markerReihen = serien.filter((s) => s.markerWert);
  const markerInfo = markerReihen.map((s) => {
    const v = s.werte[p.aktiv];
    if (v == null || !Number.isFinite(v)) return null;
    // Steht der Zeiger auf dem letzten Wert einer Reihe, die ihn ohnehin am
    // Linienende traegt, stuende dieselbe Zahl zweimal nebeneinander.
    const ende = endInfo.find((e) => e?.s === s);
    if (ende && ende.i === p.aktiv) return null;
    if (s.art === "balken") {
      // Gestapelt: in der Mitte der eigenen Schicht, mit Namen — sonst weiss
      // niemand, welche der vier Zahlen der Tiefschlaf ist. Einzeln: am
      // oberen Ende des Balkens.
      const unten = s.stapel ? basisVon(s, p.aktiv) : Math.max(minFuer(s), 0);
      const y = yFuer(s);
      const mitte = s.stapel ? (y(unten) + y(unten + v)) / 2 : y(unten + v);
      const text = s.stapel && gross ? `${s.kurz ?? s.name} ${mitEinheit(s, v)}` : mitEinheit(s, v);
      return { s, v, y: mitte, text };
    }
    return { s, v, y: yFuer(s)(v), text: mitEinheit(s, v) };
  });
  const markerYs = entzerre(
    markerInfo.map((m) => m?.y ?? null),
    gross ? 13 : 11,
    plotT + 5,
    plotB - 3,
  );
  const markerRechts = x(p.aktiv) < plotL + (plotR - plotL) * 0.72;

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
            {/* Am LINKEN Rand, in der Mitte des Bands: rechts steht ohne Zeiger
                der Wert des letzten Tages ("71 von 100" lag genau auf "mittel"),
                und am oberen Bandrand laege der Name auf einer Bezugslinie, die
                im Band verlaeuft (die FTP im Schwellen-Band). */}
            {b.label && gross && y2 - y1 >= 14 ? (
              <text x={plotL + 4} y={(y1 + y2) / 2 + 3.5} textAnchor="start" fontSize={9} fill="currentColor" opacity={0.9}>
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
          <text x={plotL - 6} y={yL(t) + 3.5} textAnchor="end" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
            {fmtL(t)}
          </text>
        </g>
      ))}
      {ticksR.map((t) => (
        <text key={`tr${t}`} x={plotR + 6} y={yR(t) + 3.5} textAnchor="start" fontSize={schrift} fill="var(--faint)" fontFamily="var(--font-mono, ui-monospace, monospace)">
          {fmtR(t)}
        </text>
      ))}
      {/* Die Einheit steht ueber der Achse, mit Abstand zum obersten Tick —
          bei einer Achse bis 100 stand "von 100" sonst auf der "100". */}
      {p.links?.einheit && gross ? (
        <text x={plotL - 6} y={plotT - 11} textAnchor="end" fontSize={9} fill="var(--faint)">
          {p.links.einheit}
        </text>
      ) : null}
      {p.rechts?.einheit && gross ? (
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
            {/* Rechts, damit die Beschriftung nicht auf dem Band-Namen am
                linken Rand liegt; die Werte am Linienende stehen ausserhalb
                des Bilds und kommen ihr nicht in die Quere. */}
            {l.label && gross ? (
              <text x={plotR - 4} y={y - 3} textAnchor="end" fontSize={9} fill="currentColor">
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
            const grund = Math.max(minFuer(s), 0);
            return (
              <g key={`b${si}`} className={farbKlasse(s.farbe ?? "tick")}>
                {s.werte.map((v, i) => {
                  if (v == null || !Number.isFinite(v)) return null;
                  const unten = s.stapel ? basisVon(s, i) : grund;
                  const y0 = y(unten);
                  const y1 = y(unten + v);
                  return (
                    <rect
                      key={i}
                      x={x(i) - balkenBreite / 2}
                      y={Math.min(y1, y0)}
                      width={balkenBreite}
                      height={Math.max(s.stapel ? 0 : 1, Math.abs(y0 - y1))}
                      fill="currentColor"
                      opacity={i === p.aktiv ? 1 : s.stapel ? 0.8 : 0.5}
                      rx={s.stapel ? 0 : 1}
                    />
                  );
                })}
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
                ? punkte.map((q, i) => (q ? <circle key={i} cx={q.x} cy={q.y} r={gross ? 3 : 2.4} fill="currentColor" opacity={i === p.aktiv ? 1 : 0.55} /> : null))
                : null}
            </g>
          );
        })}

      {/* Werte am Linienende: Name und letzter Stand */}
      {endInfo.map((e, k) => {
        if (!e) return null;
        const yy = endYs[k] ?? e.y;
        // Ein LEERES `kurz` heisst ausdruecklich "nur der Wert": steht der Name
        // schon als Ueberschrift ueber dem Bild, liefe er hier bloss aus dem
        // viewBox ("Halbmarathon 1:53:20" braucht mehr Platz als der Rand hat).
        const name = e.s.kurz ?? e.s.name;
        const text = gross && name ? `${name} ${mitEinheit(e.s, e.v)}` : mitEinheit(e.s, e.v);
        return (
          <g key={`e${k}`} className={farbKlasse(e.s.farbe)}>
            <line x1={x(e.i)} x2={plotR + 4} y1={e.y} y2={yy} stroke="currentColor" strokeWidth={0.8} opacity={0.5} />
            <text x={plotR + 6} y={yy + 3.5} fontSize={schrift} fill="currentColor" fontFamily="var(--font-mono, ui-monospace, monospace)" fontWeight={600}>
              {text}
            </text>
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
              <circle cx={x(p.aktiv)} cy={yFuer(s)(v)} r={gross ? 4 : 3.2} fill="var(--surface)" stroke="currentColor" strokeWidth={2} />
            </g>
          );
        })}
      {/* Die Werte neben den Markern — mit Untergrund, damit sie ueber den
          Linien lesbar bleiben; links vom Lot, wenn rechts kein Platz ist. */}
      {markerInfo.map((m, k) => {
        if (!m) return null;
        const yy = markerYs[k] ?? m.y;
        const text = m.text;
        const bw = textBreite(text, schrift);
        const xr = markerRechts ? x(p.aktiv) + 8 : x(p.aktiv) - 8 - bw;
        return (
          <g key={`mw${k}`} className={farbKlasse(m.s.farbe)}>
            <rect x={xr} y={yy - schrift * 0.75} width={bw} height={schrift + 4} rx={2} fill="var(--surface)" opacity={0.92} />
            <text x={xr + 4} y={yy + 3.5} fontSize={schrift} fill="currentColor" fontFamily="var(--font-mono, ui-monospace, monospace)" fontWeight={600}>
              {text}
            </text>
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
            y={plotB + (gross ? 16 : 14)}
            textAnchor={t.index === 0 ? "start" : t.index === n - 1 ? "end" : "middle"}
            fontSize={schrift}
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
