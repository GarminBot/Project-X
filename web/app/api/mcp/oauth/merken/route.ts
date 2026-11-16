// Merkt sich eine MCP-Anmeldung (Cookie) und schickt zur Anmeldung oder zur
// Einwilligung — fuer jemanden, der /mcp/verbinden ohne Sitzung oder ohne
// Einwilligung geoeffnet hat (lib/mcp/auftragCookie.ts).
//
// Oeffentlich (lib/oeffentlichePfade.ts): es gibt hier oft noch keine Sitzung.
// Die Route liest keine Athletendaten; sie setzt nur ein httpOnly-Cookie mit
// den OAuth-Parametern. Geprueft wird die Anfrage erst wieder auf
// /mcp/verbinden — mit Sitzung.
import { cookies } from "next/headers";
import { publicAppUrl } from "@/lib/appUrl";
import { MCP_AUFTRAG_COOKIE, MCP_AUFTRAG_COOKIE_SEKUNDEN, auftragAus } from "@/lib/mcp/auftragCookie";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const auftrag = auftragAus(url.searchParams);
  const basis = publicAppUrl();
  if (!auftrag) return Response.redirect(new URL("/login", basis), 303);
  const store = await cookies();
  store.set(MCP_AUFTRAG_COOKIE, auftrag, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MCP_AUFTRAG_COOKIE_SEKUNDEN,
    path: "/",
  });
  const ziel = url.searchParams.get("ziel") === "einwilligung" ? `/einwilligung?weiter=${encodeURIComponent("/api/mcp/weiter")}` : "/login";
  return Response.redirect(new URL(ziel, basis), 303);
}
