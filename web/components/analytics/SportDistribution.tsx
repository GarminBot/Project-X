"use client";

import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { WeekVolume } from "@/lib/analyticsShaping";

export default function SportDistribution({ weeks }: { weeks: WeekVolume[] }) {
  // `hasData` prüfte nur Rad und Laufen: eine Woche mit ausschliesslich
  // Fussball zeigte "Noch keine Trainings in diesem Zeitraum", obwohl
  // trainiert wurde. Jetzt zählt jede Sportart, und die übrigen sind eine
  // eigene Fläche statt unsichtbar.
  const hasData = weeks.some((w) => w.rideHours + w.runHours + w.otherHours > 0);

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Verteilung nach Sportart</span>
      {!hasData ? (
        <p className="py-10 text-center text-sm text-zinc-500">Noch keine Trainings in diesem Zeitraum.</p>
      ) : (
        <div className="mt-2 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weeks} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11 }} width={30} unit="h" />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                formatter={(v) => (typeof v === "number" ? `${v}h` : "—")}
              />
              <Area type="monotone" dataKey="runHours" stackId="1" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.5} name="Laufen" />
              <Area type="monotone" dataKey="rideHours" stackId="1" stroke="var(--brand)" fill="var(--brand)" fillOpacity={0.5} name="Rad" />
              <Area type="monotone" dataKey="otherHours" stackId="1" stroke="#a1a1aa" fill="#a1a1aa" fillOpacity={0.5} name="Übrige" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
