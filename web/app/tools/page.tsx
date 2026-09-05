// Drei Lauf-Rechner: Pace, Zonen, Prognose. Rein clientseitig gerechnet
// (components/tools/Rechner.tsx) — die Seite selbst ist eine
// Server-Komponente, damit der Zonenrechner mit dem Schwellenpuls des
// Athleten vorbelegt werden kann, statt dass er ihn abtippt.

import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { PaceRechner, PrognoseRechner, ZonenRechner } from "@/components/tools/Rechner";

export const metadata = { title: "Tools — AI-Coach" };

export default async function ToolsPage() {
  const user = await requireExistingUser();
  const profile = await getAthleteProfile(user.sub);
  const ps = profile.performanceSettings;
  const lthr = ps?.lthrRun ?? null;
  // Dieselbe Herkunfts-Regel wie unter Analyse: steht der Wert in __garmin
  // und ist unveraendert, kam er von der Uhr — sonst hat ihn jemand gesetzt.
  const herkunft = lthr == null ? null : ps?.__garmin?.lthrRun === lthr ? "von Garmin" : "selbst eingetragen";

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px] text-muted">Tools · Laufen</p>
        <h1 className="max-w-[28ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:max-w-[36ch] sm:text-[40px]">
          <span className="text-brand underline decoration-dotted decoration-[color:var(--brand-line)] underline-offset-[6px]">Drei Rechner</span>
          <span className="text-muted"> — Pace, Trainingszonen und eine Wettkampf-Prognose. Die Zonen folgen derselben Regel wie deine Analyse.</span>
        </h1>
      </header>

      <div className="rise rise-2">
        <PaceRechner />
      </div>
      <div className="rise rise-3">
        <ZonenRechner lthrStart={lthr} lthrHerkunft={herkunft} />
      </div>
      <div className="rise rise-4">
        <PrognoseRechner />
      </div>
    </div>
  );
}
