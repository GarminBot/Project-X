// Ist eine Verbindung eine DATENQUELLE (Uhr, Ring, Plattform, Sync-App) — also
// etwas, das Trainings oder Gesundheitswerte liefert? Ohne Importe.
//
// Keine Datenquelle sind die Messenger (Telegram, WhatsApp), die Kalender und
// Intervals.icu (bei uns ein Schreib-Ziel, lib/repo.ts ConnectionProvider).
// Gebraucht fuer den Hinweis «Verbinde deine Uhr» auf dem Dashboard
// (Chlauslauf-Audit, 01.12.2026): wer nur Telegram verbunden hat, hat noch
// keine Quelle.

const KEINE_DATENQUELLE = new Set([
  "telegram",
  "whatsapp",
  "intervals",
  "google_calendar",
  "microsoft_calendar",
  "apple_calendar",
  "caldav",
  "ics_feed",
]);

export function istDatenquelle(provider: string): boolean {
  return !KEINE_DATENQUELLE.has(provider);
}

/** Hat das Konto mindestens eine verbundene Datenquelle? */
export function hatDatenquelle(verbindungen: readonly { provider: string }[]): boolean {
  return verbindungen.some((v) => istDatenquelle(v.provider));
}
