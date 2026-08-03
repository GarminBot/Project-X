"use client";

import { useState } from "react";
import { formatPace, type ActivityLogGroup } from "@/lib/analyticsShaping";
import { classifySport } from "@/lib/trainingLoad";

const SOURCE_ICON: Record<string, string> = {
  Strava: "🟠",
  Garmin: "🔵",
  Whoop: "⚫",
  Oura: "⚪",
  "Apple Health": "🍎",
  // Von Hand nachgetragen (log_training) — ohne Eintrag hier stand die Zeile
  // ohne jedes Symbol da.
  Manuell: "✍️",
};

// Deutsch, wie der Rest der Oberflaeche — hier standen "Today"/"Yesterday"
// und englische Wochentage mitten in einer deutschen Seite.
function weekdayOrDate(iso: string): string {
  const d = new Date(iso + "T12:00:00");
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "heute";
  if (days === 1) return "gestern";
  if (days < 7) return d.toLocaleDateString("de-CH", { weekday: "long" });
  return d.toLocaleDateString("de-CH", { month: "short", day: "numeric" });
}

/** Tempo in der Einheit der Sportart — siehe components/ActivitiesPanel.tsx. */
function tempoText(type: string, paceMinPerKm: number | null): string | null {
  if (paceMinPerKm == null || paceMinPerKm <= 0) return null;
  if (classifySport(type) === "ride") return `${(60 / paceMinPerKm).toFixed(1)} km/h`;
  return formatPace(paceMinPerKm);
}

export default function ActivityLogPanel({ groups }: { groups: ActivityLogGroup[] }) {
  const [splitIds, setSplitIds] = useState<Set<string>>(new Set());
  const visible = groups.slice(0, 30);

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Recent Activities</h2>
      </div>
      <p className="mb-3 text-xs text-zinc-500">Provider-Duplikat entdeckt? Anklicken, um manuell zu trennen/zusammenzuführen.</p>

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-500">Noch keine Aktivitäten.</p>
      ) : (
        <ul className="max-h-[28rem] space-y-1 overflow-y-auto">
          {visible.map((group) => {
            const groupKey = group.activities.map((a) => a.id).join("-");
            const merged = group.sources.length > 1 && !splitIds.has(groupKey);
            const primary = group.activities[0];

            return (
              <li key={groupKey} className="flex items-center justify-between gap-3 border-b border-surface-border py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{primary.title}</span>
                    <span className="shrink-0 text-xs text-zinc-500">{weekdayOrDate(primary.date)}</span>
                  </div>
                  <div className="text-sm text-zinc-600 dark:text-zinc-400">
                    {primary.durationMin} Min · {primary.distanceKm} km
                    {primary.avgHr ? ` · ${primary.avgHr} bpm` : ""}
                    {/* toFixed(2) machte aus 6:29/km ein "6.49/km" — als "6:49"
                        lesbar und damit schlicht falsch. */}
                    {tempoText(primary.type, primary.avgPaceMinPerKm) ? ` · ${tempoText(primary.type, primary.avgPaceMinPerKm)}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {(merged ? group.sources : [primary.source]).map((s) => (
                    <span key={s} title={s} className="text-sm">
                      {SOURCE_ICON[s] ?? "●"}
                    </span>
                  ))}
                  {group.sources.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSplitIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(groupKey)) next.delete(groupKey);
                          else next.add(groupKey);
                          return next;
                        })
                      }
                      title={merged ? "Als separate Aktivitäten anzeigen" : "Als eine Aktivität zusammenführen"}
                      className="ml-1 rounded-full border border-surface-border px-2 py-0.5 text-[11px] text-zinc-500 hover:border-brand hover:text-brand"
                    >
                      {merged ? "Trennen" : "Merge"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
