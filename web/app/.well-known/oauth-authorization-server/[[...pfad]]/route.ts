// RFC 8414: was der Autorisierungs-Server des MCP kann (lib/mcp/oauth.ts).
//
// Der Issuer ist die App ohne Pfad, also gilt die Adresse ohne Einschub. Mit
// Einschub "/mcp" antworten wir trotzdem: manche Clients setzen den Pfad der
// Ressource ein, obwohl der Issuer keinen hat.
import { corsVorabantwort } from "@/lib/mcp/oauth";
import { serverMetadatenAntwort } from "@/lib/mcp/oauthEndpunkte";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ pfad?: string[] }> }) {
  const { pfad } = await params;
  if (pfad && pfad.join("/") !== "mcp") return new Response("Not Found", { status: 404 });
  return serverMetadatenAntwort();
}

export function OPTIONS() {
  return corsVorabantwort();
}
