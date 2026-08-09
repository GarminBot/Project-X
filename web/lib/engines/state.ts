// ── EBENE 1: DATA ENGINE ────────────────────────────────────────────────────
//
// Lädt den vollständigen Zustand eines Athleten EINMAL aus dem Tresor und
// reicht ihn an die Ebenen darüber weiter (Decision → Science → Memory → LLM).
//
// WARUM: Bisher lud jeder Kanal seine eigene Mischung — der Chat, das
// Morgen-Briefing, die Rückmeldung nach dem Training, der Nährstoff-Check und
// die Alarmprüfung hatten jeweils eigene, leicht abweichende Ladeblöcke
// (unterschiedliche Limits, mal mit Mahlzeiten, mal ohne). Das war nicht nur
// doppelter Code, sondern eine Fehlerquelle: derselbe Athlet sah je nach Kanal
// einen anderen Ausschnitt seiner eigenen Daten.
//
// Wichtig für die Kostenrechnung: Dieser Zustand ist BILLIG. Er besteht aus
// Datenbankabfragen und reiner Rechnung, kein einziger Modellaufruf. Genau
// darauf beruht die neue Architektur — 95 % der Entscheidungen entstehen hier
// und in lib/engines/decision.ts, das Modell erklärt sie nur noch.

import { mergeDuplicateActivities } from "../analyticsShaping";
import { HEALTH_CONTEXT_DAYS } from "../coach";
import { getExtendedPlan, getPlanAdherence, type PlanAdherenceDay } from "../plan";
import type { PlanDay } from "../planner";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  getSourceOrder,
  type AthleteProfile,
  type MemoryEntry,
} from "../repo";
import { todayIsoZurich, todayRangeZurich } from "../time";
import {
  activityLoad,
  computeAcwr,
  computeInjuryRisk,
  computeLoadSeries,
  computeRampRate,
  type SportBucket,
} from "../trainingLoad";
import { detectOverload, flagWochenRueckblick, type OverloadVerdict } from "../overload";
import { computeReadiness, type Readiness } from "../readiness";
import { detectHealthAlerts, type HealthAlert } from "../alerts";
import { ladeEngineSettings } from "./settings";
import type { EngineSettings } from "@/db/schema";

// Wie weit die Lastberechnung zurückschaut. 120 Tage, damit CTL (42-Tage-EWMA)
// am ersten betrachteten Tag bereits eingeschwungen ist.
const LOAD_LOOKBACK_DAYS = 120;

export type AthleteState = {
  userId: string;
  today: string;
  profile: AthleteProfile;

  /** Doppel-Einträge zusammengeführt, fehlende Pace gerechnet. */
  activities: ReturnType<typeof mergeDuplicateActivities<Awaited<ReturnType<typeof getActivities>>[number]>>;
  healthDays: Awaited<ReturnType<typeof getHealthMetrics>>;
  races: Awaited<ReturnType<typeof getRaces>>;
  memory: MemoryEntry[];
  mealsToday: Awaited<ReturnType<typeof getMealsForDay>>;

  plan: PlanDay[];
  roughPlan: PlanDay[];
  macroOutlook: { weekOffset: number; label: string; focus: string }[];
  planIsCustom: boolean;
  planSource: string | null;
  planRoughIsCustom: boolean;
  planCoverageUntil: string | null;
  currentPhase: { label: string; focus: string };
  adherence: PlanAdherenceDay[];

  // ── Abgeleitetes (Science Engine, rein gerechnet) ────────────────────────
  load: { ctl: number; atl: number; tsb: number } | null;
  /**
   * Die Form der letzten Tage, chronologisch (heute zuletzt).
   *
   * 16.1 verbietet, TSB als absolute Schwelle zu benutzen — im Aufbau ist eine
   * negative Form der ERWARTETE Zustand. Entscheidend ist die Richtung ueber
   * 3-5 Tage (5.1), und dafuer braucht die Decision Engine die Reihe, nicht
   * nur den letzten Wert.
   */
  tsbSeries: number[];
  acwr: number | null;
  rampRate: number | null;
  injuryRisk: ReturnType<typeof computeInjuryRisk>;
  readiness: Readiness;
  overload: OverloadVerdict;
  alerts: HealthAlert[];
  /** Trainingsminuten der letzten 7 Tage je Sportart. */
  weekMinutesBySport: Record<SportBucket, number>;

  /**
   * Die Schwellen, mit denen dieser Zustand gerechnet wurde. Reichen die
   * Aufrufer an die Decision Engine weiter, statt sie erneut zu laden — sonst
   * könnten Zustand und Entscheidung mit unterschiedlichen Werten arbeiten
   * (der Cache läuft pro Prozess und kann zwischendurch ablaufen).
   */
  settings: Required<EngineSettings>;
};

export async function loadAthleteState(userId: string): Promise<AthleteState> {
  const today = todayIsoZurich();
  const profile = await getAthleteProfile(userId);

  const mealRange = todayRangeZurich();
  // Die Quellen-Reihenfolge des Athleten zuerst: sie bestimmt sowohl, welche
  // Gesundheitsquelle pro Feld führt, als auch welche Zeile bei einer doppelt
  // gelieferten Einheit die Basis bildet. Beides muss aus DERSELBEN Liste
  // kommen, sonst urteilt der Zustand nach einer anderen Reihenfolge als die
  // Anzeige.
  const quellenReihenfolge = await getSourceOrder(userId);
  const [rawActivities, healthDays, races, memory, mealsToday, cfg] = await Promise.all([
    getActivities(userId, 300),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS, undefined, quellenReihenfolge),
    getRaces(userId),
    getMemoryEntries(userId),
    getMealsForDay(userId, mealRange.start, mealRange.end),
    ladeEngineSettings(),
  ]);
  const activities = mergeDuplicateActivities(rawActivities, quellenReihenfolge);

  const ext = await getExtendedPlan(userId, profile);
  const adherence = await getPlanAdherence(userId, activities, today);

  // ── Lastberechnung (Banister) ────────────────────────────────────────────
  const loadStart = shiftIso(today, -LOAD_LOOKBACK_DAYS);
  const dailyLoad = new Map<string, number>();
  for (const a of activities.filter((x) => x.date >= loadStart)) {
    dailyLoad.set(a.date, (dailyLoad.get(a.date) ?? 0) + activityLoad(a, profile.performanceSettings));
  }
  const series = computeLoadSeries(dailyLoad, loadStart, today);
  const latest = series[series.length - 1] ?? null;
  const acwr = computeAcwr(dailyLoad, today);
  const rampRate = computeRampRate(series);

  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );

  const overload = detectOverload({
    days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours, sleepStatus: h.sleepStatus })),
    acwr,
    recentRpe: activities
      .filter((a) => a.rpe != null)
      .slice(0, 3)
      .reverse()
      .map((a) => a.rpe as number),
    tsbSeries: series.map((d) => d.tsb),
    weeklyVolumeJumpPct: weeklyVolumeJump(activities, today),
    stressWerte: healthDays.map((h) => h.stressScore),
    flagWochenInFolge: flagWochenRueckblick({
      days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours })),
      dailyLoadByDate: dailyLoad,
      activities,
      today,
    }),
  });

  // Die auf /admin gesetzten Schwellen MÜSSEN hier durchschlagen: sonst
  // urteilt der Zustand (und damit die Decision Engine und die Admin-Ansicht)
  // nach den Code-Vorgaben, während die tatsächlich verschickte Alarm-Nachricht
  // nach den eingestellten Werten entscheidet. Zwei Urteile aus denselben
  // Daten — beim Testen der Admin-Seite genau so aufgefallen.
  const alerts = detectHealthAlerts(
    healthDays.map((h) => ({ date: h.date, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, sleepHours: h.sleepHours, sleepStatus: h.sleepStatus })),
    cfg,
  );

  const sevenAgo = shiftIso(today, -7);
  const weekMinutesBySport: Record<SportBucket, number> = { run: 0, ride: 0, swim: 0, other: 0 };
  for (const a of activities.filter((x) => x.date >= sevenAgo)) {
    const { classifySport } = await import("../trainingLoad");
    weekMinutesBySport[classifySport(a.type)] += a.durationMin;
  }

  return {
    userId,
    today,
    profile,
    activities,
    healthDays,
    races,
    memory,
    mealsToday,
    plan: ext.plan,
    roughPlan: ext.roughPlan ?? [],
    macroOutlook: ext.macroOutlook ?? [],
    planIsCustom: Boolean(ext.isCustom),
    planSource: ext.source ?? null,
    planRoughIsCustom: Boolean(ext.roughIsCustom),
    planCoverageUntil: ext.customCoverageUntil ?? null,
    currentPhase: ext.currentPhase,
    adherence,
    load: latest ? { ctl: latest.ctl, atl: latest.atl, tsb: latest.tsb } : null,
    tsbSeries: series.map((d) => d.tsb),
    acwr,
    rampRate,
    injuryRisk: computeInjuryRisk(acwr, rampRate),
    readiness,
    overload,
    alerts,
    weekMinutesBySport,
    settings: cfg,
  };
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Volumensprung dieser Woche gegenüber der vorigen, in Prozent. */
function weeklyVolumeJump(activities: { date: string; durationMin: number }[], today: string): number | null {
  const min = (von: string, bis: string) =>
    activities.filter((a) => a.date >= von && a.date < bis).reduce((s, a) => s + a.durationMin, 0);
  const diese = min(shiftIso(today, -7), shiftIso(today, 1));
  const vorige = min(shiftIso(today, -14), shiftIso(today, -7));
  if (vorige <= 0) return null;
  return Math.round(((diese - vorige) / vorige) * 100);
}
