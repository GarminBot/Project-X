// Empfänger für WHOOP-Push-Events (v2-Modellversion, UUID-IDs).
//
// Einrichtung: im WHOOP-Developer-Dashboard bei der App unter "Webhooks" die
// URL `<APP_URL>/api/webhooks/whoop` eintragen und Modellversion v2 wählen —
// es gibt keinen Subscription-API-Aufruf wie bei Strava, die URL im Dashboard
// genügt.
//
// Sicherheit: die Route ist zwangsläufig öffentlich (siehe proxy.ts), aber
// jeder POST ist von WHOOP mit HMAC-SHA256 über den Client-Secret signiert —
// ungültig signierte Aufrufe enden hier mit 401, bevor irgendetwas passiert
// (stärker als beim Strava-Webhook, dessen Events unsigniert sind).
//
// Wie beim Strava-Webhook gilt: die eigentlichen Daten kommen NIE aus dem
// Event-Payload, sondern immer aus dem anschliessenden Abruf mit dem eigenen
// Athleten-Token. Der Handler antwortet sofort; Sync + Folgearbeit laufen über
// after() — er verbraucht vom 60-Sekunden-Budget praktisch nichts.

import { after } from "next/server";
import { deleteActivityByExternalId, getUserIdByExternalId } from "@/lib/repo";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { mitSyncSperre, sendPostWorkoutFeedback, syncWhoopForUser } from "@/lib/sync";
import { verifyWhoopSignature } from "@/lib/whoopWebhook";

export const runtime = "nodejs";
export const maxDuration = 60;

type WhoopEvent = {
  user_id?: number;
  id?: string | number; // v2: UUID (bei recovery.* die UUID der zugehörigen Nacht)
  type?: string; // "workout.updated" | "workout.deleted" | "sleep.updated" | ...
  trace_id?: string;
};

export async function POST(req: Request) {
  // Signatur wird über den ROHEN Body gebildet — erst prüfen, dann parsen.
  const rawBody = await req.text();
  const check = verifyWhoopSignature(
    rawBody,
    req.headers.get("x-whoop-signature-timestamp"),
    req.headers.get("x-whoop-signature"),
  );
  if (!check.ok) {
    console.warn(`WHOOP-Webhook abgewiesen: ${check.grund}`);
    return new Response("Ungültige Signatur.", { status: 401 });
  }

  let event: WhoopEvent | null = null;
  try {
    event = JSON.parse(rawBody) as WhoopEvent;
  } catch {
    return Response.json({ ok: true });
  }

  const whoopUserId = event?.user_id;
  const typ = event?.type ?? "";
  if (whoopUserId == null || !typ) return Response.json({ ok: true });

  after(async () => {
    try {
      const userId = await getUserIdByExternalId("whoop", String(whoopUserId));
      if (!userId) {
        // Verbindung von vor diesem Feature ohne gespeicherte WHOOP-User-ID —
        // der nächste reguläre Sync trägt sie nach (lib/sync.ts), danach
        // greifen die Webhooks auch für dieses Konto.
        console.warn(`WHOOP-Webhook: kein Nutzer zu user_id ${whoopUserId} gefunden (${typ}).`);
        return;
      }

      // Gelöschtes Workout: die Zeile direkt entfernen — ein Sync sieht nur,
      // was existiert, nicht, was verschwunden ist.
      if (typ === "workout.deleted" && typeof event?.id === "string") {
        await deleteActivityByExternalId(userId, "Whoop", event.id);
        return;
      }

      // Alles Übrige (workout.updated, sleep.*, recovery.*) heisst: bei WHOOP
      // liegen neuere Daten — einmal syncen deckt alle Kategorien ab.
      // Warten statt ueberspringen — und hier wiegt es am schwersten: WHOOPs
      // Refresh-Token ist ein EINWEG-Token. Zwei gleichzeitige Laeufe loesen
      // dasselbe ein, einer bekommt einen Fehler, und im schlechtesten Fall ist
      // die Verbindung dauerhaft tot.
      await mitSyncSperre(userId, "whoop", () => syncWhoopForUser(userId), { warten: true });

      if (typ === "workout.updated") {
        // Neue/fertig gewertete Einheit → dieselbe proaktive Einordnung wie
        // beim Strava-Webhook (Dedup über coach_note_claimed_at verhindert
        // Doppeltes, falls parallel der Cron läuft).
        await sendPostWorkoutFeedback(userId);
      } else if (typ === "sleep.updated" || typ === "recovery.updated") {
        // WHOOP hat die Nacht fertig gewertet — genau der Moment, in dem die
        // Morgennachricht fällig sein kann. Eigene Invocation mit eigenem
        // Zeitbudget; die Fälligkeits- und Dedup-Prüfung liegt dort.
        dispatchProactiveCheck(userId);
      }
    } catch (err) {
      console.error("WHOOP-Webhook: Verarbeitung fehlgeschlagen:", err);
    }
  });

  return Response.json({ ok: true });
}
