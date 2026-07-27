import { redirect } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { submitAthleteKnowledgeAction } from "@/lib/actions";
import SubmitButton from "@/components/SubmitButton";

export const metadata = { title: "Kennenlernen — AI-Coach" };

export default async function KennenlernenPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireExistingUser();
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
            Ein PDF von deinem bisherigen Coach — egal ob mit exakten Terminen oder nur Phasen/Prinzipien
            beschrieben, dein Coach leitet daraus einen konkreten Plan ab und richtet sich danach, statt
            einen eigenen Standardplan zu generieren. Feste Termine (z.B. Vereinstraining) übernimmt er
            exakt. Jederzeit unter Profil rückgängig machbar.
          </p>
          <input
            type="file"
            name="phasePlanFile"
            accept="application/pdf"
            className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-foreground hover:file:opacity-90 dark:text-zinc-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Anweisungen an den Coach (optional)</label>
          <p className="mb-2 text-xs text-zinc-500">
            Alles, was der Coach grundsätzlich beachten soll — bevorzugte Trainingsmethodik (z.B.
            polarisiert), aber auch feste Termine (&bdquo;immer Di/Do Fussballtraining&ldquo;), Zeitfenster,
            oder Anweisungen, wie er mit dir sprechen soll. Der Coach sagt dir ehrlich, wenn etwas keinen
            Sinn ergibt, aber die Entscheidung liegt bei dir.
          </p>
          <textarea
            name="methodologyPreference"
            rows={3}
            placeholder="z.B. Am liebsten polarisiert trainieren, dazu 1-2x/Woche Velo statt zusätzlichem Laufen. Dienstags und donnerstags habe ich Fussballtraining, das zählt als Einheit."
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>

        <SubmitButton
          pendingText="Wird verarbeitet…"
          className="rounded-full bg-emerald-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          Los geht&apos;s
        </SubmitButton>
        <p className="text-xs text-zinc-400">
          Du kannst auch ohne Angaben starten — dann fragt dich der Coach im Chat direkt. Alles hier
          lässt sich später jederzeit unter Profil ergänzen. PDFs werden vollständig gelesen (kein
          Zeichenlimit) — bei grösseren Dokumenten oder einem Phasenplan kann die Verarbeitung ein paar
          Sekunden dauern.
        </p>
      </form>
    </div>
  );
}
