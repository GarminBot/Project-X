// Startet die Anmeldung ueber Google.
//
// Bewusst eine Route und kein Knopf mit clientseitigem SDK: die Sitzungs-
// Cookies sind httpOnly, ein Browser-Client koennte die Sitzung anschliessend
// gar nicht schreiben. Der Server holt die Adresse und leitet weiter.
//
// Seit dem 04.11.2026 nimmt die Route einen Code mit (?code=…): stand auf
// /login schon einer im Feld (QR-Code eines Flyers, Einladungslink), haelt ihn
// ein Cookie ueber Google hinweg fest, und /willkommen traegt ihn wieder ein
// (lib/codeCookie.ts). Ob er gilt, prueft erst die Registrierung.
import { cookies } from "next/headers";
import { publicAppUrl } from "@/lib/appUrl";
import { CODE_COOKIE, CODE_COOKIE_SEKUNDEN, normalisiereCookieCode } from "@/lib/codeCookie";
import { googleMoeglich, googleStart } from "@/lib/supabase/oauth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!googleMoeglich()) {
    return Response.redirect(new URL("/login?fehler=google-aus", publicAppUrl()), 303);
  }
  const ziel = await googleStart(publicAppUrl());
  if (!ziel) {
    return Response.redirect(new URL("/login?fehler=google", publicAppUrl()), 303);
  }
  const code = normalisiereCookieCode(new URL(req.url).searchParams.get("code"));
  if (code) {
    (await cookies()).set(CODE_COOKIE, code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: CODE_COOKIE_SEKUNDEN,
      path: "/",
    });
  }
  return Response.redirect(ziel, 303);
}
