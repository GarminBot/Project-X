// Interne Route: die Streckensuche fuer EIN Rennen (AUFTRAG-STRECKE-UND-
// HOEHENMETER.md, Phase 2). Angestossen von lib/streckenSucheAblauf.ts nach
// dem Anlegen eines Wettkampfs und aus dem Athleten-Takt.
//
// Eine eigene Route, damit die Suche ihr eigenes Zeitbudget hat: 10–30 s,
// im schlechtesten Fall zweieinhalb Minuten (zehn Seiten, fuenf Dateien).
// Ob wirklich gesucht wird, entscheidet sucheUndSpeichere mit der
// Reservierung — ein doppelter Anstoss sucht deshalb nur einmal.

import { mitSpur, spurAbschluss } from "@/lib/llm/kontext";
import { istInternerAufruf } from "@/lib/internalAuth";
import { sucheUndSpeichere } from "@/lib/streckenSucheAblauf";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  return mitSpur({ quelle: "intern" }, async () => {
    try {
      return await suchen(req);
    } finally {
      spurAbschluss();
    }
  });
}

async function suchen(req: Request) {
  if (!istInternerAufruf(req)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { userId?: string; raceId?: string };
  if (!body.userId || !body.raceId) {
    return new Response("userId und raceId erforderlich", { status: 400 });
  }
  const antwort = await sucheUndSpeichere(body.userId, body.raceId);
  return Response.json({ ok: antwort.ok, ergebnis: antwort.ergebnis });
}
