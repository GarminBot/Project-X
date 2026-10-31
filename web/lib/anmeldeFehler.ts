// Was der Athlet liest, wenn Supabase eine Anmeldung oder eine Bestaetigung
// ablehnt — EINE Zuordnung fuer meldeAn (lib/supabase/konto.ts) und die
// Bestaetigung (app/api/auth/bestaetigen/route.ts). Ohne Abhaengigkeiten,
// damit sie ohne Supabase pruefbar ist (tests/flyerAnsturm.test.mjs).

/** Die Felder eines Supabase-AuthError, auf die es hier ankommt. */
export type SupabaseFehlerArt = { status?: number; code?: string };

/**
 * Hat Supabase gedrosselt? Supabase zaehlt je IP — und sieht nur Vercels
 * Adressen, also alle Athleten zusammen: Anmeldung mit Passwort oder Google
 * und das Verlaengern der Sitzungen ueber den Token-Zaehler (Vorgabe 150 je
 * 5 Minuten), Bestaetigungslinks ueber den Verify-Zaehler (Vorgabe 30). Nach
 * einem Lauf melden sich viele gleichzeitig an (Flyer am Chlauslauf,
 * 31.10.2026).
 */
export function istSupabaseDrossel(error: SupabaseFehlerArt): boolean {
  return error.status === 429 || error.code === "over_request_rate_limit";
}

export const UNBESTAETIGT_TEXT = "Bestätige zuerst deine E-Mail-Adresse — der Link ist in deinem Postfach.";
export const DROSSEL_TEXT = "Gerade melden sich sehr viele gleichzeitig an — bitte in zwei Minuten nochmal.";
export const AUSFALL_TEXT = "Die Anmeldung ist gerade nicht erreichbar — bitte gleich nochmal.";
export const FALSCH_TEXT = "E-Mail oder Passwort ist falsch.";

/**
 * Die Meldung zu einer abgelehnten Anmeldung.
 *
 * `email_not_confirmed` ist die eine Ausnahme von der Einheitsmeldung: der
 * Code verraet nichts, was der Absender nicht schon weiss — er hat das
 * richtige Passwort eingegeben, sonst kaeme er gar nicht (gemessen gegen die
 * echte Instanz: falsches Passwort ergibt invalid_credentials). Ohne die
 * Unterscheidung probiert er endlos weiter, und der Grund liegt ungelesen in
 * seinem Postfach.
 *
 * Drossel und Ausfall sind kein falsches Passwort (31.10.2026): der 31. nach
 * einem Lauf las bisher "Passwort ist falsch", probierte neu oder
 * registrierte sich nochmals. Beides verraet nichts ueber das Konto — es
 * haengt an der Last, nicht an der Adresse.
 *
 * Sonst bewusst EINE Meldung fuer alle Faelle: ob eine Adresse ein Konto hat,
 * geht niemanden etwas an, der das Passwort nicht kennt.
 */
export function anmeldeFehler(error: SupabaseFehlerArt): { ok: false; fehler: string; unbestaetigt?: boolean } {
  if (error.code === "email_not_confirmed") return { ok: false, fehler: UNBESTAETIGT_TEXT, unbestaetigt: true };
  if (istSupabaseDrossel(error)) return { ok: false, fehler: DROSSEL_TEXT };
  if (typeof error.status === "number" && error.status >= 500) return { ok: false, fehler: AUSFALL_TEXT };
  return { ok: false, fehler: FALSCH_TEXT };
}
