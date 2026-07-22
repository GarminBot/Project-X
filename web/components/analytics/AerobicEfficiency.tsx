"use client";

import { ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatPace, type EfficiencyPoint } from "@/lib/analyticsShaping";

export default function AerobicEfficiency({ runPoints, ridePoints }: { runPoints: EfficiencyPoint[]; ridePoints: EfficiencyPoint[] }) {
  const points = runPoints.length > 0 ? runPoints : ridePoints;
  const label = runPoints.length > 0 ? "Run" : "Ride";

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Aerobic Efficiency</span>
      {points.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">Keine Aktivitäten mit Puls UND Pace gleichzeitig.</p>
      ) : (
        <div className="mt-2 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" />
              <XAxis type="number" dataKey="avgHr" name="Ø HR" unit=" bpm" tick={{ fontSize: 10 }} domain={["dataMin - 5", "dataMax + 5"]} />
              <YAxis type="number" dataKey="paceMinPerKm" name="Pace" reversed tick={{ fontSize: 10 }} width={36} tickFormatter={formatPace} />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                formatter={(v, name) => (typeof v !== "number" ? "—" : name === "Pace" ? formatPace(v) : `${Math.round(v)} bpm`)}
              />
              <Scatter data={points} fill="var(--brand)" name={label} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
