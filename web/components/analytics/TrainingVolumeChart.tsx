"use client";

import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { WeekVolume } from "@/lib/analyticsShaping";

export default function TrainingVolumeChart({ weeks }: { weeks: WeekVolume[] }) {
  // "other" floss in hasData ein, wurde aber NIE gezeichnet und hatte keinen
  // Umschalter. An echten Daten verschwanden dadurch 2.3 h Fussball pro Woche
  // spurlos — die Woche sah leer aus, obwohl trainiert wurde. Jetzt eine
  // eigene Serie: alles, was weder Laufen noch Rad ist (Fussball, Kraft,
  // Yoga, Ski …).
  const [sports, setSports] = useState<{ ride: boolean; run: boolean; other: boolean }>({
    ride: true,
    run: true,
    other: true,
  });
  const hasData = weeks.some((w) => w.rideHours + w.runHours + w.otherHours > 0);

  const data = weeks.map((w) => ({
    label: w.label,
    ride: sports.ride ? w.rideHours : 0,
    run: sports.run ? w.runHours : 0,
    other: sports.other ? w.otherHours : 0,
  }));

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Trainingsumfang pro Woche</h2>
      </div>
      <div className="mb-3 flex items-center gap-2 text-xs">
        <span className="text-zinc-500">Sportarten:</span>
        {(["ride", "run", "other"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSports((prev) => ({ ...prev, [s]: !prev[s] }))}
            className={`rounded-full px-2.5 py-1 font-medium ${
              sports[s] ? "bg-brand text-brand-foreground" : "bg-zinc-900/5 text-zinc-500 dark:bg-white/5"
            }`}
          >
            {s === "ride" ? "Rad" : s === "run" ? "Laufen" : "Übrige"}
          </button>
        ))}
      </div>
      {!hasData ? (
        <p className="py-8 text-center text-sm text-zinc-500">Noch keine Trainings in diesem Zeitraum.</p>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11 }} width={30} unit="h" />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                formatter={(v) => (typeof v === "number" ? `${v}h` : "—")}
              />
              <Bar dataKey="run" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} name="Laufen" />
              <Bar dataKey="ride" stackId="a" fill="var(--brand)" radius={[0, 0, 0, 0]} name="Rad" />
              <Bar dataKey="other" stackId="a" fill="#a1a1aa" radius={[4, 4, 0, 0]} name="Übrige" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
