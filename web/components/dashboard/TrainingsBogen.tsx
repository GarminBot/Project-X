"use client";

/**
 * Der Trainingsbogen als Bild: gemessene Fitness links, der Plan rechts, die
 * Wochenlast als Balken, das Rennen als Linie — wenn es im Plan liegt.
 *
 * SVG von Hand, keine Diagramm-Bibliothek: die Seite spricht die Sprache
 * ihrer Achse (Haarlinien, Teilstriche, eine Akzentfarbe), und die Farben
 * kommen aus den Tokens, damit hell und dunkel stimmen.
 *
 * JEDE WOCHE ERKLAERT SICH. Ueberfahren oder antippen zeigt darunter, woraus
 * sie besteht: die Einheiten mit Dauer und Last, die Fitness am Wochenende,
 * und ob eine Zahl gemessen, geplant oder nur geschaetzt ist. Bewusst eine
 * Zeile UNTER dem Bild statt einer schwebenden Karte: sie braucht keine
 * Positionierung, verdeckt nichts und funktioniert auf dem Handy per Tipp
 * genauso wie am Rechner per Maus.
 *
 * MASCHINENLESBAR: Kennzahlen stehen als Text ueber dem Bild, die Wochen als
 * versteckte Tabelle darunter. Das Bild selbst ist aria-hidden; die
 * Trefferflaechen sind trotzdem per Tastatur erreichbar.
 */

import { useState } from "react";
import type { BogenEinheit, BogenWoche, Trainingsbogen } from "@/lib/trainingsbogen";
import { tageZwischen } from "@/lib/trainingsbogen";

const W = 1000;
const H = 300;
const L = 38;
const R = 14;
const T = 30;
const B = 34;

function kurzDatum(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

const WOCHENTAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
function wochentagKurz(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return WOCHENTAG[(d + 6) % 7];
}

function vorzeichen(v: number): string {
  return v > 0 ? `+${v.toFixed(1)}` : v < 0 ? `−${Math.abs(v).toFixed(1)}` : "±0";
}

/** Eine Einheit als kurzer Text: "Di Schwelleneinheit, 60 Min (46)". */
function einheitText(e: BogenEinheit): string {
  if (e.sessionTyp === "ruhe") return `${wochentagKurz(e.date)} Ruhetag`;
  const dauer = e.dauerMin != null ? `${Math.round(e.dauerMin)} Min` : "Dauer offen";
  const last = e.last > 0 ? ` (${e.last}${e.art === "geschaetzt" ? ", geschätzt" : ""})` : "";
  return `${wochentagKurz(e.date)} ${e.titel}, ${dauer}${last}`;
}

export default function TrainingsBogen({ bogen }: { bogen: Trainingsbogen }) {
  // Ueberfahren zeigt, Antippen haelt fest — ein zweiter Tipp loest wieder.
  const [ueberfahren, setUeberfahren] = useState<string | null>(null);
  const [festgehalten, setFestgehalten] = useState<string | null>(null);
  const aktiv = festgehalten ?? ueberfahren;

  const tage = Math.max(1, tageZwischen(bogen.von, bogen.bis));
  const plotW = W - L - R;
  const plotH = H - T - B;
  const x = (iso: string) => L + (tageZwischen(bogen.von, iso) / tage) * plotW;

  const alleCtl = [...bogen.vergangen, ...bogen.prognose].map((p) => p.ctl);
  const ctlMax = Math.max(30, Math.ceil((Math.max(...alleCtl) * 1.15) / 15) * 15);
  const y = (v: number) => T + plotH - (v / ctlMax) * plotH;
  const lastMax = Math.max(1, ...bogen.wochen.map((w) => w.last));
  const balkenH = (v: number) => (v / lastMax) * plotH * 0.42;
  const tagBreite = plotW / tage;

  const pfad = (punkte: { date: string; ctl: number }[]) =>
    punkte.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date).toFixed(1)},${y(p.ctl).toFixed(1)}`).join(" ");

  const anschluss = bogen.vergangen[bogen.vergangen.length - 1];
  const prognosePfad = pfad(anschluss ? [anschluss, ...bogen.prognose] : bogen.prognose);

  const yTicks: number[] = [];
  for (let v = 0; v <= ctlMax; v += 15) yTicks.push(v);

  const diff = Math.round((bogen.ctlHeute - bogen.ctlStart) * 10) / 10;
  const tagWerte = new Map<string, { ctl: number; atl: number; tsb: number; gemessen: boolean }>();
  for (const t of bogen.vergangen) tagWerte.set(t.date, { ctl: t.ctl, atl: t.atl, tsb: t.tsb, gemessen: true });
  for (const t of bogen.prognose) tagWerte.set(t.date, { ctl: t.ctl, atl: t.atl, tsb: t.tsb, gemessen: false });

  const woche = aktiv ? bogen.wochen.find((w) => w.start === aktiv) ?? null : null;
  const wochenEnde = woche ? tagWerte.get(woche.bisTag) : undefined;

  return (
    <section aria-labelledby="bogen-titel" className="rise rise-3 border-t border-hairline pt-5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="bogen-titel" className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
          Trainingsbogen
        </h2>
        <p className="text-[11px] text-faint">
          Fitness ist die 42-Tage-Last (CTL), gemessen
          {bogen.planBis ? ` · rechts der Plan bis ${kurzDatum(bogen.planBis)}` : " · nichts geplant"}
        </p>
      </div>

      {/* Die Aussage als Satz — was das Bild zeigt, in Zahlen. */}
      <p className="tnum text-[14px] text-ink">
        Letzte {Math.round(tageZwischen(bogen.von, bogen.heute) / 7)} Wochen:{" "}
        <span className="font-medium">
          {bogen.ctlStart.toFixed(1)} → {bogen.ctlHeute.toFixed(1)}
        </span>{" "}
        <span className="text-muted">
          ({vorzeichen(diff)}, {vorzeichen(bogen.rampProWoche)} pro Woche)
        </span>
        {bogen.spitze && (
          <>
            {" "}
            · laut Plan <span className="font-medium">{bogen.spitze.ctl.toFixed(1)}</span>{" "}
            <span className="text-muted">am {kurzDatum(bogen.spitze.date)}</span>
          </>
        )}
        {bogen.rennen && (
          <>
            {" "}
            · <span className="text-muted">{bogen.rennen.name} am {kurzDatum(bogen.rennen.date)}</span>
          </>
        )}
        {bogen.rennenDanach && (
          <>
            {" "}
            ·{" "}
            <span className="text-muted">
              {bogen.rennenDanach.name} ({bogen.rennenDanach.priority}) am {kurzDatum(bogen.rennenDanach.date)}, {Math.round(bogen.rennenDanach.tageNachPlan / 7)}{" "}
              Wochen nach dem Planende
            </span>
          </>
        )}
      </p>

      {/* Auf dem Handy rollt der Bogen in seinem eigenen Rahmen statt auf
          eine Breite zu schrumpfen, in der HEUTE und Wochen nicht mehr
          lesbar sind — die Seite selbst rollt nie seitlich. */}
      <div className="mt-3 overflow-x-auto overscroll-x-contain">
        <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[40rem]" style={{ fontFamily: "var(--font-mono)" }}>
          {/* Raster + y-Beschriftung */}
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--hairline)" }} strokeWidth={1} />
              <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" style={{ fill: "var(--faint)" }}>
                {v}
              </text>
            </g>
          ))}

          {/* Die aktive Woche als Spalte, hinter allem anderen */}
          {woche && (
            <rect
              x={x(woche.start)}
              y={T}
              width={tagBreite * woche.tage}
              height={plotH}
              style={{ fill: "color-mix(in srgb, var(--brand) 7%, transparent)" }}
            />
          )}

          {/* Wochenlast als Balken — angeschnittene Wochen nur so breit, wie sie Tage haben */}
          {bogen.wochen.map((w) => {
            const breite = tagBreite * w.tage;
            const bx = x(w.start) + breite * 0.12;
            const bw = breite * 0.76;
            const bh = balkenH(w.last);
            const gemessen = w.art === "ist" || w.art === "laufend";
            const istAktiv = aktiv === w.start;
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
                  stroke: w.geschaetzt > 0 ? "var(--tick)" : "none",
                  strokeDasharray: w.geschaetzt > 0 ? "3 3" : undefined,
                  opacity: gemessen ? (istAktiv ? 0.85 : 0.55) : istAktiv ? 1 : 0.9,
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
          {anschluss && <circle cx={x(anschluss.date)} cy={y(anschluss.ctl)} r={4} style={{ fill: "var(--brand)" }} />}

          {/* Der Wert am Ende der aktiven Woche */}
          {woche && wochenEnde && (
            <>
              <circle cx={x(woche.bisTag)} cy={y(wochenEnde.ctl)} r={3.5} style={{ fill: "var(--surface)", stroke: "var(--brand)" }} strokeWidth={1.5} />
              <text
                x={x(woche.bisTag)}
                y={y(wochenEnde.ctl) - 8}
                textAnchor={x(woche.bisTag) > W - 60 ? "end" : "middle"}
                fontSize="10"
                style={{ fill: "var(--brand)", fontWeight: 600 }}
              >
                {wochenEnde.ctl.toFixed(1)}
              </text>
            </>
          )}

          {/* Rennen — nur wenn es im Bogen liegt */}
          {bogen.rennen && (
            <>
              <line x1={x(bogen.rennen.date)} x2={x(bogen.rennen.date)} y1={T - 4} y2={T + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.2} strokeDasharray="4 3" />
              <text x={x(bogen.rennen.date)} y={T - 9} textAnchor="end" fontSize="10" style={{ fill: "var(--ink)", fontWeight: 600 }}>
                RENNEN · {kurzDatum(bogen.rennen.date).toUpperCase()}
              </text>
            </>
          )}

          {/* Spitze laut Plan */}
          {bogen.spitze && !woche && (
            <>
              <circle cx={x(bogen.spitze.date)} cy={y(bogen.spitze.ctl)} r={3.5} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={1.5} />
              <text
                x={x(bogen.spitze.date)}
                y={y(bogen.spitze.ctl) - 8}
                textAnchor={x(bogen.spitze.date) > W - 60 ? "end" : "middle"}
                fontSize="10"
                style={{ fill: "var(--brand)", fontWeight: 600 }}
              >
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
                <text x={x(w.start) + (tagBreite * w.tage) / 2} y={T + plotH + 17} textAnchor="middle" fontSize="10" style={{ fill: "var(--faint)" }}>
                  {kurzDatum(w.start)}
                </text>
              )}
            </g>
          ))}

          {/* Trefferflaechen, ganz oben: eine je Woche, ueber die volle Hoehe */}
          {bogen.wochen.map((w) => (
            <rect
              key={`hit${w.start}`}
              x={x(w.start)}
              y={T - 12}
              width={tagBreite * w.tage}
              height={plotH + 12 + B}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`Woche ab ${kurzDatum(w.start)}`}
              aria-pressed={festgehalten === w.start}
              style={{ cursor: "pointer", outline: "none" }}
              onMouseEnter={() => setUeberfahren(w.start)}
              onMouseLeave={() => setUeberfahren(null)}
              onFocus={() => setUeberfahren(w.start)}
              onBlur={() => setUeberfahren(null)}
              onClick={() => setFestgehalten((f) => (f === w.start ? null : w.start))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setFestgehalten((f) => (f === w.start ? null : w.start));
                }
              }}
            />
          ))}
        </svg>
      </div>

      {/* Was gerade unter dem Zeiger liegt — als Text, nicht als schwebende Karte. */}
      <div aria-live="polite" className="mt-2 min-h-[3.4rem] border-t border-hairline pt-2 text-[12.5px] leading-relaxed">
        {woche ? <WochenDetail woche={woche} ende={wochenEnde} heute={bogen.heute} festgehalten={festgehalten === woche.start} /> : (
          <p className="text-faint">Eine Woche überfahren oder antippen: die Einheiten dahinter, ihre Last und die Fitness am Wochenende.</p>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-[2px] w-4 bg-brand" /> Fitness bisher
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-[2px] w-4 border-t-2 border-dashed border-brand" /> laut Plan
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-tick opacity-60" /> Wochenlast gemessen
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-brand/40" /> geplant
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] border border-dashed border-tick bg-brand/40" /> enthält Geschätztes (Einheit ohne Dauer)
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-hairline" /> Entlastungswoche
        </span>
      </div>

      {/* Die Wochen als Text — fuer Vorleser und andere Programme. Das
          sr-only sitzt auf einem div, nicht auf der Tabelle: eine Tabelle
          haelt sich nicht an width:1px und schob die Seite auf dem Handy
          um 2000px nach rechts, obwohl nichts davon sichtbar war. */}
      <div className="sr-only">
      <table>
        <caption>Wochenlast und Fitness</caption>
        <thead>
          <tr>
            <th>Woche ab</th>
            <th>Last</th>
            <th>Art</th>
            <th>Einheiten</th>
          </tr>
        </thead>
        <tbody>
          {bogen.wochen.map((w) => (
            <tr key={w.start}>
              <td>{w.start}</td>
              <td>{w.last}</td>
              <td>
                {w.art}
                {w.tage < 7 ? `, ${w.tage} Tage` : ""}
                {w.erholung ? ", Entlastung" : ""}
              </td>
              <td>{w.einheiten.map(einheitText).join("; ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}

function WochenDetail({
  woche,
  ende,
  heute,
  festgehalten,
}: {
  woche: BogenWoche;
  ende: { ctl: number; atl: number; tsb: number; gemessen: boolean } | undefined;
  heute: string;
  festgehalten: boolean;
}) {
  const artText =
    woche.art === "ist" ? "gemessen" : woche.art === "laufend" ? "laufende Woche — gemessen bis heute, danach Plan" : "geplant";
  const spanne =
    woche.tage === 7 ? `${kurzDatum(woche.start)} bis ${kurzDatum(woche.bisTag)}` : `${kurzDatum(woche.start)} bis ${kurzDatum(woche.bisTag)}, ${woche.tage} Tage`;
  const einheiten = woche.einheiten.filter((e) => e.last > 0 || e.art !== "geplant" || e.sessionTyp !== "ruhe");
  const ruhetage = woche.einheiten.filter((e) => e.sessionTyp === "ruhe").length;
  return (
    <div>
      <p className="text-ink">
        <span className="font-medium">Woche {spanne}</span> <span className="text-muted">· {artText}</span>
        {festgehalten && <span className="text-faint"> · festgehalten, nochmals antippen löst</span>}
      </p>
      <p className="tnum text-muted">
        Last <span className="text-ink">{woche.last}</span>
        {woche.geschaetzt > 0 && (
          <span>
            {" "}
            (davon {woche.geschaetzt} {woche.geschaetzt === 1 ? "Einheit" : "Einheiten"} ohne Dauer im Plan — wie eine typische Einheit geschätzt)
          </span>
        )}
        {ende && (
          <>
            {" "}
            · Fitness am {woche.bisTag === heute ? "heutigen Tag" : kurzDatum(woche.bisTag)}{" "}
            <span className="text-ink">{ende.ctl.toFixed(1)}</span>
            {ende.gemessen ? "" : " laut Plan"}, Ermüdung {ende.atl.toFixed(1)}, Form {vorzeichen(ende.tsb)}
          </>
        )}
        {woche.erholung && " · Entlastungswoche"}
      </p>
      {einheiten.length > 0 ? (
        <p className="text-muted">
          {einheiten.map(einheitText).join(" · ")}
          {ruhetage > 0 && ` · ${ruhetage} ${ruhetage === 1 ? "Ruhetag" : "Ruhetage"}`}
        </p>
      ) : (
        <p className="text-faint">Keine Einheit in dieser Woche.</p>
      )}
    </div>
  );
}
