import { athleteProfile, nextWeekPlan, weekPlan, type PlannedWorkout } from "@/lib/mockdata";

export const metadata = { title: "Trainingsplan — AI-Coach" };

const statusStyle: Record<PlannedWorkout["status"], string> = {
  erledigt: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
  heute: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  geplant: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  angepasst: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

export default function PlanPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Trainingsplan</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Ziel: {athleteProfile.goal}. Der Plan passt sich automatisch an — an deine Erholung, dein
          Wetter und deinen Kalender.
        </p>
      </header>

      <PlanWeek title="Diese Woche (abgeschlossen)" plan={weekPlan} />
      <PlanWeek title="Nächste 7 Tage" plan={nextWeekPlan} />

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/40">
        <span className="font-semibold text-amber-800 dark:text-amber-400">
          Automatische Anpassung:
        </span>{" "}
        Dein Kalender zeigt am Samstag eine Geschäftsreise. Ich habe den lockeren Dauerlauf auf
        Freitag vorgezogen und den Samstag zum Reisetag gemacht. Der Longrun am Sonntag bleibt —
        pack die Laufschuhe ein, ich schicke dir eine Strecke vom Hotel aus.
      </div>
    </div>
  );
}

function PlanWeek({ title, plan }: { title: string; plan: PlannedWorkout[] }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">{title}</h2>
      <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        {plan.map((w) => (
          <li
            key={w.date}
            className="flex items-start gap-4 border-b border-zinc-100 px-4 py-3 last:border-0 dark:border-zinc-800"
          >
            <div className="w-10 shrink-0 pt-0.5 text-center">
              <div className="text-xs font-semibold uppercase text-zinc-500">{w.day}</div>
              <div className="text-xs text-zinc-400">{w.date.slice(8)}.</div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{w.title}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyle[w.status]}`}>
                  {w.status}
                </span>
              </div>
              {w.detail && <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{w.detail}</p>}
              {w.note && (
                <p className="mt-1 text-xs italic text-amber-700 dark:text-amber-400">💡 {w.note}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
