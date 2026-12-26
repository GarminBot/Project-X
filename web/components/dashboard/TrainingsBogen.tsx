"use client";

/**
 * Der Trainingsbogen als Bild: gemessene Fitness links, der Plan rechts, die
 * Wochenlast als Balken je Kalenderwoche, der naechste Wettkampf als Linie —
 * wenn er auf der Achse liegt.
 *
 * SVG von Hand, keine Diagramm-Bibliothek: die Seite spricht die Sprache
 * ihrer Achse (Haarlinien, Teilstriche, eine Akzentfarbe), und die Farben
 * kommen aus den Tokens, damit hell und dunkel stimmen.
 *
 * ZWEI ANSICHTEN, EIN DATENSATZ. Am Rechner (ab md) das breite Bild mit
 * sechs Wochen Rueckblick; ueberfahren oder antippen zeigt darunter die
 * genaue Ansicht der Woche, und der Marker auf der Linie folgt dem Zeiger
 * tageweise. Auf dem Handy (unter md) ein Bild, das in die Breite passt —
 * nur die letzten drei Wochen plus Plan, die Fitness-Werte direkt an der
 * Linie beschriftet — und darunter die Wochen als Liste, die laufende mit
 * ihren Tagen ausgeklappt. Nichts muss gewischt oder gedrueckt werden, um
 * die Zahlen zu sehen; ein Tipp auf eine andere Woche klappt sie auf.
 * Beide Ansichten stehen im Markup und werden per CSS umgeschaltet — kein
 * Zustand, kein Flackern beim Hydrieren.
 *
 * NICHTS SIEHT AUS WIE NULL, WAS UNBEKANNT IST. Die Achse laeuft bis zum
 * Sonntag der Woche, in der der Plan endet; die Tage danach sind
 * schraffiert und heissen "noch nicht geplant".
 *
 * MASCHINENLESBAR: Kennzahlen stehen als Text ueber dem Bild, die Wochen als
 * versteckte Tabelle darunter. Die Bilder selbst sind aria-hidden; die
 * Trefferflaechen am Rechner sind trotzdem per Tastatur erreichbar.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import GarminNennung from "@/components/GarminNennung";
import Erklaerung from "@/components/Erklaerung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import type { BogenEinheit, BogenTagDetail, BogenWoche, Trainingsbogen } from "@/lib/trainingsbogen";
import { tageZwischen, wocheMitHeute, wochenstart } from "@/lib/trainingsbogen";
import { shiftIsoDate } from "@/lib/time";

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

const PRIO_TEXT: Record<string, string> = { A: "A, Hauptziel", B: "B", C: "C, Nebenwettkampf" };

/** Eine Einheit als kurzer Text: "Di Schwelleneinheit, 60 Min (46)". */
function einheitText(e: BogenEinheit): string {
  if (e.sessionTyp === "ruhe") return `${wochentagKurz(e.date)} Ruhetag`;
  const dauer = e.dauerMin != null ? `${Math.round(e.dauerMin)} Min` : "Dauer offen";
  const last = e.last > 0 ? ` (${e.last}${e.art === "geschaetzt" ? ", geschätzt" : ""})` : "";
  return `${wochentagKurz(e.date)} ${e.titel}, ${dauer}${last}`;
}

function artText(w: BogenWoche): string {
  return w.art === "ist" ? "gemessen" : w.art === "laufend" ? "laufende Woche — gemessen bis heute, danach Plan" : "geplant";
}

/**
 * Der Tag unter dem Finger oder Zeiger — aus der Bildschirmposition, nicht
 * aus der getroffenen Flaeche: so folgt die Auswahl dem Finger auch ueber
 * Wochengrenzen hinweg, waehrend die Trefferflaeche den Zeiger haelt.
 */
function tagAusClientX(
  svg: SVGSVGElement | null,
  clientX: number,
  viewBoxBreite: number,
  links: number,
  tagBreite: number,
  von: string,
  tage: number,
): string | null {
  if (!svg) return null;
  const box = svg.getBoundingClientRect();
  if (box.width <= 0) return null;
  const xs = ((clientX - box.left) / box.width) * viewBoxBreite;
  const i = Math.max(0, Math.min(tage - 1, Math.floor((xs - links) / tagBreite)));
  return shiftIsoDate(von, i);
}

export default function TrainingsBogen({ bogen, nennung }: { bogen: Trainingsbogen; /** Garmin als Quelle der Einheiten dahinter (lib/garminNennung.ts). */ nennung?: string | null }) {
  const diff = Math.round((bogen.ctlHeute - bogen.ctlStart) * 10) / 10;

  return (
    <section aria-labelledby="bogen-titel" className="rise rise-3 abschnitt">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="bogen-titel" className="abschnitt-titel">
            Trainingsbogen
            <Erklaerung zu="Trainingsbogen" {...ERKLAERUNG.trainingsbogen()} />
          </h2>
          <GarminNennung text={nennung} className="mt-0.5" />
        </div>
        <p className="text-[11px] text-faint">
          Fitness ist die 42-Tage-Last (CTL), gemessen
          {bogen.planBis ? ` · rechts der Plan bis ${wochentagKurz(bogen.planBis)} ${kurzDatum(bogen.planBis)}` : " · nichts geplant"}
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
      </p>
      {(bogen.rennen || bogen.rennenDanach) && (
        <p className="tnum text-[13px] text-muted">
          Nächster Wettkampf:{" "}
          {bogen.rennen ? (
            <>
              <span className="text-ink">{bogen.rennen.name}</span> am {kurzDatum(bogen.rennen.date)} ({PRIO_TEXT[bogen.rennen.priority] ?? bogen.rennen.priority})
            </>
          ) : (
            bogen.rennenDanach && (
              <>
                <span className="text-ink">{bogen.rennenDanach.name}</span> am {kurzDatum(bogen.rennenDanach.date)} (
                {PRIO_TEXT[bogen.rennenDanach.priority] ?? bogen.rennenDanach.priority}), {Math.round(bogen.rennenDanach.tageNachPlan / 7)} Wochen nach dem Planende
              </>
            )
          )}
        </p>
      )}

      <div className="hidden md:block">
        <BogenBreit bogen={bogen} />
      </div>
      <div className="md:hidden">
        <BogenMobil bogen={bogen} />
      </div>

      {/* Die Wochen als Text — fuer Vorleser und andere Programme. Das
          sr-only sitzt auf einem div, nicht auf der Tabelle: eine Tabelle
          haelt sich nicht an width:1px und schob die Seite auf dem Handy
          um 2000px nach rechts, obwohl nichts davon sichtbar war. */}
      <div className="sr-only">
        <table>
          <caption>Wochenlast und Fitness je Kalenderwoche</caption>
          <thead>
            <tr>
              <th>Kalenderwoche</th>
              <th>Woche ab</th>
              <th>Last</th>
              <th>Art</th>
              <th>Fitness am Ende</th>
              <th>Einheiten</th>
            </tr>
          </thead>
          <tbody>
            {bogen.wochen.map((w) => (
              <tr key={w.start}>
                <td>KW {w.kw}</td>
                <td>{w.start}</td>
                <td>{w.last}</td>
                <td>
                  {w.art}
                  {w.offeneTage > 0 ? `, ${w.offeneTage} ${w.offeneTage === 1 ? "Tag" : "Tage"} noch nicht geplant` : ""}
                  {w.erholung ? ", Entlastung" : ""}
                </td>
                <td>{w.ctlBis != null ? w.ctlBis.toFixed(1) : ""}</td>
                <td>{w.einheiten.map(einheitText).join("; ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   DAS BREITE BILD (ab md): sechs Wochen Rueckblick, Zeiger folgt dem Tag
   ═══════════════════════════════════════════════════════════════════════════ */

const W = 1000;
const H = 300;
const L = 38;
const R = 14;
const T = 30;
const B = 34;

function BogenBreit({ bogen }: { bogen: Trainingsbogen }) {
  // Ueberfahren zeigt, Antippen haelt fest — ein zweiter Tipp loest wieder.
  const [ueberfahren, setUeberfahren] = useState<string | null>(null);
  const [festgehalten, setFestgehalten] = useState<string | null>(null);
  // Der Tag unter dem Zeiger: der Marker auf der Linie folgt ihm tageweise —
  // am Wochenanfang der Montag, weiter rechts der Dienstag, und so fort.
  const [tagUnterZeiger, setTagUnterZeiger] = useState<string | null>(null);
  const aktiv = festgehalten ?? ueberfahren;
  // Nach einem Finger-Tipp feuert der Browser zusaetzlich ein click — das
  // wuerde die gerade gesetzte Woche gleich wieder loesen.
  const letzterTouch = useRef(false);

  /** Welcher Tag der Woche liegt unter der Zeigerposition (0..1 der Trefferflaeche)? */
  const tagAus = (w: BogenWoche, e: { clientX: number; currentTarget: Element }): string => {
    const box = e.currentTarget.getBoundingClientRect();
    const anteil = box.width > 0 ? (e.clientX - box.left) / box.width : 0;
    const i = Math.max(0, Math.min(6, Math.floor(anteil * 7)));
    return w.tageDetail[i].date;
  };

  const tage = Math.max(1, tageZwischen(bogen.von, bogen.bisAchse) + 1);
  const plotW = W - L - R;
  const plotH = H - T - B;
  const tagBreite = plotW / tage;
  /** Linke Kante des Tages. */
  const x = (iso: string) => L + tageZwischen(bogen.von, iso) * tagBreite;
  /** Mitte des Tages — dort sitzen Linie, HEUTE und Wettkampf. */
  const xm = (iso: string) => x(iso) + tagBreite / 2;

  const alleCtl = [...bogen.vergangen, ...bogen.prognose].map((p) => p.ctl);
  const ctlMax = Math.max(30, Math.ceil((Math.max(...alleCtl) * 1.15) / 15) * 15);
  const y = (v: number) => T + plotH - (v / ctlMax) * plotH;
  const lastMax = Math.max(1, ...bogen.wochen.map((w) => w.last));
  const balkenH = (v: number) => (v / lastMax) * plotH * 0.42;

  const pfad = (punkte: { date: string; ctl: number }[]) =>
    punkte.map((p, i) => `${i === 0 ? "M" : "L"}${xm(p.date).toFixed(1)},${y(p.ctl).toFixed(1)}`).join(" ");

  const anschluss = bogen.vergangen[bogen.vergangen.length - 1];
  const prognosePfad = pfad(anschluss ? [anschluss, ...bogen.prognose] : bogen.prognose);

  const yTicks: number[] = [];
  for (let v = 0; v <= ctlMax; v += 15) yTicks.push(v);

  // Ohne Zeiger zeigt der Bogen HEUTE und die Woche, in der heute liegt —
  // nicht die Spitze irgendwo naechste Woche, die aussah wie "ein anderer Wert".
  const laufende = wocheMitHeute(bogen);
  const woche = aktiv ? (bogen.wochen.find((w) => w.start === aktiv) ?? null) : laufende;
  // Der markierte Tag: der unter dem Zeiger; sonst heute (ohne Zeiger) oder
  // der letzte bekannte Tag der angetippten Woche.
  const tagDetail = woche
    ? (woche.tageDetail.find((t) => t.date === tagUnterZeiger && t.ctl != null) ??
      woche.tageDetail.find((t) => t.date === (aktiv ? woche.bisTag : bogen.heute)) ??
      woche.tageDetail.find((t) => t.date === woche.bisTag) ??
      null)
    : null;

  // Das Offene: alles nach `bis` bis zum Achsenende.
  const offenVon = bogen.bis < bogen.bisAchse ? x(bogen.bis) + tagBreite : null;
  const offenBreite = offenVon != null ? x(bogen.bisAchse) + tagBreite - offenVon : 0;

  // Die Wettkampf-Beschriftung weicht HEUTE aus, wenn beide nah beieinander
  // liegen — sonst stehen zwei Woerter uebereinander.
  const rennenNahAnHeute = bogen.rennen ? Math.abs(xm(bogen.rennen.date) - xm(bogen.heute)) < 110 : false;

  // Finger statt Maus: Tipp und Ziehen setzen Woche und Tag aus der
  // Bildschirmposition — auch quer gehalten, wo diese Ansicht gilt.
  const mitFinger = (e: ReactPointerEvent<SVGRectElement>) => {
    const d = tagAusClientX(e.currentTarget.ownerSVGElement, e.clientX, W, L, tagBreite, bogen.von, tage);
    if (!d) return;
    const w = bogen.wochen.find((k) => d >= k.start && d <= shiftIsoDate(k.start, 6));
    if (!w) return;
    setFestgehalten(w.start);
    setTagUnterZeiger(d);
  };

  return (
    <>
      <div className="mt-3 overflow-x-auto overscroll-x-contain">
        {/* touch-action pan-y: senkrecht scrollt die Seite weiter, waagrecht
            ueber dem Bild gehoert der Finger dem Bogen. */}
        <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[40rem]" style={{ fontFamily: "var(--font-sans)", touchAction: "pan-y" }}>
          <defs>
            <pattern id="bogen-offen" patternUnits="userSpaceOnUse" width="7" height="7">
              <path d="M0,7 L7,0" style={{ stroke: "var(--tick)" }} strokeWidth={0.8} />
            </pattern>
          </defs>

          {/* Raster + y-Beschriftung */}
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--hairline)" }} strokeWidth={1} />
              <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" style={{ fill: "var(--faint)" }}>
                {v}
              </text>
            </g>
          ))}

          {/* Die angetippte oder ueberfahrene Woche als Spalte, hinter allem anderen */}
          {woche && aktiv && (
            <rect x={x(woche.start)} y={T} width={tagBreite * 7} height={plotH} style={{ fill: "color-mix(in srgb, var(--brand) 7%, transparent)" }} />
          )}

          {/* Noch nicht geplant: schraffiert, mit Planende-Marke */}
          {offenVon != null && offenBreite > 0 && (
            <>
              <rect x={offenVon} y={T} width={offenBreite} height={plotH} fill="url(#bogen-offen)" opacity={0.45} />
              <line x1={offenVon} x2={offenVon} y1={T} y2={T + plotH} style={{ stroke: "var(--tick)" }} strokeWidth={1} strokeDasharray="2 3" />
              {offenBreite > 70 && (
                <text x={offenVon + offenBreite / 2} y={T + plotH - 8} textAnchor="middle" fontSize="9.5" style={{ fill: "var(--muted)" }}>
                  NOCH NICHT GEPLANT
                </text>
              )}
            </>
          )}

          {/* Wochenlast als Balken — nur so breit, wie die Woche bekannt ist */}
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

          {/* Fitness: gemessen durchgezogen, laut Plan gestrichelt */}
          <path d={pfad(bogen.vergangen)} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={2.2} strokeLinejoin="round" />
          {bogen.prognose.length > 0 && (
            <path d={prognosePfad} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
          )}

          {/* Heute */}
          <line x1={xm(bogen.heute)} x2={xm(bogen.heute)} y1={T - 4} y2={T + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.5} />
          <text x={xm(bogen.heute)} y={T - 9} textAnchor="middle" fontSize="10" style={{ fill: "var(--ink)", fontWeight: 600 }}>
            HEUTE
          </text>
          {anschluss && <circle cx={xm(anschluss.date)} cy={y(anschluss.ctl)} r={4} style={{ fill: "var(--brand)" }} />}

          {/* Der markierte Tag: folgt dem Zeiger, sonst heute bzw. das Wochenende */}
          {tagDetail && tagDetail.ctl != null && (
            <>
              <line x1={xm(tagDetail.date)} x2={xm(tagDetail.date)} y1={y(tagDetail.ctl)} y2={T + plotH} style={{ stroke: "var(--brand)" }} strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
              {/* Auf heute gefuellt: dort sitzt schon der Anschlusspunkt, und ein
                  offener Kreis darueber sieht aus wie ein zweiter, anderer Wert. */}
              <circle
                cx={xm(tagDetail.date)}
                cy={y(tagDetail.ctl)}
                r={3.5}
                style={{ fill: tagDetail.date === bogen.heute ? "var(--brand)" : "var(--surface)", stroke: "var(--brand)" }}
                strokeWidth={1.5}
              />
              <text
                x={xm(tagDetail.date)}
                y={y(tagDetail.ctl) - 8}
                textAnchor={xm(tagDetail.date) > W - 80 ? "end" : xm(tagDetail.date) < L + 80 ? "start" : "middle"}
                fontSize="10"
                style={{ fill: "var(--brand)", fontWeight: 600 }}
              >
                {wochentagKurz(tagDetail.date)} {kurzDatum(tagDetail.date)} · {tagDetail.ctl.toFixed(1)}
              </text>
            </>
          )}

          {/* Wettkampf — nur wenn er auf der Achse liegt; die Beschriftung
              weicht HEUTE aus, statt darueber zu stehen */}
          {bogen.rennen && (
            <>
              <line x1={xm(bogen.rennen.date)} x2={xm(bogen.rennen.date)} y1={T - 4} y2={T + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.2} strokeDasharray="4 3" />
              <text
                x={rennenNahAnHeute ? xm(bogen.rennen.date) + (xm(bogen.rennen.date) >= xm(bogen.heute) ? 5 : -5) : xm(bogen.rennen.date)}
                y={rennenNahAnHeute ? T + 12 : T - 9}
                textAnchor={rennenNahAnHeute ? (xm(bogen.rennen.date) >= xm(bogen.heute) ? "start" : "end") : xm(bogen.rennen.date) > W - 90 ? "end" : "middle"}
                fontSize="10"
                style={{ fill: "var(--ink)", fontWeight: 600 }}
              >
                WETTKAMPF · {kurzDatum(bogen.rennen.date).toUpperCase()}
              </text>
            </>
          )}

          {/* x-Achse: Kalenderwochen */}
          <line x1={L} x2={W - R} y1={T + plotH} y2={T + plotH} style={{ stroke: "var(--rule)" }} strokeWidth={1} />
          {bogen.wochen.map((w, i) => (
            <g key={`x${w.start}`}>
              <line x1={x(w.start)} x2={x(w.start)} y1={T + plotH} y2={T + plotH + 4} style={{ stroke: "var(--tick)" }} strokeWidth={1} />
              {(bogen.wochen.length <= 10 || i % 2 === 0) && (
                <text x={x(w.start) + (tagBreite * 7) / 2} y={T + plotH + 17} textAnchor="middle" fontSize="10" style={{ fill: aktiv === w.start ? "var(--ink)" : "var(--faint)" }}>
                  KW {w.kw}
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
              width={tagBreite * 7}
              height={plotH + 12 + B}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`KW ${w.kw}, ab ${kurzDatum(w.start)}`}
              aria-pressed={festgehalten === w.start}
              style={{ cursor: "pointer", outline: "none" }}
              onMouseEnter={(e) => {
                setUeberfahren(w.start);
                setTagUnterZeiger(tagAus(w, e));
              }}
              onMouseMove={(e) => {
                const d = tagAus(w, e);
                setTagUnterZeiger((alt) => (alt === d ? alt : d));
              }}
              onMouseLeave={() => {
                setUeberfahren(null);
                setTagUnterZeiger(null);
              }}
              onFocus={() => setUeberfahren(w.start)}
              onBlur={() => setUeberfahren(null)}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") return;
                letzterTouch.current = true;
                // Der Fang haelt den Finger auch ausserhalb der Flaeche; scheitert er
                // (fremde Zeiger-Id, alter Browser), waehlt der Tipp trotzdem.
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  /* ohne Fang */
                }
                mitFinger(e);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse" || e.buttons === 0) return;
                mitFinger(e);
              }}
              onClick={(e) => {
                if (letzterTouch.current) {
                  letzterTouch.current = false;
                  return;
                }
                setFestgehalten((f) => (f === w.start ? null : w.start));
                setTagUnterZeiger(tagAus(w, e));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setFestgehalten((f) => (f === w.start ? null : w.start));
                } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  // Pfeiltasten wandern tageweise durch die Woche.
                  e.preventDefault();
                  const i = w.tageDetail.findIndex((t) => t.date === tagUnterZeiger);
                  const naechster = Math.max(0, Math.min(6, (i < 0 ? (e.key === "ArrowLeft" ? 7 : -1) : i) + (e.key === "ArrowLeft" ? -1 : 1)));
                  setTagUnterZeiger(w.tageDetail[naechster].date);
                }
              }}
            />
          ))}
        </svg>
      </div>

      <Legende />

      {/* Die genaue Ansicht der Woche unter dem Zeiger — als Text und
          Tagesraster, nicht als schwebende Karte. */}
      <div aria-live="polite" className="mt-3 min-h-[3.4rem] border-t border-hairline pt-3 text-[12.5px] leading-relaxed">
        {woche ? (
          <WochenAnsicht woche={woche} heute={bogen.heute} festgehalten={festgehalten === woche.start} markiert={tagDetail?.date ?? null} hinweis={!aktiv} />
        ) : (
          <p className="text-faint">
            Eine Woche überfahren oder antippen: Tag für Tag die Einheiten, ihre Last, und was sie mit der Fitness gemacht haben.
          </p>
        )}
      </div>
    </>
  );
}

function Legende({ kompakt = false }: { kompakt?: boolean }) {
  return (
    <div className={["mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-faint", kompakt ? "gap-x-3" : ""].join(" ")}>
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
        <span
          aria-hidden="true"
          className="inline-block h-2.5 w-2.5 rounded-[2px]"
          style={{ backgroundImage: "repeating-linear-gradient(135deg, var(--tick) 0 1px, transparent 1px 3px)" }}
        />{" "}
        noch nicht geplant
      </span>
      {!kompakt && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px] bg-hairline" /> Entlastungswoche
        </span>
      )}
    </div>
  );
}

function WochenAnsicht({
  woche,
  heute,
  festgehalten,
  markiert,
  hinweis,
}: {
  woche: BogenWoche;
  heute: string;
  festgehalten: boolean;
  /** Der Tag, der gerade auf der Linie markiert ist — im Raster hervorgehoben. */
  markiert: string | null;
  /** Ohne Zeiger: sagen, dass andere Wochen erreichbar sind. */
  hinweis: boolean;
}) {
  const wirkung = woche.ctlVon != null && woche.ctlBis != null ? Math.round((woche.ctlBis - woche.ctlVon) * 10) / 10 : null;
  return (
    <div>
      <p className="text-ink">
        <span className="font-medium">
          KW {woche.kw} · {kurzDatum(woche.start)} bis {kurzDatum(woche.tageDetail[6].date)}
        </span>{" "}
        <span className="text-muted">· {artText(woche)}</span>
        {woche.offeneTage > 0 && (
          <span className="text-muted">
            {" "}
            · Plan reicht bis {wochentagKurz(woche.bisTag)} {kurzDatum(woche.bisTag)}, {woche.offeneTage} {woche.offeneTage === 1 ? "Tag" : "Tage"} noch nicht geplant
          </span>
        )}
        {festgehalten && <span className="text-faint"> · festgehalten, nochmals antippen löst</span>}
        {hinweis && <span className="text-faint"> · andere Wochen: überfahren oder antippen</span>}
      </p>
      <p className="tnum text-muted">
        Last <span className="text-ink">{woche.last}</span>
        {woche.geschaetzt > 0 && (
          <span>
            {" "}
            (davon {woche.geschaetzt} {woche.geschaetzt === 1 ? "Einheit" : "Einheiten"} ohne Dauer im Plan — wie eine typische Einheit geschätzt)
          </span>
        )}
        {woche.ctlVon != null && woche.ctlBis != null && (
          <>
            {" "}
            · Fitness in dieser Woche{" "}
            <span className="text-ink">
              {woche.ctlVon.toFixed(1)} → {woche.ctlBis.toFixed(1)}
            </span>
            {wirkung != null && <span> ({vorzeichen(wirkung)})</span>}
            {woche.art !== "ist" && woche.bisTag > heute ? " laut Plan" : ""}
          </>
        )}
        {woche.erholung && " · Entlastungswoche"}
      </p>

      {/* Tag fuer Tag: was war, was es gebracht hat. */}
      <div className="mt-2 overflow-x-auto overscroll-x-contain">
        <ol className="grid min-w-[40rem] grid-cols-7 gap-x-2 border-t border-hairline pt-2">
          {woche.tageDetail.map((t) => (
            <TagZelle key={t.date} tag={t} heute={heute} markiert={t.date === markiert} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function TagZelle({ tag, heute, markiert }: { tag: BogenTagDetail; heute: string; markiert: boolean }) {
  const istHeute = tag.date === heute;
  const einheiten = tag.einheiten.filter((e) => e.sessionTyp !== "ruhe");
  const ruhetag = tag.einheiten.some((e) => e.sessionTyp === "ruhe");
  return (
    <li
      className={["min-w-0 rounded-[10px] px-1.5 py-1 text-[11.5px] leading-snug transition-colors duration-150", markiert ? "bg-brand/8" : ""].join(" ")}
    >
      <p className={["tnum text-[10px] uppercase tracking-[0.06em]", istHeute ? "text-ink" : "text-faint"].join(" ")}>
        {wochentagKurz(tag.date)} {kurzDatum(tag.date)}
        {istHeute ? " · heute" : ""}
      </p>
      {tag.art === "offen" ? (
        <p className="mt-1 text-faint">noch nicht geplant</p>
      ) : (
        <>
          {einheiten.length === 0 ? (
            <p className="mt-1 text-faint">{ruhetag ? "Ruhetag" : tag.art === "gemessen" ? "keine Einheit" : "nichts geplant"}</p>
          ) : (
            einheiten.map((e, i) => (
              <p key={i} className="mt-1 text-ink">
                <span className="block truncate" title={e.titel}>
                  {e.titel}
                </span>
                <span className="tnum block text-muted">
                  {e.dauerMin != null ? `${Math.round(e.dauerMin)} Min` : "Dauer offen"}
                  {e.last > 0 ? ` · ${e.last}${e.art === "geschaetzt" ? " gesch." : ""}` : ""}
                </span>
              </p>
            ))
          )}
          {tag.ctl != null && (
            <p className="tnum mt-1 text-muted">
              Fitness <span className="text-ink">{tag.ctl.toFixed(1)}</span>
              {tag.deltaCtl != null && (
                <span className={tag.deltaCtl > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-faint"}> {vorzeichen(tag.deltaCtl)}</span>
              )}
            </p>
          )}
        </>
      )}
    </li>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   DAS HANDY (unter md): passt in die Breite, Werte stehen dran, Liste darunter
   ═══════════════════════════════════════════════════════════════════════════

   Kein Wischen, kein Druecken, um die Fitness zu sehen: das Bild zeigt nur die
   letzten drei Wochen plus Plan — so ist eine Woche rund 60px breit statt 40
   — und schreibt den Fitness-Wert an jedes Wochenende. Der viewBox ist so
   breit wie das Bild auf dem Handy, damit 10px Schrift auch 10px bleibt und
   nicht auf vier schrumpft, wie es die 1000er-Zeichnung des Rechners taete.
   ═══════════════════════════════════════════════════════════════════════════ */

const MW = 400;
const MH = 230;
const ML = 30;
const MR = 10;
const MT = 26;
const MB = 28;
/** Wochen vor der laufenden, die das Handy-Bild zeigt. */
const MOBIL_RUECKBLICK_WOCHEN = 3;

function BogenMobil({ bogen }: { bogen: Trainingsbogen }) {
  const laufende = wocheMitHeute(bogen);
  const [offen, setOffen] = useState<string | null>(laufende?.start ?? null);
  // Der mit dem Finger gewaehlte Tag: Marker auf der Linie, Zeile in der
  // Liste hervorgehoben. Ohne Auswahl ist heute markiert.
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);

  const von = shiftIsoDate(wochenstart(bogen.heute), -MOBIL_RUECKBLICK_WOCHEN * 7);
  const wochen = bogen.wochen.filter((w) => w.start >= von);
  const vergangen = bogen.vergangen.filter((t) => t.date >= von);
  const tage = Math.max(1, tageZwischen(von, bogen.bisAchse) + 1);
  const plotW = MW - ML - MR;
  const plotH = MH - MT - MB;
  const tagBreite = plotW / tage;
  const x = (iso: string) => ML + tageZwischen(von, iso) * tagBreite;
  const xm = (iso: string) => x(iso) + tagBreite / 2;

  const alleCtl = [...vergangen, ...bogen.prognose].map((p) => p.ctl);
  const ctlMax = Math.max(15, Math.ceil((Math.max(0, ...alleCtl) * 1.25) / 15) * 15);
  const y = (v: number) => MT + plotH - (v / ctlMax) * plotH;
  const lastMax = Math.max(1, ...wochen.map((w) => w.last));
  const balkenH = (v: number) => (v / lastMax) * plotH * 0.4;

  const pfad = (punkte: { date: string; ctl: number }[]) =>
    punkte.map((p, i) => `${i === 0 ? "M" : "L"}${xm(p.date).toFixed(1)},${y(p.ctl).toFixed(1)}`).join(" ");
  const anschluss = vergangen[vergangen.length - 1];
  const prognosePfad = pfad(anschluss ? [anschluss, ...bogen.prognose] : bogen.prognose);

  const offenVon = bogen.bis < bogen.bisAchse ? x(bogen.bis) + tagBreite : null;
  const offenBreite = offenVon != null ? x(bogen.bisAchse) + tagBreite - offenVon : 0;
  const rennenNahAnHeute = bogen.rennen ? Math.abs(xm(bogen.rennen.date) - xm(bogen.heute)) < 70 : false;

  // Die Werte an der Linie: am Ende jeder Woche, und heute. Liegt das
  // Wochenende der laufenden Woche zu nah an heute, faellt dessen Wert weg —
  // zwei Zahlen uebereinander wuerde niemand lesen.
  const wertePunkte: { date: string; ctl: number; heute: boolean }[] = [];
  for (const w of wochen) {
    if (w.ctlBis == null) continue;
    // Die Woche mit heute, nicht `art === "laufend"`: am Sonntag heisst sie
    // "ist" (vollstaendig gemessen) — der heutige Wert bekaeme sonst keinen
    // eigenen, gefuellten Punkt.
    if (w.start === laufende?.start) {
      const h = bogen.vergangen.find((t) => t.date === bogen.heute);
      if (h) wertePunkte.push({ date: h.date, ctl: h.ctl, heute: true });
      if (w.bisTag !== bogen.heute && tageZwischen(bogen.heute, w.bisTag) >= 3) wertePunkte.push({ date: w.bisTag, ctl: w.ctlBis, heute: false });
    } else {
      wertePunkte.push({ date: w.bisTag, ctl: w.ctlBis, heute: false });
    }
  }

  // Der gewaehlte Tag als Marker; die festen Werte in seiner Naehe weichen,
  // sonst stuende seine Zahl auf einer anderen.
  const ctlAm = new Map<string, number>();
  for (const t of vergangen) ctlAm.set(t.date, t.ctl);
  for (const t of bogen.prognose) ctlAm.set(t.date, t.ctl);
  const marker = gewaehlt && gewaehlt !== bogen.heute && ctlAm.has(gewaehlt) ? { date: gewaehlt, ctl: ctlAm.get(gewaehlt)! } : null;
  const sichtbareWerte = marker ? wertePunkte.filter((p) => Math.abs(xm(p.date) - xm(marker.date)) > 34) : wertePunkte;

  const mitFinger = (e: ReactPointerEvent<SVGRectElement>) => {
    const d = tagAusClientX(e.currentTarget.ownerSVGElement, e.clientX, MW, ML, tagBreite, von, tage);
    if (!d) return;
    const w = wochen.find((k) => d >= k.start && d <= shiftIsoDate(k.start, 6));
    if (w) setOffen(w.start);
    setGewaehlt(d);
  };

  return (
    <>
      {/* touch-action pan-y: senkrecht scrollt die Seite weiter, waagrecht
          ueber dem Bild gehoert der Finger dem Bogen. */}
      <svg aria-hidden="true" viewBox={`0 0 ${MW} ${MH}`} className="mt-3 block w-full" style={{ fontFamily: "var(--font-sans)", touchAction: "pan-y" }}>
        <defs>
          <pattern id="bogen-offen-m" patternUnits="userSpaceOnUse" width="6" height="6">
            <path d="M0,6 L6,0" style={{ stroke: "var(--tick)" }} strokeWidth={0.8} />
          </pattern>
        </defs>

        {[0, ctlMax / 2, ctlMax].map((v) => (
          <g key={v}>
            <line x1={ML} x2={MW - MR} y1={y(v)} y2={y(v)} style={{ stroke: "var(--hairline)" }} strokeWidth={1} />
            <text x={ML - 5} y={y(v) + 3.5} textAnchor="end" fontSize="9.5" style={{ fill: "var(--faint)" }}>
              {Math.round(v)}
            </text>
          </g>
        ))}

        {offenVon != null && offenBreite > 0 && (
          <>
            <rect x={offenVon} y={MT} width={offenBreite} height={plotH} fill="url(#bogen-offen-m)" opacity={0.45} />
            <line x1={offenVon} x2={offenVon} y1={MT} y2={MT + plotH} style={{ stroke: "var(--tick)" }} strokeWidth={1} strokeDasharray="2 3" />
          </>
        )}

        {wochen.map((w) => {
          const breite = tagBreite * w.tage;
          const bx = x(w.start) + breite * 0.12;
          const bw = breite * 0.76;
          const bh = balkenH(w.last);
          const gemessen = w.art === "ist" || w.art === "laufend";
          return (
            <rect
              key={w.start}
              x={bx}
              y={MT + plotH - bh}
              width={Math.max(2, bw)}
              height={bh}
              rx={2}
              style={{
                fill: gemessen ? "var(--tick)" : w.erholung ? "var(--hairline)" : "color-mix(in srgb, var(--brand) 38%, transparent)",
                stroke: w.geschaetzt > 0 ? "var(--tick)" : "none",
                strokeDasharray: w.geschaetzt > 0 ? "3 3" : undefined,
                opacity: gemessen ? 0.55 : 0.9,
              }}
            />
          );
        })}

        <path d={pfad(vergangen)} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={2} strokeLinejoin="round" />
        {bogen.prognose.length > 0 && (
          <path d={prognosePfad} fill="none" style={{ stroke: "var(--brand)" }} strokeWidth={1.8} strokeDasharray="4 3" strokeLinejoin="round" />
        )}

        {/* Heute */}
        <line x1={xm(bogen.heute)} x2={xm(bogen.heute)} y1={MT - 4} y2={MT + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.3} />
        <text x={xm(bogen.heute)} y={MT - 8} textAnchor="middle" fontSize="9.5" style={{ fill: "var(--ink)", fontWeight: 600 }}>
          HEUTE
        </text>

        {/* Die Werte an der Linie — so muss niemand druecken */}
        {sichtbareWerte.map((p) => (
          <g key={p.date}>
            <circle cx={xm(p.date)} cy={y(p.ctl)} r={p.heute ? 3.5 : 2.5} style={{ fill: p.heute ? "var(--brand)" : "var(--surface)", stroke: "var(--brand)" }} strokeWidth={1.5} />
            <text
              x={xm(p.date)}
              y={y(p.ctl) - 7}
              textAnchor={xm(p.date) > MW - 30 ? "end" : xm(p.date) < ML + 20 ? "start" : "middle"}
              fontSize="10"
              style={{ fill: "var(--brand)", fontWeight: 600 }}
            >
              {p.ctl.toFixed(1)}
            </text>
          </g>
        ))}

        {/* Der mit dem Finger gewaehlte Tag */}
        {marker && (
          <>
            <line x1={xm(marker.date)} x2={xm(marker.date)} y1={y(marker.ctl)} y2={MT + plotH} style={{ stroke: "var(--brand)" }} strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
            <circle cx={xm(marker.date)} cy={y(marker.ctl)} r={3.5} style={{ fill: "var(--surface)", stroke: "var(--brand)" }} strokeWidth={1.5} />
            <text
              x={xm(marker.date)}
              y={y(marker.ctl) - 7}
              textAnchor={xm(marker.date) > MW - 60 ? "end" : xm(marker.date) < ML + 60 ? "start" : "middle"}
              fontSize="10"
              style={{ fill: "var(--brand)", fontWeight: 600 }}
            >
              {wochentagKurz(marker.date)} {kurzDatum(marker.date)} · {marker.ctl.toFixed(1)}
            </text>
          </>
        )}

        {bogen.rennen && (
          <>
            <line x1={xm(bogen.rennen.date)} x2={xm(bogen.rennen.date)} y1={MT - 4} y2={MT + plotH} style={{ stroke: "var(--ink)" }} strokeWidth={1.1} strokeDasharray="3 3" />
            <text
              x={rennenNahAnHeute ? xm(bogen.rennen.date) + (xm(bogen.rennen.date) >= xm(bogen.heute) ? 4 : -4) : xm(bogen.rennen.date)}
              y={rennenNahAnHeute ? MT + 11 : MT - 8}
              textAnchor={rennenNahAnHeute ? (xm(bogen.rennen.date) >= xm(bogen.heute) ? "start" : "end") : xm(bogen.rennen.date) > MW - 60 ? "end" : "middle"}
              fontSize="9.5"
              style={{ fill: "var(--ink)", fontWeight: 600 }}
            >
              WETTKAMPF
            </text>
          </>
        )}

        {/* x-Achse */}
        <line x1={ML} x2={MW - MR} y1={MT + plotH} y2={MT + plotH} style={{ stroke: "var(--rule)" }} strokeWidth={1} />
        {wochen.map((w) => (
          <g key={`x${w.start}`}>
            <line x1={x(w.start)} x2={x(w.start)} y1={MT + plotH} y2={MT + plotH + 4} style={{ stroke: "var(--tick)" }} strokeWidth={1} />
            <text x={x(w.start) + (tagBreite * 7) / 2} y={MT + plotH + 16} textAnchor="middle" fontSize="9.5" style={{ fill: offen === w.start ? "var(--ink)" : "var(--faint)" }}>
              KW {w.kw}
            </text>
          </g>
        ))}

        {/* EINE Trefferflaeche ueber dem ganzen Bild: Tipp oder Ziehen mit
            dem Finger (oder der Maus) waehlt den Tag darunter — genau, weil
            aus der Position gerechnet, nicht aus getroffenen Kaestchen. */}
        <rect
          x={ML}
          y={MT - 12}
          width={plotW}
          height={plotH + 12 + MB}
          fill="transparent"
          style={{ cursor: "pointer" }}
          onPointerDown={(e) => {
            // Der Fang haelt den Finger auch ausserhalb der Flaeche; scheitert er
                // (fremde Zeiger-Id, alter Browser), waehlt der Tipp trotzdem.
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  /* ohne Fang */
                }
            mitFinger(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons === 0) return;
            mitFinger(e);
          }}
        />
      </svg>

      <Legende kompakt />

      {/* Die Wochen als Liste: die laufende ausgeklappt, jede andere ein Tipp. */}
      <ol className="mt-3 divide-y divide-hairline border-t border-hairline">
        {wochen.map((w) => {
          const istOffen = offen === w.start;
          const wirkung = w.ctlVon != null && w.ctlBis != null ? Math.round((w.ctlBis - w.ctlVon) * 10) / 10 : null;
          return (
            <li key={w.start}>
              <button
                type="button"
                onClick={() => setOffen((o) => (o === w.start ? null : w.start))}
                aria-expanded={istOffen}
                className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left active:opacity-70"
              >
                <span className="min-w-0 text-[12.5px]">
                  <span className="font-medium text-ink">KW {w.kw}</span>{" "}
                  <span className="text-muted">
                    {kurzDatum(w.start)}–{kurzDatum(w.tageDetail[6].date)}
                  </span>
                  <span className="block text-[11px] text-faint">
                    {w.art === "ist" ? "gemessen" : w.art === "laufend" ? "laufend" : "geplant"}
                    {w.offeneTage > 0 ? `, ${w.offeneTage} ${w.offeneTage === 1 ? "Tag" : "Tage"} offen` : ""}
                    {w.geschaetzt > 0 ? `, ${w.geschaetzt} geschätzt` : ""}
                  </span>
                </span>
                <span className="tnum shrink-0 text-right text-[12.5px] text-muted">
                  <span className="block">
                    Last <span className="text-ink">{w.last}</span>
                  </span>
                  {w.ctlBis != null && (
                    <span className="block text-[11px]">
                      Fitness <span className="text-ink">{w.ctlBis.toFixed(1)}</span>
                      {wirkung != null && <span className={wirkung > 0 ? " text-emerald-700 dark:text-emerald-400" : " text-faint"}> {vorzeichen(wirkung)}</span>}
                    </span>
                  )}
                </span>
              </button>
              {istOffen && (
                <ol className="space-y-1.5 pb-3">
                  {w.tageDetail.map((t) => (
                    <TagZeile key={t.date} tag={t} heute={bogen.heute} markiert={(gewaehlt ?? bogen.heute) === t.date} />
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function TagZeile({ tag, heute, markiert }: { tag: BogenTagDetail; heute: string; markiert: boolean }) {
  const istHeute = tag.date === heute;
  const einheiten = tag.einheiten.filter((e) => e.sessionTyp !== "ruhe");
  const ruhetag = tag.einheiten.some((e) => e.sessionTyp === "ruhe");
  return (
    <li className={["flex items-baseline gap-2 rounded-[10px] px-1.5 py-1 text-[12px] leading-snug transition-colors duration-150", markiert ? "bg-brand/8" : ""].join(" ")}>
      <span className={["tnum w-[4.6rem] shrink-0 text-[10px] uppercase tracking-[0.06em]", istHeute ? "text-ink" : "text-faint"].join(" ")}>
        {wochentagKurz(tag.date)} {kurzDatum(tag.date)}
      </span>
      <span className="min-w-0 flex-1">
        {tag.art === "offen" ? (
          <span className="text-faint">noch nicht geplant</span>
        ) : einheiten.length === 0 ? (
          <span className="text-faint">{ruhetag ? "Ruhetag" : tag.art === "gemessen" ? "keine Einheit" : "nichts geplant"}</span>
        ) : (
          einheiten.map((e, i) => (
            <span key={i} className="block">
              <span className="text-ink">{e.titel}</span>
              <span className="tnum text-muted">
                {" "}
                · {e.dauerMin != null ? `${Math.round(e.dauerMin)} Min` : "Dauer offen"}
                {e.last > 0 ? ` · ${e.last}${e.art === "geschaetzt" ? " gesch." : ""}` : ""}
              </span>
            </span>
          ))
        )}
      </span>
      {tag.ctl != null && (
        <span className="tnum shrink-0 text-right text-muted">
          <span className="text-ink">{tag.ctl.toFixed(1)}</span>
          {tag.deltaCtl != null && <span className={tag.deltaCtl > 0 ? " text-emerald-700 dark:text-emerald-400" : " text-faint"}> {vorzeichen(tag.deltaCtl)}</span>}
        </span>
      )}
    </li>
  );
}
