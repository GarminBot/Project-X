import { clearSessionCookie } from "@/lib/auth";
import { meldeAb } from "@/lib/supabase/konto";

export const runtime = "nodejs";

export async function POST() {
  await meldeAb();
  await clearSessionCookie();
  return Response.json({ ok: true });
}

/**
 * Abmelden per Weiterleitung — fuer den Fall, dass eine Seite feststellt, dass
 * das Konto zum Session-Cookie gar nicht mehr existiert (requireExistingUser).
 *
 * WARUM ALS ROUTE UND NICHT DIREKT: Cookies duerfen in Next.js nur in einer
 * Server Action oder einem Route Handler geaendert werden. Der bisherige
 * Versuch, das Cookie direkt in der Server Component zu loeschen, warf deshalb
 * — und erzeugte genau die Fehlerseite, die er verhindern sollte: ein
 * geloeschtes Konto machte die ganze App unbenutzbar, ohne Weg zurueck ausser
 * das Cookie von Hand zu entfernen.
 */
export async function GET(req: Request) {
  await meldeAb();
  await clearSessionCookie();
  return Response.redirect(new URL("/login", req.url), 303);
}
