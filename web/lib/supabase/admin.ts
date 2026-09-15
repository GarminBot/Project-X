// Supabase-Client mit dem GEHEIMEN Schluessel.
//
// ── WAS DIESER SCHLUESSEL KANN ─────────────────────────────────────────────
// Er umgeht jede Zugriffsbeschraenkung in der Datenbank (BYPASSRLS) UND er
// oeffnet die Auth-Admin-API: Konten anlegen, loeschen, fremde Passwoerter
// setzen, Anmelde-Links erzeugen. Damit ist er maechtiger als der
// Datenbank-Zugang in DATABASE_URL — mit dem muesste man einen bcrypt-Hash
// ueberschreiben und wuerde den echten Athleten dabei aussperren, also
// auffallen. Ueber diesen Schluessel geht eine Kontouebernahme lautlos.
//
// Die RLS-Riegel-Migration (0075) hat service_role bewusst ausgenommen, mit
// der Begruendung "sein Schluessel ist geheim (nur serverseitig)". Diese
// Begruendung stimmt nur, solange sie stimmt — deshalb die Regeln unten.
//
// ── DREI REGELN ────────────────────────────────────────────────────────────
//  1. NIEMALS mit NEXT_PUBLIC_ davor. Jede so benannte Variable landet im
//     ausgelieferten Javascript. Vor dieser Umstellung gab es im ganzen
//     Projekt kein einziges NEXT_PUBLIC_ — die Fehlerklasse ist neu, deshalb
//     bewacht tests/supabaseSchluessel.test.mjs sie.
//  2. Nur aus Code, der garantiert serverseitig laeuft. "use server" oder
//     Route Handler; nie aus einer Komponente, die auch im Browser landen
//     koennte.
//  3. Nur, wo es die Admin-API wirklich braucht (Kontoimport, Konto loeschen,
//     MFA-Faktor eines Athleten zuruecksetzen). Fuer alles andere ist der
//     Server-Client mit dem oeffentlichen Schluessel richtig — der handelt im
//     Namen des angemeldeten Athleten und kann deshalb nicht mehr, als dieser
//     darf.
import { createClient } from "@supabase/supabase-js";
import { fetchMitFrist } from "./fetchMitFrist";

export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL oder SUPABASE_SECRET_KEY fehlt (siehe web/.env.example).");
  }
  return createClient(url, key, {
    // Frist je Aufruf, siehe fetchMitFrist.ts — sonst haengt ein Konto-Anlegen
    // oder -Loeschen bis zum Vercel-Deckel.
    global: { fetch: fetchMitFrist() },
    auth: {
      // Dieser Client gehoert keinem Athleten und darf deshalb weder eine
      // Sitzung speichern noch Tokens erneuern — sonst koennte er die Sitzung
      // desjenigen ueberschreiben, in dessen Anfrage er gerade laeuft.
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
