// Nachhol-Lauf für die proaktiven Nachrichten eines einzelnen Athleten, in
// einer EIGENEN, frisch getakteten Function-Invocation.
//
// Warum nicht direkt im after() der auslösenden Seite: after() bekommt KEIN
// eigenes Zeitbudget, es teilt sich das maxDuration der auslösenden Route
// (dieselbe Falle, an der die Plan-Neuerstellung dreimal gescheitert ist,
// siehe app/api/internal/plan-regenerate/route.ts). Ein Morgen-Briefing ist
// ein voller Sonnet-Aufruf mit grossem Kontext — das gehört nicht in das
// Restbudget eines Dashboard-Renders.
//
// Auth wie bei den Cron- und den anderen internen Routen: CRON_SECRET als
// Bearer-Token, kein Session-Cookie (Server-zu-Server ohne Browser).

import { runDueProactiveWork } from "@/lib/proactive";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const startedAt = Date.now();
  const expected = process.env.CRON_SECRET;
  if (!expected || req.headers.get("authorization") !== `Bearer ${expected}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { userId?: string } | null;
  if (!body?.userId) return new Response("userId erforderlich", { status: 400 });

  // Das Ergebnis mitgeben statt nur ok: sonst ist von aussen nicht
  // nachvollziehbar, ob eine Nachricht rausging, warum nicht, oder ob die
  // Reservierung gegriffen hat — genau die Frage, die bei den doppelten
  // Nachrichten wochenlang unbeantwortbar war.
  // Die Uhr dieser Invocation mitgeben: ohne sie bekaeme ein Modellaufruf
  // darin seine volle Basisfrist, unabhaengig davon, wieviel von den 60
  // Sekunden noch uebrig ist.
  const outcome = await runDueProactiveWork(body.userId, startedAt + maxDuration * 1000);
  return Response.json({ ok: true, ...outcome });
}
