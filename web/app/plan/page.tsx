import { mesocyclePhase, raceStatus, sportLabel, type RacePriority } from "@/lib/framework";
import { athleteProfile, nextWeekPlan, races, weekPlan, type PlannedWorkout } from "@/lib/mockdata";
import { getProfile } from "@/lib/profile";

export const metadata = { title: "Trainingsplan — AI-Coach" };

const statusStyle: Record<PlannedWorkout["status"], string> = {
  erledigt: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
  heute: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  geplant: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  angepasst: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

const priorityStyle: Record<RacePriority, string> = {
  A: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  B: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  C: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
};

export default async function PlanPage() {
  const { sport, level } = await getProfile();
  const phase = mesocyclePhase(athleteProfile.mesocycleWeek, level);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Trainingsplan</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Ziel: {athleteProfile.goal}. Der Plan passt sich automatisch an — an deine Erholung, dein
          Wetter und deinen Kalender.
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {sportLabel(sport)} · Zyklus-Woche {athleteProfile.mesocycleWeek}/4
            </span>
            <div className="text-lg font-semibold">{phase.label}</div>
          </div>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{phase.focus}</p>
      </section>

      <PlanWeek title="Diese Woche (abgeschlossen)" plan={weekPlan} />
      <PlanWeek title="Nächste 7 Tage" plan={nextWeekPlan} />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Saisonkalender — A-B-C-Wettkämpfe
        </h2>
        <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          {races.map((r) => {
            const { days, taper } = raceStatus(r, level, today);
            return (
              <li
                key={r.id}
                className="flex items-start justify-between gap-3 border-b border-zinc-100 px-4 py-3 last:border-0 dark:border-zinc-800"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${priorityStyle[r.priority]}`}>
                      {r.priority}
                    </span>
                  </div>
                  <div className="text-sm text-zinc-600 dark:text-zinc-400">
                    {r.date} · in {days} Tagen
                  </div>
                  {taper.phase !== "keiner" && (
                    <p className="mt-1 text-xs italic text-amber-700 dark:text-amber-400">💡 {taper.note}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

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
