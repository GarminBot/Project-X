// Ein Athlet, eine eigene Invocation — der Arbeiter des Fan-outs.
//
// ── WARUM NICHT /api/internal/proactive ERWEITERN ──────────────────────────
//
// Die Route sieht aehnlich aus, ist aber etwas anderes. Sie hat sechs
// Aufrufer ueber dispatchProactiveCheck (Dashboard, /coach, /plan, Telegram,
// WHOOP-Webhook, Apple-Health-Ingest) und setzt bewusst KEINEN
// lastBackgroundCheckAt — mit ausdruecklicher Begruendung in lib/proactive.ts:
// setzte der eigene Seitenaufruf ihn mit, koennte das Banner auf
// /verbindungen gar nicht rot werden, weil man es im selben Moment gruen
// faerbt, in dem man nachsieht.
//
// Ein Flag, das entscheidet, ob dieser Zeitstempel geschrieben wird, versteckt
// genau die Semantik, an der der einzige Gesundheits-Indikator haengt. Zwei
// Verhalten hinter einer URL, von denen eines still einen Indikator entwertet
// — das rekonstruiert in sechs Monaten niemand mehr. Die gemeinsame Logik
// liegt trotzdem nur einmal da (lib/athletenTick.ts).
//
// ── WARUM KEIN sofortAnnehmen ──────────────────────────────────────────────
//
// Die Cron-Routen antworten sofort, weil der externe Dienst nach 30 Sekunden
// abbricht und den Job nach genug Fehlschlaegen deaktiviert. Hier ist der
// Aufrufer unser EIGENER Verteiler — und an der Antwort haengen sowohl die
// Gleichzeitigkeitsbremse als auch die Fehlerzaehlung und damit der Alarm.
// Sofortantwort waere hier der Fehler, nicht die Loesung.
import type { ConnectionProvider } from "@/lib/repo";
import { athletenTick } from "@/lib/athletenTick";
import { isAuthorizedCronCall } from "@/lib/cronAuth";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isAuthorizedCronCall(req)) return new Response("Unauthorized", { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { userId?: string; ueberspringe?: string[] }
    | null;
  if (!body?.userId) return new Response("userId erforderlich", { status: 400 });

  try {
    const ergebnis = await athletenTick(body.userId, startedAt + maxDuration * 1000, {
      ueberspringe: body.ueberspringe as ConnectionProvider[] | undefined,
    });
    return Response.json(ergebnis);
  } catch (err) {
    // ── 200 MIT FEHLERFELD, NICHT 500 ────────────────────────────────────
    //
    // athletenTick faengt selbst schon jeden der drei Schritte ab; was hier
    // ankommt, ist eine Ausnahme aus dem Rahmen drumherum. Sie als 500 zu
    // melden waere fuer den Verteiler nicht von "die Route gibt es gar nicht"
    // zu unterscheiden — und der faellt bei 401/404/400 auf die eigene
    // Ausfuehrung zurueck. Ein Rueckfall nach einem Lauf, der bereits
    // gearbeitet hat, waere ein doppelter Sync.
    //
    // Als 200 mit gefuelltem Fehlerfeld zaehlt der Athlet als "fertig, mit
    // Fehler" — und der Text landet in errors[0], den die Alarmnachricht
    // ausgibt.
    return Response.json({
      userId: body.userId,
      syncFehler: [],
      proaktiv: null,
      proaktivFehler: err instanceof Error ? err.message : String(err),
      dauerMs: Date.now() - startedAt,
    });
  }
}
