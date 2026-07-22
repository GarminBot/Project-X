// Weder Gewicht noch Ernährungs-Tracking sind in dieser Anbindung erfasst
// (health_metrics hat kein Gewichtsfeld, /ernaehrung ist eine eigene, davon
// unabhängige Foto-Analyse-Seite) — bewusst ehrliche Leerzustände statt
// erfundener Daten, wie überall sonst in der App (siehe CLAUDE.md).
import Link from "next/link";

export default function WeightNutritionPanel() {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-surface-border bg-surface p-5">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Weight Trend</span>
        <p className="py-8 text-center text-sm text-zinc-500">
          Noch keine Gewichtsmessungen. Sag deinem Coach im Chat dein Gewicht, oder verbinde eine smarte Waage
          (Withings, Garmin, Apple Health) — Einträge bauen den Trend ab jetzt auf.
        </p>
      </div>
      <div className="rounded-2xl border border-surface-border bg-surface p-4 text-center text-sm text-zinc-500">
        Noch keine Ernährungsdaten.{" "}
        <Link href="/ernaehrung" className="text-brand hover:underline">
          Mahlzeit per Foto analysieren lassen
        </Link>
        .
      </div>
    </div>
  );
}
