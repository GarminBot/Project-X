// Keine unserer Quellen (Garmin, Strava) liefert aktuell Leistungsdaten
// (Watt) — deshalb bewusst ein ehrlicher Leerzustand statt einer Attrappe.
// Sobald ein Datenpfad für Power existiert, hier ansetzen (lib/trainingLoad.ts
// hat mit ftpWatts/strydCpWatts schon die nötigen Schwellenwerte vorbereitet).
export default function PowerProfile() {
  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Power Profile</span>
      <p className="py-10 text-center text-sm text-zinc-500">
        Keine Leistungsdaten verbunden. Garmin/Strava liefern hier aktuell keine Watt-Werte — ein Gerät mit
        Leistungsmesser wäre nötig.
      </p>
    </div>
  );
}
