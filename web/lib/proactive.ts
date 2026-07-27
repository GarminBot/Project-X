// Nachhol-Lauf für die proaktiven Nachrichten.
//
// WARUM DAS EXISTIERT: Morgen-Briefing und Nährstoff-Check hingen bis hier
// ausschliesslich an externen Cron-Aufrufen. Vercels Hobby-Tarif erlaubt
// höchstens einen Aufruf pro Tag und Job (ein häufigerer Eintrag in
// vercel.json lässt sogar das gesamte Deployment scheitern, siehe CLAUDE.md,
// achtzehnte Session), also übernimmt GitHub Actions den eigentlichen Takt —
// und dessen Zeitplanung ist nachweislich unzuverlässig: in der Produktions-DB
// lagen zwischen zwei Läufen des 10-Minuten-Jobs knapp vier Stunden.
//
// Damit hing das Kernversprechen "der Coach schreibt von sich aus" an einem
// Dienst, den weder wir kontrollieren noch einsehen können. Diese Datei macht
// es unabhängig davon: dieselbe Fälligkeitsprüfung läuft zusätzlich auf
// Wegen, die garantiert stattfinden, sobald die Person die App überhaupt
// benutzt — Dashboard-Aufruf und eingehende Telegram-Nachricht.
//
// Doppelversand ist ausgeschlossen: beide Nachrichten reservieren ihren Tag
// atomar in der DB (claimMorningBriefing bzw. nutritionCheckLastSentDate),
// bevor ein einziges Token bezahlt wird.

import { after } from "next/server";
import { publicAppUrl } from "./appUrl";
import { sendMorningBriefing } from "./briefing";
import { checkNutritionSufficiency } from "./nutrition";
import {
  getAthleteProfile,
  getProfilesDueForNutritionCheck,
  hasEverReportedSleep,
  hasSleepDataForDate,
  markNutritionCheckSent,
} from "./repo";
import { currentHourZurich, todayIsoZurich } from "./time";

// Muss zu app/api/cron/morning-briefing/route.ts passen — dieselben Regeln,
// nur für einen einzelnen Athleten statt für alle.
const FALLBACK_HOUR_WITHOUT_WAKE_SIGNAL = 7;
const SLEEP_GRACE_HOURS = 3;
const NUTRITION_CHECK_HOUR = 18;

function earliestHour(value: string | null | undefined): number | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const hour = Number(raw.split(":")[0]);
  return Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

/**
 * Prüft für EINEN Athleten, ob eine proaktive Nachricht fällig ist, und
 * schickt sie. Best effort: wirft nie, damit ein Fehler hier nie einen
 * Seitenaufruf oder eine Chat-Antwort kaputt macht.
 */
export async function runDueProactiveWork(userId: string): Promise<void> {
  const todayIso = todayIsoZurich();
  const currentHour = currentHourZurich();

  try {
    const profile = await getAthleteProfile(userId);
    if (profile.morningBriefingEnabled && profile.morningBriefingLastSentDate !== todayIso) {
      const wakeSignalPossible = await hasEverReportedSleep(userId);
      const floor = earliestHour(profile.morningBriefingTime) ?? (wakeSignalPossible ? 0 : FALLBACK_HOUR_WITHOUT_WAKE_SIGNAL);
      const stillWaitingForSleep =
        wakeSignalPossible && currentHour < floor + SLEEP_GRACE_HOURS && !(await hasSleepDataForDate(userId, todayIso));
      if (currentHour >= floor && !stillWaitingForSleep) {
        const result = await sendMorningBriefing(userId, todayIso);
        if (!result.ok && result.error !== "Kein Messenger verbunden.") {
          console.error(`Nachhol-Briefing für ${userId} fehlgeschlagen:`, result.error);
        }
      }
    }
  } catch (err) {
    console.error(`Nachhol-Lauf (Morgen-Briefing) für ${userId} fehlgeschlagen:`, err);
  }

  try {
    if (currentHour >= NUTRITION_CHECK_HOUR) {
      const due = await getProfilesDueForNutritionCheck(todayIso);
      if (due.some((p) => p.userId === userId)) {
        await checkNutritionSufficiency(userId);
        await markNutritionCheckSent(userId, todayIso);
      }
    }
  } catch (err) {
    console.error(`Nachhol-Lauf (Nährstoff-Check) für ${userId} fehlgeschlagen:`, err);
  }
}

/**
 * Stösst den Nachhol-Lauf an, ohne die laufende Anfrage aufzuhalten.
 *
 * Der fetch geht bewusst an eine eigene Route: after() teilt sich das
 * Zeitbudget der auslösenden Anfrage, ein Sonnet-Aufruf hat darin nichts zu
 * suchen. Auf die Antwort wird nicht gewartet — der Abbruch nach 5 Sekunden
 * ist der Normalfall, nicht der Fehlerfall.
 */
export function dispatchProactiveCheck(userId: string): void {
  if (!process.env.CRON_SECRET) return; // ohne Geheimnis kein interner Aufruf
  after(async () => {
    try {
      await fetch(`${publicAppUrl()}/api/internal/proactive`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CRON_SECRET}` },
        body: JSON.stringify({ userId }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      // Erwartet: der Abbruch nach 5s. Die Arbeit läuft in der eigenen
      // Invocation weiter, unabhängig von dieser Verbindung.
    }
  });
}
