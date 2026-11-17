// Der Einstieg von sniixx.com/mcp («Kostenlos testen»): wer Sniixx in einer
// KI-App nutzen will, registriert sich von hier aus und landet danach auf /ki
// statt in der Einrichtung des Coachs (lib/mcp/einstieg.ts).
//
// Oeffentlich (lib/oeffentlichePfade.ts), denn wer hier ankommt, hat meist noch
// kein Konto. Liest keine Athletendaten: ohne Sitzung setzt die Route nur das
// Cookie des Auftrags mit dem Einstiegs-Wert und schickt zur Registrierung, mit
// Sitzung gleich auf /ki.
import { getCurrentUser } from "@/lib/auth";
import { publicAppUrl } from "@/lib/appUrl";
import { einstiegsAntwort } from "@/lib/mcp/einstieg";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  return einstiegsAntwort({
    angemeldet: (await getCurrentUser()) != null,
    basis: publicAppUrl(),
    suche: new URL(req.url).search,
    sicher: process.env.NODE_ENV === "production",
  });
}
