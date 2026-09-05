/**
 * /einrichten — die Einrichtung eines neuen Athleten, Schritt fuer Schritt.
 *
 * Ersetzt das Kennenlernen im Chat (AUFTRAG-ONBOARDING.md). Der Ablauf ist
 * in Code: welcher Schritt dran ist, steht in athlete_profiles.setup_schritt
 * und wird hier serverseitig aufgeloest — kein Zustand im Browser, kein
 * Modell, das eine Reihenfolge einhalten muesste. Wer den Tab schliesst,
 * landet beim naechsten offenen Schritt; ?schritt= fuehrt zu jedem bereits
 * erledigten zurueck, aber nie am naechsten offenen vorbei.
 *
 * Jeder Schritt speichert seine Angaben sofort ueber die Wege, die auch
 * /profil nimmt. "Weiter" merkt nur den Fortschritt.
 */
import { redirect } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { aktuellerSchritt, SCHRITTE, schrittIndex, schrittInfo } from "@/lib/einrichten";
import Navigation from "@/components/einrichten/Navigation";

export const metadata = { title: "Einrichtung — AI-Coach" };

export default async function EinrichtenPage({ searchParams }: { searchParams: Promise<{ schritt?: string }> }) {
  const user = await requireExistingUser();
  const [profile, { schritt: gewuenscht }] = await Promise.all([getAthleteProfile(user.sub), searchParams]);

  // Fertig eingerichtet? Dann gehoert der Athlet aufs Dashboard, nicht in den
  // Ablauf — auch ueber einen alten Link.
  if (profile.coachIntroCompleted) redirect("/");

  const schritt = aktuellerSchritt(profile.setupSchritt, gewuenscht ?? null);
  const info = schrittInfo(schritt);
  const nummer = schrittIndex(schritt) + 1;

  return (
    <div className="mx-auto max-w-2xl py-6">
      <header className="mb-6">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Einrichtung</p>
          <p className="text-[11px] text-faint" aria-label={`Schritt ${nummer} von ${SCHRITTE.length}`}>
            Schritt {nummer} von {SCHRITTE.length}
          </p>
        </div>
        <ol className="mt-2 flex gap-1" aria-hidden="true">
          {SCHRITTE.map((s, i) => (
            <li
              key={s.id}
              className={["h-1 flex-1 rounded-full", i < nummer ? "bg-brand" : "bg-hairline"].join(" ")}
            />
          ))}
        </ol>
        <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">{info.titel}</h1>
        <p className="mt-2 max-w-[60ch] text-[14px] leading-snug text-muted">{info.satz}</p>
      </header>

      <SchrittInhalt schritt={schritt} />

      <Navigation schritt={schritt} />
    </div>
  );
}

/**
 * Der Inhalt eines Schritts. Phase 1 baut nur das Geruest — die Schritte
 * selbst kommen in Phase 2 (Geraete bis Coach) und Phase 3 (Gesundheit, Plan,
 * Abschluss), siehe AUFTRAG-ONBOARDING.md Abschnitt 4.
 */
function SchrittInhalt({ schritt }: { schritt: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-hairline px-4 py-6 text-[13px] text-faint">
      Dieser Schritt ({schritt}) wird gerade gebaut.
    </div>
  );
}
