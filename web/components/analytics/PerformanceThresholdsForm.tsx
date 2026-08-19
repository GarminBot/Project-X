"use client";

import { useState } from "react";
import { savePerformanceSettingsAction } from "@/lib/actions";
import type { PerformanceSettings } from "@/db/schema";
import { SCHWELLEN_GRENZEN, type SchwellenFeld } from "@/lib/thresholds";
import SubmitButton from "@/components/SubmitButton";

// min/max kommen aus SCHWELLEN_GRENZEN (lib/thresholds.ts) — damit meldet der
// Browser einen Tippfehler (50 statt 5.0 min/km) direkt am Feld, statt dass er
// stillschweigend in die Zonen und in jeden Coach-Prompt wandert. Der Riegel
// dahinter sitzt serverseitig in savePerformanceSettingsAction.
function NumberField({
  name,
  label,
  defaultValue,
  grenzen,
}: { name: string; label: string; defaultValue?: number; grenzen?: SchwellenFeld }) {
  const [min, max] = grenzen ? SCHWELLEN_GRENZEN[grenzen] : [undefined, undefined];
  return (
    <div>
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-zinc-500" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="number"
        step="any"
        min={min}
        max={max}
        defaultValue={defaultValue ?? ""}
        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
      />
    </div>
  );
}

export default function PerformanceThresholdsForm({ settings }: { settings: PerformanceSettings | null }) {
  const [showCustomZones, setShowCustomZones] = useState(
    Boolean(settings?.customZones?.ride?.z1Max || settings?.customZones?.run?.z1Max),
  );

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-5">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">Leistungsschwellen</h2>
      {/* Der Athlet muss hier nichts mehr wissen: leere Felder werden beim
          nächsten Sync selbst gefüllt (lib/thresholds.ts — erst aus dem
          Garmin-Profil, sonst geschätzt aus den eigenen Trainings). Was hier
          steht, hat also entweder er selbst oder seine Uhr bestimmt. */}
      <p className="mb-3 text-xs text-zinc-500">
        Kommen automatisch aus deinem Garmin-Profil — und wo Garmin nichts hergibt, aus deinen eigenen Trainings
        geschätzt. Du musst nichts eintragen, nur korrigieren, wenn du echte Testwerte hast. Watt-Felder bleiben
        leer, solange kein Leistungsmesser Daten liefert.
      </p>
      <form action={savePerformanceSettingsAction} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <NumberField name="ftpWatts" label="FTP (W) · Cycling" defaultValue={settings?.ftpWatts} grenzen="ftpWatts" />
          <NumberField name="lthrRide" label="LTHR (bpm) · Cycling" defaultValue={settings?.lthrRide} grenzen="lthrRide" />
          <NumberField name="lthrRun" label="LTHR (bpm) · Running" defaultValue={settings?.lthrRun} grenzen="lthrRun" />
          <NumberField name="strydCpWatts" label="Stryd CP (W) · Running" defaultValue={settings?.strydCpWatts} grenzen="strydCpWatts" />
          <NumberField name="thresholdPaceMinPerKm" label="Threshold pace (min/km) · Running" defaultValue={settings?.thresholdPaceMinPerKm} grenzen="thresholdPaceMinPerKm" />
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-500">
          <input type="checkbox" name="preferPowerTargets" defaultChecked={settings?.preferPowerTargets ?? false} className="accent-brand" />
          Auf der Uhr wenn möglich nach Watt trainieren (Rad: FTP, Lauf: Stryd CP) statt Puls/Pace
        </label>

        <button
          type="button"
          onClick={() => setShowCustomZones((v) => !v)}
          className="text-xs font-medium text-brand hover:underline"
        >
          {showCustomZones ? "Eigene Zonen ausblenden" : "Eigene Zonen anzeigen"}
        </button>

        {showCustomZones && (
          <div className="space-y-4 rounded-xl bg-zinc-900/[0.03] p-4 dark:bg-white/[0.03]">
            <p className="text-xs leading-relaxed text-zinc-500">
              Trag die Zonen-Obergrenzen aus deinem Labor-Report ein (Z5 ist alles über der Z4-Obergrenze). Diese
              ersetzen die %LTHR-abgeleiteten Zonen überall — Zonen-Charts, Today&apos;s Zones und Workout-Ziele. Feld
              leer lassen, um für diese Sportart bei %LTHR-Zonen zu bleiben.
            </p>
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-brand">Ride Zonen (bpm-Obergrenzen)</div>
              <div className="grid grid-cols-4 gap-2">
                <NumberField name="rideZ1Max" label="Z1 max" defaultValue={settings?.customZones?.ride?.z1Max} />
                <NumberField name="rideZ2Max" label="Z2 max" defaultValue={settings?.customZones?.ride?.z2Max} />
                <NumberField name="rideZ3Max" label="Z3 max" defaultValue={settings?.customZones?.ride?.z3Max} />
                <NumberField name="rideZ4Max" label="Z4 max" defaultValue={settings?.customZones?.ride?.z4Max} />
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-brand">Run Zonen (bpm-Obergrenzen)</div>
              <div className="grid grid-cols-4 gap-2">
                <NumberField name="runZ1Max" label="Z1 max" defaultValue={settings?.customZones?.run?.z1Max} />
                <NumberField name="runZ2Max" label="Z2 max" defaultValue={settings?.customZones?.run?.z2Max} />
                <NumberField name="runZ3Max" label="Z3 max" defaultValue={settings?.customZones?.run?.z3Max} />
                <NumberField name="runZ4Max" label="Z4 max" defaultValue={settings?.customZones?.run?.z4Max} />
              </div>
            </div>
          </div>
        )}

        <SubmitButton pendingText="Speichert…" className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90">
          Speichern
        </SubmitButton>
      </form>
    </section>
  );
}
