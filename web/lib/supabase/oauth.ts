// Anmeldung ueber Google.
//
// ── DAS EIGENTLICHE PROBLEM IST NICHT DER LOGIN, SONDERN DIE SCHRANKE ──────
// Bei einer Anmeldung mit Passwort laeuft alles durch unsere eigene
// Registrierungs-Route, und der Einladungscode steht davor. Bei OAuth ist das
// anders: Supabase legt den Eintrag in auth.users an, sobald Google
// zurueckmeldet — an unserem Code vorbei. Ohne Gegenmassnahme koennte sich
// jeder mit einem Google-Konto registrieren, und die Einladungscodes waeren
// wertlos.
//
// Die Loesung sitzt im Rueckruf: dort entsteht die Sitzung, aber das KONTO in
// public.users entsteht erst, nachdem ein gueltiger Einladungscode vorlag.
// Bis dahin ist die Sitzung wertlos — requireExistingUser findet keine Zeile
// und laesst niemanden durch.
//
// ── WAS MIT ABGEBROCHENEN VERSUCHEN PASSIERT ──────────────────────────────
// Wer sich per Google anmeldet und keinen Code hat, hinterlaesst einen
// Eintrag in auth.users ohne Gegenstueck bei uns. Das ist bewusst kein
// Fehler: er kann nichts (keine Zeile in public.users, also keine Seite), und
// beim naechsten Anlauf mit Code wird derselbe Eintrag weiterverwendet. Ein
// sofortiges Loeschen waere die schlechtere Wahl — es wuerde den zweiten
// Anlauf mit einer neuen UUID beginnen lassen.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { supabaseServer } from "./server";

/** Ist Google als Anmeldeweg eingerichtet? */
export function googleMoeglich(): boolean {
  // Der Anbieter wird im Supabase-Dashboard eingerichtet, nicht bei uns —
  // hier steht nur der Schalter, mit dem der Knopf erscheint. Ohne ihn wuerde
  // ein Klick bei Supabase mit "provider is not enabled" enden, und der
  // Athlet saehe einen Fehler statt eines Hinweises.
  return process.env.NEXT_PUBLIC_GOOGLE_LOGIN === "1";
}

/**
 * Startet den Google-Login und liefert die Adresse, zu der weitergeleitet
 * werden muss.
 *
 * `skipBrowserRedirect`, weil das hier serverseitig laeuft: es gibt keinen
 * Browser, der von selbst folgen koennte — der Aufrufer leitet weiter.
 */
export async function googleStart(rueckrufBasis: string): Promise<string | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${rueckrufBasis}/api/auth/callback`,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data?.url) {
    console.error("Google-Login konnte nicht gestartet werden:", error?.message);
    return null;
  }
  return data.url;
}

export type RueckrufLage =
  | { art: "bekannt"; userId: string }
  | { art: "neu"; userId: string; email: string; name: string }
  | { art: "fehler"; text: string };

/**
 * Wertet den Rueckruf von Google aus.
 *
 * Danach besteht eine Supabase-Sitzung. Ob daraus ein nutzbares Konto wird,
 * entscheidet der Aufrufer: "bekannt" darf weiter, "neu" muss erst durch die
 * Einladungsschranke.
 */
export async function googleRueckruf(code: string): Promise<RueckrufLage> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data?.user) {
    console.error("Google-Rückruf fehlgeschlagen:", error?.message);
    return { art: "fehler", text: "Die Anmeldung über Google ist fehlgeschlagen." };
  }

  const userId = data.user.id;
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (vorhanden) return { art: "bekannt", userId };

  const metadaten = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof metadaten.full_name === "string"
      ? metadaten.full_name
      : typeof metadaten.name === "string"
        ? metadaten.name
        : (data.user.email ?? "").split("@")[0];
  return { art: "neu", userId, email: data.user.email ?? "", name };
}
