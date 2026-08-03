"use client";

import { useState, type ReactNode } from "react";
import { BarChart, Bar, LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceArea } from "recharts";

type WellnessDay = { date: string; hrv: number | null; sleepHours: number | null; bodyBattery: number | null };
type ReadinessPoint = { date: string; score: number | null };

function formatDateShort(iso: ReactNode): string {
  return new Date(String(iso) + "T12:00:00").toLocaleDateString("de-CH", { month: "short", day: "numeric" });
}

const TABS = [
  { key: "hrv", label: "HRV" },
  { key: "sleep", label: "Sleep" },
  // Dieselbe Zahl wie die Karte "Abweichung von deiner Norm" oben — deshalb
  // nicht mehr "Readiness", das war der Name der Dashboard-Kachel mit einer
  // anderen Rechnung.
  { key: "readiness", label: "Norm-Abweichung" },
] as const;

export default function RecoveryPanel({
  wellnessTrend,
  readinessSeries,
  healthSourceLabel,
}: {
  wellnessTrend: WellnessDay[];
  readinessSeries: ReadinessPoint[];
  healthSourceLabel: string | null;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("sleep");

  const hasHrv = wellnessTrend.some((d) => d.hrv != null);
  const hasSleep = wellnessTrend.some((d) => d.sleepHours != null);
  const hasReadiness = readinessSeries.some((d) => d.score != null);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-2xl border border-surface-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Wellness Trends</span>
          {healthSourceLabel && <span className="text-[11px] text-zinc-400">{healthSourceLabel.toUpperCase()}</span>}
        </div>
        <div className="mb-2 flex gap-1.5 text-xs">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-full px-2.5 py-1 font-medium ${
                tab === t.key ? "bg-brand text-brand-foreground" : "bg-zinc-900/5 text-zinc-500 dark:bg-white/5"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="h-52 w-full">
          {tab === "hrv" && (hasHrv ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={wellnessTrend} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 10 }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11 }} width={30} />
                <Tooltip
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                  labelFormatter={formatDateShort}
                />
                <Line type="monotone" dataKey="hrv" stroke="var(--brand)" strokeWidth={2} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState label="HRV" />
          ))}
          {tab === "sleep" && (hasSleep ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={wellnessTrend} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 10 }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11 }} width={30} unit="h" />
                <Tooltip
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                  labelFormatter={formatDateShort}
                  formatter={(v) => (typeof v === "number" ? `${v}h` : "—")}
                />
                <Bar dataKey="sleepHours" fill="#a855f7" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState label="Schlaf" />
          ))}
          {tab === "readiness" && (hasReadiness ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={readinessSeries} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 10 }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11 }} width={30} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                  labelFormatter={formatDateShort}
                />
                <Line type="monotone" dataKey="score" stroke="var(--brand)" strokeWidth={2} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState label="Readiness" />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-surface-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Abweichung von deiner Norm</span>
          {/*
            Hier stand nur die Quelle in Grossbuchstaben ("GARMIN") — direkt
            neben einer Kurve, die NICHT von Garmin kommt, sondern von uns aus
            deren Rohwerten gerechnet wird. Bei den Reitern darueber (HRV,
            Schlaf) ist die Quellenangabe richtig, hier war sie eine falsche
            Herkunftsbehauptung.
          */}
          {healthSourceLabel && (
            <span className="text-[11px] text-zinc-400">berechnet aus {healthSourceLabel}</span>
          )}
        </div>
        {hasReadiness ? (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={readinessSeries} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 10 }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11 }} width={30} domain={[0, 100]} />
                <ReferenceArea y1={0} y2={35} fill="#f43f5e" fillOpacity={0.08} />
                <ReferenceArea y1={35} y2={65} fill="#f59e0b" fillOpacity={0.08} />
                <ReferenceArea y1={65} y2={100} fill="#10b981" fillOpacity={0.08} />
                <Tooltip
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--surface-border)", borderRadius: 8, fontSize: 12 }}
                  labelFormatter={formatDateShort}
                />
                <Area type="monotone" dataKey="score" stroke="var(--brand)" fill="var(--brand)" fillOpacity={0.25} connectNulls />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState label="Recovery" />
        )}
      </div>
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return <div className="flex h-full items-center justify-center text-sm text-zinc-500">Keine {label}-Daten in diesem Zeitraum.</div>;
}
