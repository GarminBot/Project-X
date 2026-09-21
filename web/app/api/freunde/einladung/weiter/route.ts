// Loest das Einladungs-Cookie ein: loescht es und fuehrt auf die Annahme-Seite.
//
// Vom Dashboard aufgerufen, sobald eine Sitzung besteht und die Einrichtung
// durch ist (app/page.tsx). Das Cookie wird HIER geloescht, nicht auf der
// Seite — eine Server Component darf keine Cookies schreiben, und ohne die
// Loeschung liefe die Weiche auf dem Dashboard bei jedem Aufruf erneut.

import { cookies } from "next/headers";
import { publicAppUrl } from "@/lib/appUrl";
import { requireExistingUser } from "@/lib/auth";
import { PARTNER_EINLADUNG_COOKIE, normalisierePartnerCode } from "@/lib/partnerEinladungCookie";

export async function GET(): Promise<Response> {
  await requireExistingUser();
  const store = await cookies();
  const code = normalisierePartnerCode(store.get(PARTNER_EINLADUNG_COOKIE)?.value ?? "");
  store.delete(PARTNER_EINLADUNG_COOKIE);
  const basis = publicAppUrl();
  if (!code) return Response.redirect(new URL("/freunde", basis), 303);
  return Response.redirect(new URL(`/freunde/einladung/${encodeURIComponent(code)}`, basis), 303);
}
