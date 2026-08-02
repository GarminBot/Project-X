import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getHealthMetricSources,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
} from "@/lib/repo";
import { activityLoad, computeAcwr, computeInjuryRisk, computeLoadSeries, computeRampRate } from "@/lib/trainingLoad";
import { computeTrainingReadiness, type ReadinessDay } from "@/lib/analyticsReadiness";
import {
  computeAerobicEfficiency,
  computeConsistencyHeatmap,
  computePaceTrend,
  computeWeeklyRolling,
  computeWeeklyVolume,
  groupLikelyDuplicateActivities,
  mergeDuplicateActivities,
} from "@/lib/analyticsShaping";
import GarminPanel from "@/components/GarminPanel";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import PerformanceThresholdsForm from "@/components/analytics/PerformanceThresholdsForm";
import TodayAnalyticsPanel from "@/components/analytics/TodayAnalyticsPanel";
import TodaysZones from "@/components/analytics/TodaysZones";
import PerformanceManagementChart from "@/components/analytics/PerformanceManagementChart";
import WeeklyRollingView from "@/components/analytics/WeeklyRollingView";
import ConsistencyHeatmap from "@/components/analytics/ConsistencyHeatmap";
import TrainingVolumeChart from "@/components/analytics/TrainingVolumeChart";
import PaceSpeedTrend from "@/components/analytics/PaceSpeedTrend";
import AerobicEfficiency from "@/components/analytics/AerobicEfficiency";
import SportDistribution from "@/components/analytics/SportDistribution";
import PowerProfile from "@/components/analytics/PowerProfile";
import RecoveryPanel from "@/components/analytics/RecoveryPanel";
import WeightNutritionPanel from "@/components/analytics/WeightNutritionPanel";
import ActivityLogPanel from "@/components/analytics/ActivityLogPanel";
import { getNutritionSummary } from "@/lib/nutritionStore";
import { todayIsoZurich } from "@/lib/time";

export const metadata = { title: "Analytics — AI-Coach" };

const DISPLAY_WINDOW_DAYS = 90; // Fenster für Charts (Heatmap holt sich selbst 12 Wochen daraus)
const LOAD_LOOKBACK_DAYS = 120; // etwas mehr als DISPLAY_WINDOW, damit CTL/ATL am ersten sichtbaren Tag schon "warmgelaufen" sind

export default async function AnalyticsPage() {
  const user = await requireExistingUser();

  const [profile, activitySources, healthSources] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
  ]);

  const [primaryActivitySource, primaryHealthSource] = await Promise.all([
    getPrimaryActivitySource(user.sub),
    getPrimaryHealthSource(user.sub),
  ]);

  const [healthDays, allActivities, nutrition, garminRow] = await Promise.all([
    getHealthMetrics(user.sub, 120, primaryHealthSource),
    getActivities(user.sub, 500),
    // Ernährung kommt aus derselben Aggregation wie /ernaehrung — eine
    // Wahrheit, zwei Anzeigen. Vorher hatte das Panel gar keine Anbindung.
    getNutritionSummary(user.sub),
    // Garmins eigene Trainingsanalyse lag seit dem Sync in der Datenbank, war
    // aber NUR im Coach-Kontext sichtbar — auf keiner einzigen Seite.
    getLatestGarminSnapshot(user.sub),
  ]);
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;

  // ALLE Quellen laden und die Doppel-Einträge zusammenführen, statt nur die
  // höchstpriorisierte Quelle zu nehmen.
  //
  // Vorher: getActivities(..., primaryActivitySource) — bei einem echten Konto
  // also nur Garmin. Garmins Listen-Endpunkt liefert aber weder Ø-Puls noch
  // Pace, während die Strava-Kopie derselben Einheit beides hat. In der
  // Produktions-Datenbank hatten dadurch 35 von 36 Garmin-Zeilen keine Pace,
  // und die Seite zeigte "Keine Pace-Daten für Läufe" sowie "Keine Aktivitäten
  // mit Puls UND Pace gleichzeitig" — obwohl alles vorlag, nur eben in der
  // jeweils anderen Zeile. Das Zusammenführen dedupliziert weiterhin (jede
  // reale Einheit zählt genau einmal) und rechnet fehlende Pace aus Distanz
  // und Dauer.
  const activities = mergeDuplicateActivities(allActivities);

  const todayIso = todayIsoZurich();
  const windowStartIso = shiftDate(todayIso, -DISPLAY_WINDOW_DAYS);
  const loadStartIso = shiftDate(todayIso, -LOAD_LOOKBACK_DAYS);

  const inLoadWindow = activities.filter((a) => a.date >= loadStartIso);
  const inDisplayWindow = activities.filter((a) => a.date >= windowStartIso);

  // Trainingslast-Engine (lib/trainingLoad.ts)
  const dailyLoadByDate = new Map<string, number>();
  for (const a of inLoadWindow) {
    const load = activityLoad(a, profile.performanceSettings);
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + load);
  }
  const loadSeries = computeLoadSeries(dailyLoadByDate, windowStartIso, todayIso);
  const acwr = computeAcwr(dailyLoadByDate, todayIso);
  const rampRate = computeRampRate(loadSeries);
  const injuryRisk = computeInjuryRisk(acwr, rampRate);

  // Readiness (lib/analyticsReadiness.ts) — neuester Tag zuerst
  const readinessDays: ReadinessDay[] = healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, sleepHours: h.sleepHours }));
  const readiness = computeTrainingReadiness(readinessDays);

  // Sport-Split der letzten 7 Tage (für die "Load Balance"-Karte)
  const last7 = inDisplayWindow.filter((a) => a.date >= shiftDate(todayIso, -7));
  const rideMin = last7.filter((a) => classify(a.type) === "ride").reduce((s, a) => s + a.durationMin, 0);
  const runMin = last7.filter((a) => classify(a.type) === "run").reduce((s, a) => s + a.durationMin, 0);
  const totalMin = rideMin + runMin;
  const sportSplit = totalMin > 0 ? { ridePct: Math.round((rideMin / totalMin) * 100), runPct: Math.round((runMin / totalMin) * 100) } : null;

  // Panel-Daten
  const weeklyRolling = computeWeeklyRolling(inDisplayWindow, todayIso);
  const heatmap = computeConsistencyHeatmap(inDisplayWindow, todayIso, 12);
  const weeklyVolume = computeWeeklyVolume(inDisplayWindow, todayIso, 12);
  const runPace = computePaceTrend(inDisplayWindow, "run");
  const ridePace = computePaceTrend(inDisplayWindow, "ride");
  const runEfficiency = computeAerobicEfficiency(inDisplayWindow, "run");
  const rideEfficiency = computeAerobicEfficiency(inDisplayWindow, "ride");
  const duplicateGroups = groupLikelyDuplicateActivities(allActivities.slice(0, 60));
  // Gewichtsverlauf: älteste zuerst, nur Tage mit echtem Wert. Quelle ist
  // dieselbe health_metrics-Tabelle wie Schlaf/HRV — eingetragen vom Coach
  // (log_health_metric) oder über den Apple-Health-Kurzbefehl.
  const weightPoints = healthDays
    .filter((h) => h.weightKg != null)
    .slice(0, 60)
    .map((h) => ({ date: h.date, weightKg: h.weightKg as number }))
    .reverse();
  const lastSyncedLabel = activities[0] ? relativeTime(activities[0].date) : null;

  const wellnessTrend = healthDays
    .slice(0, DISPLAY_WINDOW_DAYS)
    .map((h) => ({ date: h.date, hrv: h.hrv, sleepHours: h.sleepHours, bodyBattery: h.bodyBattery }))
    .reverse();

  // Tagesweise Readiness-Serie fürs "Garmin Recovery"-Bandchart — pro Tag
  // mit der jeweils bis dahin bekannten Historie als Baseline (kein
  // Blick in die Zukunft).
  const readinessSeries = healthDays
    .slice(0, DISPLAY_WINDOW_DAYS)
    .map((_, i) => {
      const window = healthDays.slice(i);
      const r = computeTrainingReadiness(window.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, sleepHours: h.sleepHours })));
      return { date: healthDays[i].date, score: r.asOfDate ? r.score : null };
    })
    .reverse();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-xl font-medium">Analytics</h1>
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            {profile.sport} · 12W · {lastSyncedLabel ? `Synced ${lastSyncedLabel}` : "Noch nicht synchronisiert"}
          </p>
        </div>
        {(activitySources.length > 1 || healthSources.length > 1) && (
          <p className="text-xs text-zinc-500">
            Quelle: {primaryActivitySource ?? "—"}
            {primaryHealthSource && primaryHealthSource !== primaryActivitySource ? ` / ${primaryHealthSource}` : ""} ·{" "}
            <Link href="/" className="text-brand hover:underline">
              Quelle ändern im Dashboard →
            </Link>
          </p>
        )}
      </header>

      {activities.length === 0 && healthDays.length === 0 ? (
        <div className="rounded-2xl border border-surface-border bg-surface p-6 text-center text-sm text-zinc-500">
          Noch keine Trainings- oder Gesundheitsdaten.{" "}
          <Link href="/verbindungen" className="text-brand hover:underline">
            Gerät verbinden
          </Link>
          , um Analytics zu füllen.
        </div>
      ) : (
        <>
          {/* Garmins EIGENE Werte zuerst — was direkt gemessen ist, steht vor
              dem, was wir aus den Einheiten rechnen. Bewusst als eigener Block
              statt in die Kacheln gemischt: mehrere Kennzahlen heissen gleich
              und sind anders skaliert (siehe components/GarminPanel.tsx). */}
          <GarminPanel snapshot={garmin} heute={todayIso} />

          <TodayAnalyticsPanel readiness={readiness} acwr={acwr} injuryRisk={injuryRisk} rampRate={rampRate} sportSplit={sportSplit} />

          <TodaysZones performanceSettings={profile.performanceSettings} healthToday={healthDays[0] ?? null} />

          <PerformanceManagementChart series={loadSeries} thresholdPaceMinPerKm={profile.performanceSettings?.thresholdPaceMinPerKm ?? null} />

          <PerformanceThresholdsForm settings={profile.performanceSettings} />

          <WeeklyRollingView stats={weeklyRolling} />

          <ConsistencyHeatmap columns={heatmap} />

          <TrainingVolumeChart weeks={weeklyVolume} />

          <section>
            <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Performance</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <PaceSpeedTrend runPoints={runPace} ridePoints={ridePace} />
              <AerobicEfficiency runPoints={runEfficiency} ridePoints={rideEfficiency} />
              <SportDistribution weeks={weeklyVolume} />
              <PowerProfile ftpWatts={garmin?.ftpWatts ?? profile.performanceSettings?.ftpWatts ?? null} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Recovery</h2>
            <RecoveryPanel wellnessTrend={wellnessTrend} readinessSeries={readinessSeries} healthSourceLabel={primaryHealthSource ?? null} />
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Nutrition &amp; Body</h2>
            <WeightNutritionPanel
              weights={weightPoints}
              nutritionDays={nutrition.days.map((d) => ({ date: d.date, ...d.totals }))}
              todayTarget={
                nutrition.todayTarget ??
                (nutrition.baseTargets?.calories != null
                  ? {
                      calories: nutrition.baseTargets.calories,
                      carbs: nutrition.baseTargets.carbs ?? 0,
                      protein: nutrition.baseTargets.protein ?? 0,
                      fat: nutrition.baseTargets.fat ?? 0,
                    }
                  : null)
              }
            />
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Activity Log</h2>
            <ActivityLogPanel groups={duplicateGroups} />
          </section>
        </>
      )}
    </div>
  );
}

function classify(type: string): "ride" | "run" | "other" {
  const t = type.toLowerCase();
  if (t.includes("bik") || t.includes("cycl") || t.includes("ride")) return "ride";
  if (t.includes("run")) return "run";
  return "other";
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function relativeTime(dateIso: string): string {
  const days = Math.floor((Date.now() - new Date(dateIso + "T12:00:00Z").getTime()) / 86_400_000);
  if (days <= 0) return "heute";
  if (days === 1) return "vor 1 Tag";
  return `vor ${days} Tagen`;
}
