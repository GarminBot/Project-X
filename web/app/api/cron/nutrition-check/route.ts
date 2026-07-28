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
import { getUserIdsWithSyncableConnections } from "@/lib/repo";

export const runtime = "nodejs";
export const maxDuration = 60;

const TIME_BUDGET_MS = 45_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  const userIds = await getUserIdsWithSyncableConnections();
  let checked = 0;
  let sent = 0;
  const errors: string[] = [];

  for (const userId of userIds) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    checked++;
    try {
      const r = await runDueProactiveWork(userId);
      if (r.ernaehrung === "gesendet") sent++;
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, checked, sent, errors });
}
