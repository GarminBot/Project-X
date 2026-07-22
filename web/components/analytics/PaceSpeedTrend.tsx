"use client";

import { useState, type ReactNode } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatPace, type PacePoint } from "@/lib/analyticsShaping";

function formatDateShort(iso: ReactNode): string {
  return new Date(String(iso) + "T12:00:00").toLocaleDateString("de-CH", { month: "short", day: "numeric" });
}

export default function PaceSpeedTrend({ runPoints, ridePoints }: { runPoints: PacePoint[]; ridePoints: PacePoint[] }) {
  const [sport, setSport] = useState<"run" | "ride">("run");
  const points = sport === "run" ? runPoints : ridePoints;

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Pace / Speed Trend</span>
      </div>
      <div className="mb-2 flex gap-1.5 text-xs">
        {(["run", "ride"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSport(s)}
            className={`rounded-full px-2.5 py-1 font-medium capitalize ${
              sport === s ? "bg-brand text-brand-foreground" : "bg-zinc-900/5 text-zinc-500 dark:bg-white/5"
            }`}
          >
            {s === "run" ? "Run" : "Ride"}
          </button>
        ))}
      </div>
      {points.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">Keine Pace-Daten für {sport === "run" ? "Läufe" : "Rides"}.</p>
      ) : (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 10 }} minTickGap={40} />
              <YAxis reversed tick={{ fontSize: 10 }} width={36} tickFormatter={(v) => formatPace(v)} />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                labelFormatter={formatDateShort}
                formatter={(v) => (typeof v === "number" ? formatPace(v) : "—")}
              />
              <Line type="monotone" dataKey="paceMinPerKm" stroke="var(--brand)" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
