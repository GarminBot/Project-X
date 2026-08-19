// Abend-Anstoss für den Nährstoff-Hinweis.
//
// Wie die beiden anderen Cron-Routen entscheidet auch diese nichts mehr
// selbst — sie ruft runDueProactiveWork() auf (lib/proactive.ts). Dort steckt
// die Uhrzeit-Regel (ab 18 Uhr) und die atomare Reservierung, die verhindert,
// dass zwei gleichzeitig laufende Anstösse zwei Nachrichten erzeugen.
//
// Dass alle drei Routen dieselbe Funktion aufrufen, ist Absicht: sie sind nur
// unterschiedliche Weckrufe zu unterschiedlichen Tageszeiten. Was tatsächlich
// fällig ist, entscheidet eine einzige Stelle.

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { runDueProactiveWork } from "@/lib/proactive";
import { getUserIdsForBackgroundWork } from "@/lib/repo";
import { starteZeitbudget, BEDARF_MODELLNACHRICHT_MS } from "@/lib/cronBudget";

export const runtime = "nodejs";
export const maxDuration = 60;

const TIME_BUDGET_MS = 45_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Reserviert die Zeit fuer einen KOMPLETTEN Durchgang (siehe lib/cronBudget.ts).
  const budget = starteZeitbudget(TIME_BUDGET_MS, BEDARF_MODELLNACHRICHT_MS, maxDuration * 1000);
  const userIds = await getUserIdsForBackgroundWork();
  let checked = 0;
  let sent = 0;
  let deferred = 0;
  const errors: string[] = [];

  for (const userId of userIds) {
    // continue statt break: so stimmt der deferred-Zaehler und man sieht in der
    // Antwort, wie viele in diesem Tick nicht mehr drankamen.
    if (!budget.reichtNoch()) {
      deferred++;
      continue;
    }
    checked++;
    await budget.miss(async () => {
      try {
        const r = await runDueProactiveWork(userId);
        if (r.ernaehrung === "gesendet") sent++;
      } catch (err) {
        errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  }

  return Response.json({ ok: true, checked, sent, deferred, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs(), errors });
}
