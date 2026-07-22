import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { submitAthleteKnowledgeAction } from "@/lib/actions";

export const metadata = { title: "Kennenlernen — AI-Coach" };

export default async function KennenlernenPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const profile = await getAthleteProfile(user.sub);
  const { error } = await searchParams;

  // Ohne "&& !error" würde ein fehlgeschlagener Upload sofort weggeleitet,
  // bevor die Fehlermeldung überhaupt sichtbar wird — coachIntroCompleted
  // wird nämlich unabhängig von Fehlern gesetzt (submitAthleteKnowledgeAction).
  if (profile.coachIntroCompleted && !error) {
    redirect("/");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Bevor wir loslegen, {profile.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Dein Coach erfindet nichts über dich. Bevor er dir einen Trainingsplan vorschlägt, will er
          wissen, wo du herkommst — dein bisheriges Training, dein Wunsch-Trainingsstil und wann du Zeit
          hast. Alles hier ist optional, aber je mehr du gibst, desto weniger rät er.
        </p>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
          {decodeURIComponent(error)
            .split(" | ")
            .map((line, i) => (
              <p key={i}>⚠️ {line}</p>
            ))}
        </div>
      )}

      <form action={submitAthleteKnowledgeAction} className="space-y-5">
        <input type="hidden" name="returnTo" value="/kennenlernen" />

        <div>
          <label className="mb-1 block text-sm font-medium">Bisheriges Training (optional)</label>
          <p className="mb-2 text-xs text-zinc-500">
            Erzähl frei, was du bisher gemacht hast — letzter Trainingsplan, typische Woche, Umfänge,
            was gut oder schlecht funktioniert hat.
          </p>
          <textarea
            name="trainingHistoryText"
            rows={5}
            placeholder="z.B. Ich laufe seit 2 Jahren, meist 3x/Woche locker, hatte nie einen strukturierten Plan…"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Oder: bisherige Unterlagen als PDF hochladen (optional, mehrere möglich)
          </label>
          <p className="mb-2 text-xs text-zinc-500">
            Alte Trainingspläne, Trainingstagebuch, Anweisungen eines früheren Coaches — der Coach liest
            jedes PDF einmalig und knüpft daran an, statt bei null zu starten.
          </p>
          <input
            type="file"
            name="historyFile"
            accept="application/pdf"
            multiple
            className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-emerald-600 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-emerald-700 dark:text-zinc-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Hast du bereits einen fertigen Phasenplan für dein Ziel? (optional)
          </label>
          <p className="mb-2 text-xs text-zinc-500">
            Ein PDF mit einem konkreten, datierten oder wochenweisen Plan (z.B. von deinem bisherigen
            Coach) — dein Coach richtet sich danach, statt einen eigenen Standardplan zu generieren. Du
            kannst das jederzeit unter Profil wieder rückgängig machen.
          </p>
          <input
            type="file"
            name="phasePlanFile"
            accept="application/pdf"
            className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-foreground hover:file:opacity-90 dark:text-zinc-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Bevorzugte Trainingsmethodik (optional)</label>
          <p className="mb-2 text-xs text-zinc-500">
            Falls du eine Vorliebe hast — z.B. polarisiert, viel Grundlage, hybrid mit einer zweiten
            Sportart. Der Coach sagt dir ehrlich, wenn etwas keinen Sinn ergibt, aber die Entscheidung
            liegt bei dir.
          </p>
          <textarea
            name="methodologyPreference"
            rows={2}
            placeholder="z.B. Am liebsten polarisiert trainieren, dazu 1-2x/Woche Velo statt zusätzlichem Laufen"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>

        <button
          type="submit"
          className="rounded-full bg-emerald-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Los geht&apos;s
        </button>
        <p className="text-xs text-zinc-400">
          Du kannst auch ohne Angaben starten — dann fragt dich der Coach im Chat direkt. Alles hier
          lässt sich später jederzeit unter Profil ergänzen.
        </p>
      </form>
    </div>
  );
}
