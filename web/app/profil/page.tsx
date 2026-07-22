import {
  getCocktail,
  hasStrengthSlot,
  LEVELS,
  raceStatus,
  SPORTS,
  mesocyclePhase,
  type RacePriority,
} from "@/lib/framework";
import { requireUser } from "@/lib/auth";
import { getAthleteProfile, getConnections, getRaces } from "@/lib/repo";
import { resetCoachKnowledgeAction, updateMorningBriefingAction, updateProfile, updateTrainingHistoryAction } from "@/lib/actions";
import ResetCoachButton from "@/components/ResetCoachButton";

export const metadata = { title: "Profil — AI-Coach" };

const priorityStyle: Record<RacePriority, string> = {
  A: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  B: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  C: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
};

export default async function ProfilPage() {
  const user = await requireUser();
  const profile = await getAthleteProfile(user.sub);
  const races = await getRaces(user.sub);
  const connections = await getConnections(user.sub);
  const hasMessenger = connections.some((c) => c.provider === "telegram" || c.provider === "whatsapp");
  const cocktail = getCocktail(profile.sport, profile.level);
  const phase = mesocyclePhase(profile.mesocycleWeek, profile.level);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Profil</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Sportart und Level bestimmen, wie dein Coach Zonen, Trainingsinhalte, Tapering und Ernährung
          herleitet — basierend auf dem{" "}
          <a
            href="https://github.com/GarminBot/Project-X/blob/main/docs/TRAININGSWISSENSCHAFT.md"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-emerald-600 dark:hover:text-emerald-400"
          >
            Trainings-Wissenschafts-Framework
          </a>
          .
        </p>
      </header>

      <form action={updateProfile} className="space-y-6">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Sportart
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SPORTS.map((s) => (
              <label
                key={s.id}
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-zinc-200 p-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
              >
                <input
                  type="radio"
                  name="sport"
                  value={s.id}
                  defaultChecked={s.id === profile.sport}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  {s.label}
                  {s.evidenceNote && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">•</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Level</legend>
          <div className="space-y-2">
            {LEVELS.map((l) => (
              <label
                key={l.id}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 p-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
              >
                <input
                  type="radio"
                  name="level"
                  value={l.id}
                  defaultChecked={l.id === profile.level}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  <span className="font-medium">{l.label}</span>
                  <span className="block text-xs text-zinc-500">{l.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Über dich
          </legend>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Saisonziel</label>
            <input
              name="goal"
              defaultValue={profile.goal}
              placeholder="z.B. 10 km unter 55 Minuten bis Ende September"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-500">Wohnort (für Wetter)</label>
              <input
                name="city"
                defaultValue={profile.city}
                placeholder="Zürich"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-500">Wochenziel (km)</label>
              <input
                name="weeklyGoalKm"
                type="number"
                min={0}
                defaultValue={profile.weeklyGoalKm}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Rahmenbedingungen (optional)</label>
            <textarea
              name="constraints"
              defaultValue={profile.constraints}
              rows={2}
              placeholder="z.B. Bürojob, wenig Zeit unter der Woche, Knie war früher empfindlich"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Vorlieben (optional)</label>
            <textarea
              name="preferences"
              defaultValue={profile.preferences}
              rows={2}
              placeholder="z.B. lieber abends, keine Intervalle auf der Bahn"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
        </fieldset>

        <button
          type="submit"
          className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Übernehmen
        </button>
      </form>

      <section className="rounded-2xl border border-surface-border bg-surface p-5">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Trainingshistorie & Methodik
        </h2>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          Das, was der Coach über dein bisheriges Training und deine Methodik-Präferenz weiss. Du kannst
          das jederzeit ergänzen — neue Angaben kommen dazu, nichts geht verloren.
        </p>
        {profile.trainingHistoryNotes && (
          <div className="mb-3 max-h-40 overflow-y-auto rounded-xl border border-surface-border bg-background p-3 text-xs whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">
            {profile.trainingHistoryNotes}
          </div>
        )}
        <form action={updateTrainingHistoryAction} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Etwas ergänzen (optional)</label>
            <textarea
              name="trainingHistoryText"
              rows={3}
              placeholder="z.B. Ich habe jetzt eine 10-km-Anmeldung, will ab jetzt strukturierter trainieren…"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Oder neuen Plan/PDF hochladen (optional)</label>
            <input
              type="file"
              name="historyFile"
              accept="application/pdf"
              className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-foreground hover:file:opacity-90 dark:text-zinc-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Bevorzugte Trainingsmethodik (optional)</label>
            <textarea
              name="methodologyPreference"
              defaultValue={profile.methodologyPreference}
              rows={2}
              placeholder="z.B. Am liebsten polarisiert, dazu 1-2x/Woche Velo statt zusätzlichem Laufen"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90"
          >
            Speichern
          </button>
        </form>
        <div className="mt-4 border-t border-surface-border pt-4">
          <p className="mb-2 text-xs text-zinc-500">
            Willst du, dass der Coach dich komplett neu kennenlernt?
          </p>
          <ResetCoachButton action={resetCoachKnowledgeAction} />
        </div>
      </section>

      <section className="rounded-2xl border border-surface-border bg-surface p-5">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Proaktives Morgen-Briefing
        </h2>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          Statt selbst auf dem Dashboard nachzuschauen: der Coach schickt dir jeden Morgen von sich aus
          eine kurze Nachricht — gestriges Training eingeordnet, heutige Empfehlung, Wetter.
          {!hasMessenger && (
            <>
              {" "}
              Dafür brauchst du{" "}
              <a href="/verbindungen" className="text-brand underline">
                Telegram oder WhatsApp
              </a>{" "}
              verbunden.
            </>
          )}
        </p>
        <form action={updateMorningBriefingAction} className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="morningBriefingEnabled"
              defaultChecked={profile.morningBriefingEnabled}
              disabled={!hasMessenger}
              className="accent-brand"
            />
            Aktivieren
          </label>
          <label className="flex items-center gap-2 text-zinc-500">
            Uhrzeit
            <input
              type="time"
              name="morningBriefingTime"
              defaultValue={profile.morningBriefingTime}
              disabled={!hasMessenger}
              className="rounded-lg border border-surface-border bg-background px-2 py-1"
            />
          </label>
          <button
            type="submit"
            disabled={!hasMessenger}
            className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Speichern
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Was das für dich bedeutet
        </h2>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-zinc-500">Aktuelle Zyklus-Phase</dt>
            <dd className="font-medium">{phase.label}</dd>
            <dd className="text-xs text-zinc-500">{phase.focus}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Primärer Test (KPI)</dt>
            <dd className="font-medium">{cocktail.kpi}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">LIT-Fokus</dt>
            <dd className="font-medium">{cocktail.lit}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">HIT-Fokus</dt>
            <dd className="font-medium">{cocktail.hit}</dd>
          </div>
          {hasStrengthSlot(profile.sport) && (
            <div className="sm:col-span-2">
              <dt className="text-zinc-500">Kraft-Slot</dt>
              <dd className="font-medium">
                {profile.level === "einsteiger"
                  ? "1–2×/Woche Eigengewicht/GPP, Bewegungsqualität vor Last"
                  : "2×/Woche Maximalkraft (3–6 Wdh.), nicht direkt vor der HIT-Einheit"}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {races.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Saisonkalender — A-B-C-Wettkämpfe
          </h2>
          <ul className="space-y-2">
            {races.map((r) => {
              const { days, taper } = raceStatus(r, profile.level, today);
              return (
                <li key={r.id} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${priorityStyle[r.priority]}`}>
                        {r.priority}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500">
                      {r.date} · in {days} Tagen{taper.phase !== "keiner" ? ` · ${taper.note}` : ""}
                    </div>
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
