// Merkt sich eine Trainingspartner-Einladung (Cookie) und schickt zur
// Anmeldung — fuer jemanden, der den WhatsApp-Link OHNE Konto geoeffnet hat.
//
// Oeffentlich (lib/oeffentlichePfade.ts): hier gibt es noch keine Sitzung.
// Die Route liest keine Athletendaten; sie prueft nur, dass der Code die Form
// eines Codes hat, und setzt ein httpOnly-Cookie. Ob der Code gilt, prueft
// die Annahme-Seite mit Sitzung — ein ungueltiger Code kostet hier nichts.

import { cookies } from "next/headers";
import { publicAppUrl } from "@/lib/appUrl";
import { PARTNER_EINLADUNG_COOKIE, PARTNER_EINLADUNG_COOKIE_SEKUNDEN, normalisierePartnerCode } from "@/lib/partnerEinladungCookie";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = normalisierePartnerCode(url.searchParams.get("code") ?? "");
  const basis = publicAppUrl();
  if (!code) return Response.redirect(new URL("/login", basis), 303);
  const store = await cookies();
  store.set(PARTNER_EINLADUNG_COOKIE, code, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: PARTNER_EINLADUNG_COOKIE_SEKUNDEN,
    path: "/",
  });
  const neu = url.searchParams.get("ziel") === "neu";
  return Response.redirect(new URL(neu ? "/login?neu=1" : "/login", basis), 303);
}
