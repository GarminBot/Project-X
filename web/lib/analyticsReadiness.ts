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
  /** true, wenn das Gerät gar keine HRV liefert und ohne sie gerechnet wurde. */
  ohneHrv: boolean;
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
    ohneHrv: false,
  };
  if (days.length === 0) return EMPTY;

  const today = days[0];
  const baseline = days.slice(1, BASELINE_WINDOW_DAYS + 1);

  // Ein HRV-Wert von 0 ms ist physiologisch unmöglich — manche Quellen
  // schreiben ihn als Platzhalter statt null. Beides gilt als "nicht geliefert".
  const hatHrv = (v: number | null | undefined): v is number => v != null && v > 0;

  const hrvBaseline = meanAndStd(baseline.map((d) => d.hrv).filter(hatHrv));
  const rhrBaseline = meanAndStd(baseline.map((d) => d.restingHr).filter((v): v is number => v != null));

  const hrvZ = hatHrv(today.hrv) && hrvBaseline.std > 0 ? (today.hrv - hrvBaseline.mean) / hrvBaseline.std : null;
  const rhrZ = today.restingHr != null && rhrBaseline.std > 0 ? (today.restingHr - rhrBaseline.mean) / rhrBaseline.std : null;

  const sleepWindow = days.slice(0, SLEEP_DEBT_WINDOW_DAYS).filter((d) => d.sleepHours != null);
  const sleepDebtHours = sleepWindow.reduce((s, d) => s + Math.max(0, SLEEP_TARGET_HOURS - (d.sleepHours ?? 0)), 0);
  const sleepDebtProTag = sleepWindow.length > 0 ? sleepDebtHours / SLEEP_DEBT_WINDOW_DAYS : 0;

  if (hrvZ == null && rhrZ == null && sleepWindow.length === 0) return EMPTY;

  // Liefert das Gerät ÜBERHAUPT keine HRV (weder heute noch in der Baseline),
  // wird sie vernachlässigt statt als "kein Beitrag" gewertet.
  //
  // WARUM DAS NÖTIG IST: In der Formel unten ist `hrvZ * 20` der EINZIGE Term,
  // der nach oben zieht — Ruhepuls und Schlafschuld sind reine Abzüge. Ohne
  // HRV war der Score damit strukturell bei 50 gedeckelt: der Athlet konnte
  // nie READY (>= 70) werden, egal wie erholt er war. Gemessen an echten
  // Produktionsdaten: derselbe Athlet stand auf dem Dashboard bei 68
  // ("Moderat") und hier bei 42 ("LOW"), während ein zweiter Athlet MIT HRV
  // 41 gegen 40 hatte — die Lücke kam allein von der fehlenden HRV.
  //
  // Ersatz-Zweig: dieselben Kennzahlen, aber die verbleibenden zwei Signale
  // dürfen auch nach OBEN wirken (ein Ruhepuls unter der eigenen Baseline ist
  // ein Erholungssignal, ausgeschlafene Nächte gleichen die Schuld aus) und
  // tragen die volle Skala, die sich sonst HRV und sie teilen.
  const hrvVerfuegbar = hatHrv(today.hrv) || hrvBaseline.mean > 0;

  let roh: number;
  if (hrvVerfuegbar) {
    // Unverändert — mit HRV bleibt die Bewertung exakt wie bisher.
    roh = 50 + (hrvZ ?? 0) * 20 - Math.max(0, rhrZ ?? 0) * 15 - sleepDebtProTag * 12;
  } else {
    // Ruhepuls zweiseitig (unter Baseline = Bonus) und mit dem Gewicht, das
    // sich sonst HRV und Ruhepuls teilen. Schlaf als Bilanz statt reiner
    // Schuld: wer im Schnitt über dem Ziel liegt, holt auf.
    const schlafBilanzProTag =
      sleepWindow.length > 0
        ? sleepWindow.reduce((s, d) => s + ((d.sleepHours ?? 0) - SLEEP_TARGET_HOURS), 0) / sleepWindow.length
        : 0;
    // Beide Ausschläge begrenzt: ohne HRV hängt alles an zwei Signalen, ein
    // einzelner Ausreisser darf den Score nicht allein tragen.
    roh = 50 - clamp(rhrZ ?? 0, -1.5, 2) * 25 + clamp(schlafBilanzProTag, -3, 2) * 12;
  }

  const score = Math.round(clamp(roh, 0, 100));
  const status: TrainingReadiness["status"] = score < 20 ? "REST" : score < 45 ? "LOW" : score < 70 ? "MODERATE" : "READY";

  return {
    score,
    status,
    hrv: hatHrv(today.hrv) ? today.hrv : null,
    hrvZScore: hrvZ != null ? Math.round(hrvZ * 10) / 10 : null,
    restingHr: today.restingHr,
    rhrZScore: rhrZ != null ? Math.round(rhrZ * 10) / 10 : null,
    sleepDebtMinutes: Math.round(sleepDebtHours * 60),
    sleepDebtDays: sleepWindow.length,
    asOfDate: today.date,
    ohneHrv: !hrvVerfuegbar,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
