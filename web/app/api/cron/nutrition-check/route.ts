// Proaktiver Nährstoff-Check am Abend (lib/nutrition.ts) — läuft EINMAL
// täglich ab 18 Uhr (Europe/Zurich), unabhängig vom individuellen
// Morgen-Briefing-Zeitfenster. Feste Stunde statt einer eigenen
// Nutzer-Einstellung — bewusste Scoping-Entscheidung fürs Erste (siehe
// CLAUDE.md), einfacher als ein weiteres Zeitfeld pro Profil einzuführen.
// Läuft trotzdem nur, wenn es für den Tag überhaupt geloggte Mahlzeiten
// gibt (siehe checkNutritionSufficiency) — kein Nagen bei fehlenden Fotos.
//
// Sicherheit/Aufbau: identisches Muster wie app/api/cron/morning-briefing —
// Bearer-Token gegen CRON_SECRET, öffentlich über proxy.ts PUBLIC_PREFIXES
// "/api/cron/".

import { checkNutritionSufficiency } from "@/lib/nutrition";
import { getProfilesDueForNutritionCheck, markNutritionCheckSent } from "@/lib/repo";
import { currentHourZurich, todayIsoZurich } from "@/lib/time";

export const runtime = "nodejs";
export const maxDuration = 60;

const CHECK_HOUR = 18;

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const expected = process.env.CRON_SECRET;
  if (!expected || authHeader !== `Bearer ${expected}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  if (currentHourZurich() < CHECK_HOUR) {
    return Response.json({ ok: true, skipped: "vor der Check-Stunde", checked: 0, errors: [] });
  }

  const todayIso = todayIsoZurich();
  const due = await getProfilesDueForNutritionCheck(todayIso);
  let checked = 0;
  const errors: string[] = [];

  for (const profile of due) {
    checked++;
    try {
      await checkNutritionSufficiency(profile.userId);
      await markNutritionCheckSent(profile.userId, todayIso);
    } catch (err) {
      errors.push(`${profile.userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, checked, errors });
}
