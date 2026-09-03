/**
 * "Heute" auf der Analyse-Seite: drei Urteile nebeneinander, jedes an einer
 * Skala gemessen — Abweichung von der eigenen Norm, Verletzungsrisiko,
 * Belastungs-Balance. Dieselben Bauteile wie auf dem Dashboard (Skala,
 * Kennzahlen), damit eine Messung ueberall gleich aussieht.
 */

import { Skala } from "@/components/dashboard/Bausteine";
import type { InjuryRisk } from "@/lib/trainingLoad";
import type { TrainingReadiness } from "@/lib/analyticsReadiness";
import { Kennzahlen, tonKlasse, type Ton } from "./Rahmen";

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

export default function Heute({
  readiness,
  garminReadiness,
  acwr,
  injuryRisk,
  rampRate,
  monotony,
  strain,
  sportSplit,
}: {
  readiness: TrainingReadiness;
  /** Garmins eigener Wert von heute, falls die Uhr einen liefert. */
  garminReadiness: { score: number; level: string | null; recoveryTimeHours: number | null } | null;
  acwr: number;
  injuryRisk: InjuryRisk;
  rampRate: number;
  monotony: number | null;
  strain: number | null;
  sportSplit: { ridePct: number; runPct: number } | null;
}) {
  const lastLage: Ton | null = acwr > 1.3 ? "schlecht" : acwr < 0.8 ? "warn" : "gut";
  const lastWort = acwr > 1.3 ? "zu viel auf einmal" : acwr < 0.8 ? "unter der Norm" : "im sicheren Bereich";
  const risikoTon: Ton = injuryRisk.score >= 60 ? "schlecht" : injuryRisk.score >= 30 ? "warn" : "gut";

  return (
    <div className="grid gap-8 md:grid-cols-3 md:gap-6">
      {/* ── Abweichung von der Norm ────────────────────────────────────── */}
      <div>
        <Skala
          titel="Abweichung von deiner Norm"
          wert={readiness.asOfDate ? readiness.score : null}
          min={0}
          max={100}
          linksLabel="0"
          rechtsLabel="100"
          hinweis={readiness.asOfDate ? `${STATUS_WORT[readiness.status]} · gerechnet aus deinen letzten 60 Tagen` : "noch keine Vergleichstage"}
        />
        {readiness.asOfDate ? (
          <div className="mt-3">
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
                  wert: `${readiness.sleepBalancePerDayHours > 0 ? "+" : ""}${readiness.sleepBalancePerDayHours.toFixed(1)}`,
                  einheit: "h/Tag",
                  notiz:
                    readiness.sleepDebtMinutes > 0
                      ? `${minutenText(readiness.sleepDebtMinutes)} Rückstand in ${readiness.sleepDebtDays} Tagen`
                      : `${readiness.sleepDebtDays} Tage ohne Rückstand`,
                },
              ]}
            />
            {readiness.hinweis ? <p className="mt-2 text-[12px] text-faint">{readiness.hinweis}</p> : null}
            {readiness.eingeschraenkt ? (
              <p className="mt-1 text-[12px] text-amber-600 dark:text-amber-400">Ohne Vergleich zu deiner Norm beruht der Wert fast nur auf dem Schlaf.</p>
            ) : null}
          </div>
        ) : null}
        {garminReadiness ? (
          <p className="mt-3 text-[12.5px] text-muted">
            <span className="text-ink">Deine Uhr sagt {garminReadiness.score} von 100</span>
            {garminReadiness.level ? ` (${garminReadiness.level})` : ""}
            {garminReadiness.recoveryTimeHours != null ? ` · noch ${Math.round(garminReadiness.recoveryTimeHours)} h Erholung empfohlen` : ""}
            {" — andere Skala, deshalb getrennt."}
          </p>
        ) : null}
      </div>

      {/* ── Verletzungsrisiko ──────────────────────────────────────────── */}
      <div>
        <Skala
          titel="Verletzungsrisiko"
          wert={injuryRisk.score}
          min={0}
          max={100}
          linksLabel="0"
          rechtsLabel="100"
          hinweis={<span className={tonKlasse(risikoTon)}>{injuryRisk.label}</span>}
        />
        <p className="mt-2 text-[12px] text-faint">Aus Load Ratio und Rampe — eine transparente Heuristik, keine klinische Formel.</p>
        {injuryRisk.drivers.length > 0 ? (
          <ul className="mt-3 space-y-1.5">
            {injuryRisk.drivers.map((d) => (
              <li key={d.name} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-32 shrink-0 truncate text-muted">{d.name}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-rose-500/80" style={{ width: `${Math.max(2, Math.min(100, d.severity))}%` }} />
                </span>
                <span className="tnum w-8 text-right font-mono text-[11px] text-faint">{Math.round(d.severity)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted">Kein Treiber auffällig.</p>
        )}
      </div>

      {/* ── Belastungs-Balance ─────────────────────────────────────────── */}
      <div>
        <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-[13px] font-medium text-ink">Belastungs-Balance</span>
          <span className="text-[13px] text-muted">letzte 7 Tage gegen die letzten 28</span>
        </div>
        <Kennzahlen
          klein
          zellen={[
            { label: "Load Ratio", wert: acwr.toFixed(2), ton: lastLage, notiz: `${lastWort} · 0.8–1.3 gilt als sicher` },
            { label: "Rampe", wert: `${rampRate > 0 ? "+" : ""}${rampRate}`, einheit: "CTL/Wo", ton: rampRate > 6 ? "warn" : null, notiz: rampRate > 6 ? "über dem empfohlenen Maximum von 5–7" : "Fitness-Zuwachs je Woche" },
            {
              label: "Monotonie",
              wert: monotony != null ? monotony.toFixed(2) : null,
              leerGrund: "keine Streuung",
              ton: monotony != null && monotony > 2 ? "warn" : null,
              notiz: monotony != null ? (monotony > 2 ? "jeden Tag ähnlich viel — echte Ruhetage fehlen" : "Wechsel von Last und Ruhe (Foster)") : "braucht Tage mit und ohne Last",
            },
            { label: "Strain", wert: strain != null ? strain.toLocaleString("de-CH") : null, leerGrund: "kein Wert", notiz: "Wochenlast × Monotonie" },
          ]}
        />
        {sportSplit ? (
          <div className="mt-4">
            <p className="mb-1 text-[12.5px] text-muted">Sport-Anteil, letzte 7 Tage</p>
            <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true">
              <span style={{ width: `${sportSplit.ridePct}%` }} className="bg-brand" />
              <span style={{ width: `${sportSplit.runPct}%` }} className="bg-brand opacity-45" />
            </div>
            <p className="tnum mt-1 flex justify-between font-mono text-[10.5px] text-faint">
              <span>Rad {sportSplit.ridePct} %</span>
              <span>Laufen {sportSplit.runPct} %</span>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
