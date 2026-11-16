// RFC 9728: wo der MCP seinen Autorisierungs-Server nennt (lib/mcp/oauth.ts).
//
// Zwei Adressen, ein Dokument: mit Pfad (/.well-known/oauth-protected-resource/mcp,
// so probiert die Spezifikation zuerst) und ohne (der Rueckfall). Jeder andere
// Pfad gehoert zu keiner Ressource von uns.
import { corsVorabantwort } from "@/lib/mcp/oauth";
import { schutzMetadatenAntwort } from "@/lib/mcp/oauthEndpunkte";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ pfad?: string[] }> }) {
  const { pfad } = await params;
  if (pfad && pfad.join("/") !== "mcp") return new Response("Not Found", { status: 404 });
  return schutzMetadatenAntwort();
}

export function OPTIONS() {
  return corsVorabantwort();
}
