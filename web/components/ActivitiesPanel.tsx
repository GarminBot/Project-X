"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatTempo } from "@/lib/analyticsShaping";
import { classifySport } from "@/lib/trainingLoad";
import FormatierterText from "@/components/FormatierterText";

type Activity = {
  id: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  source: string;
  coachNote: string | null;
};

function weekdayShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short" }).slice(0, 2);
}

/**
 * Tempo lesbar — und in der Einheit, die zur Sportart passt.
 *
 * Vorher stand hier `toFixed(2) + " min/km"`: 6.49 min/km sind 6:29, wurden
 * aber als "6.49" gezeigt und von jedem Laeufer als 6:49 gelesen. Bei einer
 * Radfahrt kam "2.89 min/km" heraus statt 20.8 km/h — dieselbe Zahl, die
 * falsche Einheit. `formatPace` (lib/analyticsShaping.ts) existiert seit
 * langem genau dafuer, diese Stelle wurde nur nie umgestellt.
 */
function tempoText(a: Activity): string | null {
  const p = a.avgPaceMinPerKm;
  if (p == null || p <= 0) return null;
  // Jetzt ueber die gemeinsame Funktion: die eigene Rad-Weiche hier deckte
  // Schwimmen nicht ab und liess vor allem den Fall type='other' durch — in
  // Produktion liegt eine Radfahrt mit 28 km/h genau so vor, und die stand
  // hier als "2:08/km".
  return formatTempo(p, a.type);
}

// Kombiniert die "Belastung"-Grafik und die "Letzte Aktivitäten"-Liste in
// einer Client-Komponente, damit beide dasselbe Detail-Popup teilen können:
// ein Balken oder ein Listeneintrag anklicken zeigt alle wichtigen Daten zu
// dieser Einheit (oder allen Einheiten dieses Tages) und erlaubt, dem Coach
// direkt eine Frage dazu zu stellen (übergibt die Frage vorausgefüllt an
// /coach, damit der Athlet sie vor dem Senden noch anpassen kann).
export default function ActivitiesPanel({
  activities,
  last7Dates,
}: {
  activities: Activity[];
  last7Dates: string[];
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [detailActivity, setDetailActivity] = useState<Activity | null>(null);
  const [showAll, setShowAll] = useState(false);

  // BELASTUNG IST DAUER, NICHT DISTANZ.
  //
  // Die Grafik summierte Kilometer und hiess trotzdem "Belastung". An echten
  // Daten fielen dadurch zwei Fussballmatches (90 + 45 Min) als Null-Balken
  // heraus, obwohl sie in der Wochenkachel darueber (Stunden) korrekt zaehlten
  // — die Seite widersprach sich also selbst. Distanz ist ueber Sportarten
  // hinweg ohnehin nicht vergleichbar; genau deshalb ist auch das Wochenziel
  // laengst in Stunden.
  const minByDate = new Map<string, number>();
  for (const a of activities) minByDate.set(a.date, (minByDate.get(a.date) ?? 0) + a.durationMin);
  const values = last7Dates.map((d) => minByDate.get(d) ?? 0);
  const max = Math.max(...values, 1);
  const min = Math.min(...values.filter((v) => v > 0), 0);
  const span = max - min || 1;
  const latest = values[values.length - 1];

  const visibleActivities = showAll ? activities : activities.slice(0, 3);
  const activitiesForSelectedDate = selectedDate ? activities.filter((a) => a.date === selectedDate) : [];

  return (
    <>
      <div className="rounded-2xl border border-surface-border bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Belastung · Trainingsdauer</span>
          <span className="text-sm font-semibold">{latest ? `${Math.round(latest)} Min` : "—"}</span>
        </div>
        <div className="mt-3 flex h-14 items-end gap-0.5">
          {last7Dates.map((d, i) => {
            const v = values[i];
            return (
              <button
                key={d}
                type="button"
                title={`${d}: ${Math.round(v)} Min — anklicken für Details`}
                onClick={() => v > 0 && setSelectedDate(d)}
                disabled={v === 0}
                className="flex h-full flex-1 items-end disabled:cursor-default"
              >
                <div
                  className={`w-full rounded-t ${i === last7Dates.length - 1 ? "bg-brand" : "bg-brand/40"} ${v > 0 ? "hover:opacity-70" : ""}`}
                  style={{ height: v === 0 ? "2px" : `${15 + 85 * ((v - min) / span)}%` }}
                />
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex gap-0.5">
          {last7Dates.map((d) => (
            <span key={d} className="flex-1 text-center text-[10px] text-zinc-400">
              {weekdayShort(d)}
            </span>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-surface-border bg-surface p-5 md:col-span-2">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Letzte Aktivitäten</h2>
          {activities.length > 3 && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="text-xs text-brand hover:underline">
              {showAll ? "Weniger anzeigen" : `Alle anzeigen (${activities.length})`}
            </button>
          )}
        </div>
        {activities.length > 0 ? (
          <ul className="max-h-96 space-y-3 overflow-y-auto">
            {visibleActivities.map((a) => (
              <li key={a.id} className="border-b border-surface-border pb-3 last:border-0 last:pb-0">
                <button type="button" onClick={() => setDetailActivity(a)} className="w-full text-left">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium hover:text-brand">{a.title}</span>
                    <span className="text-xs text-zinc-500">{a.source}</span>
                  </div>
                  <div className="text-sm text-zinc-600 dark:text-zinc-400">
                    {a.date} · {a.distanceKm} km · {a.durationMin} Min{a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-sm text-zinc-500">Noch keine Trainings erfasst.</div>
        )}
      </section>

      {selectedDate && !detailActivity && (
        <DayModal
          date={selectedDate}
          activities={activitiesForSelectedDate}
          onClose={() => setSelectedDate(null)}
          onSelectActivity={setDetailActivity}
        />
      )}
      {detailActivity && (
        <ActivityDetailModal
          activity={detailActivity}
          onClose={() => {
            setDetailActivity(null);
            setSelectedDate(null);
          }}
        />
      )}
    </>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-[family-name:var(--font-display)] text-lg font-medium">{title}</h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200" aria-label="Schliessen">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function DayModal({
  date,
  activities,
  onClose,
  onSelectActivity,
}: {
  date: string;
  activities: Activity[];
  onClose: () => void;
  onSelectActivity: (a: Activity) => void;
}) {
  return (
    <ModalShell title={date} onClose={onClose}>
      <ul className="space-y-2">
        {activities.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onSelectActivity(a)}
              className="w-full rounded-xl border border-surface-border p-3 text-left text-sm hover:border-brand"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-medium">{a.title}</span>
                <span className="text-xs text-zinc-500">{a.source}</span>
              </div>
              <div className="text-zinc-600 dark:text-zinc-400">
                {a.distanceKm} km · {a.durationMin} Min{a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </ModalShell>
  );
}

function ActivityDetailModal({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");

  function askCoach() {
    const q = question.trim();
    if (!q) return;
    const prefill = `Bezogen auf mein Training am ${activity.date} ("${activity.title}", ${activity.distanceKm} km, ${activity.durationMin} Min${activity.avgHr ? `, Ø Puls ${activity.avgHr}` : ""}): ${q}`;
    router.push(`/coach?prefill=${encodeURIComponent(prefill)}`);
  }

  return (
    <ModalShell title={activity.title} onClose={onClose}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-zinc-500">Datum</dt>
        <dd>{activity.date}</dd>
        <dt className="text-zinc-500">Typ</dt>
        <dd>{activity.type}</dd>
        <dt className="text-zinc-500">Distanz</dt>
        <dd>{activity.distanceKm} km</dd>
        <dt className="text-zinc-500">Dauer</dt>
        <dd>{activity.durationMin} Min</dd>
        {activity.avgHr != null && (
          <>
            <dt className="text-zinc-500">Ø Puls</dt>
            <dd>{activity.avgHr} bpm</dd>
          </>
        )}
        {tempoText(activity) && (
          <>
            <dt className="text-zinc-500">{classifySport(activity.type) === "ride" ? "Ø Tempo" : "Ø Pace"}</dt>
            <dd>{tempoText(activity)}</dd>
          </>
        )}
        <dt className="text-zinc-500">Quelle</dt>
        <dd>{activity.source}</dd>
      </dl>

      {activity.coachNote && (
        <div className="mt-4 rounded-xl border border-brand/20 bg-brand/5 p-3 text-sm">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-brand">Rückmeldung vom Coach</p>
          <p className="whitespace-pre-wrap">
            <FormatierterText text={activity.coachNote} />
          </p>
        </div>
      )}

      <div className="mt-4 border-t border-surface-border pt-4">
        <label className="mb-1 block text-xs text-zinc-500">Frage zu dieser Einheit an den Coach</label>
        <div className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && askCoach()}
            placeholder="z.B. War das Tempo passend für meine Vorbereitung?"
            className="flex-1 rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={askCoach}
            disabled={!question.trim()}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-40"
          >
            Fragen
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
