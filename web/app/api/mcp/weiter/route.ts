// Loest das MCP-Cookie ein: loescht es und fuehrt zurueck auf /mcp/verbinden
// mit der gemerkten Anfrage (lib/mcp/auftragCookie.ts).
//
// Hinter der Anmeldung (der Proxy schickt ohne Sitzung auf /login). Aufgerufen
// vom Dashboard und von der Einrichtung, sobald eine Sitzung besteht, und als
// Ziel der Einwilligung. Das Cookie wird HIER geloescht — eine Server
// Component darf keine Cookies schreiben, und ohne die Loeschung liefe die
// Weiche bei jedem Aufruf erneut.
import { cookies } from "next/headers";
import { publicAppUrl } from "@/lib/appUrl";
import { requireExistingUser } from "@/lib/auth";
import { MCP_AUFTRAG_COOKIE, auftragAus } from "@/lib/mcp/auftragCookie";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  await requireExistingUser();
  const store = await cookies();
  const roh = store.get(MCP_AUFTRAG_COOKIE)?.value ?? "";
  store.delete(MCP_AUFTRAG_COOKIE);
  const basis = publicAppUrl();
  // Noch einmal durch dieselbe Pruefung: das Cookie kam vom Browser.
  const auftrag = auftragAus(new URLSearchParams(roh));
  if (!auftrag) return Response.redirect(new URL("/ki", basis), 303);
  return Response.redirect(new URL(`/mcp/verbinden?${auftrag}`, basis), 303);
}
