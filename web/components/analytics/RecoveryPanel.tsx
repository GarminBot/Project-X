"use client";

import { useState, type ReactNode } from "react";
import { BarChart, Bar, LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceArea } from "recharts";

type WellnessDay = {
  date: string;
  hrv: number | null;
  sleepHours: number | null;
  bodyBattery: number | null;
  /** Phasen in Stunden — siehe app/analytics/page.tsx, warum "wach" fehlt. */
  tiefH?: number | null;
  remH?: number | null;
  leichtH?: number | null;
  restH?: number | null;
  wachMin?: number | null;
  schlafScore?: number | null;
};

/**
 * Farben der Schlafphasen. Von tief (dunkel, gesaettigt) nach leicht (blass) —
 * die Reihenfolge im Balken ist damit auch ohne Legende ablesbar. "Ohne
 * Aufteilung" bleibt bewusst neutralgrau: es ist keine Phase, sondern der Rest,
 * den das Geraet nicht aufgeschluesselt hat.
 */
const PHASEN = [
  { key: "tiefH", label: "Tief", farbe: "#6d28d9" },
  { key: "remH", label: "REM", farbe: "#a855f7" },
  { key: "leichtH", label: "Leicht", farbe: "#c4b5fd" },
  { key: "restH", label: "ohne Aufteilung", farbe: "#d4d4d8" },
] as const;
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

/** Woher die Werte EINER Kurve stammen — siehe Kommentar unten. */
export type FeldQuelle = { quellen: string[]; unterdrueckt: number };

export default function RecoveryPanel({
  wellnessTrend,
  readinessSeries,
  quellen,
}: {
  wellnessTrend: WellnessDay[];
  readinessSeries: ReadinessPoint[];
  /**
   * Die Herkunft PRO KURVE, nicht ein Name für die ganze Karte.
   *
   * Diese Seite hat keinen Quellen-Umschalter und nutzt den feldweisen
   * Rückfall deshalb am stärksten: HRV kann von Polar kommen, während Schlaf
   * und Body Battery von Garmin stammen. Ein einzelnes Etikett über allen drei
   * Diagrammen wäre für mindestens eines davon schlicht falsch.
   */
  quellen: { hrv: FeldQuelle; sleep: FeldQuelle; bodyBattery: FeldQuelle };
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("sleep");

  const hasHrv = wellnessTrend.some((d) => d.hrv != null);
  const hasSleep = wellnessTrend.some((d) => d.sleepHours != null);
  // Nur aufteilen, wenn wirklich Phasen vorliegen. Sonst waere jeder Balken
  // ein einziges graues "ohne Aufteilung" — schlechter als der schlichte
  // Balken davor, und ein Geraet ohne Phasenmessung saehe defekt aus.
  const hatPhasen = wellnessTrend.some((d) => d.tiefH != null || d.remH != null || d.leichtH != null);
  // Der Reihe nach: wellnessTrend ist aufsteigend sortiert, die letzte Nacht
  // steht also am Ende.
  const letzteNacht = wellnessTrend.length > 0 ? wellnessTrend[wellnessTrend.length - 1] : null;
  const hasReadiness = readinessSeries.some((d) => d.score != null);

  // Die Norm-Abweichung rechnet aus HRV, Ruhepuls und Schlaf — sie hat keine
  // eigene Quelle, deshalb hier die der beiden gezeigten Kurven.
  const aktiv =
    tab === "hrv" ? quellen.hrv : tab === "sleep" ? quellen.sleep : { quellen: [], unterdrueckt: 0 };
  const rechenQuellen = [...new Set([...quellen.hrv.quellen, ...quellen.sleep.quellen])];

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-2xl border border-surface-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Wellness Trends</span>
          {aktiv.quellen.length > 0 && (
            <span className="text-[11px] text-zinc-400">{aktiv.quellen.join(" + ").toUpperCase()}</span>
          )}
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
                  formatter={(v, name) => [typeof v === "number" ? `${v} h` : "—", String(name)]}
                />
                {hatPhasen ? (
                  PHASEN.map((p, i) => (
                    <Bar
                      key={p.key}
                      dataKey={p.key}
                      name={p.label}
                      stackId="schlaf"
                      fill={p.farbe}
                      radius={i === PHASEN.length - 1 ? [2, 2, 0, 0] : undefined}
                    />
                  ))
                ) : (
                  <Bar dataKey="sleepHours" name="Schlaf" fill="#a855f7" radius={[2, 2, 0, 0]} />
                )}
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
        {tab === "sleep" && hatPhasen && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
            {PHASEN.map((p) => (
              <span key={p.key} className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm" style={{ background: p.farbe }} />
                {p.label}
              </span>
            ))}
            {/* Wachzeit steht daneben statt im Balken: sie ist Zeit im Bett,
                nicht Schlafzeit — gestapelt waere der Balken hoeher als die
                Stundenzahl auf dem Dashboard. */}
            {letzteNacht?.wachMin != null && <span>· wach {Math.round(letzteNacht.wachMin)} Min</span>}
            {letzteNacht?.schlafScore != null && <span>· Score {letzteNacht.schlafScore}</span>}
          </div>
        )}
        {/* Unterdrückte Tage sind KEINE Messlücke: die Werte liegen vor, sie
            stammen nur aus einer anderen Messung als die Reihe und werden
            deshalb nicht mitgerechnet (lib/healthMerge.ts). Ohne diesen Satz
            wäre das eine unerklärte Lücke im Diagramm. */}
        {aktiv.unterdrueckt > 0 && (
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
            {aktiv.unterdrueckt} {aktiv.unterdrueckt === 1 ? "Tag hat" : "Tage haben"} einen Wert von einem anderen
            Gerät. Er wird angezeigt, aber nicht in die Kurve gerechnet — zwei Messverfahren in einer Reihe ergeben
            keinen brauchbaren Vergleich.
          </p>
        )}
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
          {/* Die Norm-Abweichung rechnet aus HRV, Ruhepuls UND Schlaf — die
              können inzwischen aus verschiedenen Geräten stammen, deshalb alle
              beteiligten Quellen statt einer. */}
          {rechenQuellen.length > 0 && (
            <span className="text-[11px] text-zinc-400">berechnet aus {rechenQuellen.join(" + ")}</span>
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
