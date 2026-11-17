// Steuergroessen neben dem Level (Fynns Delta vom 14.11.2026, «Steuerparameter statt Level»; die
// Nummer kommt mit dem Register).
//
// Das Delta loest das Level als Planungsgroesse ab: Wochenstunden, Trainingsalter, Alter,
// Erholungsfaehigkeit und Ausruestung steuern, «Einsteiger» kaeme nur noch aus dem Trainingsalter.
// Am 17.11.2026 ist ueber die Koordination entschieden: das Level aendert sich nur mit der Antwort
// des Athleten (lib/levelRueckfrage.ts), es wird nie still umgestellt. Hier steht deshalb, was
// die Steuergroessen NEBEN dem Level entscheiden, ohne es zu ersetzen:
//   - die Wochenstunden waehlen die Zeile des Reiz-Mindestkatalogs (lib/intensitaet.ts, schon so);
//   - das Alter macht ab 45 die Masters-Regeln (lib/masters.ts, schon so);
//   - der Double-Threshold-Tag (der vierte Reiz ueber 10 h) ist frei nur mit mindestens drei
//     Jahren Trainingsalter UND sicherer Steuerung — eine Schwelle aus einem Test (Protokoll,
//     lib/thresholds.ts) oder ein Laktat-Stufentest. Sonst traegt die Woche hoechstens drei.
// Nicht gebaut: die gelernte Erholungsfaehigkeit (aus der Reaktion von HRV und Ruhepuls auf
// harte Tage). Bis dahin gilt die Obergrenze der harten Tage aus Alter und Katalog.
//
// Reine Rechnung.

import type { PerformanceSettings } from "@/db/schema";
import { protokollDerSchwelle, TEST_PROTOKOLLE } from "./thresholds";

export const DOUBLE_THRESHOLD_AB_JAHREN = 3;
export const DOUBLE_THRESHOLD_AB_STUNDEN = 10;

export type Steuerung = { sicher: boolean; grund: string };

/** Ist die Intensitaet sicher gesteuert? Eine Schwelle aus einem Test mit Protokoll, oder Laktat. */
export function steuerungAus(s: PerformanceSettings | null | undefined): Steuerung {
  const ftp = protokollDerSchwelle(s, "ftpWatts");
  const pace = protokollDerSchwelle(s, "thresholdPaceMinPerKm");
  const p = ftp ?? pace;
  if (p) return { sicher: true, grund: p === "laktat_stufentest" ? "Laktat-Stufentest" : `Schwelle aus einem Test (${TEST_PROTOKOLLE[p].label})` };
  return { sicher: false, grund: "keine Schwelle aus einem Test" };
}

export type DoubleThreshold = { frei: boolean; grund: string };

/** Der Double-Threshold-Tag: ueber 10 h, mit drei Jahren Trainingsalter und sicherer Steuerung. */
export function doubleThresholdAus(a: { trainingAgeYears: number | null | undefined; wochenstunden: number | null | undefined; steuerung: Steuerung }): DoubleThreshold {
  if ((a.wochenstunden ?? 0) <= DOUBLE_THRESHOLD_AB_STUNDEN) return { frei: false, grund: `erst über ${DOUBLE_THRESHOLD_AB_STUNDEN} h je Woche` };
  if (a.trainingAgeYears == null) return { frei: false, grund: "Trainingsalter nicht bekannt" };
  if (a.trainingAgeYears < DOUBLE_THRESHOLD_AB_JAHREN) return { frei: false, grund: `weniger als ${DOUBLE_THRESHOLD_AB_JAHREN} Jahre Trainingsalter` };
  if (!a.steuerung.sicher) return { frei: false, grund: a.steuerung.grund };
  return { frei: true, grund: `${a.trainingAgeYears} Jahre Trainingsalter, ${a.steuerung.grund}` };
}

/** Die Zeile im Athletenblock — nur, wo sie etwas entscheidet (ueber 10 h je Woche). */
export function steuergroessenZeile(a: { trainingAgeYears: number | null | undefined; wochenstunden: number | null | undefined; performanceSettings: PerformanceSettings | null | undefined }): string | null {
  if ((a.wochenstunden ?? 0) <= DOUBLE_THRESHOLD_AB_STUNDEN) return null;
  const dt = doubleThresholdAus({ trainingAgeYears: a.trainingAgeYears, wochenstunden: a.wochenstunden, steuerung: steuerungAus(a.performanceSettings) });
  return dt.frei
    ? `Double-Threshold-Tag (zwei Schwelleneinheiten am selben Tag): frei — ${dt.grund}. Die Woche darf vier Qualitaetsreize tragen, der vierte nur so.`
    : `Double-Threshold-Tag: nicht frei (${dt.grund}). Die Woche traegt hoechstens drei Qualitaetsreize.`;
}
