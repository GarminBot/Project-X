// Der Token-Endpunkt des MCP: Code einloesen (PKCE S256) oder Erneuerungs-Token
// wechseln. Oeffentlich (lib/oeffentlichePfade.ts) — die App weist sich mit
// client_id (und Geheimnis, falls sie eines hat) aus; Regeln in lib/mcp/.
import { corsVorabantwort } from "@/lib/mcp/oauth";
import { tokenAntwort } from "@/lib/mcp/oauthEndpunkte";

export const runtime = "nodejs";

export function POST(req: Request) {
  return tokenAntwort(req);
}

export function OPTIONS() {
  return corsVorabantwort();
}
