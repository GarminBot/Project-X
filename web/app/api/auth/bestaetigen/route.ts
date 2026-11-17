// Der Rueckweg aus der Bestaetigungsmail.
//
// ── WARUM EIN EIGENER LINK UND NICHT DER VON SUPABASE ──────────────────────
// `generateLink` liefert auch einen fertigen `action_link`, der auf
// `<projekt>.supabase.co/auth/v1/verify` zeigt und von dort weiterleitet. Den
// zu verschicken haette zwei Nachteile: der Athlet sieht eine fremde Domain in
// der Mail, und die Weiterleitung landet bei einem `?code=`-Rueckweg, den
// unser Client nur mit dem browser-gebundenen `code_verifier` einloesen kann
// (@supabase/ssr setzt `flowType: "pkce"` fest). Wer die Mail auf dem Handy
// oeffnet, sich aber am Rechner registriert hat, scheitert daran.
//
// Deshalb bauen wir den Link selbst und loesen ihn hier mit `verifyOtp` ein.
// Gemessen gegen die echte Instanz: `verifyOtp({ token_hash, type: "signup" })`
// braucht KEIN PKCE, setzt die Sitzung selbst, bestaetigt die Adresse
// (email_confirmed_at wird gesetzt) und lehnt denselben Token beim zweiten
// Mal ab.
import { istSupabaseDrossel } from "@/lib/anmeldeFehler";
import { publicAppUrl } from "@/lib/appUrl";
import { supabaseAktiv } from "@/lib/supabase/konto";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Weiterleitung ueber die Standard-Web-API statt ueber NextResponse.
 *
 * Grund ist nicht Stilfrage: `next/server` laesst sich vom Test-Runner nicht
 * aufloesen (derselbe Grund, aus dem lib/oeffentlichePfade.ts ein eigenes
 * Modul ohne Importe ist). Mit NextResponse waere genau der Weg, der eine
 * Sitzung erzeugt, der einzige ohne durchgespielten Test. Die von verifyOtp
 * gesetzten Cookies haengen an cookies() aus next/headers und kommen so oder
 * so an die Antwort.
 */
function zurueck(pfad: string): Response {
  return Response.redirect(new URL(pfad, publicAppUrl()).toString(), 307);
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token")?.trim();
  // Der Athlet ist an dieser Stelle NICHT angemeldet. Jedes Ziel, auf das wir
  // ihn schicken, muss deshalb oeffentlich erreichbar sein — sonst leitet der
  // Proxy ihn wortlos auf /login um, und niemand erfaehrt, warum der Link
  // nicht ging. /login ist oeffentlich (lib/oeffentlichePfade.ts).
  if (!token) return zurueck("/login?fehler=bestaetigung");
  if (!supabaseAktiv()) return zurueck("/login?fehler=bestaetigung");

  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: "signup" });
    if (error) {
      // Gedrosselt (viele Bestaetigungen gleichzeitig, Supabase zaehlt je
      // Vercel-IP): der Link ist NICHT verbraucht — nochmals antippen hilft.
      if (istSupabaseDrossel(error)) {
        console.warn("Bestaetigung gedrosselt:", error.code, error.message);
        return zurueck("/login?fehler=gedrosselt");
      }
      // Abgelaufen, schon benutzt, oder gefaelscht — alle drei enden hier.
      // Unterschieden wird nicht: wer einen fremden Token raet, soll nicht
      // erfahren, ob er nah dran war.
      console.warn("Bestaetigung fehlgeschlagen:", error.code, error.message);
      return zurueck("/login?fehler=bestaetigung");
    }
  } catch (err) {
    // supabaseServer() liest cookies(). Beim Vorab-Rendern wirft das eine
    // framework-eigene Ausnahme, die die Seite als dynamisch markiert — wer
    // sie schluckt, bricht den Build (siehe tests/supabaseAuth.test.mjs).
    // Das Fragezeichen ist kein Zufall: ausserhalb der Next-Laufzeit (etwa im
    // Test-Runner) gibt es die Funktion nicht, und ein TypeError an dieser
    // Stelle wuerde genau den Fehlerpfad unbrauchbar machen, den sie schuetzt.
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow?.(err);
    console.error("Bestaetigung: unerwarteter Fehler:", err);
    return zurueck("/login?fehler=bestaetigung");
  }

  // verifyOtp hat die Sitzungs-Cookies gesetzt. Weiter geht es ueber das
  // Dashboard: es fragt die Einwilligung und schickt dann in die Einrichtung,
  // ein Konto fuer KI-Apps aber auf /ki (lib/mcp/einstieg.ts). Der Link wird
  // oft auf einem anderen Geraet geoeffnet als die Registrierung; dort fehlt
  // das Cookie des Auftrags, die Markierung in der Datenbank nicht.
  return zurueck("/");
}
