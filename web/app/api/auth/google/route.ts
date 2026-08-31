// Startet die Anmeldung ueber Google.
//
// Bewusst eine Route und kein Knopf mit clientseitigem SDK: die Sitzungs-
// Cookies sind httpOnly, ein Browser-Client koennte die Sitzung anschliessend
// gar nicht schreiben. Der Server holt die Adresse und leitet weiter.
import { publicAppUrl } from "@/lib/appUrl";
import { googleMoeglich, googleStart } from "@/lib/supabase/oauth";

export const runtime = "nodejs";

export async function GET() {
  if (!googleMoeglich()) {
    return Response.redirect(new URL("/login?fehler=google-aus", publicAppUrl()), 303);
  }
  const ziel = await googleStart(publicAppUrl());
  if (!ziel) {
    return Response.redirect(new URL("/login?fehler=google", publicAppUrl()), 303);
  }
  return Response.redirect(ziel, 303);
}
