import { sichtbareSchwellen } from "@/lib/thresholds";
import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getHealthMetricSources,
  getHealthMetrics,
  getGarminSnapshots,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
} from "@/lib/repo";
// classifySport statt einer zweiten, seitenlokalen Klassifizierung: die kannte
// nur englische Begriffe, sodass bei deutscher Strava-Oberflaeche jede Einheit
// in "other" fiel und im Sport Split gar nicht auftauchte.
import { activityLoad, classifySport, computeAcwr, computeInjuryRisk, computeLoadSeries, computeRampRate, LAST_ZEILEN, lastZeilenWarnung } from "@/lib/trainingLoad";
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
import { berechneExecution, efTrend, vo2VsEfDivergenz } from "@/lib/execution";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";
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
import { leseSchlafDetail } from "@/lib/garminSleep";
import RecoveryPanel from "@/components/analytics/RecoveryPanel";
import WeightNutritionPanel from "@/components/analytics/WeightNutritionPanel";
import ActivityLogPanel from "@/components/analytics/ActivityLogPanel";
import { getNutritionSummary } from "@/lib/nutritionStore";
import { todayIsoZurich } from "@/lib/time";

export const metadata = { title: "Analytics — AI-Coach" };

const DISPLAY_WINDOW_DAYS = 90; // Fenster für Charts (Heatmap holt sich selbst 12 Wochen daraus)
// LOAD_LOOKBACK_DAYS ist entfallen: die Lastreihe laeuft jetzt ab der
// aeltesten vorliegenden Einheit (computeLoadSeries mit "voll"), ein eigenes
// Anlauffenster braucht es dafuer nicht mehr.

export default async function AnalyticsPage() {
  const user = await requireExistingUser();

  const [profile, activitySources, healthSources] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
  ]);

  const [primaryActivitySource, primaryHealthSource] = await Promise.all([
    getPrimaryActivitySource(user.sub, profile.sourcePriority),
    getPrimaryHealthSource(user.sub, profile.sourcePriority),
  ]);

  const [healthDays, allActivities, nutrition, garminRow, garminVerlauf] = await Promise.all([
    // Bewusst OHNE feste Quelle: /analytics hat keinen Umschalter, hier soll
    // also dieselbe feldweise Ergänzung greifen wie auf dem Dashboard ohne
    // Klick. Vorher galt strikt eine Quelle — bei einer Uhr ohne HRV-Sensor
    // blieben die Erholungs-Diagramme dadurch leer, obwohl ein zweites Gerät
    // die Werte geliefert hätte.
    getHealthMetrics(user.sub, 120, undefined, profile.sourcePriority),
    getActivities(user.sub, LAST_ZEILEN),
    // Ernährung kommt aus derselben Aggregation wie /ernaehrung — eine
    // Wahrheit, zwei Anzeigen. Vorher hatte das Panel gar keine Anbindung.
    getNutritionSummary(user.sub),
    // Garmins eigene Trainingsanalyse lag seit dem Sync in der Datenbank, war
    // aber NUR im Coach-Kontext sichtbar — auf keiner einzigen Seite.
    getLatestGarminSnapshot(user.sub),
    // 5.13: der VO2max-VERLAUF, nicht nur der letzte Wert — nur damit laesst
    // sich der Geraete-Trend gegen den eigenen EF-Trend halten.
    getGarminSnapshots(user.sub, 60),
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
  const activities = mergeDuplicateActivities(allActivities, profile.sourcePriority);

  // Einmal gefiltert, ueberall benutzt — ausser im Formular. Ein unsinniger
  // Schwellenwert verfaelscht sonst Trainingslast, Zonen und jede daraus
  // abgeleitete Kurve; siehe sichtbareSchwellen in lib/thresholds.ts.
  const schwellen = sichtbareSchwellen(profile.performanceSettings);


  // 5.13, zweite Haelfte: laufen Garmins VO2max und unsere eigene aerobe
  // Oekonomie auseinander, ist das ein Pruefhinweis — KEINE Quellenwertung.
  const vo2Reihe = garminVerlauf.map((r) =>
    profile.sport === "radsport" || profile.sport === "mtb"
      ? (r.payload as GarminSnapshot | null)?.vo2maxCycling
      : (r.payload as GarminSnapshot | null)?.vo2maxRunning,
  );
  const vo2Pruefhinweis = vo2VsEfDivergenz(
    vo2Reihe,
    efTrend(
      activities.map((a) => {
        const k = berechneExecution(
          {
            type: a.type,
            durationMin: a.durationMin,
            distanceKm: a.distanceKm,
            avgHr: a.avgHr,
            avgWatts: null,
            normalizedWatts: null,
            garminDetail: a.garminDetail ?? null,
          },
          schwellen,
        );
        return {
          date: a.date,
          efficiencyFactor: k.efficiencyFactor,
          efBasis: k.efBasis,
          lockereEinheit:
            (a.garminDetail?.trainingseffektAnaerob ?? 0) < 1.5 &&
            !/interval|tempo|schwelle|hit|wettkampf|rennen/i.test(a.title),
        };
      }),
    ),
    profile.sport === "radsport" || profile.sport === "mtb" ? "Rad" : "Laufen",
  );

  const todayIso = todayIsoZurich();
  const windowStartIso = shiftDate(todayIso, -DISPLAY_WINDOW_DAYS);

  const inDisplayWindow = activities.filter((a) => a.date >= windowStartIso);

  // Trainingslast-Engine (lib/trainingLoad.ts)
  const dailyLoadByDate = new Map<string, number>();
  // ALLE Einheiten, nicht nur die im Anzeigefenster: computeLoadSeries
  // filtert die AUSGABE selbst auf das Fenster, aber die Akkumulation muss
  // frueher beginnen. Ein Vorfilter hier hat den Anlauf still begrenzt.
  for (const a of activities) {
    const load = activityLoad(a, schwellen);
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + load);
  }
  lastZeilenWarnung(allActivities.length, "/analytics");
  const loadSeries = computeLoadSeries(dailyLoadByDate, windowStartIso, todayIso, "voll");
  const acwr = computeAcwr(dailyLoadByDate, todayIso);
  const rampRate = computeRampRate(loadSeries);
  const injuryRisk = computeInjuryRisk(acwr, rampRate);

  // Readiness (lib/analyticsReadiness.ts) — neuester Tag zuerst
  const readinessDays: ReadinessDay[] = healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours }));
  const readiness = computeTrainingReadiness(readinessDays);

  // Sport-Split der letzten 7 Tage (für die "Load Balance"-Karte)
  const last7 = inDisplayWindow.filter((a) => a.date >= shiftDate(todayIso, -7));
  const rideMin = last7.filter((a) => classifySport(a.type) === "ride").reduce((s, a) => s + a.durationMin, 0);
  const runMin = last7.filter((a) => classifySport(a.type) === "run").reduce((s, a) => s + a.durationMin, 0);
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
  // Das Activity Log zeigte `group.activities[0]` — und das ist nur nach DATUM
  // sortiert, nicht nach Quellen-Priorität. Bei einem Garmin/Strava-Duplikat
  // konnte dort also die schwächere Zeile stehen (Garmins Listen-Endpunkt
  // liefert weder Ø-Puls noch Pace), obwohl die andere Quelle beides hat.
  // `mergeDuplicateActivities` macht pro Gruppe genau das Richtige: Basis nach
  // Priorität, fehlende Felder aus der Zweitquelle ergänzt — dieselbe Regel,
  // nach der auch die Diagramme oben rechnen.
  // Ueber DENSELBEN Datensatz wie der Rest der Seite, nicht ueber die juengsten
  // 60: die Diagramme rechnen ueber allActivities, das Log gruppierte ueber
  // einen Ausschnitt davon. Ein Duplikat-Paar, dessen zweite Zeile jenseits
  // der 60 lag, blieb dadurch ungruppiert stehen.
  const duplicateGroups = groupLikelyDuplicateActivities(allActivities).map((g) => {
    if (g.activities.length < 2) return g;
    const zusammengefuehrt = mergeDuplicateActivities(g.activities, profile.sourcePriority)[0];
    return { ...g, activities: [zusammengefuehrt, ...g.activities.filter((a) => a.id !== zusammengefuehrt.id)] };
  });
  // Gewichtsverlauf: älteste zuerst, nur Tage mit echtem Wert. Quelle ist
  // dieselbe health_metrics-Tabelle wie Schlaf/HRV — eingetragen vom Coach
  // (log_health_metric) oder über den Apple-Health-Kurzbefehl.
  const weightPoints = healthDays
    .filter((h) => h.weightKg != null)
    .slice(0, 60)
    .map((h) => ({ date: h.date, weightKg: h.weightKg as number }))
    .reverse();
  // Zwei verschiedene Dinge, die vorher beide "Synced" hiessen: wann zuletzt
  // Daten von der Uhr geholt wurden (garmin_metrics.fetched_at) und wann
  // zuletzt trainiert wurde. Der Sync-Zeitpunkt gewinnt, wenn es ihn gibt.
  const lastSyncedLabel = garminRow?.fetchedAt
    ? `Uhr-Daten ${relativeSince(garminRow.fetchedAt)}`
    : activities[0]
      ? `Letztes Training ${relativeTime(activities[0].date)}`
      : null;

  // SCHLAFPHASEN GEHOEREN IN DEN BALKEN, DER OHNEHIN DA IST.
  //
  // tiefMin/leichtMin/remMin lagen in 129 Zeilen und waren auf keiner Seite
  // sichtbar — nur der Coach-Kontext las sie. Statt einer neuen Karte teilt
  // der bestehende Schlaf-Balken sich jetzt auf: gleiche Hoehe, gleiche
  // Aussage, plus die Zusammensetzung.
  //
  // WACH wird bewusst NICHT gestapelt. Garmins sleepHours ist die Schlafzeit
  // OHNE Wachphasen; wach obendrauf machte den Balken hoeher als den Wert,
  // den die Kachel daneben nennt — zwei Zahlen fuer dieselbe Nacht. Bleibt
  // nach Tief+REM+Leicht ein Rest (Phasen unvollstaendig oder gar nicht
  // geliefert), faellt er in "ohne Aufteilung" statt still zu fehlen.
  const wellnessTrend = healthDays
    .slice(0, DISPLAY_WINDOW_DAYS)
    .map((h) => {
      const d = leseSchlafDetail(h.sleepDetail ?? null);
      const std = (min: number | null | undefined) => (min != null && min > 0 ? Math.round((min / 60) * 100) / 100 : null);
      const tiefH = std(d?.tiefMin);
      const remH = std(d?.remMin);
      const leichtH = std(d?.leichtMin);
      const summe = (tiefH ?? 0) + (remH ?? 0) + (leichtH ?? 0);
      const restH =
        h.sleepHours != null && h.sleepHours - summe > 0.05 ? Math.round((h.sleepHours - summe) * 100) / 100 : null;
      return {
        date: h.date,
        hrv: h.hrv,
        sleepHours: h.sleepHours,
        bodyBattery: h.bodyBattery,
        tiefH,
        remH,
        leichtH,
        restH,
        wachMin: d?.wachMin ?? null,
        schlafScore: d?.score ?? null,
      };
    })
    .reverse();

  // EHRLICHE BESCHRIFTUNG PRO KURVE statt EINEM Quellennamen für die ganze
  // Karte: seit die Gesundheitsdaten pro FELD auf die nächste Quelle
  // zurückfallen (lib/repo.ts getHealthMetrics), können HRV, Schlaf und Body
  // Battery aus drei verschiedenen Geräten stammen. Genau diese Seite nutzt
  // den Rückfall am stärksten — sie hat keinen Umschalter — und schrieb
  // trotzdem einen einzigen Namen über alles.
  //
  // Zusätzlich die unterdrückten Tage: das sind Werte, die es GIBT, die aber
  // aus einer anderen Messung stammen als die Reihe (lib/healthMerge.ts).
  // Ohne Hinweis wären sie eine unerklärte Lücke im Diagramm.
  const sichtfenster = healthDays.slice(0, DISPLAY_WINDOW_DAYS);
  const feldQuellen = (feld: "hrv" | "sleepHours" | "bodyBattery") => ({
    quellen: [
      ...new Set(
        sichtfenster
          .map((h) => h.herkunft?.[feld])
          .filter((q) => q != null && !q.unterdrueckt)
          .map((q) => q!.quelle),
      ),
    ],
    unterdrueckt: sichtfenster.filter((h) => h.herkunft?.[feld]?.unterdrueckt).length,
  });
  const wellnessQuellen = {
    hrv: feldQuellen("hrv"),
    sleep: feldQuellen("sleepHours"),
    bodyBattery: feldQuellen("bodyBattery"),
  };

  // Tagesweise Readiness-Serie fürs "Garmin Recovery"-Bandchart — pro Tag
  // mit der jeweils bis dahin bekannten Historie als Baseline (kein
  // Blick in die Zukunft).
  const readinessSeries = healthDays
    .slice(0, DISPLAY_WINDOW_DAYS)
    .map((_, i) => {
      const window = healthDays.slice(i);
      const r = computeTrainingReadiness(window.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours })));
      return { date: healthDays[i].date, score: r.asOfDate ? r.score : null };
    })
    .reverse();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-xl font-medium">Analytics</h1>
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            {profile.sport} · 12W · {lastSyncedLabel ?? "Noch nicht synchronisiert"}
          </p>
        </div>
        {(activitySources.length > 1 || healthSources.length > 1) && (
          <p className="text-xs text-zinc-500">
            Quelle: {primaryActivitySource ?? "—"}
            {primaryHealthSource && primaryHealthSource !== primaryActivitySource ? ` / ${primaryHealthSource}` : ""} ·{" "}
            {/* Führt jetzt auf /verbindungen statt aufs Dashboard: dort wird
                die Reihenfolge gesetzt, die diese Seite tatsächlich benutzt.
                Der Dashboard-Umschalter wirkt nur dort. */}
            <Link href="/verbindungen" className="text-brand hover:underline">
              Reihenfolge ändern →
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
          <GarminPanel
            snapshot={garmin}
            heute={todayIso}
            stand={garminRow?.fetchedAt ?? null}
            zeitzone={profile.timezone}
            pruefhinweis={vo2Pruefhinweis}
            alternativ={{ vo2max: vo2maxAusMetrics(healthDays), schritte: schritteHeute(null, todayIso, healthDays) }}
          />

          <TodayAnalyticsPanel readiness={readiness} acwr={acwr} injuryRisk={injuryRisk} rampRate={rampRate} sportSplit={sportSplit} />

          {/* Zonen und Chart bekommen die GEFILTERTEN Werte: ein unsinniger
              Schwellenwert erzeugt sonst Zonen, in denen jede Einheit hart
              aussieht. Das FORMULAR darunter bekommt bewusst die rohen — dort
              soll der Athlet ja genau den Wert sehen, der gespeichert ist, um
              ihn korrigieren zu koennen. */}
          <TodaysZones performanceSettings={schwellen} />

          <PerformanceManagementChart series={loadSeries} thresholdPaceMinPerKm={schwellen?.thresholdPaceMinPerKm ?? null} />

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
              {/* Uhr zuerst, aber ehrlich beschriftet: der Wert kann von
                  Garmin gemessen oder auf /analytics selbst eingetragen sein —
                  "von Garmin gemessen" stand bisher pauschal darunter. */}
              <PowerProfile
                ftpWatts={garmin?.ftpWatts ?? schwellen?.ftpWatts ?? null}
                vonGarmin={garmin?.ftpWatts != null}
                einheiten={activities
                  .filter((a) => (a.normalizedWatts ?? a.avgWatts) != null)
                  .map((a) => ({
                    date: a.date,
                    title: a.title,
                    watts: (a.normalizedWatts ?? a.avgWatts) as number,
                    // null (Garmin) gilt als gemessen: Garmin liefert Watt nur
                    // mit echtem Messer. Nur ein ausdrueckliches false (Strava
                    // ohne Messer) ist eine Schaetzung.
                    gemessen: a.deviceWatts !== false,
                  }))}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Recovery</h2>
            <RecoveryPanel
              wellnessTrend={wellnessTrend}
              readinessSeries={readinessSeries}
              quellen={wellnessQuellen}
            />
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

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Kalendertage — fuer Datumsangaben ohne Uhrzeit (Aktivitaeten). */
function relativeTime(dateIso: string): string {
  const days = Math.floor((Date.now() - new Date(dateIso + "T12:00:00Z").getTime()) / 86_400_000);
  if (days <= 0) return "heute";
  if (days === 1) return "vor 1 Tag";
  return `vor ${days} Tagen`;
}

/**
 * Echte Zeitspanne — fuer den SYNC-Zeitpunkt.
 *
 * Die Kopfzeile sagte "Synced vor 1 Tag" und nahm dafuer das Datum der
 * neuesten AKTIVITAET. Das ist nicht der Sync: an einem Ruhetag stuende dort
 * "vor 3 Tagen", obwohl gerade eben synchronisiert wurde.
 */
function relativeSince(when: Date): string {
  const min = Math.max(0, Math.floor((Date.now() - when.getTime()) / 60_000));
  if (min < 60) return min <= 1 ? "gerade eben" : `vor ${min} Min`;
  const std = Math.floor(min / 60);
  if (std < 24) return std === 1 ? "vor 1 Std" : `vor ${std} Std`;
  const tage = Math.floor(std / 24);
  return tage === 1 ? "vor 1 Tag" : `vor ${tage} Tagen`;
}
