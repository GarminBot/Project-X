"use client";

import { ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import type { DayLoad } from "@/lib/trainingLoad";

function formatDateShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { month: "short", day: "numeric" });
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { payload: DayLoad }[]; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl border border-surface-border bg-surface p-3 text-xs shadow-lg">
      <div className="mb-1 font-medium">{label ? formatDateShort(label) : ""}</div>
      <div style={{ color: "#0ea5e9" }}>Fitness (CTL): {d.ctl}</div>
      <div style={{ color: "#f43f5e" }}>Fatigue (ATL): {d.atl}</div>
      <div style={{ color: "var(--brand)" }}>Form (TSB): {d.tsb}</div>
      <div className="mt-1 text-zinc-500">Tageslast: {Math.round(d.load)}</div>
    </div>
  );
}

export default function PerformanceManagementChart({
  series,
}: {
  series: DayLoad[];
  thresholdPaceMinPerKm: number | null;
}) {
  const hasData = series.some((d) => d.load > 0);

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Performance Management</h2>
      </div>
      {!hasData ? (
        <p className="py-8 text-center text-sm text-zinc-500">Noch keine Aktivitäten, um Fitness/Fatigue/Form zu berechnen.</p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11 }} minTickGap={40} />
              <YAxis yAxisId="load" tick={{ fontSize: 11 }} width={40} />
              <YAxis yAxisId="tsb" orientation="right" tick={{ fontSize: 11 }} width={40} />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine yAxisId="tsb" y={0} stroke="#a855f7" strokeDasharray="4 4" strokeOpacity={0.6} />
              <Bar yAxisId="load" dataKey="load" fill="var(--surface-border)" radius={[2, 2, 0, 0]} barSize={3} />
              <Line yAxisId="load" type="monotone" dataKey="ctl" stroke="#0ea5e9" dot={false} strokeWidth={2} name="Fitness (CTL)" />
              <Line yAxisId="load" type="monotone" dataKey="atl" stroke="#f43f5e" dot={false} strokeWidth={2} name="Fatigue (ATL)" />
              <Line yAxisId="tsb" type="monotone" dataKey="tsb" stroke="var(--brand)" dot={false} strokeWidth={2} name="Form (TSB)" />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-zinc-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: "#0ea5e9" }} /> Fitness (CTL)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: "#f43f5e" }} /> Fatigue (ATL)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-brand" /> Form (TSB)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: "var(--surface-border)" }} /> Daily load
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
