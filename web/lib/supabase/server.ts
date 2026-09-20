// Supabase-Client fuer Server Components, Route Handler und Server Actions.
//
// ── WARUM PRO ANFRAGE EIN NEUER CLIENT ─────────────────────────────────────
// Der Client haelt die Cookies DIESER Anfrage. Ein Client auf Modulebene wuerde
// auf Vercel zwischen Invocations weiterleben und im schlimmsten Fall die
// Sitzung eines Athleten an einen anderen ausliefern. Deshalb: Funktion, kein
// Modul-Singleton. Das Erzeugen ist billig (die Doku nennt es ausdruecklich
// "lightweight").
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { AUTH_EINSTELLUNGEN, COOKIE_EINSTELLUNGEN, supabaseZugang } from "./cookies";
import { fetchMitFrist } from "./fetchMitFrist";

export async function supabaseServer() {
  const store = await cookies();
  const { url, key } = supabaseZugang();

  return createServerClient(url, key, {
    // Frist je Auth-Aufruf (fetchMitFrist.ts): getUser/getClaims laufen in
    // jedem requireExistingUser — ein haengender Endpunkt hielte jede Seite.
    global: { fetch: fetchMitFrist() },
    auth: AUTH_EINSTELLUNGEN,
    cookieOptions: COOKIE_EINSTELLUNGEN,
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            store.set(name, value, options);
          }
        } catch {
          // ── ABSICHT, KEIN VERSCHLUCKTER FEHLER ─────────────────────────
          // Next.js verbietet Cookie-Aenderungen in Server Components; der
          // Aufruf wirft dort. Genau daran ist in diesem Projekt schon einmal
          // die Abmeldung gescheitert: clearSessionCookie() in einer Server
          // Component machte aus einer sauberen Abmeldung eine 500-Seite auf
          // JEDER Seite (siehe requireExistingUser in lib/auth.ts).
          //
          // Das Auffrischen des Tokens uebernimmt der Proxy, der Cookies
          // setzen darf. Hier ist der Fehlschlag also folgenlos.
        }
      },
    },
  });
}
