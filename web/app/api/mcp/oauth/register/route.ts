// RFC 7591: eine KI-App (Claude, ChatGPT, Cursor …) holt sich einen client_id.
// Oeffentlich (lib/oeffentlichePfade.ts) — gedrosselt je IP, Regeln in lib/mcp/oauth.ts.
import { corsVorabantwort } from "@/lib/mcp/oauth";
import { registrierungsAntwort } from "@/lib/mcp/oauthEndpunkte";

export const runtime = "nodejs";

export function POST(req: Request) {
  return registrierungsAntwort(req);
}

export function OPTIONS() {
  return corsVorabantwort();
}
