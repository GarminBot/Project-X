import Link from "next/link";
import { mesocyclePhase, nextRace, raceStatus, sportLabel } from "@/lib/framework";
import { activities, athleteProfile, healthDays, nextWeekPlan, races } from "@/lib/mockdata";
import { computeReadiness } from "@/lib/readiness";
import { getProfile } from "@/lib/profile";
import { getWeather } from "@/lib/weather";

export default async function Dashboard() {
  const weather = await getWeather();
  const { sport, level } = await getProfile();
  const today = healthDays[0];
  const todayWorkout = nextWeekPlan.find((w) => w.status === "heute");
  const weekKm = activities.reduce((s, a) => s + a.distanceKm, 0);

  const readiness = computeReadiness();
  const phase = mesocyclePhase(athleteProfile.mesocycleWeek, level);
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = nextRace(races, todayIso);
  const upcomingTaper = upcoming ? raceStatus(upcoming, level, todayIso) : undefined;

  // Für die Mini-Charts: älteste zuerst, heutiger Tag rechts.
  const week = [...healthDays].reverse();
  const hrvBars = week.map((d) => ({
    label: weekdayShort(d.date),
    value: d.hrv,
    tooltip: `${d.date}: HRV ${d.hrv} ms`,
  }));
  const kmBars = week.map((d) => {
    const km = activities.filter((a) => a.date === d.date).reduce((s, a) => s + a.distanceKm, 0);
    return { label: weekdayShort(d.date), value: km, tooltip: `${d.date}: ${km.toFixed(1)} km` };
  });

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
        <h1 className="mb-2 text-xl font-semibold">Guten Morgen, {athleteProfile.name}! 👋</h1>
        <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          Starker Longrun gestern — 9,2 km, dein längster Lauf bisher. Heute steht nur ein lockerer
          4-km-Regenerationslauf an.{" "}
          {hot
            ? `Es wird heiss (bis ${weather.maxTempC}°C): verschieb den Lauf auf den Abend und trink über den Tag verteilt mindestens 2 Liter.`
            : `Bei ${weather.maxTempC}°C Höchsttemperatur passt dein üblicher Abendlauf perfekt.`}{" "}
          Und: Am Samstag steht deine Geschäftsreise im Kalender — denk daran, die Laufschuhe
          einzupacken, damit der Sonntags-Longrun klappt.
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
            {sportLabel(sport)} · Zyklus-Woche {athleteProfile.mesocycleWeek}/4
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
          <span className="font-semibold text-rose-800 dark:text-rose-400">
            Taper — {upcoming.name}:
          </span>{" "}
          {upcomingTaper.taper.note}
        </section>
      )}

      {/* Kennzahlen */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Woche" value={`${weekKm.toFixed(1)} km`} sub={`Ziel: ${athleteProfile.weeklyGoalKm} km`} />
        <Stat label="Schlaf" value={`${today.sleepHours} h`} sub="letzte Nacht" />
        <Stat label="Ruhepuls" value={`${today.restingHr}`} sub="bpm · Garmin" />
        <Stat label="Body Battery" value={`${today.bodyBattery}`} sub="von 100" />
      </section>

      {/* Erholung & Belastung */}
      <section className="grid gap-3 md:grid-cols-3">
        <ReadinessCard readiness={readiness} />
        <MiniBars title="HRV-Trend" current={`${today.hrv} ms`} sub={`Baseline ${readiness.hrvBaseline.toFixed(0)} ms`} bars={hrvBars} />
        <MiniBars title="Belastung" current={`${weekKm.toFixed(1)} km`} sub="letzte 7 Tage" bars={kmBars} />
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Heutiges Training */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Heutiges Training
          </h2>
          {todayWorkout ? (
            <div>
              <div className="text-lg font-semibold">{todayWorkout.title}</div>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{todayWorkout.detail}</p>
              <Link
                href="/plan"
                className="mt-3 inline-block text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Ganzen Plan ansehen →
              </Link>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Heute ist Ruhetag.</p>
          )}
        </section>

        {/* Letzte Aktivitäten */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Letzte Aktivitäten
          </h2>
          <ul className="space-y-3">
            {activities.slice(0, 3).map((a) => (
              <li key={a.id} className="border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800">
                <div className="flex items-baseline justify-between">
                  <span className="font-medium">{a.title}</span>
                  <span className="text-xs text-zinc-500">{a.source}</span>
                </div>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">
                  {a.distanceKm} km · {a.durationMin} Min · Ø {a.avgHr} bpm
                </div>
                <p className="mt-1 text-xs italic text-emerald-700 dark:text-emerald-400">
                  Coach: {a.coachNote}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function weekdayShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short" }).slice(0, 2);
}

const readinessStyles = {
  bereit: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-500" },
  moderat: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400", bar: "bg-amber-500" },
  erholung: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-400", bar: "bg-rose-500" },
} as const;

function ReadinessCard({ readiness }: { readiness: ReturnType<typeof computeReadiness> }) {
  const style = readinessStyles[readiness.status];
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Readiness</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.chip}`}>{readiness.label}</span>
      </div>
      <div className="mt-1 text-2xl font-semibold">
        {readiness.score}
        <span className="text-sm font-normal text-zinc-400"> / 100</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${readiness.score}%` }} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">Coach: {readiness.note}</p>
    </div>
  );
}

function MiniBars({
  title,
  current,
  sub,
  bars,
}: {
  title: string;
  current: string;
  sub: string;
  bars: { label: string; value: number; tooltip: string }[];
}) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  const min = Math.min(...bars.map((b) => b.value));
  const span = max - min || 1;
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</span>
        <span className="text-xs text-zinc-400">{sub}</span>
      </div>
      <div className="mt-1 text-lg font-semibold">{current}</div>
      <div className="mt-3 flex h-12 items-end gap-1.5">
        {bars.map((b, i) => {
          const heightPct = 15 + ((b.value - min) / span) * 85;
          return (
            <div key={i} className="flex flex-1 flex-col items-center gap-1" title={b.tooltip}>
              <div
                className="w-full rounded-t bg-emerald-500/70 dark:bg-emerald-500/60"
                style={{ height: `${heightPct}%` }}
              />
              <span className="text-[10px] text-zinc-400">{b.label}</span>
            </div>
          );
        })}
      </div>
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
