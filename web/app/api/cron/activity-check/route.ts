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
// Ausgelöst NUR über GitHub Actions, alle 15 Minuten (siehe
// .github/workflows/activity-check.yml) — bewusst NICHT (mehr) in
// web/vercel.json eingetragen: Vercels Hobby-Tier lehnt beim Deploy JEDEN
// Cron-Eintrag ab, der öfter als 1×/Tag laufen soll ("Hobby accounts are
// limited to daily cron jobs"), das brach dadurch das GESAMTE Deployment
// (nicht nur diesen einen Cron), seit der Eintrag mit "0 * * * *" einmal
// versehentlich dort landete. GitHub Actions unterliegt dieser Beschränkung
// nicht, da es Vercels Cron-System gar nicht nutzt, nur denselben
// öffentlichen HTTP-Endpunkt aufruft. syncAllProviders respektiert selbst
// die 5-Minuten-Drosselung pro Verbindung (lib/sync.ts
// MIN_AUTO_SYNC_INTERVAL_MS), ein häufigerer Tick verursacht also keine
// zusätzlichen externen API-Calls, sondern verkürzt nur die Wartezeit bis
// zum nächsten fälligen Sync.

import { runDueProactiveWork } from "@/lib/proactive";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { getUserIdsWithSyncableConnections, updateAthleteProfile } from "@/lib/repo";
import { syncAllProviders } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

// Sicherheitsabstand zum Vercel-Limit (analog morning-briefing): lieber ein
// Nutzer beim nächsten Tick als eine hart abgeschnittene Function.
const TIME_BUDGET_MS = 50_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  const userIds = await getUserIdsWithSyncableConnections();
  let checked = 0;
  let deferred = 0;
  let alerted = 0;
  const errors: string[] = [];

  for (const userId of userIds) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      deferred++;
      continue;
    }
    checked++;
    try {
      const result = await syncAllProviders(userId, { force: false });
      for (const e of result.errors) errors.push(`${userId}: ${e}`);
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Alarmprüfung NICHT mehr direkt hier — sie läuft über
    // runDueProactiveWork (lib/proactive.ts), damit sie derselben
    // Aufwach-Schranke unterliegt wie der Morgengruss. Genau das fehlte:
    // der Alarm hatte gar keine Zeitprüfung und ging um 05:04 Uhr raus,
    // während der Athlet noch schlief und Garmin erst einen Teil der Nacht
    // geschrieben hatte ("nur 3 Stunden Schlaf" — endgültig waren es 4.6).
    try {
      const r = await runDueProactiveWork(userId);
      if (r.alarm === "gesendet") alerted++;
    } catch (err) {
      errors.push(`${userId}: Proaktiv-Lauf: ${err instanceof Error ? err.message : String(err)}`);
    }
    // Zeitstempel auch bei Teilfehlern setzen: die Frage, die er beantwortet,
    // ist "läuft die automatische Prüfung überhaupt?" — nicht "war sie
    // fehlerfrei". Ohne diese Trennung sah der Nutzer auf /verbindungen nicht,
    // ob der Hintergrund-Lauf stattfindet.
    try {
      await updateAthleteProfile(userId, { lastBackgroundCheckAt: new Date() });
    } catch {
      // Reine Anzeige-Information — darf den Sync nie scheitern lassen.
    }
  }

  return Response.json({ ok: true, checked, deferred, alerted, errors });
}
