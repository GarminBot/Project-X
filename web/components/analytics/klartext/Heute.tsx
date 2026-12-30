/**
 * "Heute" auf der Analyse-Seite: drei Urteile nebeneinander, jedes an einer
 * Skala gemessen — Abweichung von der eigenen Norm, Verletzungsrisiko,
 * Belastungs-Balance. Dieselben Bauteile wie auf dem Dashboard (Skala,
 * Kennzahlen), damit eine Messung ueberall gleich aussieht.
 *
 * DIE DREI SPALTEN TEILEN SICH IHRE ZEILEN. Ab md ist der Block EIN Raster
 * mit vier Zeilen (Titel, Balken, Zahlen, Fussnote), und jede Spalte legt
 * ihre Teile in dieselben Zeilen — so stehen die drei Balken auf einer Hoehe
 * und die drei Zahlenreihen ebenso. Vorher war jede Spalte ein eigener
 * Stapel, und die Balken lagen je nach Textlaenge darueber auf drei
 * verschiedenen Hoehen. Unter md faellt das Raster auf `display: contents`
 * zurueck: jede Spalte ist dann wieder ein Block, in Leserichtung.
 */

import { SkalaBalken } from "@/components/dashboard/Bausteine";
import { treiberText, type InjuryRisk } from "@/lib/trainingLoad";
import type { TrainingReadiness } from "@/lib/analyticsReadiness";
import { Kennzahlen, tonKlasse, type Ton } from "./Rahmen";
import Erklaerung, { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import type { OhneUmfang } from "@/lib/pistentag";
import type { PerformanceSettings } from "@/db/schema";

const STATUS_WORT: Record<TrainingReadiness["status"], string> = {
  REST: "Ruhe",
  LOW: "niedrig",
  MODERATE: "mittel",
  READY: "bereit",
};

function minutenText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} Std ${m} Min` : `${m} Min`;
}

function Titel({ titel, hinweis, info }: { titel: string; hinweis?: React.ReactNode; info?: ErklaerungText }) {
  return (
    <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <span className="text-[13px] font-medium text-ink">
        <MitErklaerung info={info} zu={titel}>
          {titel}
        </MitErklaerung>
      </span>
      {hinweis ? <span className="text-[13px] text-muted">{hinweis}</span> : null}
    </div>
  );
}

const SPALTE = ["md:col-start-1", "md:col-start-2", "md:col-start-3"];
const ZEILE = ["md:row-start-1", "md:row-start-2", "md:row-start-3", "md:row-start-4"];

/** Ein Teil einer Spalte in einer bestimmten Zeile des geteilten Rasters. */
function Zelle({ s, z, children, className = "" }: { s: 0 | 1 | 2; z: 0 | 1 | 2 | 3; children: React.ReactNode; className?: string }) {
  return <div className={`${SPALTE[s]} ${ZEILE[z]} ${className}`}>{children}</div>;
}

// Die Farbe nach dem Platz in der Folge des Athleten (rang): die eigene Sportart
// voll, "Anderes" (rang -1) grau wie im Wochenbalken. Tailwind kennt nur
// woertlich stehende Klassen — deshalb eine feste Liste.
const ANTEIL_DECKKRAFT = ["bg-brand opacity-100", "bg-brand opacity-55", "bg-brand opacity-35", "bg-brand opacity-20"];

export default function Heute({
  readiness,
  garminReadiness,
  acwr,
  acwrTragfaehig = true,
  injuryRisk,
  rampRate,
  rampTraegt = true,
  monotony,
  strain,
  sportSplit,
  ohne = [],
  schwellen,
  radZuerst = false,
}: {
  readiness: TrainingReadiness;
  /** Garmins eigener Wert von heute, falls die Uhr einen liefert. */
  garminReadiness: { score: number; level: string | null; recoveryTimeHours: number | null } | null;
  acwr: number;
  /** Traegt die Load Ratio (lib/injuryKriterien.ts)? Bei tiefer Grundlast sagt sie nichts. */
  acwrTragfaehig?: boolean;
  injuryRisk: InjuryRisk;
  rampRate: number;
  /** Traegt die Rampe (lib/injuryKriterien.ts)? In den ersten sechs Wochen Daten steigt sie immer steil. */
  rampTraegt?: boolean;
  monotony: number | null;
  strain: number | null;
  /** Anteile je Sportart der letzten 7 Tage, in der Folge des Profils (lib/sportreihe.ts). */
  sportSplit: { name: string; pct: number; rang: number }[] | null;
  /** Was von diesen 7 Tagen im Anteil fehlt (Piste, Golf, lib/pistentag.ts): das «i» sagt es. */
  ohne?: readonly OhneUmfang[];
  /** Fuer die Erklaerung der Tageslast (welcher Schwellenpuls). */
  schwellen?: PerformanceSettings | null;
  /** Rad-Schwellenpuls zuerst nennen (lib/sportreihe.ts). */
  radZuerst?: boolean;
}) {
  const lastLage: Ton | null = !acwrTragfaehig ? null : acwr > 1.3 ? "schlecht" : acwr < 0.8 ? "warn" : "gut";
  const lastWort = !acwrTragfaehig
    ? "noch nicht aussagekräftig"
    : acwr > 1.3
      ? "zu viel auf einmal"
      : acwr < 0.8
        ? "unter der Norm"
        : "im sicheren Bereich";
  const risikoTon: Ton = injuryRisk.score >= 60 ? "schlecht" : injuryRisk.score >= 30 ? "warn" : "gut";
  const hatNorm = Boolean(readiness.asOfDate);

  return (
    <div className="grid gap-y-8 md:grid-cols-3 md:grid-rows-[auto_auto_auto_auto] md:gap-x-6 md:gap-y-0">
      {/* ── Spalte 1: Abweichung von der Norm ─────────────────────────── */}
      <div className="md:contents">
        <Zelle s={0} z={0}>
          <Titel titel="Abweichung von deiner Norm" info={ERKLAERUNG.normAbweichung({ ohneHrv: readiness.ohneHrv })} hinweis={hatNorm ? STATUS_WORT[readiness.status] : "noch keine Vergleichstage"} />
        </Zelle>
        <Zelle s={0} z={1}>
          <SkalaBalken titel="Abweichung von deiner Norm" wert={hatNorm ? readiness.score : null} min={0} max={100} linksLabel="0" rechtsLabel="100" />
        </Zelle>
        <Zelle s={0} z={2} className="md:pt-3">
          {hatNorm ? (
            <Kennzahlen
              klein
              zellen={[
                {
                  label: "HRV",
                  wert: readiness.hrv != null ? String(readiness.hrv) : null,
                  einheit: readiness.hrv != null ? "ms" : undefined,
                  leerGrund: readiness.ohneHrv ? "nicht gemessen" : "kein Wert",
                  notiz: readiness.hrvZScore != null ? `${readiness.hrvZScore > 0 ? "+" : ""}${readiness.hrvZScore} σ zur Norm` : null,
                },
                {
                  label: "Ruhepuls",
                  wert: readiness.restingHr != null ? String(readiness.restingHr) : null,
                  einheit: "bpm",
                  notiz: readiness.rhrZScore != null ? `${readiness.rhrZScore > 0 ? "+" : ""}${readiness.rhrZScore} σ zur Norm` : null,
                },
                {
                  label: "Schlafbilanz",
                  info: { titel: "Schlafbilanz", text: "Schlaf gegen 8 Stunden über die letzten 14 Nächte, neuere Nächte zählen mehr (Halbwertszeit 4 Tage), als Stunden je Tag. Die Notiz darunter ist die einfache Summe der Stunden unter 8 — sie geht NICHT in den Wert ein.", quelle: "lib/analyticsReadiness.ts · schlafBilanz" },
                  wert: `${readiness.sleepBalancePerDayHours > 0 ? "+" : ""}${readiness.sleepBalancePerDayHours.toFixed(1)}`,
                  einheit: "h/Tag",
                  notiz:
                    readiness.sleepDebtMinutes > 0
                      ? `${minutenText(readiness.sleepDebtMinutes)} Rückstand in ${readiness.sleepDebtDays} Tagen`
                      : `${readiness.sleepDebtDays} Tage ohne Rückstand`,
                },
              ]}
            />
          ) : (
            <p className="text-[12.5px] text-muted">Sobald einige Nächte mit Ruhepuls oder HRV vorliegen, steht hier der Vergleich zu deiner Norm.</p>
          )}
        </Zelle>
        <Zelle s={0} z={3} className="md:pt-3">
          {readiness.hinweis ? <p className="text-[12px] text-faint">{readiness.hinweis}</p> : null}
          {readiness.eingeschraenkt ? <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-400">Ohne Vergleich zu deiner Norm beruht der Wert fast nur auf dem Schlaf.</p> : null}
          {garminReadiness ? (
            <p className="mt-1 text-[12.5px] text-muted">
              {/* Warum getrennt (andere Skala, last-getrieben), steht seit dem
                  06.11.2026 im "i" des Abschnitts (ERKLAERUNG.analyseHeute). */}
              <span className="text-ink">Garmin: {garminReadiness.score} von 100</span>
              {garminReadiness.level ? ` (${garminReadiness.level})` : ""}
              {garminReadiness.recoveryTimeHours != null ? ` · noch ${Math.round(garminReadiness.recoveryTimeHours)} h Erholung empfohlen` : ""}
            </p>
          ) : null}
        </Zelle>
      </div>

      {/* ── Spalte 2: Verletzungsrisiko ────────────────────────────────── */}
      <div className="md:contents">
        <Zelle s={1} z={0}>
          <Titel titel="Verletzungsrisiko" info={ERKLAERUNG.verletzungsrisiko()} hinweis={<span className={tonKlasse(risikoTon)}>{injuryRisk.label}</span>} />
        </Zelle>
        <Zelle s={1} z={1}>
          <SkalaBalken titel="Verletzungsrisiko" wert={injuryRisk.score} min={0} max={100} linksLabel="0" rechtsLabel="100" />
        </Zelle>
        <Zelle s={1} z={2} className="md:pt-3">
          {injuryRisk.drivers.length > 0 ? (
            <ul className="space-y-2">
              {injuryRisk.drivers.map((d) => (
                <li key={d.name} className="text-[12.5px]">
                  <span className="mb-1 flex items-baseline justify-between gap-3">
                    <span className="text-muted">{treiberText(d.name)}</span>
                    <span className="tnum text-[11px] text-faint">{Math.round(d.severity)} von 100</span>
                  </span>
                  <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <span className={`block h-full rounded-full ${d.severity >= 50 ? "bg-rose-500/80" : d.severity >= 25 ? "bg-amber-500/80" : "bg-emerald-500/80"}`} style={{ width: `${Math.max(2, Math.min(100, d.severity))}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-muted">Kein Treiber auffällig.</p>
          )}
        </Zelle>
      </div>

      {/* ── Spalte 3: Belastungs-Balance ───────────────────────────────── */}
      <div className="md:contents">
        <Zelle s={2} z={0}>
          <Titel titel="Belastungs-Balance" info={ERKLAERUNG.loadRatio({ schwellen, radZuerst })} hinweis={<span className={tonKlasse(lastLage)}>{lastWort}</span>} />
        </Zelle>
        <Zelle s={2} z={1}>
          {/* Die Load Ratio auf derselben Skala wie die zwei Balken daneben:
              0.5 bis 2.0, der sichere Bereich 0.8–1.3 steht als Hinweis. */}
          {/* Ohne tragfaehige Grundlast (lib/injuryKriterien.ts) keine Zahl und kein
              Balken: bei einem Konto mit einer Einheit stand sonst «4.00» mit vollem
              Balken neben «noch nicht aussagekräftig». */}
          <SkalaBalken
            titel="Load Ratio"
            wert={acwrTragfaehig ? acwr : null}
            min={0.5}
            max={2}
            anzeige={acwr.toFixed(2)}
            linksLabel="0.5"
            rechtsLabel="2.0"
            leerText="—"
          />
        </Zelle>
        <Zelle s={2} z={2} className="md:pt-3">
          <Kennzahlen
            klein
            zellen={[
              { label: "Rampe", info: ERKLAERUNG.rampe(), wert: `${rampRate > 0 ? "+" : ""}${rampRate}`, einheit: "CTL/Wo", ton: rampTraegt && rampRate > 6 ? "warn" : null, notiz: !rampTraegt ? "noch nicht aussagekräftig" : rampRate > 6 ? "über dem Maximum von 5–7" : "Fitness-Zuwachs je Woche" },
              {
                label: "Monotonie",
                info: ERKLAERUNG.monotonie(),
                wert: monotony != null ? monotony.toFixed(2) : null,
                leerGrund: "keine Streuung",
                ton: monotony != null && monotony > 2 ? "warn" : null,
                notiz: monotony != null ? (monotony > 2 ? "jeden Tag ähnlich viel — Ruhetage fehlen" : "Wechsel von Last und Ruhe") : "braucht Tage mit und ohne Last",
              },
              { label: "Strain", info: ERKLAERUNG.monotonie(), wert: strain != null ? strain.toLocaleString("de-CH") : null, leerGrund: "kein Wert", notiz: "Wochenlast × Monotonie" },
            ]}
          />
        </Zelle>
        <Zelle s={2} z={3} className="md:pt-3">
          {/* Was die Load Ratio vergleicht und wo „sicher" liegt, steht im "i"
              der Belastungs-Balance (ERKLAERUNG.loadRatio). */}
          {sportSplit ? (
            <div>
              <p className="mb-1 text-[12px] text-muted">
                Sport-Anteil, letzte 7 Tage
                <Erklaerung zu="Sport-Anteil" {...ERKLAERUNG.sportAnteil({ ohne })} />
              </p>
              {/* Die eigene Sportart voll, jede weitere heller — vorher fest
                  Rad voll und Laufen blass, auch fuer Laeufer. */}
              <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true">
                {sportSplit.map((t) => (
                  <span key={t.name} style={{ width: `${t.pct}%` }} className={t.rang < 0 ? "bg-tick" : ANTEIL_DECKKRAFT[Math.min(t.rang, ANTEIL_DECKKRAFT.length - 1)]} />
                ))}
              </div>
              <p className="tnum mt-1 flex flex-wrap justify-between gap-x-3 text-[10.5px] text-faint">
                {sportSplit.map((t) => (
                  <span key={t.name}>
                    {t.name} {t.pct} %
                  </span>
                ))}
              </p>
            </div>
          ) : null}
        </Zelle>
      </div>
    </div>
  );
}
