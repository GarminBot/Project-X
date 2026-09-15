// COROS Tagesdaten-Push (Abschnitt 5.5): die "Daily data receiving URL".
// COROS schickt je Athlet die letzten drei Tage — Schlaf, Ruhepuls, HRV,
// Schritte — sobald sich etwas geaendert hat. Fuer die Morgennachricht ist
// das der Moment, in dem die Nacht fertig ist: bei Garmin geht das mangels
// Push nur im 10-Minuten-Takt, hier kommt der Anstoss von COROS selbst.
//
// Echtheit wie beim Workout-Push (lib/corosWebhook.ts) — plus Zeitstempel
// gegen Wiedereinspielung, weil 5.5 einen mitschickt. Die Signatur selbst
// bleibt ungeprueft, solange COROS den Algorithmus nicht dokumentiert; die
// Begruendung steht im Kopf von lib/corosWebhook.ts.
//
// Auch hier: die Nutzlast ist nur der Ausloeser. Der Sync holt die Tage mit
// dem eigenen Token, und `dispatchProactiveCheck` entscheidet in einer
// eigenen Invocation, ob eine Nachricht faellig ist.

import { after } from "next/server";
import { corosAbgelehnt, corosOk, eindeutigeOpenIds, leseDailyPush, pruefeCorosPush } from "@/lib/corosWebhook";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getUserIdByExternalId } from "@/lib/repo";
import { mitSyncSperre } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const pruefung = pruefeCorosPush(req.headers, new URL(req.url));
  if (!pruefung.ok) {
    console.warn(`COROS-Tagesdaten-Push abgewiesen: ${pruefung.grund}`);
    return corosAbgelehnt(pruefung);
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return corosOk();
  }

  const openIds = eindeutigeOpenIds(leseDailyPush(body));
  if (openIds.length === 0) return corosOk();

  after(async () => {
    for (const openId of openIds) {
      try {
        const userId = await getUserIdByExternalId("coros", openId);
        if (!userId) {
          console.warn(`COROS-Tagesdaten-Push: kein Nutzer zu openId ${openId.slice(0, 8)}… gefunden.`);
          continue;
        }
        const { syncCorosForUser } = await import("@/lib/coros");
        await mitSyncSperre(userId, "coros", () => syncCorosForUser(userId), { warten: true });
        // Die Nacht ist fertig gewertet — genau der Moment, in dem die
        // Morgennachricht faellig sein kann. Faelligkeit und Dedup liegen dort.
        dispatchProactiveCheck(userId);
      } catch (err) {
        console.error("COROS-Tagesdaten-Push: Verarbeitung fehlgeschlagen:", err);
      }
    }
  });

  return corosOk();
}

export async function GET() {
  return new Response("COROS-Tagesdaten-Push: nur POST.", { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
}
