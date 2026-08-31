// Die Cookie-Einstellungen fuer die Supabase-Sitzung — an EINER Stelle.
//
// ── WARUM DAS EINE EIGENE DATEI IST ────────────────────────────────────────
// Die Voreinstellungen von @supabase/ssr sind fuer dieses Projekt an zwei
// Punkten SCHLECHTER als das, was heute steht. Am Quellcode nachgelesen
// (node_modules/@supabase/ssr/dist/main/utils/constants.js):
//
//   DEFAULT_COOKIE_OPTIONS = { path: "/", sameSite: "lax",
//                              httpOnly: false, maxAge: 400 * 24 * 60 * 60 }
//
//   1. httpOnly: false — jede XSS-Luecke in der App koennte das Sitzungs-
//      Cookie auslesen. Heute steht dort httpOnly: true (lib/auth.ts). Eine
//      Umstellung, die die Anmeldung sicherer machen soll und dabei genau
//      diese Eigenschaft aufgibt, waere ein Rueckschritt.
//   2. maxAge 400 Tage — mehr als das Dreizehnfache der heutigen 30 Tage.
//
// Beides wird hier ueberschrieben. Der Preis von httpOnly: true ist, dass ein
// Client-seitiger Supabase-Client die Sitzung nicht mehr lesen kann. Das ist
// fuer diese App vertretbar: sie rendert serverseitig, und alles, was spaeter
// dazukommt (MFA-Einrichtung, OAuth-Rueckruf), laeuft ueber Server Actions
// bzw. Route Handler, die den Server-Client benutzen.
//
// ── SAMESITE ───────────────────────────────────────────────────────────────
// "lax" bleibt, wie heute. "strict" wuerde den OAuth-Rueckruf brechen (der
// kommt als Navigation von einer fremden Seite), und genau der ist fuer
// Phase 4c vorgesehen.
import type { CookieOptions } from "@supabase/ssr";

/** Wie lange eine Sitzung ohne erneute Anmeldung leben darf. */
export const SITZUNG_TAGE = 30;

export const COOKIE_EINSTELLUNGEN: CookieOptions = {
  path: "/",
  sameSite: "lax",
  // Der eigentliche Grund fuer diese Datei — siehe Kopf.
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  maxAge: SITZUNG_TAGE * 24 * 60 * 60,
};

/**
 * Projekt-URL und oeffentlicher Schluessel.
 *
 * Bewusst eine Funktion und kein Modul-Konstantenpaar: faellt eine der beiden
 * Variablen weg, soll das an der Aufrufstelle mit einer lesbaren Meldung
 * scheitern und nicht schon beim Import irgendeines unbeteiligten Moduls.
 */
export function supabaseZugang(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL oder NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY fehlt (siehe web/.env.example).",
    );
  }
  return { url, key };
}
