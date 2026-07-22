import type { PerformanceSettings, ZoneCeilings } from "@/db/schema";

type HealthDay = { hrv: number | null; restingHr: number | null } | null;

// %LTHR-Standardbänder (Friel/Coggan-artig), falls keine eigenen
// Zonen-Obergrenzen hinterlegt sind.
const PCT_LTHR = { z1: 0.81, z2: 0.89, z3: 0.94, z4: 0.99 };

function deriveZones(lthr: number | undefined, custom: ZoneCeilings | undefined) {
  if (!lthr && !custom) return null;
  const z1 = custom?.z1Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z1) : undefined);
  const z2 = custom?.z2Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z2) : undefined);
  const z3 = custom?.z3Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z3) : undefined);
  const z4 = custom?.z4Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z4) : undefined);
  if (z1 == null || z2 == null || z3 == null || z4 == null) return null;
  return { z1, z2, z3, z4 };
}

function ZoneRow({ zones, isCustom }: { zones: { z1: number; z2: number; z3: number; z4: number }; isCustom: boolean }) {
  const bands = [
    { label: "Z1", range: `<${zones.z1} bpm` },
    { label: "Z2", range: `${zones.z1}-${zones.z2}` },
    { label: "Z3", range: `${zones.z2}-${zones.z3}` },
    { label: "Z4", range: `${zones.z3}-${zones.z4}` },
    { label: "Z5", range: `>${zones.z4} bpm` },
  ];
  return (
    <div className="grid grid-cols-5 gap-2">
      {bands.map((b) => (
        <div key={b.label} className="rounded-xl border border-surface-border p-2.5 text-center">
          <div className="text-[11px] font-medium text-zinc-500">{b.label}</div>
          <div className="mt-0.5 text-sm font-medium">{b.range}</div>
        </div>
      ))}
      <div className="col-span-5 -mt-1 text-right text-[10px] text-zinc-400">
        {isCustom ? "Custom lab zones" : ""}
      </div>
    </div>
  );
}

export default function TodaysZones({
  performanceSettings,
  healthToday,
}: {
  performanceSettings: PerformanceSettings | null;
  healthToday: HealthDay;
}) {
  const rideZones = deriveZones(performanceSettings?.lthrRide, performanceSettings?.customZones?.ride);
  const runZones = deriveZones(performanceSettings?.lthrRun, performanceSettings?.customZones?.run);
  const hasHealth = healthToday?.hrv != null || healthToday?.restingHr != null;

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Today&apos;s Zones</h2>
      </div>

      <div className="mb-4 flex items-center gap-2 text-sm">
        <span className="rounded-full bg-zinc-900/5 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
          {hasHealth ? "Angepasst" : "Normal"}
        </span>
        <span className="text-xs text-zinc-500">
          {hasHealth
            ? "Zonen basierend auf aktueller Erholung."
            : "Keine HRV- oder RHR-Messung für heute — Zonen unverändert."}
        </span>
      </div>

      {rideZones ? (
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium uppercase tracking-wide text-zinc-500">Heart Rate (Ride)</span>
            {performanceSettings?.lthrRide && <span className="text-zinc-400">LTHR {performanceSettings.lthrRide} bpm</span>}
          </div>
          <ZoneRow zones={rideZones} isCustom={Boolean(performanceSettings?.customZones?.ride?.z1Max)} />
        </div>
      ) : null}

      {runZones ? (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium uppercase tracking-wide text-zinc-500">Heart Rate (Run)</span>
            {performanceSettings?.lthrRun && <span className="text-zinc-400">LTHR {performanceSettings.lthrRun} bpm</span>}
          </div>
          <ZoneRow zones={runZones} isCustom={Boolean(performanceSettings?.customZones?.run?.z1Max)} />
        </div>
      ) : null}

      {!rideZones && !runZones && (
        <p className="text-sm text-zinc-500">
          Noch keine Schwellenpuls-Werte hinterlegt — trag FTP/LTHR unten bei „Performance thresholds&rdquo; ein, um Zonen zu sehen.
        </p>
      )}
    </section>
  );
}
