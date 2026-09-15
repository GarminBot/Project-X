// Sprachnachricht aus dem Web-Chat -> Text.
//
// Der Browser nimmt auf (components/SprachAufnahme.tsx), laedt die Datei hier
// hoch und bekommt den Text zurueck. Das Senden an den Coach macht danach
// der Client ueber /api/coach, wie bei einer getippten Nachricht — damit
// Streaming, Marker und Fehlerpfade dort unveraendert bleiben und dieser
// Endpunkt genau EINE Sache tut.
//
// Auth wie /api/coach: requireUser plus sitzungIstAktuell. Ein widerrufenes
// Konto darf keine Transkription mehr bezahlen. Der Proxy laesst diesen Pfad
// ohnehin nur mit Sitzungs-Cookie durch; die Pruefung hier ist die zweite
// Verteidigung, wie ueberall unter app/api.

import { requireUser, sitzungIstAktuell } from "@/lib/auth";
import { CHAT_REGEL, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";
import { mitSpur } from "@/lib/llm/kontext";
import { verarbeiteSprachnachricht } from "@/lib/sprachnachrichtWeb";

// Download entfaellt, die Transkription braucht gemessen 1.4-2.3 s — 60 s
// sind Luft fuer einen langsamen Anbieter, nicht der Normalfall.
export const maxDuration = 60;

export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return Response.json({ ok: false, grund: "auth", meldung: "Nicht angemeldet." }, { status: 401 });
  }
  if (!(await sitzungIstAktuell(user))) {
    return Response.json({ ok: false, grund: "auth", meldung: "Sitzung abgelaufen — bitte neu anmelden." }, { status: 401 });
  }
  // Eigener Zaehler: die Transkription kostet (Gemini), und der Text geht
  // danach ohnehin durch die Chat-Drossel — ein gemeinsamer Zaehler wuerde
  // jede Sprachnachricht doppelt zaehlen. Vor formData(): eine gesperrte
  // Anfrage soll nicht erst 4 MB einlesen.
  const drossel = await pruefeUndZaehle("transkription", user.sub, CHAT_REGEL);
  if (!drossel.erlaubt) {
    return Response.json(
      { ok: false, grund: "drossel", meldung: sperrText(drossel.sperreSekunden) },
      { status: 429, headers: retryAfter(drossel.sperreSekunden) },
    );
  }
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ ok: false, grund: "keine-datei", meldung: "Keine Aufnahme erhalten." }, { status: 400 });

  // Eigene Spur: der Modellaufruf erscheint damit im Log und im Call-Budget
  // wie jeder andere Web-Aufruf, statt als "ohne-spur".
  const e = await mitSpur({ quelle: "web", userId: user.sub, budgetMs: maxDuration * 1000 }, () =>
    verarbeiteSprachnachricht(user.sub, form),
  );
  return Response.json(e.body, { status: e.status });
}
