"use client";

/**
 * Der Saisonstrahl: die naechsten Wochen als Linie, darauf jeder Wettkampf
 * und jedes Trainingslager an seinem Tag, davor das Taper-Fenster der A- und
 * B-Wettkaempfe als Band. Heute ist die Marke, von der aus man liest.
 *
 * EIN KLICK ERKLAERT DEN TERMIN. Zwoelf Vereinstermine mit langen Namen
 * ("FC Taegerig 1a (4.) - FC Meisterschwanden 1b (4.)") lagen als Beschriftung
 * uebereinander und waren unlesbar. Jetzt tragen nur die Termine einen Namen,
 * die den Jahresaufbau steuern (A, Lager) oder genug Abstand haben — der Rest
 * sind Punkte, und ein Klick zeigt darunter, wer dahintersteckt und was das
 * fuer das Training heisst (Taper-Phase, Hoehen-/Hitzeblock).
 *
 * DIE URTEILE SIND GERECHNET, NICHT HIER: Taper (lib/framework.ts) und
 * Vorbereitung (lib/mx.ts) kommen fertig als Text an. Das Bild ordnet nur an.
 */

import { useState } from "react";
import type { Saisonstrahl as StrahlDaten, StrahlMarker } from "@/lib/planKlartext";
import { kurzDatum, tageText, WOCHENTAG_LANG, wochentagIndex } from "@/lib/planKlartext";

const PRIO_TEXT: Record<string, string> = {
  A: "A — Saisonhöhepunkt",
  B: "B — wichtig",
  C: "C — Trainingswettkampf",
};

export default function Saisonstrahl({ strahl }: { strahl: StrahlDaten }) {
  const [offen, setOffen] = useState<string | null>(null);
  const gewaehlt = strahl.marker.find((m) => m.id === offen) ?? null;

  const W = 1000;
  const H = 128;
  const L = 14;
  const R = 14;
  const y = 62;
  const x = (anteil: number) => L + anteil * (W - L - R);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="group" aria-label="Saison als Zeitstrahl">
        {/* Taper-Fenster und Lager-Zeitraeume zuerst, damit die Marken darueber liegen. */}
        {strahl.marker.map((m) =>
          m.taperVon != null ? (
            <rect key={`t-${m.id}`} x={x(m.taperVon)} y={y - 8} width={Math.max(2, x(m.x) - x(m.taperVon))} height={16} rx={3} className="fill-brand" opacity={0.16} />
          ) : null,
        )}
        {strahl.marker.map((m) =>
          m.bisX != null ? <rect key={`l-${m.id}`} x={x(m.x)} y={y - 8} width={Math.max(4, x(m.bisX) - x(m.x))} height={16} rx={3} className="fill-sky-500" opacity={0.2} /> : null,
        )}

        {/* Achse mit Monatsgrenzen */}
        <line x1={L} x2={W - R} y1={y} y2={y} className="stroke-rule" strokeWidth={1.2} />
        {strahl.monate.map((mo) => (
          <g key={mo.label + mo.x}>
            <line x1={x(mo.x)} x2={x(mo.x)} y1={y - 5} y2={y + 5} className="stroke-tick" strokeWidth={1} />
            <text x={x(mo.x) + 4} y={H - 3} fontSize={10.5} className="fill-faint">
              {mo.label}
            </text>
          </g>
        ))}

        {/* Heute */}
        <line x1={x(strahl.heuteX)} x2={x(strahl.heuteX)} y1={y - 14} y2={y + 14} className="stroke-ink" strokeWidth={1.5} />
        <text x={x(strahl.heuteX)} y={H - 3} fontSize={10.5} textAnchor="middle" className="fill-ink" fontWeight={500}>
          heute
        </text>

        {/* Termine */}
        {strahl.marker.map((m) => {
          const px = x(m.x);
          const vorbei = m.tage < 0;
          const lager = m.kind === "trainingslager";
          const aktiv = m.id === offen;
          const ty = m.oben ? y - 22 : y + 24;
          return (
            <g
              key={m.id}
              role="button"
              tabIndex={0}
              aria-label={`${m.name}, ${kurzDatum(m.date)}, ${tageText(m.tage)}`}
              aria-pressed={aktiv}
              onClick={() => setOffen(aktiv ? null : m.id)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  setOffen(aktiv ? null : m.id);
                }
              }}
              className="cursor-pointer outline-none [&:focus-visible>rect.ziel]:stroke-ink"
              opacity={vorbei && !aktiv ? 0.45 : 1}
            >
              {/* Grosszuegige, unsichtbare Klickflaeche — ein 4-Punkt-Kreis ist kein Ziel. */}
              <rect className="ziel fill-transparent stroke-transparent" x={px - 13} y={y - 26} width={26} height={52} rx={4} strokeWidth={1.5} />
              {aktiv ? <line x1={px} x2={px} y1={y - 20} y2={y + 20} className="stroke-ink" strokeWidth={1} strokeDasharray="2 2" /> : null}
              {lager ? (
                <rect x={px - 5} y={y - 5} width={10} height={10} rx={2} className="fill-sky-500" />
              ) : m.priority === "A" ? (
                <circle cx={px} cy={y} r={8} className="fill-brand" />
              ) : m.priority === "B" ? (
                <circle cx={px} cy={y} r={6.5} fill="var(--background)" strokeWidth={2.2} className="stroke-brand" />
              ) : (
                <circle cx={px} cy={y} r={4} className={aktiv ? "fill-ink" : "fill-tick"} />
              )}
              {m.priority === "A" && !lager ? (
                <text x={px} y={y + 3.5} fontSize={9.5} textAnchor="middle" fontWeight={600} className="fill-[color:var(--brand-foreground)]">
                  A
                </text>
              ) : null}
              {m.zeigeName ? (
                <>
                  <text
                    x={px}
                    y={ty}
                    fontSize={11}
                    textAnchor="middle"
                    fontWeight={m.priority === "A" || lager ? 500 : 400}
                    className={m.priority === "A" || lager ? "fill-ink" : "fill-muted"}
                  >
                    {m.kurz}
                  </text>
                  <text x={px} y={ty + (m.oben ? -12 : 11)} fontSize={9.5} textAnchor="middle" className="tnum fill-faint">
                    {kurzDatum(m.date)}
                    {m.bisX != null && m.endDate ? `–${kurzDatum(m.endDate)}` : ""}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}
      </svg>

      <div aria-live="polite">
        {gewaehlt ? <Karte m={gewaehlt} schliessen={() => setOffen(null)} /> : null}
      </div>

      {!gewaehlt ? (
        <p className="mt-1 text-[12px] text-faint">Antippen zeigt, was ein Termin für dein Training bedeutet.</p>
      ) : null}
    </div>
  );
}

function Karte({ m, schliessen }: { m: StrahlMarker; schliessen: () => void }) {
  const lager = m.kind === "trainingslager";
  return (
    <div className="mt-2 rounded-[8px] border border-hairline bg-surface px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h4 className="font-[family-name:var(--font-display)] text-[18px] font-medium leading-tight text-ink">{m.name}</h4>
          <p className="tnum mt-0.5 text-[12.5px] text-muted">
            {WOCHENTAG_LANG[wochentagIndex(m.date)]}, {kurzDatum(m.date)}
            {lager && m.endDate ? ` bis ${kurzDatum(m.endDate)}` : ""} · {tageText(m.tage)} ·{" "}
            {lager ? "Trainingslager" : (PRIO_TEXT[m.priority] ?? m.priority)}
            {m.sport ? ` · ${m.sport}` : ""}
          </p>
          {m.notiz ? <p className="mt-1 text-[12.5px] text-muted">{m.notiz}</p> : null}
        </div>
        <button
          type="button"
          onClick={schliessen}
          aria-label="Schliessen"
          className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {m.taperNote ? (
        <p className="mt-2 border-l-2 border-amber-500/70 py-0.5 pl-3 text-[13px] leading-relaxed text-muted">{m.taperNote}</p>
      ) : null}
      {m.vorbereitungText ? (
        <p className="mt-2 border-l-2 border-sky-500/70 py-0.5 pl-3 text-[13px] leading-relaxed text-muted">{m.vorbereitungText}</p>
      ) : null}
      <p className="mt-2 text-[12px] text-faint">
        <a href={`#termin-${m.id}`} className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
          Unten im Kalender ändern
          {!lager ? (m.hatStrecke ? " · Streckenprofil hinterlegt" : " · Streckendatei hinterlegen") : ""}
        </a>
      </p>
    </div>
  );
}
