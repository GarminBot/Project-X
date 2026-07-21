import Link from "next/link";
import { mesocyclePhase, nextRace, raceStatus, sportLabel } from "@/lib/framework";
import { requireUser } from "@/lib/auth";
import { generateWeekPlan } from "@/lib/planner";
import { computeReadiness } from "@/lib/readiness";
import { getActivities, getAthleteProfile, getHealthMetrics, getRaces } from "@/lib/repo";
import { getWeather } from "@/lib/weather";

export default async function Dashboard() {
  const user = await requireUser();
  const [profile, activities, healthDays, races] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivities(user.sub, 30),
    getHealthMetrics(user.sub, 7),
    getRaces(user.sub),
  ]);

  const weather = await getWeather(profile.city);
  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const plan = generateWeekPlan(profile.sport, profile.level, profile.mesocycleWeek);
  const todayWorkout = plan[0];
  const phase = mesocyclePhase(profile.mesocycleWeek, profile.level);

  const todayIso = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const sevenDaysAgoIso = sevenDaysAgo.toISOString().slice(0, 10);
  const weekKm = activities
    .filter((a) => a.date >= sevenDaysAgoIso)
    .reduce((s, a) => s + a.distanceKm, 0);

  const upcoming = nextRace(races, todayIso);
  const upcomingTaper = upcoming ? raceStatus(upcoming, profile.level, todayIso) : undefined;
  const today = healthDays[0];
  const latestActivity = activities[0];

  const hot = weather.maxTempC >= 27;

  return (
    <div className="space-y-6">
      {/* Tägliches Briefing */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900 dark:bg-emerald-950/40">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
          <span>Dein Briefing für heute</span>
          <span>
            {weather.tempC}°C · {weather.description}
            {weather.isMock ? " (Demo)" : ""}
          </span>
        </div>
        <h1 className="mb-2 text-xl font-semibold">Guten Morgen, {profile.name}! 👋</h1>
        <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          {latestActivity
            ? `Letztes Training: ${latestActivity.title} (${latestActivity.distanceKm} km) am ${latestActivity.date}. `
            : "Noch keine Trainings erfasst — verbinde Strava oder Garmin, damit ich deine Trainings sehen kann. "}
          Heute: {todayWorkout.title}
          {todayWorkout.detail ? ` — ${todayWorkout.detail}` : ""}.{" "}
          {hot
            ? `Es wird heiss (bis ${weather.maxTempC}°C): Training eher auf den Abend legen und über den Tag verteilt viel trinken.`
            : `Bei ${weather.maxTempC}°C Höchsttemperatur ist das Wetter kein Thema.`}
        </p>
        <Link
          href="/coach"
          className="mt-3 inline-block rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Mit dem Coach sprechen →
        </Link>
      </section>

      {/* Sportart & Zyklus-Phase */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {sportLabel(profile.sport)} · Zyklus-Woche {profile.mesocycleWeek}/4
          </span>
          <div className="text-lg font-semibold">{phase.label}</div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{phase.focus}</p>
        </div>
        <Link
          href="/profil"
          className="shrink-0 rounded-full border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-zinc-700 dark:text-zinc-400"
        >
          Profil ändern
        </Link>
      </section>

      {upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner" && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm dark:border-rose-900 dark:bg-rose-950/40">
          <span className="font-semibold text-rose-800 dark:text-rose-400">Taper — {upcoming.name}:</span>{" "}
          {upcomingTaper.taper.note}
        </section>
      )}

      {!profile.onboardingCompleted && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm dark:border-sky-900 dark:bg-sky-950/40">
          <span className="font-semibold text-sky-800 dark:text-sky-400">Fast fertig:</span>{" "}
          Schau kurz auf deinem <Link href="/profil" className="underline">Profil</Link> vorbei — trag dein Ziel
          ein und bestätige Sportart & Level, damit der Coach optimal für dich planen kann.
        </section>
      )}

      {/* Kennzahlen */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Woche" value={`${weekKm.toFixed(1)} km`} sub={profile.weeklyGoalKm ? `Ziel: ${profile.weeklyGoalKm} km` : "letzte 7 Tage"} />
        <Stat label="Schlaf" value={today?.sleepHours != null ? `${today.sleepHours} h` : "—"} sub="letzte Nacht" />
        <Stat label="Ruhepuls" value={today?.restingHr != null ? `${today.restingHr}` : "—"} sub="bpm" />
        <Stat label="Body Battery" value={today?.bodyBattery != null ? `${today.bodyBattery}` : "—"} sub="von 100" />
      </section>

      {/* Erholung */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <ReadinessCard readiness={readiness} />
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Heutiges Training */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Heutiges Training
          </h2>
          <div className="text-lg font-semibold">{todayWorkout.title}</div>
          {todayWorkout.detail && (
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{todayWorkout.detail}</p>
          )}
          <Link
            href="/plan"
            className="mt-3 inline-block text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Ganzen Plan ansehen →
          </Link>
        </section>

        {/* Letzte Aktivitäten */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Letzte Aktivitäten
          </h2>
          {activities.length > 0 ? (
            <ul className="space-y-3">
              {activities.slice(0, 3).map((a) => (
                <li key={a.id} className="border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium">{a.title}</span>
                    <span className="text-xs text-zinc-500">{a.source}</span>
                  </div>
                  <div className="text-sm text-zinc-600 dark:text-zinc-400">
                    {a.distanceKm} km · {a.durationMin} Min{a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-zinc-500">
              Noch keine Trainings.{" "}
              <Link href="/verbindungen" className="text-emerald-600 hover:underline dark:text-emerald-400">
                Strava oder Garmin verbinden
              </Link>
              , um deine Aktivitäten automatisch zu sehen.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const readinessStyles = {
  bereit: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-500" },
  moderat: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400", bar: "bg-amber-500" },
  erholung: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-400", bar: "bg-rose-500" },
} as const;

function ReadinessCard({ readiness }: { readiness: ReturnType<typeof computeReadiness> }) {
  const style = readinessStyles[readiness.status];
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Readiness</span>
        {readiness.hasData && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.chip}`}>{readiness.label}</span>
        )}
      </div>
      {readiness.hasData ? (
        <>
          <div className="mt-1 text-2xl font-semibold">
            {readiness.score}
            <span className="text-sm font-normal text-zinc-400"> / 100</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${readiness.score}%` }} />
          </div>
        </>
      ) : (
        <div className="mt-1 text-lg font-semibold text-zinc-400">Keine Daten</div>
      )}
      <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{readiness.note}</p>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      <div className="text-xs text-zinc-500">{sub}</div>
    </div>
  );
}
