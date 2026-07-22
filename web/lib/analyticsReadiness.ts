// Statistischere Readiness-Variante speziell für /analytics (Z-Werte
// gegenüber einer rollierenden Baseline, kumulierter Schlafschuld) — bewusst
// getrennt von der einfachen computeReadiness() in lib/readiness.ts, die
// weiterhin das Dashboard (/) für den schnellen Tagesüberblick bedient.
// Ebenfalls eine selbst gewählte, transparent dokumentierte Heuristik, kein
// klinisches Modell (wie computeReadiness).

export type ReadinessDay = { date: string; hrv: number | null; restingHr: number | null; sleepHours: number | null };

export type TrainingReadiness = {
  score: number;
  status: "REST" | "LOW" | "MODERATE" | "READY";
  hrv: number | null;
  hrvZScore: number | null;
  restingHr: number | null;
  rhrZScore: number | null;
  sleepDebtMinutes: number;
  sleepDebtDays: number;
  asOfDate: string | null;
};

const BASELINE_WINDOW_DAYS = 60;
const SLEEP_DEBT_WINDOW_DAYS = 14;
const SLEEP_TARGET_HOURS = 8;

function meanAndStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

// days: neuester Tag zuerst.
export function computeTrainingReadiness(days: ReadinessDay[]): TrainingReadiness {
  const EMPTY: TrainingReadiness = {
    score: 0,
    status: "REST",
    hrv: null,
    hrvZScore: null,
    restingHr: null,
    rhrZScore: null,
    sleepDebtMinutes: 0,
    sleepDebtDays: 0,
    asOfDate: null,
  };
  if (days.length === 0) return EMPTY;

  const today = days[0];
  const baseline = days.slice(1, BASELINE_WINDOW_DAYS + 1);

  const hrvBaseline = meanAndStd(baseline.map((d) => d.hrv).filter((v): v is number => v != null));
  const rhrBaseline = meanAndStd(baseline.map((d) => d.restingHr).filter((v): v is number => v != null));

  const hrvZ = today.hrv != null && hrvBaseline.std > 0 ? (today.hrv - hrvBaseline.mean) / hrvBaseline.std : null;
  const rhrZ = today.restingHr != null && rhrBaseline.std > 0 ? (today.restingHr - rhrBaseline.mean) / rhrBaseline.std : null;

  const sleepWindow = days.slice(0, SLEEP_DEBT_WINDOW_DAYS).filter((d) => d.sleepHours != null);
  const sleepDebtHours = sleepWindow.reduce((s, d) => s + Math.max(0, SLEEP_TARGET_HOURS - (d.sleepHours ?? 0)), 0);

  if (hrvZ == null && rhrZ == null && sleepWindow.length === 0) return EMPTY;

  const score = Math.round(
    clamp(
      50 + (hrvZ ?? 0) * 20 - Math.max(0, rhrZ ?? 0) * 15 - (sleepDebtHours / SLEEP_DEBT_WINDOW_DAYS) * 12,
      0,
      100,
    ),
  );
  const status: TrainingReadiness["status"] = score < 20 ? "REST" : score < 45 ? "LOW" : score < 70 ? "MODERATE" : "READY";

  return {
    score,
    status,
    hrv: today.hrv,
    hrvZScore: hrvZ != null ? Math.round(hrvZ * 10) / 10 : null,
    restingHr: today.restingHr,
    rhrZScore: rhrZ != null ? Math.round(rhrZ * 10) / 10 : null,
    sleepDebtMinutes: Math.round(sleepDebtHours * 60),
    sleepDebtDays: sleepWindow.length,
    asOfDate: today.date,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
