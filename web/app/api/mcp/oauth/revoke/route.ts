// RFC 7009: eine App widerruft ein Token — die Verbindung faellt (lib/mcp/oauthRepo.ts).
import { corsVorabantwort } from "@/lib/mcp/oauth";
import { widerrufsAntwort } from "@/lib/mcp/oauthEndpunkte";

export const runtime = "nodejs";

export function POST(req: Request) {
  return widerrufsAntwort(req);
}

export function OPTIONS() {
  return corsVorabantwort();
}
