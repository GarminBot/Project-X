// Erstellt (und schickt) einen Wochen-Ernaehrungsplan in einer EIGENEN
// Invocation — angestossen vom Cron (lib/essplanRunde.ts) oder vom
// Chat-Werkzeug (lib/essplanTool.ts).
//
// Antwortet SOFORT und arbeitet in after() weiter: der Aufrufer wartet nicht
// auf einen Modellaufruf mit sieben Tagen Ausgabe.
//
// 800 statt 300 Sekunden, wie app/api/internal/plan-regenerate (Pro-Tarif):
// gemessen am 23.09.2026 braucht ein Plan 1-3 Minuten, und der schlechteste
// Fall — ein Modell laeuft in seine 120-s-Frist, das andere antwortet, der Entwurf
// muss ein zweites Mal — liegt bei rund fuenf. Mit 300 stuende genau dieser
// Fall am Beil, und ein harter Abbruch umgeht jedes catch.
//
// Auth wie bei den anderen internen Routen: INTERNAL_SECRET als Bearer-Token.

import { istInternerAufruf } from "@/lib/internalAuth";
import { essplanImHintergrund, type EssplanAuftrag } from "@/lib/essplanRunde";
import { MAX_ANWEISUNG } from "@/lib/essplan";

export const runtime = "nodejs";
export const maxDuration = 800;

const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;
const QUELLEN = new Set(["automatisch", "coach", "seite"]);

export async function POST(req: Request) {
  if (!istInternerAufruf(req)) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json().catch(() => null)) as (Partial<EssplanAuftrag> & { userId?: string }) | null;
  if (!body?.userId || !body.start || !ISO_TAG.test(body.start) || !QUELLEN.has(body.quelle ?? "")) {
    return new Response("userId, start (YYYY-MM-DD) und quelle erforderlich", { status: 400 });
  }
  const auftrag: EssplanAuftrag = {
    start: body.start,
    quelle: body.quelle as EssplanAuftrag["quelle"],
    versuch: typeof body.versuch === "number" && body.versuch >= 1 ? Math.floor(body.versuch) : 1,
    anweisung: typeof body.anweisung === "string" ? body.anweisung.slice(0, MAX_ANWEISUNG) : null,
  };
  // Das Budget DIESER Invocation, mit Reserve fuer Speichern und Versand: die
  // Frist jedes Modellaufrufs richtet sich danach, statt dass ein zweiter
  // Entwurf in Vercels Beil laeuft.
  essplanImHintergrund(body.userId, auftrag, (maxDuration - 20) * 1000);
  return Response.json({ ok: true, angenommen: true }, { status: 202 });
}
