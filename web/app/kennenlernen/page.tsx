import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { updateTrainingHistoryAction } from "@/lib/actions";

export const metadata = { title: "Kennenlernen — AI-Coach" };

export default async function KennenlernenPage() {
  const user = await requireUser();
  const profile = await getAthleteProfile(user.sub);

  if (profile.coachIntroCompleted) {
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

      <form action={updateTrainingHistoryAction} className="space-y-5">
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
          <label className="mb-1 block text-sm font-medium">Oder: bisherigen Plan als PDF hochladen (optional)</label>
          <p className="mb-2 text-xs text-zinc-500">
            Ein alter Trainingsplan oder Anweisungen eines früheren Coaches — der Coach liest das PDF
            einmalig und knüpft daran an, statt bei null zu starten.
          </p>
          <input
            type="file"
            name="historyFile"
            accept="application/pdf"
            className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-emerald-600 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-emerald-700 dark:text-zinc-400"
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
