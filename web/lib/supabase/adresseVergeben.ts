// Ohne Importe, damit ein Test es laden kann (lib/supabase/konto.ts zieht den Admin-Client).

/**
 * Gibt es zu dieser Adresse schon eine Anmeldung bei Supabase, aber keine
 * Zeile in public.users? Das ist der Neue, der zuerst "Mit Google" gewaehlt
 * und auf /willkommen abgebrochen hat: findUserByEmail findet ihn nicht, und
 * generateLink scheitert. Bis zum 01.12.2026 bekam er dann
 * "Registrierung fehlgeschlagen" (500) — ohne Ausweg.
 *
 * Die Codes stehen in @supabase/auth-js (lib/error-codes.d.ts): `email_exists`
 * (heutige Fassung von GoTrue) und `user_already_exists` (aeltere). Gelesen
 * wird nur der Code, nie der Text der Meldung.
 */
export function istAdresseVergeben(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "email_exists" || error?.code === "user_already_exists";
}
