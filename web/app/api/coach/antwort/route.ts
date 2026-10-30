// Holt die gespeicherte Antwort auf eine Nachricht nach, deren Strom im
// Browser abriss (lib/antwortNachholen.ts erklaert den Anlass).
//
// POST statt GET: der Text der Nachricht gehoert nicht in eine Adresse, die in
// Logs landet. Nur lesend, nur der eigene Verlauf.

import { getCurrentUser, sitzungIstAktuell } from "@/lib/auth";
import { getCoachMessages } from "@/lib/repo";
import { antwortNachNachricht } from "@/lib/antwortNachholen";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Nicht angemeldet — bitte neu anmelden.", { status: 401 });
  if (!(await sitzungIstAktuell(user))) {
    return new Response("Sitzung abgelaufen — bitte neu anmelden.", { status: 401 });
  }
  let text = "";
  let seitMs: number | undefined;
  try {
    const body = (await req.json()) as { text?: unknown; seitMs?: unknown };
    text = typeof body.text === "string" ? body.text.slice(0, 8_000) : "";
    seitMs = typeof body.seitMs === "number" ? body.seitMs : undefined;
  } catch {
    return new Response("Ungueltige Anfrage.", { status: 400 });
  }
  const verlauf = await getCoachMessages(user.sub, 1, 60);
  return Response.json(antwortNachNachricht(verlauf, text, { seitMs }));
}
