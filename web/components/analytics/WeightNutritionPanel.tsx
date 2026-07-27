// Zeigt, was der Athlet TATSÄCHLICH erfasst hat.
//
// Vorher war diese Datei ein fest verdrahteter Leerzustand ganz ohne
// Datenanbindung: sie behauptete "Noch keine Ernährungsdaten", auch wenn
// Mahlzeiten in der Datenbank standen (live gemeldet — vier erfasste
// Mahlzeiten, Panel trotzdem leer). Und die Gewichts-Karte forderte auf, dem
// Coach das Gewicht zu sagen, obwohl es dafür gar kein Datenbankfeld gab.
import Link from "next/link";

export type WeightPoint = { date: string; weightKg: number };
export type NutritionDay = { date: string; calories: number; carbs: number; protein: number; fat: number; entries: number };

function Balken({ label, wert, ziel, einheit }: { label: string; wert: number; ziel?: number | null; einheit: string }) {
  const pct = ziel && ziel > 0 ? Math.min(100, Math.round((wert / ziel) * 100)) : wert > 0 ? 100 : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-zinc-500">{label}</span>
        <span>
          {Math.round(wert)}
          {einheit}
          {ziel ? (
            <span className="text-zinc-400">
              {" "}
              / {Math.round(ziel)}
              {einheit}
            </span>
          ) : null}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function WeightNutritionPanel({
  weights,
  nutritionDays,
  todayTarget,
}: {
  weights: WeightPoint[];
  nutritionDays: NutritionDay[];
  todayTarget: { calories: number; carbs: number; protein: number; fat: number } | null;
}) {
  const heute = nutritionDays[nutritionDays.length - 1];
  const tageMitDaten = nutritionDays.filter((d) => d.entries > 0);
  const schnitt =
    tageMitDaten.length > 0 ? Math.round(tageMitDaten.reduce((s, d) => s + d.calories, 0) / tageMitDaten.length) : null;
  const maxKcal = Math.max(1, ...nutritionDays.map((x) => x.calories));

  const min = weights.length > 0 ? Math.min(...weights.map((w) => w.weightKg)) : 0;
  const max = weights.length > 0 ? Math.max(...weights.map((w) => w.weightKg)) : 0;
  const spanne = Math.max(0.1, max - min);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-surface-border bg-surface p-5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Gewicht</span>
          {weights.length > 0 && (
            <span className="font-[family-name:var(--font-display)] text-xl font-medium">
              {weights[weights.length - 1].weightKg} kg
            </span>
          )}
        </div>
        {weights.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">
            Noch keine Gewichtsmessungen. Sag deinem Coach im Chat einfach dein Gewicht — er trägt es ein. Oder
            schick es über den Apple-Health-Kurzbefehl mit.
          </p>
        ) : (
          <div className="mt-3 flex h-16 items-end gap-1">
            {weights.map((w) => (
              <div key={w.date} className="flex-1" title={`${w.date}: ${w.weightKg} kg`}>
                <div
                  className="w-full rounded-t bg-brand/70"
                  style={{ height: `${Math.max(8, ((w.weightKg - min) / spanne) * 48 + 8)}px` }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-surface-border bg-surface p-5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Ernährung</span>
          <Link href="/ernaehrung" className="text-xs text-brand hover:underline">
            Zum Ernährungsspeicher →
          </Link>
        </div>

        {!heute || tageMitDaten.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">
            Noch keine Mahlzeiten erfasst.{" "}
            <Link href="/ernaehrung" className="text-brand hover:underline">
              Per Foto analysieren lassen
            </Link>{" "}
            — oder dem Coach im Chat einfach erzählen, was du gegessen hast.
          </p>
        ) : (
          <>
            <div className="mt-3 space-y-2">
              <Balken label="Kalorien heute" wert={heute.calories} ziel={todayTarget?.calories} einheit=" kcal" />
              <Balken label="Kohlenhydrate" wert={heute.carbs} ziel={todayTarget?.carbs} einheit=" g" />
              <Balken label="Protein" wert={heute.protein} ziel={todayTarget?.protein} einheit=" g" />
              <Balken label="Fett" wert={heute.fat} ziel={todayTarget?.fat} einheit=" g" />
            </div>
            <div className="mt-4 border-t border-surface-border pt-3">
              <div className="mb-2 text-xs text-zinc-500">
                Letzte 7 Tage · {tageMitDaten.length} {tageMitDaten.length === 1 ? "Tag" : "Tage"} erfasst
                {schnitt ? ` · Ø ${schnitt} kcal an diesen Tagen` : ""}
              </div>
              <div className="flex h-12 items-end gap-1">
                {nutritionDays.map((d) => (
                  <div key={d.date} className="flex-1" title={`${d.date}: ${Math.round(d.calories)} kcal`}>
                    <div
                      className={`w-full rounded-t ${d.entries > 0 ? "bg-brand/70" : "bg-zinc-200 dark:bg-zinc-800"}`}
                      style={{ height: `${Math.max(3, (d.calories / maxKcal) * 44)}px` }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
