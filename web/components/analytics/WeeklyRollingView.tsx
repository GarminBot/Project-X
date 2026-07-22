import { formatPace, type WeeklyRollingStats } from "@/lib/analyticsShaping";

function Delta({ current, previous, unit, invert }: { current: number | null; previous: number | null; unit: string; invert?: boolean }) {
  if (current == null || previous == null || previous === 0) return <span className="text-zinc-400">–</span>;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return <span className="text-zinc-400">±0%</span>;
  const good = invert ? pct < 0 : pct > 0;
  return (
    <span className={good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
      {pct > 0 ? "+" : ""}
      {pct}
      {unit}
    </span>
  );
}

export default function WeeklyRollingView({ stats }: { stats: WeeklyRollingStats }) {
  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">Weekly Rolling View</h2>
      <p className="mb-4 text-xs text-zinc-500">Letzte 7 Tage vs. vorherige 7 Tage</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">{stats.sessions}</div>
          <div className="text-xs text-zinc-500">Sessions</div>
          <div className="text-[11px] text-zinc-400">war {stats.prevSessions}</div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">{stats.volumeHours}h</div>
          <div className="text-xs text-zinc-500">Volume</div>
          <div className="text-[11px]">
            war {stats.prevVolumeHours}h <Delta current={stats.volumeHours} previous={stats.prevVolumeHours} unit="%" />
          </div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">{stats.distanceKm}km</div>
          <div className="text-xs text-zinc-500">Distance</div>
          <div className="text-[11px]">
            war {stats.prevDistanceKm}km <Delta current={stats.distanceKm} previous={stats.prevDistanceKm} unit="%" />
          </div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">
            {stats.avgPaceMinPerKm != null ? formatPace(stats.avgPaceMinPerKm) : "—"}
          </div>
          <div className="text-xs text-zinc-500">Avg Pace</div>
          <div className="text-[11px]">
            war {stats.prevAvgPaceMinPerKm != null ? formatPace(stats.prevAvgPaceMinPerKm) : "—"}{" "}
            <Delta current={stats.avgPaceMinPerKm} previous={stats.prevAvgPaceMinPerKm} unit="%" invert />
          </div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">
            {stats.avgHr != null ? Math.round(stats.avgHr) : "—"}
            {stats.avgHr != null && <span className="text-sm font-normal text-zinc-400"> bpm</span>}
          </div>
          <div className="text-xs text-zinc-500">Avg HR</div>
          <div className="text-[11px] text-zinc-400">war {stats.prevAvgHr != null ? `${Math.round(stats.prevAvgHr)}bpm` : "—"}</div>
        </div>
      </div>
    </section>
  );
}
