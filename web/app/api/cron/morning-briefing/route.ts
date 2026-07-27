// Proaktives Morgen-Briefing (KONZEPT.md §2.2 "Proaktivität") — der Coach
// schreibt zuerst, ohne dass der Nutzer die Website öffnen muss.
//
// ZEITSTEUERUNG (vom Nutzer so vorgegeben):
//   Die auf /profil eingestellte Uhrzeit ist eine UNTERGRENZE, keine
//   Sendezeit. Wer schon um 06:00 wach ist, bekommt bei eingestellter 10:00
//   trotzdem erst ab 10:00 eine Nachricht. Ist keine Zeit gesetzt (leeres
//   Feld), geht das Briefing raus, sobald sicher ist, dass die Person wach
//   ist — also sobald der Schlaf der letzten Nacht vollständig vom Gerät
//   gemeldet wurde.
//   Zusätzlich gilt weiterhin das Aufwach-Signal: liegt für heute noch kein
//   Schlafwert vor, wird gewartet (die Person schläft vermutlich noch).
//   Athleten ohne schlaffähiges Gerät haben kein Aufwach-Signal — für sie
//   entscheidet allein die Uhrzeit, sonst käme nie ein Briefing.
//
// WARUM HIER KEIN GERÄTE-SYNC MEHR: Früher synchronisierte diese Route pro
// fälligem Nutzer erst alle Provider (Garmin-Requests, mehrere Sekunden) und
// rief dann askCoach() mit voller Tool-Use-Schleife auf — alles sequenziell
// für ALLE Nutzer in EINER 60-Sekunden-Function. Live beobachtet: der erste
// Nutzer bekam sein Briefing, der zweite wurde vom Timeout abgeschnitten,
// ohne dass ein Fehler protokolliert wurde. Den Sync erledigt jetzt der
// häufig laufende activity-check-Cron (alle 10 Min.), die Textgenerierung
// läuft tool-frei über lib/briefing.ts. Dadurch bleibt pro Nutzer nur ein
// einziger, kurzer Modellaufruf übrig.
//
// Sicherheit: Bearer-Token gegen CRON_SECRET; Route ist in proxy.ts über den
// "/api/cron/"-Präfix öffentlich, da externe Cron-Aufrufer kein Session-
// Cookie haben.

import { sendMorningBriefing } from "@/lib/briefing";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { getProfilesDueForMorningBriefing, hasEverReportedSleep, hasSleepDataForDate } from "@/lib/repo";
import { currentHourZurich, todayIsoZurich } from "@/lib/time";

export const runtime = "nodejs";
export const maxDuration = 60;

// Sicherheitsabstand zum Vercel-Limit: lieber ein Nutzer beim nächsten Tick
// (in spätestens einer Stunde) als eine hart abgeschnittene Function, die
// nichts protokolliert.
const TIME_BUDGET_MS = 45_000;

// Ersatz-Uhrzeit für Athleten OHNE schlaffähiges Gerät, die auch keine
// Uhrzeit gesetzt haben: für sie gibt es kein Aufwach-Signal, ohne Untergrenze
// käme das Briefing beim ersten Cron-Tick nach Mitternacht.
const FALLBACK_HOUR_WITHOUT_WAKE_SIGNAL = 7;

// Wie lange nach der eingestellten Uhrzeit noch auf den Schlafwert gewartet
// wird, bevor ohne ihn geschrieben wird.
//
// WARUM NOETIG: Das Aufwach-Signal soll verhindern, dass um 05:00 geschrieben
// wird, waehrend die Person noch schlaeft. Es taugt aber nicht als
// Dauerbedingung: liefert die Uhr den Schlaf gar nicht (Geraet nicht
// getragen, Sync haengt, Garmin gibt fuer die Nacht nichts her — bei einem
// der beiden echten Konten kommt z.B. NIE ein HRV-Wert), wartete der Cron bis
// Mitternacht und der Athlet bekam an dem Tag ueberhaupt nichts. Drei Stunden
// nach seiner eigenen Wunschzeit ist er sicher wach; dann geht die Nachricht
// eben ohne Schlafzahlen raus, statt gar nicht.
const SLEEP_GRACE_HOURS = 3;

// Leeres/ungültiges Feld = keine Untergrenze (sofort nach dem Aufwachen).
function earliestHour(value: string | null | undefined): number | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const hour = Number(raw.split(":")[0]);
  return Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  const todayIso = todayIsoZurich();
  const currentHour = currentHourZurich();
  const due = await getProfilesDueForMorningBriefing(todayIso);

  let sent = 0;
  let skippedTooEarly = 0;
  let skippedWaitingForSleep = 0;
  let skippedNoChannel = 0;
  let deferred = 0;
  const errors: string[] = [];

  for (const profile of due) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      deferred++;
      continue;
    }

    try {
      const configuredHour = earliestHour(profile.morningBriefingTime);
      const wakeSignalPossible = await hasEverReportedSleep(profile.userId);

      // 1. Untergrenze: die eingestellte Uhrzeit. Ohne Uhrzeit UND ohne
      // Aufwach-Signal gäbe es gar kein Kriterium — dann greift eine
      // vernünftige Morgenstunde, statt um 00:05 zu schreiben.
      const floor = configuredHour ?? (wakeSignalPossible ? 0 : FALLBACK_HOUR_WITHOUT_WAKE_SIGNAL);
      if (currentHour < floor) {
        skippedTooEarly++;
        continue;
      }

      // 2. Aufwach-Signal, sofern das Gerät überhaupt Schlaf meldet — aber nur
      // bis SLEEP_GRACE_HOURS nach der Wunschzeit, danach wird ohne gesendet.
      if (
        wakeSignalPossible &&
        currentHour < floor + SLEEP_GRACE_HOURS &&
        !(await hasSleepDataForDate(profile.userId, todayIso))
      ) {
        skippedWaitingForSleep++;
        continue;
      }

      const result = await sendMorningBriefing(profile.userId, todayIso);
      if (result.ok) {
        sent++;
      } else if (result.error === "Kein Messenger verbunden.") {
        skippedNoChannel++;
      } else {
        errors.push(`${profile.userId}: ${result.error}`);
      }
    } catch (err) {
      errors.push(`${profile.userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({
    ok: true,
    checked: due.length,
    sent,
    skippedTooEarly,
    skippedWaitingForSleep,
    skippedNoChannel,
    deferred,
    errors,
  });
}
