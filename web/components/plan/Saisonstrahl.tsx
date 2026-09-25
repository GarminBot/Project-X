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

  // Sichtbar bleibt der naechste Termin, der noch kommt — danach ist gefragt,
  // wer diesen Abschnitt aufschlaegt. Gibt es nur vergangene, bleibt der
  // letzte davon stehen, damit die Liste nie leer aussieht.
  const naechsterIndex = (() => {
    const i = strahl.marker.findIndex((m) => m.tage >= 0);
    return i >= 0 ? i : Math.max(0, strahl.marker.length - 1);
  })();
  const sichtbareMarker = strahl.marker.slice(naechsterIndex, naechsterIndex + 1);
  const weitereMarker = strahl.marker.filter((_, i) => i !== naechsterIndex);
  const gewaehlt = strahl.marker.find((m) => m.id === offen) ?? null;

  const W = 1000;
  const H = 128;
  const L = 14;
  const R = 14;
  const y = 62;
  const x = (anteil: number) => L + anteil * (W - L - R);

  return (
    <div>
      {/* Auf dem Handy KEIN geschrumpfter Strahl: bei 390 px waere die Schrift
          unter 6 px, und ein Rollrahmen hiesse dreimal die Bildschirmbreite
          wischen. Dieselben Termine stehen darunter als Liste — lesbar, mit
          Abstand und Taper-Zeile, ohne Wischen. */}
      <div className="hidden sm:block">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="group" aria-label="Saison als Zeitstrahl">
        {/* Taper-Fenster und Lager-Zeitraeume zuerst, damit die Marken darueber
            liegen — und selbst anklickbar: das Band IST die Taper-Phase, ein
            Klick darauf soll dieselbe Karte oeffnen wie der Wettkampf. */}
        {strahl.marker.map((m) => {
          if (m.taperVon == null) return null;
          const von = x(m.taperVon);
          const breite = Math.max(2, x(m.x) - von);
          const aktiv = m.id === offen;
          // Zwei A-Wettkaempfe eine Woche auseinander: das Band des zweiten
          // reicht ueber den ersten hinweg, und "TAPER" laege mitten auf
          // dessen Marke. Dann lieber gar keine Beschriftung — das Band ist
          // auch ohne sie erkennbar, ein Wort auf einem Punkt nicht.
          const mitte = von + breite / 2;
          const belegt = strahl.marker.some((o) => o.id !== m.id && Math.abs(x(o.x) - mitte) < 28);
          return (
            <g
              key={`t-${m.id}`}
              role="button"
              tabIndex={0}
              aria-label={`Taper vor ${m.name}`}
              onClick={() => setOffen(aktiv ? null : m.id)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  setOffen(aktiv ? null : m.id);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <rect x={von} y={y - 8} width={breite} height={16} rx={3} className="fill-brand" opacity={aktiv ? 0.32 : 0.16} />
              {breite > 46 && !belegt ? (
                <text x={von + breite / 2} y={y + 3.5} fontSize={9} textAnchor="middle" className="fill-ink" opacity={0.62} fontWeight={500} letterSpacing="0.08em">
                  TAPER
                </text>
              ) : null}
            </g>
          );
        })}
        {strahl.marker.map((m) => {
          if (m.bisX == null) return null;
          const breite = Math.max(4, x(m.bisX) - x(m.x));
          const aktiv = m.id === offen;
          return (
            <g
              key={`l-${m.id}`}
              role="button"
              tabIndex={0}
              aria-label={`Zeitraum ${m.name}`}
              onClick={() => setOffen(aktiv ? null : m.id)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  setOffen(aktiv ? null : m.id);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <rect x={x(m.x)} y={y - 8} width={breite} height={16} rx={3} className="fill-sky-500" opacity={aktiv ? 0.34 : 0.2} />
            </g>
          );
        })}

        {/* Achse mit Monatsgrenzen */}
        <line x1={L} x2={W - R} y1={y} y2={y} className="stroke-rule" strokeWidth={1.2} />
        {strahl.monate.map((mo) => {
          // Die Monatsschrift beginnt rechts vom Strich, "heute" steht mittig
          // ueber seiner Linie — ohne Abstandsregel lagen beide uebereinander.
          const px = x(mo.x);
          const kollidiert = Math.abs(px + 4 - x(strahl.heuteX)) < 44;
          return (
            <g key={mo.label + mo.x}>
              <line x1={px} x2={px} y1={y - 5} y2={y + 5} className="stroke-tick" strokeWidth={1} />
              {kollidiert ? null : (
                <text x={px + 4} y={H - 3} fontSize={10.5} className="fill-faint">
                  {mo.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Heute */}
        <line x1={x(strahl.heuteX)} x2={x(strahl.heuteX)} y1={y - 14} y2={y + 14} className="stroke-ink" strokeWidth={1.5} />
        <text
          x={Math.min(W - R - 16, Math.max(L + 16, x(strahl.heuteX)))}
          y={H - 3}
          fontSize={10.5}
          textAnchor="middle"
          className="fill-ink"
          fontWeight={500}
        >
          heute
        </text>

        {/* Termine */}
        {strahl.marker.map((m) => {
          const px = x(m.x);
          const vorbei = m.tage < 0;
          const lager = m.kind === "trainingslager";
          // Abgesagt: gedaempft und mit Kreuz statt gefuellter Marke — er
          // steht weiterhin auf der Achse, aber er zaehlt nicht mehr.
          const ab = m.abgesagt === true;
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
              opacity={ab && !aktiv ? 0.4 : vorbei && !aktiv ? 0.45 : 1}
            >
              {/* Grosszuegige, unsichtbare Klickflaeche — ein 4-Punkt-Kreis ist kein Ziel. */}
              <rect className="ziel fill-transparent stroke-transparent" x={px - 13} y={y - 26} width={26} height={52} rx={4} strokeWidth={1.5} />
              {aktiv ? <line x1={px} x2={px} y1={y - 20} y2={y + 20} className="stroke-ink" strokeWidth={1} strokeDasharray="2 2" /> : null}
              {ab ? (
                <g className="stroke-muted" strokeWidth={1.6} strokeLinecap="round">
                  <circle cx={px} cy={y} r={5.5} fill="var(--background)" />
                  <line x1={px - 3} x2={px + 3} y1={y - 3} y2={y + 3} />
                  <line x1={px - 3} x2={px + 3} y1={y + 3} y2={y - 3} />
                </g>
              ) : lager ? (
                <rect x={px - 5} y={y - 5} width={10} height={10} rx={2} className="fill-sky-500" />
              ) : m.priority === "A" ? (
                <circle cx={px} cy={y} r={8} className="fill-brand-fill" />
              ) : m.priority === "B" ? (
                <circle cx={px} cy={y} r={6.5} fill="var(--background)" strokeWidth={2.2} className="stroke-brand" />
              ) : (
                <circle cx={px} cy={y} r={4} className={aktiv ? "fill-ink" : "fill-tick"} />
              )}
              {m.priority === "A" && !lager && !ab ? (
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
                    className={ab ? "fill-muted line-through" : m.priority === "A" || lager ? "fill-ink" : "fill-muted"}
                    textDecoration={ab ? "line-through" : undefined}
                  >
                    {m.kurz}
                  </text>
                  {/* 14 statt 11: bei 11 lagen Name und Datum drei Pixel ineinander,
                      sichtbar sobald zwei Termine untereinander stehen. */}
                  <text x={px} y={ty + (m.oben ? -14 : 14)} fontSize={9.5} textAnchor="middle" className="tnum fill-faint">
                    {kurzDatum(m.date)}
                    {m.bisX != null && m.endDate ? `–${kurzDatum(m.endDate)}` : ""}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}
        </svg>
      </div>

      {/* ── DIE HANDY-ANSICHT: DER NAECHSTE TERMIN, DER REST KLAPPT AUF ────
          Dieselben Termine als Liste, chronologisch — aber nicht alle auf
          einmal. Sieben Termine sind hier vierzehn Zeilen und gut 400 px,
          und wer den Abschnitt aufschlaegt, will zuerst wissen, was als
          NAECHSTES kommt. Der Rest ist Nachschlagen.

          Nur hier: der Zeitstrahl ab sm zeigt weiterhin alle auf einen
          Blick — dort kosten sie keine Hoehe, sondern Breite, die da ist. */}
      <div className="sm:hidden">
        <ol className="divide-y divide-hairline border-t border-hairline">
          {sichtbareMarker.map((m) => (
            <TerminZeile key={m.id} m={m} offen={offen} setOffen={setOffen} />
          ))}
        </ol>
        {weitereMarker.length > 0 ? (
          <details className="group">
            <summary className="cursor-pointer list-none border-b border-hairline py-2.5 text-[12.5px] text-muted [&::-webkit-details-marker]:hidden hover:text-ink">
              <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
              {weitereMarker.length === 1 ? "Ein weiterer Termin" : `${weitereMarker.length} weitere Termine`}
            </summary>
            <ol className="divide-y divide-hairline">
              {weitereMarker.map((m) => (
                <TerminZeile key={m.id} m={m} offen={offen} setOffen={setOffen} />
              ))}
            </ol>
          </details>
        ) : null}
      </div>

      <div aria-live="polite" className="hidden sm:block">
        {gewaehlt ? <Karte m={gewaehlt} schliessen={() => setOffen(null)} /> : null}
      </div>

      {!gewaehlt ? (
        <p className="mt-1 hidden text-[12px] text-faint sm:block">Antippen zeigt, was ein Termin für dein Training bedeutet — auch das Taper-Band davor.</p>
      ) : null}
    </div>
  );
}

/**
 * Ein Termin als Zeile — nur fuer die Handy-Ansicht. Als eigene Komponente,
 * weil sie an zwei Stellen steht: der naechste Termin sichtbar, die uebrigen
 * im Aufklapper. Zweimal derselbe Block waere zweimal derselbe Code, der beim
 * naechsten Mal nur an einer Stelle nachgezogen wird.
 */
function TerminZeile({
  m,
  offen,
  setOffen,
}: {
  m: StrahlMarker;
  offen: string | null;
  setOffen: (s: string | null) => void;
}) {
  const lager = m.kind === "trainingslager";
  const aktiv = m.id === offen;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOffen(aktiv ? null : m.id)}
        aria-expanded={aktiv}
        className="-mx-2 flex w-full items-start gap-3 rounded-[5px] px-2 py-2.5 text-left transition-colors hover:bg-surface-2"
      >
        <span
          aria-hidden="true"
          className={[
            "mt-[5px] inline-block shrink-0",
            m.abgesagt
              ? "h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-muted"
              : lager
                ? "h-2.5 w-2.5 rounded-[2px] bg-sky-500"
                : m.priority === "A"
                  ? "h-3 w-3 rounded-full bg-brand"
                  : m.priority === "B"
                    ? "h-2.5 w-2.5 rounded-full ring-2 ring-inset ring-brand"
                    : "h-1.5 w-1.5 rounded-full bg-tick",
          ].join(" ")}
        />
        <span className="min-w-0 flex-1">
          <span
            className={[
              "block text-[13.5px] leading-5",
              m.abgesagt ? "text-muted line-through decoration-hairline" : m.tage < 0 ? "text-muted" : "text-ink",
            ].join(" ")}
          >
            {m.name}
          </span>
          <span className="tnum block text-[12px] text-faint">
            {kurzDatum(m.date)}
            {lager && m.endDate ? ` bis ${kurzDatum(m.endDate)}` : ""} · {tageText(m.tage)}
            {lager ? " · Trainingslager" : ` · Prio ${m.priority}`}
            {m.abgesagt ? <span className="text-rose-600 dark:text-rose-400"> · abgesagt</span> : null}
          </span>
        </span>
      </button>
      {aktiv ? <div className="mb-3">{<Karte m={m} schliessen={() => setOffen(null)} />}</div> : null}
    </li>
  );
}

function Karte({ m, schliessen }: { m: StrahlMarker; schliessen: () => void }) {
  const lager = m.kind === "trainingslager";
  return (
    <div className="mt-2 rounded-[10px] border border-hairline bg-surface px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h4
            className={[
              "font-[family-name:var(--font-display)] text-[18px] font-semibold leading-tight",
              m.abgesagt ? "text-muted line-through decoration-1" : "text-ink",
            ].join(" ")}
          >
            {m.name}
          </h4>
          <p className="tnum mt-0.5 text-[12.5px] text-muted">
            {WOCHENTAG_LANG[wochentagIndex(m.date)]}, {kurzDatum(m.date)}
            {lager && m.endDate ? ` bis ${kurzDatum(m.endDate)}` : ""} · {tageText(m.tage)} ·{" "}
            {lager ? "Trainingslager" : (PRIO_TEXT[m.priority] ?? m.priority)}
            {m.sport ? ` · ${m.sport}` : ""}
          </p>
          {m.abgesagt ? (
            <p className="mt-1 text-[13px] font-medium text-rose-600 dark:text-rose-400">
              Abgesagt{m.absageGrund ? ` — \u201E${m.absageGrund}\u201C` : ""}
              <span className="mt-0.5 block text-[12.5px] font-normal text-faint">
                Zählt nicht mehr für Tapering und Planung. Sag dem Coach Bescheid, wenn er doch stattfindet.
              </span>
            </p>
          ) : null}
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
