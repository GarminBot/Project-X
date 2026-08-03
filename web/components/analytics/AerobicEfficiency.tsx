"use client";

import { useState } from "react";
import { ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatPace, type EfficiencyPoint } from "@/lib/analyticsShaping";

export default function AerobicEfficiency({ runPoints, ridePoints }: { runPoints: EfficiencyPoint[]; ridePoints: EfficiencyPoint[] }) {
  // Vorher: `runPoints.length > 0 ? runPoints : ridePoints` — ohne Umschalter.
  // An echten Daten waren dadurch 17 Rad-Punkte DAUERHAFT unerreichbar, weil
  // es 20 Lauf-Punkte gab. Jetzt waehlbar; Startwert ist die Sportart mit
  // Daten.
  const [sport, setSport] = useState<"run" | "ride">(runPoints.length > 0 || ridePoints.length === 0 ? "run" : "ride");
  const points = sport === "run" ? runPoints : ridePoints;
  const wert = (v: number) => (sport === "ride" ? `${(60 / v).toFixed(1)} km/h` : formatPace(v));

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Aerobe Effizienz</span>
        <div className="flex gap-1.5 text-xs">
          {(["run", "ride"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSport(s)}
              className={`rounded-full px-2.5 py-1 font-medium ${
                sport === s ? "bg-brand text-brand-foreground" : "bg-zinc-900/5 text-zinc-500 dark:bg-white/5"
              }`}
            >
              {s === "run" ? "Laufen" : "Rad"}
            </button>
          ))}
        </div>
      </div>
      {points.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">
          Keine {sport === "run" ? "Läufe" : "Radfahrten"} mit Puls UND Tempo gleichzeitig.
        </p>
      ) : (
        <div className="mt-2 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" />
              <XAxis type="number" dataKey="avgHr" name="Ø Puls" unit=" bpm" tick={{ fontSize: 10 }} domain={["dataMin - 5", "dataMax + 5"]} />
              <YAxis type="number" dataKey="paceMinPerKm" name="Tempo" reversed tick={{ fontSize: 10 }} width={52} tickFormatter={wert} />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                formatter={(v, name) => (typeof v !== "number" ? "—" : name === "Tempo" ? wert(v) : `${Math.round(v)} bpm`)}
              />
              <Scatter data={points} fill="var(--brand)" name={sport === "run" ? "Laufen" : "Rad"} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
