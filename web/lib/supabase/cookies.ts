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

/**
 * Wie das Sitzungs-Cookie heisst — FEST, nicht aus der Adresse abgeleitet.
 *
 * ── WARUM DIESE ZEILE EXISTIERT ────────────────────────────────────────────
 * Ohne sie bildet supabase-js den Namen aus dem ersten Segment des Hostnamens
 * (node_modules/@supabase/supabase-js/src/SupabaseClient.ts:329):
 *
 *     const defaultStorageKey = `sb-${baseUrl.hostname.split('.')[0]}-auth-token`
 *
 * Der Cookie-Name haengt damit an der DOMAIN. Bekommt das Projekt eine
 * Vanity-Subdomain (sniixx.supabase.co) oder eine eigene Domain
 * (auth.sniixx.com), heisst das Cookie ploetzlich anders — und JEDER Athlet
 * ist beim naechsten Deploy abgemeldet, waehrend das alte Cookie als Leiche
 * im Browser liegen bleibt. Beim Nachgehen der Frage, warum im
 * Google-Anmeldefenster die Projekt-ID steht, ist das am 09.09.2026
 * aufgefallen, bevor die Umstellung gemacht wurde.
 *
 * ── DER WERT KOMMT AUS PRODUKTION, NICHT AUS .env.local ───────────────────
 * Das ist die Stelle, an der diese Aenderung fast das Gegenteil bewirkt
 * haette. Lokal steht in .env.local die Projekt-Adresse
 * (poabzozwbovukuqpberh.supabase.co), in VERCEL aber laengst die
 * Vanity-Domain — wer den lokalen Namen eintraegt, meldet mit dem Deploy
 * jeden Athleten ab: genau der Schaden, den diese Konstante verhindern soll.
 *
 * Gemessen am 20.09.2026 an der laufenden Produktion, nicht abgeleitet.
 * `GET https://sniixx.com/api/auth/google` (der Weg baut den Server-Client
 * und leitet zu Supabase weiter) antwortet mit:
 *
 *   Location:   https://sniixx-auth.supabase.co/auth/v1/authorize?...
 *   Set-Cookie: sb-sniixx-auth-auth-token-code-verifier=...
 *
 * Die zweite Zeile ist der Beweis: das ist der Praefix, den supabase-js in
 * Produktion HEUTE benutzt. Der Wert unten ist genau dieser Praefix —
 * Bestandssitzungen ueberleben den Deploy also unveraendert.
 *
 * Was die Adresse je Umgebung ergaebe:
 *
 *   Adresse                             ohne              mit dieser Konstante
 *   sniixx-auth.supabase.co (Vercel)    sb-sniixx-auth…   gleich (Produktion)
 *   poabzozwbovukuqpberh…   (lokal)     sb-poabz…         sb-sniixx-auth…
 *   auth.sniixx.com         (spaeter)   sb-auth-auth…     sb-sniixx-auth…
 *
 * Fuer die ENTWICKLUNG heisst das: die lokale Sitzung heisst ab jetzt anders
 * und man meldet sich einmal neu an. Harmlos, und genau der Zweck — ein Name
 * fuer alle Umgebungen.
 *
 * Wer das Projekt einmal wirklich umzieht (andere Supabase-Instanz), aendert
 * hier bewusst eine Zeile und weiss dann, dass alle sich neu anmelden.
 *
 * Gesetzt wird er ueber `auth.storageKey` und NICHT ueber `cookieOptions.name`:
 * @supabase/ssr liest zwar beides (createServerClient.js setzt aus
 * cookieOptions.name den storageKey), aber `name` steht nicht im Typ
 * `CookieOptions` — dort ist es `Partial<SerializeOptions>`. Der typisierte
 * Weg ist `auth`, und der gewinnt in der Bibliothek ohnehin, weil
 * `...options?.auth` nach dem cookieOptions-Zweig gespreadet wird.
 */
export const SITZUNGS_SCHLUESSEL = "sb-sniixx-auth-auth-token";

/**
 * Auth-Einstellungen fuer BEIDE Client-Erzeuger.
 *
 * Eine gemeinsame Konstante, damit lib/supabase/server.ts und proxy.ts nicht
 * auseinanderlaufen koennen; genau das waere der teure Fehler (der eine
 * schreibt ein Cookie, das der andere nicht liest, und Athleten fliegen bei
 * jedem Seitenwechsel heraus).
 */
export const AUTH_EINSTELLUNGEN = { storageKey: SITZUNGS_SCHLUESSEL } as const;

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
