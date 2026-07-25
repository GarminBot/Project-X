// Proaktive Trainings-Rückmeldung im HINTERGRUND — bisher lief syncAllProviders
// (und damit sendPostWorkoutFeedback, siehe lib/sync.ts) NUR beim Öffnen des
// Dashboards oder einem manuellen "Jetzt synchronisieren"-Klick. Nutzer
// wollten aber KEINE Dashboard-Öffnung brauchen, um eine Nachricht nach dem
// Training zu bekommen. Diese Route holt dieselbe Sync-Logik periodisch für
// ALLE Nutzer mit mindestens einer pull-synchronisierbaren Quelle (Strava/
// Whoop/Oura/Garmin) — läuft unabhängig von jedem Seitenaufruf.
//
// Sicherheit: gleiches Muster wie app/api/cron/morning-briefing — Bearer-
// Token gegen CRON_SECRET, Route ist in proxy.ts als öffentlich markiert
// (PUBLIC_PREFIXES "/api/cron/"), da externe Cron-Aufrufer kein Session-
// Cookie haben.
//
// Empfohlenes Intervall: alle 15 Minuten über GitHub Actions (siehe
// .github/workflows/activity-check.yml) — Vercels eigener Cron (vercel.json)
// läuft auf dem Hobby-Tier nur 1×/Tag, das wäre für "kurz nach dem Training"
// zu selten. syncAllProviders respektiert selbst die 5-Minuten-Drosselung
// pro Verbindung (lib/sync.ts MIN_AUTO_SYNC_INTERVAL_MS), ein häufigerer
// Cron-Tick verursacht also keine zusätzlichen externen API-Calls, sondern
// verkürzt nur die Wartezeit bis zum nächsten fälligen Sync.

import { getUserIdsWithSyncableConnections } from "@/lib/repo";
import { syncAllProviders } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const expected = process.env.CRON_SECRET;
  if (!expected || authHeader !== `Bearer ${expected}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userIds = await getUserIdsWithSyncableConnections();
  let checked = 0;
  const errors: string[] = [];

  for (const userId of userIds) {
    checked++;
    try {
      const result = await syncAllProviders(userId, { force: false });
      for (const e of result.errors) errors.push(`${userId}: ${e}`);
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, checked, errors });
}
