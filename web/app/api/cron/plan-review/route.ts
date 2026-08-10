// Automatische Planpflege — der Grund, warum der Plan überhaupt "lebt".
//
// Bis hierher wurde ein Trainingsplan AUSSCHLIESSLICH dann neu erstellt, wenn
// der Athlet selbst etwas auslöste: Profil speichern, den Button auf /plan
// drücken, oder der Coach rief im Gespräch update_training_plan. Passierte
// nichts davon, blieb derselbe 14-Tage-Plan unverändert stehen, lief still aus
// und fiel unbemerkt auf den generierten Formelplan zurück — während /plan
// weiterhin "Eigener Phasenplan" behauptete. Diese Route schliesst genau diese
// Lücke: sie prüft periodisch, ob eine Neuplanung fällig ist (planRefreshNeed
// in lib/plan.ts) und führt sie durch.
//
// WICHTIG — warum hier direkt und nicht über deferPlanRegeneration: eine
// Neuplanung ist EIN Sonnet-Aufruf mit bis zu 16000 Output-Tokens und braucht
// gut und gerne 30 Sekunden. Über den Hintergrund-Umweg (Next.js after())
// teilte sie sich das Zeitbudget mit der auslösenden Anfrage und wurde
// regelmässig mitten drin von Vercel abgeschnitten, ohne Fehler zu
// hinterlassen (siehe CLAUDE.md, zwanzigste Session). Als eigene Cron-
// Invocation hat sie die vollen 60 Sekunden für sich allein.
//
// Sicherheit: identisch zu den anderen Cron-Routen (Bearer-Token oder
// ?secret=, siehe lib/cronAuth.ts); der Pfad ist über "/api/cron/" in
// proxy.ts öffentlich, weil ein externer Aufrufer kein Session-Cookie hat.

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { loadOverloadVerdict } from "@/lib/overload";
import { getActivePlan, getPlanAdherence, planRefreshNeed, regeneratePlanFromFullContext } from "@/lib/plan";
import { getActivities, getAthleteProfile, getUserIdsForPlanReview } from "@/lib/repo";
import { todayIsoZurich } from "@/lib/time";

export const runtime = "nodejs";
export const maxDuration = 60;

// GENAU EINE Neuplanung pro Aufruf.
//
// Vorher standen hier zwei — eine Fehlrechnung: eine einzelne Neuplanung
// belegt fast das gesamte 60-Sekunden-Budget (der Modellaufruf allein hat live
// 58,3 Sekunden gebraucht, bevor Vercel die Function abgeschossen hat). Zwei
// nacheinander konnten nie passen; die zweite wäre garantiert mitten im
// Modellaufruf abgeschnitten worden — ohne Fehlermeldung, weil ein harter
// Vercel-Timeout kein try/catch auslöst. Der Rest kommt beim nächsten Tick
// dran (älteste zuerst, siehe getUserIdsForPlanReview), niemand bleibt
// dauerhaft liegen: der Workflow läuft alle 4 Stunden.
const MAX_REGENERATIONS_PER_RUN = 1;
// Nur für die Prüf-Schleife VOR der Neuplanung. Die Neuplanung selbst bekommt
// das Restbudget dieser Invocation mitgegeben und richtet ihre Frist danach —
// je schneller die Prüfung, desto mehr Zeit hat der Modellaufruf.
const CHECK_BUDGET_MS = 12_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  const userIds = await getUserIdsForPlanReview();
  const regenerated: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];
  let checked = 0;

  for (const userId of userIds) {
    if (regenerated.length >= MAX_REGENERATIONS_PER_RUN || Date.now() - startedAt > CHECK_BUDGET_MS) break;

    try {
      const profile = await getAthleteProfile(userId);
      const { customCoverageUntil } = await getActivePlan(userId, profile);
      // Überlastung ist ein eigenständiger Auslöser, unabhängig vom Alter des
      // Plans: erkennt die Prüfung nach Abschnitt 5, dass zurückgeschraubt
      // werden muss, hilft es nichts, wenn der Plan erst in vier Tagen
      // turnusmässig erneuert würde.
      const overload = await loadOverloadVerdict(userId, profile.performanceSettings, todayIsoZurich());
      // 5.5 Punkt 6: ein Ausfall in der laufenden Woche ist ein eigener
      // Ausloeser — der Rest der Woche wird neu verteilt, statt die Einheit
      // ersatzlos verfallen zu lassen.
      const adherence = await getPlanAdherence(userId, await getActivities(userId, 60), todayIsoZurich());
      const need = planRefreshNeed(profile, customCoverageUntil, todayIsoZurich(), overload.level, adherence);
      checked++;
      if (!need.needed) {
        skipped.push(`${userId}: ${need.reason}`);
        continue;
      }

      // forcePush bewusst FALSE: hier steht kein Athlet davor, der gerade um
      // etwas gebeten hat. Ob die neuen Einheiten automatisch auf die Uhr
      // wandern, entscheidet allein die Einstellung auf /verbindungen.
      const result = await regeneratePlanFromFullContext(userId, "automatische Planpflege", false, startedAt + maxDuration * 1000);
      if (result.ok) {
        regenerated.push(`${userId}: ${need.reason}`);
      } else {
        errors.push(`${userId}: ${result.error}`);
      }
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, candidates: userIds.length, checked, regenerated, skipped, errors });
}
