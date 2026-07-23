import { redirect } from "next/navigation";
import { raceStatus, sportLabel, type RacePriority } from "@/lib/framework";
import { requireUser } from "@/lib/auth";
import {
  clearCustomPlanAction,
  pushWorkoutToWatchAction,
  regeneratePlanNowAction,
  removeWorkoutFromWatchAction,
} from "@/lib/actions";
import { getExtendedPlan } from "@/lib/plan";
import type { PlanDay } from "@/lib/planner";
import { getAthleteProfile, getRaces } from "@/lib/repo";
import SubmitButton from "@/components/SubmitButton";

export const metadata = { title: "Trainingsplan — AI-Coach" };

const statusStyle: Record<PlanDay["status"], string> = {
  heute: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  geplant: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
};

const priorityStyle: Record<RacePriority, string> = {
  A: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  B: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  C: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
};

export default async function PlanPage() {
  const user = await requireUser();
  const [profile, races] = await Promise.all([getAthleteProfile(user.sub), getRaces(user.sub)]);

  if (profile.onboardingCompleted && !profile.coachIntroCompleted) {
    redirect("/kennenlernen");
  }

  const today = new Date().toISOString().slice(0, 10);
  const { plan, roughPlan, macroOutlook, isCustom, source, currentPhase: phase } = await getExtendedPlan(user.sub, profile);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Trainingsplan</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {profile.goal ? `Ziel: ${profile.goal}. ` : ""}
          {isCustom
            ? `Eigener Phasenplan${source ? ` aus ${source}` : ""} — nicht der generierte Standardplan.`
            : `Generiert aus dem Trainings-Wissenschafts-Framework für ${sportLabel(profile.sport)} auf Level ${profile.level}.`}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <form action={regeneratePlanNowAction}>
            <SubmitButton
              pendingText="Wird angestossen…"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90 disabled:opacity-60"
            >
              Plan jetzt mit dem Coach abgleichen
            </SubmitButton>
          </form>
          {isCustom && (
            <form action={clearCustomPlanAction}>
              <button type="submit" className="text-xs text-zinc-500 underline hover:text-brand">
                Zurück zum generierten Standard-Plan
              </button>
            </form>
          )}
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">
          Erstellt den Plan komplett neu aus allem, was der Coach über dich weiss (Profil, Gedächtnis, Trainings,
          Gesundheitsdaten, Wettkämpfe) — läuft im Hintergrund, dauert ca. 30–60 Sekunden. Ergebnis erscheint hier
          oben, sobald fertig (Seite neu laden).
        </p>

        {/* Macht JEDEN Regenerierungs-Versuch sichtbar (aus /profil oder dem
            Chat-Tool) — vorher war ein Fehlschlag nur sichtbar, wenn das
            Modell ihn zufällig im Chat konkret weitergab. */}
        {profile.planLastRegenerationError ? (
          <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
            ⚠️ Letzter Aktualisierungsversuch ({formatRelativeTime(profile.planLastRegeneratedAt)}) ist fehlgeschlagen:{" "}
            {profile.planLastRegenerationError}
          </p>
        ) : profile.planLastRegeneratedAt ? (
          <p className="mt-2 text-xs text-zinc-400">
            ✓ Zuletzt vom Coach aktualisiert: {formatRelativeTime(profile.planLastRegeneratedAt)}
          </p>
        ) : (
          <p className="mt-2 text-xs text-zinc-400">
            Dieser Plan wurde noch nie vom Coach automatisch neu erstellt — es gilt der generierte Standardplan.
          </p>
        )}
      </header>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {sportLabel(profile.sport)}
              {profile.planPhaseLabel ? "" : ` · Zyklus-Woche ${profile.mesocycleWeek}/4`}
            </span>
            <div className="text-lg font-semibold">{phase.label}</div>
          </div>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{phase.focus}</p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Nächste 7 Tage</h2>
          <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand">genau</span>
        </div>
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

                {/* Watch-Status NUR wenn der Coach diese Einheit als
                    strukturiertes Uhr-Workout vorgesehen hat — nie pauschal,
                    z.B. ein fest verankertes Vereinstraining bekommt hier
                    keinen Badge/Button. "Auf der Uhr" steht nur, wenn der
                    Push tatsächlich erfolgreich war (watchStatus "pushed"). */}
                {w.watchEligible && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {w.watchStatus === "pushed" ? (
                      <>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          ⌚ Auf der Uhr
                        </span>
                        {w.watchPushError && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400">
                            Entfernen fehlgeschlagen: {w.watchPushError}
                          </span>
                        )}
                        {w.id && (
                          <>
                            <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                              <button type="submit" className="text-[11px] text-zinc-500 underline hover:text-brand">
                                Erneut pushen
                              </button>
                            </form>
                            <form action={removeWorkoutFromWatchAction.bind(null, w.id)}>
                              <button type="submit" className="text-[11px] text-zinc-500 underline hover:text-brand">
                                Von der Uhr entfernen
                              </button>
                            </form>
                          </>
                        )}
                      </>
                    ) : w.watchStatus === "push_failed" ? (
                      <>
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
                          ⚠️ Push fehlgeschlagen
                        </span>
                        {w.watchPushError && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400">{w.watchPushError}</span>
                        )}
                        {w.id && (
                          <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                            <button type="submit" className="text-[11px] text-brand underline hover:opacity-80">
                              Erneut versuchen
                            </button>
                          </form>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          Bereit für die Uhr
                        </span>
                        {w.id && (
                          <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                            <button type="submit" className="text-[11px] text-brand underline hover:opacity-80">
                              Jetzt auf die Uhr pushen
                            </button>
                          </form>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {roughPlan.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Tage 8–14</h2>
            <span className="rounded-full bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
              grob · noch nicht auf der Uhr
            </span>
          </div>
          <ul className="overflow-hidden rounded-2xl border border-dashed border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {roughPlan.map((w) => (
              <li
                key={w.date}
                className="flex items-start gap-4 border-b border-dashed border-zinc-100 px-4 py-3 text-zinc-600 last:border-0 dark:border-zinc-800 dark:text-zinc-400"
              >
                <div className="w-10 shrink-0 pt-0.5 text-center">
                  <div className="text-xs font-semibold uppercase text-zinc-400">{w.day}</div>
                  <div className="text-xs text-zinc-400">{w.date.slice(8)}.</div>
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{w.title}</span>
                  {w.detail && <p className="mt-0.5 text-sm">{w.detail}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {macroOutlook.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Ausblick bis 4 Wochen</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {macroOutlook.map((w) => (
              <li
                key={w.weekOffset}
                className="rounded-xl border border-dashed border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  {w.weekOffset === 0 ? "Diese Woche" : `In ${w.weekOffset} Woche${w.weekOffset > 1 ? "n" : ""}`}
                </div>
                <div className="font-medium">{w.label}</div>
                <p className="mt-0.5 text-xs text-zinc-500">{w.focus}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {races.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Saisonkalender — A-B-C-Wettkämpfe
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {races.map((r) => {
              const { days, taper } = raceStatus(r, profile.level, today);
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
      )}
    </div>
  );
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return "nie";
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tag${days > 1 ? "en" : ""}`;
}
