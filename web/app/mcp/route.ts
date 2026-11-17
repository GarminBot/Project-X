// Der MCP-Endpunkt: https://app.sniixx.com/mcp
//
// Claude, ChatGPT, Cursor und andere KI-Apps sprechen hier mit Sniixx
// (Streamable HTTP, zustandslos). Oeffentlich im Proxy
// (lib/oeffentlichePfade.ts): die Anmeldung ist ein Bearer-Token aus unserem
// OAuth-Server, nie ein Cookie. Ablauf und Regeln in lib/mcp/endpunkt.ts.
import { mcpAntwort } from "@/lib/mcp/endpunkt";

export const runtime = "nodejs";
// Ein Live-Abruf bei Garmin oder eine Planaenderung samt Pruefung dauert
// Sekunden, nicht Minuten.
export const maxDuration = 60;

export function POST(req: Request) {
  return mcpAntwort(req);
}

export function GET(req: Request) {
  return mcpAntwort(req);
}

export function DELETE(req: Request) {
  return mcpAntwort(req);
}

export function OPTIONS(req: Request) {
  return mcpAntwort(req);
}
