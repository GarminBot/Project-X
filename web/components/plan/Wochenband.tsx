"use client";

/**
 * Das Wochenband: der Plan als Kalender, eine Zeile je Woche, ein Block je
 * Einheit — so hoch, wie die Einheit lang ist, so kraeftig, wie sie hart
 * ist. Der Rhythmus der Woche (locker, hart, locker, lang) ist damit auf
 * einen Blick sichtbar, bevor man einen einzigen Titel liest.
 *
 * SVG von Hand, in der Sprache der Tagesachse und des Trainingsbogens:
 * Haarlinien, eine Akzentfarbe in drei Staerken (Grundlage, Schwelle,
 * Intervalle), Muster fuer Kraft und Fixtermine, Bernstein nur fuer den
 * Wettkampf. Farben ueber currentColor aus den Tokens, damit hell und
 * dunkel stimmen.
 *
 * NICHTS SIEHT AUS WIE NULL, WAS UNBEKANNT IST: ein Tag ohne Planzeile ist
 * schraffiert und heisst "noch nicht geplant"; eine Einheit ohne Dauer ist
 * ein gestrichelter Block mit "Dauer offen", kein kleiner Balken. Vergangene
 * Tage der laufenden Woche zeigen, was daraus wurde (gemacht, ausgefallen,
 * trotzdem trainiert) — dieselbe Zuordnung wie der Rueckblick unten.
 *
 * ZWEI ANSICHTEN, EIN DATENSATZ: am Rechner das breite Band mit Titeln in
 * den Bloecken, auf dem Handy dasselbe Band schmaler, nur mit Dauern — beide
 * im Markup, per CSS umgeschaltet. Ueberfahren oder antippen waehlt einen
 * Tag; seine Einheiten stehen darunter als Satz. Ohne Zeiger ist heute
 * gewaehlt.
 */

import { useId, useRef, useState } from "react";
import type { BandEinheit, BandTag, BandWoche, Wochenband as WochenbandDaten } from "@/lib/planKlartext";
import { dauerKurz, istRuhe, kurzTitel, tagMitDatum } from "@/lib/planKlartext";

const RUECKBLICK_WORT: Record<string, string> = {
  gemacht: "gemacht",
  ausgefallen: "ausgefallen",
  teilweise: "teilweise",
  ruhetag: "Ruhetag",
  "trotzdem trainiert": "trotzdem trainiert",
};

/** Deckkraft der Akzentfarbe je Intensitaet — die Haerte als Helligkeit. */
function deckkraft(typ: string | null): number {
  switch (typ) {
    case "hit":
    case "wettkampf":
      return 1;
    case "schwelle":
      return 0.68;
    case "kraft":
      return 0.55;
    case "fix":
      return 0.45;
    default:
      return 0.32;
  }
}

function einheitSatz(e: BandEinheit): string {
  if (istRuhe(e)) return "Ruhetag";
  const teile = [kurzTitel(e.titel)];
  if (e.dauerMin != null && e.dauerMin > 0) teile.push(dauerKurz(e.dauerMin));
  else teile.push("Dauer offen");
  if (e.typLabel && e.typ !== "ruhe") teile.push(e.typLabel);
  if (e.slot === "am") teile.push("morgens");
  if (e.slot === "pm") teile.push("abends");
  if (e.startTime) teile.push(`${e.startTime} Uhr`);
  if (e.vereinbart) teile.push("vereinbart");
  if (e.watchStatus === "pushed") teile.push("auf der Uhr");
  else if (e.watchStatus === "pending_approval") teile.push("bereit für die Uhr");
  else if (e.watchStatus === "push_failed") teile.push("Uhr-Push fehlgeschlagen");
  return teile.join(" · ");
}

function tagSatz(t: BandTag): string {
  const kopf = `${tagMitDatum(t.date)}${t.heute ? " (heute)" : ""}`;
  if (t.vergangen) {
    const wort = t.rueckblick ? RUECKBLICK_WORT[t.rueckblick] ?? t.rueckblick : null;
    if (!wort) return `${kopf} — kein Plan an diesem Tag.`;
    return `${kopf} — ${wort}${t.rueckblickText ? `: ${t.rueckblickText}` : ""}.`;
  }
  if (!t.geplant) return `${kopf} — noch nicht geplant.`;
  const teile = [
    ...t.wettkaempfe.map((w) => (w.kind === "trainingslager" ? `Trainingslager: ${w.name}` : `Wettkampf: ${w.name} (Prio ${w.priority})`)),
    ...t.einheiten.map(einheitSatz),
  ];
  return `${kopf} — ${teile.join(" — ")}.`;
}

export default function Wochenband({ band, heute }: { band: WochenbandDaten; heute: string }) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [fest, setFest] = useState<string | null>(null);
  const aktiv = fest ?? gewaehlt ?? heute;
  const alleTage = band.wochen.flatMap((w) => w.tage);
  const aktivTag = alleTage.find((t) => t.date === aktiv) ?? alleTage.find((t) => t.heute) ?? alleTage[0];
  const detailId = useId();

  const waehle = (date: string, halten: boolean) => {
    if (halten) setFest((f) => (f === date ? null : date));
    else setGewaehlt(date);
  };

  return (
    <div>
      <div className="hidden md:block">
        <Bild band={band} aktiv={aktivTag?.date ?? heute} kompakt={false} waehle={waehle} loese={() => setGewaehlt(null)} fest={fest} />
      </div>
      <div className="md:hidden">
        <Bild band={band} aktiv={aktivTag?.date ?? heute} kompakt waehle={waehle} loese={() => setGewaehlt(null)} fest={fest} />
      </div>

      {/* Der gewaehlte Tag als Satz — nicht als schwebende Karte: braucht
          keine Positionierung, verdeckt nichts, funktioniert per Tipp. */}
      <p id={detailId} aria-live="polite" className="mt-3 min-h-[1.5rem] text-[13px] leading-snug text-ink">
        {aktivTag ? tagSatz(aktivTag) : ""}
        {fest ? <span className="text-faint"> · festgehalten, nochmals antippen löst</span> : null}
      </p>

      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted" aria-hidden="true">
        {[
          ["Grundlage", 0.32],
          ["Schwelle", 0.68],
          ["Intervalle", 1],
        ].map(([label, o]) => (
          <span key={label as string} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-[2px] bg-brand" style={{ opacity: o as number }} />
            {label}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-[repeating-linear-gradient(45deg,var(--brand)_0_1.5px,transparent_1.5px_4px)] opacity-80" />
          Kraft
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-[repeating-linear-gradient(0deg,var(--tick)_0_1.5px,transparent_1.5px_4px)]" />
          Fixtermin
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-amber-500/80" />
          Wettkampf
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] border border-dashed border-brand" />
          Dauer offen
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-[repeating-linear-gradient(-45deg,var(--rule)_0_1px,transparent_1px_4px)]" />
          noch nicht geplant
        </span>
      </p>

      {/* Fuer Vorleser: jede Woche als Liste, nichts geht verloren. */}
      <div className="sr-only">
        {band.wochen.map((w) => (
          <ul key={w.montag} aria-label={`${w.label}, ab ${tagMitDatum(w.montag)}`}>
            {w.tage.map((t) => (
              <li key={t.date}>{tagSatz(t)}</li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

function Bild({
  band,
  aktiv,
  kompakt,
  waehle,
  loese,
  fest,
}: {
  band: WochenbandDaten;
  aktiv: string;
  kompakt: boolean;
  waehle: (date: string, halten: boolean) => void;
  loese: () => void;
  fest: string | null;
}) {
  // Nach einem Finger-Tipp feuert der Browser zusaetzlich click — der haette
  // die gerade gesetzte Woche gleich wieder geloest.
  const letzterTouch = useRef(0);
  const W = kompakt ? 400 : 1000;
  const linksRand = kompakt ? 34 : 118;
  const rechtsRand = kompakt ? 6 : 14;
  const zeileH = kompakt ? 92 : 118;
  const kopfH = kompakt ? 22 : 24;
  const H = band.wochen.length * zeileH + 4;
  const spalte = (W - linksRand - rechtsRand) / 7;
  const blockMaxH = zeileH - kopfH - 14;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const patternId = useId().replace(/:/g, "");

  const tagAus = (e: { clientX: number; clientY: number }): string | null => {
    const el = svgRef.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    const y = ((e.clientY - box.top) / box.height) * H;
    const zeile = Math.floor(y / zeileH);
    const sp = Math.floor((x - linksRand) / spalte);
    const w = band.wochen[zeile];
    if (!w || sp < 0 || sp > 6) return null;
    return w.tage[sp].date;
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="block w-full select-none"
      style={{ touchAction: "pan-y" }}
      aria-hidden="true"
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && fest) return;
        const d = tagAus(e);
        if (d) waehle(d, false);
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        letzterTouch.current = Date.now();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        const d = tagAus(e);
        if (d) waehle(d, true);
      }}
      onPointerLeave={() => loese()}
      onClick={(e) => {
        if (Date.now() - letzterTouch.current < 700) return;
        const d = tagAus(e);
        if (d) waehle(d, true);
      }}
    >
      <defs>
        <pattern id={`${patternId}-kraft`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.6" height="4" className="fill-brand" />
        </pattern>
        <pattern id={`${patternId}-fix`} width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="1.5" className="fill-tick" />
        </pattern>
        <pattern id={`${patternId}-offen`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="1" height="5" className="fill-[color:var(--rule)]" />
        </pattern>
      </defs>

      {band.wochen.map((w, wi) => {
        const y0 = wi * zeileH;
        const boden = y0 + zeileH - 10;
        return (
          <g key={w.montag}>
            {/* Zeilenkopf: Woche, Umfang, Budget. */}
            <line x1={0} x2={W} y1={y0 + 0.5} y2={y0 + 0.5} className="stroke-hairline" strokeWidth={1} />
            {!kompakt ? (
              <>
                <text x={0} y={y0 + 18} fontSize={12} className="fill-ink" fontWeight={500}>
                  {w.label}
                </text>
                <text x={0} y={y0 + 34} fontSize={10.5} className="fill-muted">
                  KW {w.kw} · {kurz(w.montag)}–{kurz(w.sonntag)}
                </text>
                <text x={0} y={y0 + 52} fontSize={11} className="tnum fill-ink">
                  {umfangText(w, band.budgetMin)}
                </text>
                {w.standard ? (
                  <text x={0} y={y0 + 68} fontSize={10.5} className="fill-faint">
                    Standard-Rhythmus
                  </text>
                ) : w.grob ? (
                  <text x={0} y={y0 + 68} fontSize={10.5} className="fill-faint">
                    grob geplant
                  </text>
                ) : null}
              </>
            ) : (
              <text x={0} y={y0 + 14} fontSize={9.5} className="fill-muted" transform={`rotate(-90 ${8} ${y0 + zeileH / 2})`} textAnchor="middle">
                {w.label === "Diese Woche" ? "diese" : w.label === "Nächste Woche" ? "nächste" : w.label}
              </text>
            )}

            {w.tage.map((t, ti) => {
              const x0 = linksRand + ti * spalte;
              const istAktiv = t.date === aktiv;
              const heute = t.heute;
              return (
                <g key={t.date}>
                  {istAktiv ? (
                    <rect x={x0} y={y0 + 2} width={spalte} height={zeileH - 3} rx={4} className="fill-[color:var(--background-alt)]" />
                  ) : null}
                  {heute ? <rect x={x0 + 1} y={y0 + 2} width={spalte - 2} height={zeileH - 3} rx={4} className="fill-brand" opacity={0.08} /> : null}

                  {/* Tageskopf */}
                  <text x={x0 + 6} y={y0 + kopfH - 8} fontSize={kompakt ? 9.5 : 11} className={heute ? "fill-brand" : t.vergangen ? "fill-faint" : "fill-muted"} fontWeight={heute ? 600 : 400}>
                    {t.wochentag} {t.tagNr}
                    {heute && !kompakt ? " · heute" : ""}
                  </text>

                  {t.vergangen ? (
                    <Rueckblick t={t} x0={x0} spalte={spalte} y={boden} kompakt={kompakt} />
                  ) : !t.geplant ? (
                    <>
                      <rect x={x0 + 4} y={y0 + kopfH} width={spalte - 8} height={blockMaxH + 6} rx={3} fill={`url(#${patternId}-offen)`} />
                      {!kompakt ? (
                        <text x={x0 + spalte / 2} y={y0 + kopfH + blockMaxH / 2 + 8} fontSize={10} textAnchor="middle" className="fill-faint">
                          noch offen
                        </text>
                      ) : null}
                    </>
                  ) : (
                    <Bloecke t={t} x0={x0} spalte={spalte} boden={boden} maxH={blockMaxH} maxMin={band.maxMin} kompakt={kompakt} patternId={patternId} />
                  )}

                  {t.wettkaempfe.length > 0 && !t.vergangen ? (
                    <g transform={`translate(${x0 + spalte - (kompakt ? 12 : 16)} ${y0 + 5})`}>
                      <path d="M0 0v13M0 0h8l-2 3 2 3H0" className="fill-amber-500 stroke-amber-500" strokeWidth={1.2} />
                    </g>
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function kurz(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

function umfangText(w: BandWoche, budgetMin: number | null): string {
  if (w.einheiten === 0 && w.geplanteTage === 0) return "nichts geplant";
  if (w.einheiten === 0) return "Erholung";
  const basis = w.minuten > 0 ? dauerKurz(w.minuten) : `${w.einheiten} Einheiten`;
  const offen = w.ohneDauer > 0 ? ` + ${w.ohneDauer} ohne Dauer` : "";
  const budget = budgetMin ? ` von ${dauerKurz(budgetMin)}` : "";
  return `${basis}${offen}${budget}`;
}

function Rueckblick({ t, x0, spalte, y, kompakt }: { t: BandTag; x0: number; spalte: number; y: number; kompakt: boolean }) {
  const cx = x0 + spalte / 2;
  const cy = y - 10;
  const r = kompakt ? 4.5 : 5.5;
  switch (t.rueckblick) {
    case "gemacht":
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} className="fill-brand" />
          <path d={`M${cx - 2.6} ${cy}l1.8 1.8 3.4-3.6`} fill="none" strokeWidth={1.4} className="stroke-[color:var(--brand-foreground)]" />
        </g>
      );
    case "teilweise":
      return <circle cx={cx} cy={cy} r={r} className="fill-brand" opacity={0.45} />;
    case "ausgefallen":
      return <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth={1.5} className="stroke-rose-500" />;
    case "trotzdem trainiert":
      return <circle cx={cx} cy={cy} r={r} className="fill-amber-500" />;
    case "ruhetag":
      return <line x1={cx - 5} x2={cx + 5} y1={cy} y2={cy} strokeWidth={1.5} className="stroke-tick" />;
    default:
      return <circle cx={cx} cy={cy} r={2} className="fill-[color:var(--rule)]" />;
  }
}

function Bloecke({
  t,
  x0,
  spalte,
  boden,
  maxH,
  maxMin,
  kompakt,
  patternId,
}: {
  t: BandTag;
  x0: number;
  spalte: number;
  boden: number;
  maxH: number;
  maxMin: number;
  kompakt: boolean;
  patternId: string;
}) {
  const trainings = t.einheiten.filter((e) => !istRuhe(e));
  if (trainings.length === 0) {
    return (
      <g>
        <line x1={x0 + 10} x2={x0 + spalte - 10} y1={boden - 6} y2={boden - 6} strokeWidth={1.5} className="stroke-tick" />
        {!kompakt ? (
          <text x={x0 + spalte / 2} y={boden - 12} fontSize={10} textAnchor="middle" className="fill-faint">
            Ruhetag
          </text>
        ) : null}
      </g>
    );
  }
  // Zwei Einheiten am Tag stehen uebereinander, die erste unten — die
  // Reihenfolge des Tages von unten nach oben, wie die Bloecke wachsen.
  const luecke = 3;
  const lagen: { e: BandEinheit; offen: boolean; h: number; yOben: number }[] = [];
  for (const e of trainings) {
    const offen = e.dauerMin == null || e.dauerMin <= 0;
    const anteil = offen ? 0.45 : Math.min(1, e.dauerMin! / maxMin);
    const h = Math.max(kompakt ? 8 : 12, (anteil * (maxH - (trainings.length - 1) * luecke)) / (trainings.length > 1 ? 1.6 : 1));
    const vorige = lagen[lagen.length - 1];
    const unten = vorige ? vorige.yOben - luecke : boden;
    lagen.push({ e, offen, h, yOben: unten - h });
  }
  return (
    <g>
      {lagen.map(({ e, offen, h, yOben }, i) => {
        const breite = spalte - 8;
        const fuellung =
          e.typ === "kraft" ? `url(#${patternId}-kraft)` : e.typ === "fix" ? `url(#${patternId}-fix)` : e.typ === "wettkampf" ? "var(--wettkampf, #d97706)" : "currentColor";
        const dashed = offen || e.grob;
        const block = (
          <g key={e.id ?? i} className="text-brand">
            <rect
              x={x0 + 4}
              y={yOben}
              width={breite}
              height={h}
              rx={3}
              fill={offen ? "none" : fuellung}
              opacity={offen ? 1 : e.typ === "kraft" || e.typ === "fix" ? 0.9 : deckkraft(e.typ)}
              stroke={dashed ? "currentColor" : e.typ === "fix" ? "var(--tick)" : "none"}
              strokeWidth={dashed ? 1.2 : 0}
              strokeDasharray={dashed ? "3 3" : undefined}
              className={e.typ === "wettkampf" ? "fill-amber-500" : ""}
            />
            {e.vereinbart ? <circle cx={x0 + breite - 2} cy={yOben + 6} r={2.2} className="fill-ink" /> : null}
            {!kompakt && h >= 26 && breite >= 70 ? (
              <>
                <text x={x0 + 10} y={yOben + 15} fontSize={11} fontWeight={500} className={deckkraft(e.typ) >= 0.68 && !offen && e.typ !== "kraft" && e.typ !== "fix" ? "fill-[color:var(--brand-foreground)]" : "fill-ink"}>
                  {kuerze(kurzTitel(e.titel), Math.floor((breite - 14) / 6.4))}
                </text>
                <text x={x0 + 10} y={yOben + 29} fontSize={10.5} className={deckkraft(e.typ) >= 0.68 && !offen && e.typ !== "kraft" && e.typ !== "fix" ? "fill-[color:var(--brand-foreground)] opacity-85" : "fill-muted"}>
                  {offen ? "Dauer offen" : `${dauerKurz(e.dauerMin!)}${e.typLabel && e.typLabel !== "Fixtermin" ? ` · ${e.typLabel}` : ""}`}
                </text>
              </>
            ) : h >= 14 ? (
              <text x={x0 + spalte / 2} y={yOben + h / 2 + 3.5} fontSize={kompakt ? 9 : 10} textAnchor="middle" className={deckkraft(e.typ) >= 0.68 && !offen && e.typ !== "kraft" && e.typ !== "fix" ? "fill-[color:var(--brand-foreground)]" : "fill-ink"}>
                {offen ? (kompakt ? "?" : "offen") : dauerKurz(e.dauerMin!).replace(" Min", "'")}
              </text>
            ) : null}
          </g>
        );
        return block;
      })}
    </g>
  );
}

function kuerze(s: string, n: number): string {
  if (n < 4) return "";
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}
