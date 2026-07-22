import type { HeatmapCell } from "@/lib/analyticsShaping";

const LEVEL_CLASS = [
  "bg-zinc-100 dark:bg-zinc-800",
  "bg-brand/25",
  "bg-brand/50",
  "bg-brand/75",
  "bg-brand",
];

const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

export default function ConsistencyHeatmap({ columns }: { columns: HeatmapCell[][] }) {
  const hasData = columns.some((col) => col.some((c) => c.level > 0));
  const monthLabels: { index: number; label: string }[] = [];
  let lastMonth = "";
  columns.forEach((col, i) => {
    const month = new Date(col[0].date + "T12:00:00").toLocaleDateString("de-CH", { month: "short" });
    if (month !== lastMonth) {
      monthLabels.push({ index: i, label: month });
      lastMonth = month;
    }
  });

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">Consistency Heatmap</h2>
      {!hasData ? (
        <p className="py-6 text-center text-sm text-zinc-500">Noch keine Trainings in diesem Zeitraum.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="inline-block min-w-full">
            <div className="mb-1 flex gap-[3px] pl-8 text-[10px] text-zinc-400">
              {columns.map((_, i) => {
                const m = monthLabels.find((ml) => ml.index === i);
                return (
                  <div key={i} className="w-[14px]">
                    {m?.label}
                  </div>
                );
              })}
            </div>
            <div className="flex gap-1">
              <div className="flex w-8 flex-col gap-[3px] text-[10px] text-zinc-400">
                {WEEKDAY_LABELS.map((l, i) => (
                  <div key={i} className="h-[14px] leading-[14px]">
                    {l}
                  </div>
                ))}
              </div>
              <div className="flex gap-[3px]">
                {columns.map((col, i) => (
                  <div key={i} className="flex flex-col gap-[3px]">
                    {col.map((cell) => (
                      <div
                        key={cell.date}
                        title={`${cell.date}: ${cell.minutes} Min`}
                        className={`h-[14px] w-[14px] rounded-sm ${LEVEL_CLASS[cell.level]}`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2 flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
              <span>Less</span>
              {LEVEL_CLASS.map((c, i) => (
                <span key={i} className={`h-[10px] w-[10px] rounded-sm ${c}`} />
              ))}
              <span>More</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
