// Ist eine Verbindung eine DATENQUELLE (Uhr, Ring, Plattform, Sync-App) — also
// etwas, das Trainings oder Gesundheitswerte liefert?
//
// Keine Datenquelle sind die Messenger (Telegram, WhatsApp), die Kalender und
// Intervals.icu (bei uns ein Schreib-Ziel, lib/repo.ts ConnectionProvider).
// Strava auch nicht mehr (23.12.2026): seine Einheiten sieht nur der Athlet
// selbst, der Coach bekommt nichts davon (lib/stravaGrenze.ts).
// Gebraucht fuer den Hinweis «Verbinde deine Uhr» auf dem Dashboard
// (Chlauslauf-Audit, 01.12.2026): wer nur Telegram verbunden hat, hat noch
// keine Quelle.

import { garminNeuVerbinden } from "./garminWeg";

const KEINE_DATENQUELLE = new Set([
  "telegram",
  "whatsapp",
  "intervals",
  "strava",
  "google_calendar",
  "microsoft_calendar",
  "apple_calendar",
  "caldav",
  "ics_feed",
]);

export function istDatenquelle(provider: string): boolean {
  return !KEINE_DATENQUELLE.has(provider);
}

/** Hat das Konto mindestens eine verbundene Datenquelle? Garmin, das neu verbunden werden muss, liefert nichts. */
export function hatDatenquelle(verbindungen: readonly { provider: string; meta?: unknown }[]): boolean {
  return verbindungen.some((v) => istDatenquelle(v.provider) && !garminNeuVerbinden(v));
}
