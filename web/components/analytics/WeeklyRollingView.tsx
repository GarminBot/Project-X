import { formatPace, type SportRollingRow, type WeeklyRollingStats } from "@/lib/analyticsShaping";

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

// Beim Rad ist min/km unbrauchbar — dort gehört km/h hin. Dieselbe Zahl, nur
// so gelesen, wie der Sport sie misst.
function tempoLabel(bucket: SportRollingRow["bucket"]): string {
  return bucket === "ride" ? "Ø Tempo" : "Ø Pace";
}

function tempoWert(bucket: SportRollingRow["bucket"], minPerKm: number | null): string {
  if (minPerKm == null || minPerKm <= 0) return "—";
  if (bucket === "ride") return `${Math.round((60 / minPerKm) * 10) / 10} km/h`;
  return `${formatPace(minPerKm)}/km`;
}

export default function WeeklyRollingView({ stats }: { stats: WeeklyRollingStats }) {
  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">Weekly Rolling View</h2>
      <p className="mb-4 text-xs text-zinc-500">Letzte 7 Tage vs. vorherige 7 Tage</p>

      {/* Gesamt: nur die Werte, die über Sportarten hinweg überhaupt Sinn
          ergeben. Distanz und Pace stehen bewusst NICHT mehr hier — 91 km aus
          33 km Laufen plus 59 km Rad sind keine Aussage, und eine gemittelte
          Pace über beides war schlicht falsch (sie zeigte die Radausfahrt als
          "2:53/km"). Beides steht jetzt pro Sportart darunter. */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">{stats.sessions}</div>
          <div className="text-xs text-zinc-500">Einheiten</div>
          <div className="text-[11px] text-zinc-400">war {stats.prevSessions}</div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">{stats.volumeHours}h</div>
          <div className="text-xs text-zinc-500">Trainingszeit</div>
          <div className="text-[11px]">
            war {stats.prevVolumeHours}h <Delta current={stats.volumeHours} previous={stats.prevVolumeHours} unit="%" />
          </div>
        </div>
        <div>
          <div className="font-[family-name:var(--font-display)] text-2xl font-medium">
            {stats.avgHr != null ? Math.round(stats.avgHr) : "—"}
            {stats.avgHr != null && <span className="text-sm font-normal text-zinc-400"> bpm</span>}
          </div>
          <div className="text-xs text-zinc-500">Ø Puls</div>
          <div className="text-[11px] text-zinc-400">war {stats.prevAvgHr != null ? `${Math.round(stats.prevAvgHr)} bpm` : "—"}</div>
        </div>
      </div>

      {stats.perSport.length > 0 && (
        <div className="mt-5 space-y-3 border-t border-surface-border pt-4">
          {stats.perSport.map((row) => (
            <div key={row.bucket} className="grid grid-cols-2 items-baseline gap-3 sm:grid-cols-4">
              <div className="text-sm font-medium">{row.label}</div>
              <div>
                <div className="text-sm">
                  {row.sessions}× · {row.volumeHours}h
                </div>
                <div className="text-[11px] text-zinc-400">
                  war {row.prevSessions}× · {row.prevVolumeHours}h
                </div>
              </div>
              <div>
                <div className="text-sm">{row.distanceKm > 0 ? `${row.distanceKm} km` : "—"}</div>
                <div className="text-[11px]">
                  {row.prevDistanceKm > 0 ? `war ${row.prevDistanceKm} km ` : ""}
                  <Delta current={row.distanceKm} previous={row.prevDistanceKm} unit="%" />
                </div>
              </div>
              <div>
                <div className="text-sm">{tempoWert(row.bucket, row.avgPaceMinPerKm)}</div>
                <div className="text-[11px] text-zinc-400">
                  {tempoLabel(row.bucket)}
                  {row.prevAvgPaceMinPerKm != null ? ` · war ${tempoWert(row.bucket, row.prevAvgPaceMinPerKm)}` : ""}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
