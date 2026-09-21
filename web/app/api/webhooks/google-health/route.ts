// Empfaenger fuer Google-Health-Benachrichtigungen ("bei Nutzer X gibt es
// neue Daten").
//
// EINRICHTUNG (Betreiber, einmalig; DEPLOYMENT.md 10h): einen Subscriber
// ueber die API anlegen (POST /v4/projects/{projektnummer}/subscribers, mit
// den Cloud-Zugangsdaten des Projekts, nicht mit einem Athleten-Token) —
// endpointUri = <APP_URL>/api/webhooks/google-health, endpointAuthorization.
// secret = GOOGLE_HEALTH_WEBHOOK_SECRET, subscriptionCreatePolicy AUTOMATIC
// fuer exercise, sleep, daily-resting-heart-rate, daily-heart-rate-
// variability, weight, steps. Google prueft die Adresse beim Anlegen.
//
// SICHERHEIT: die Route ist zwangslaeufig oeffentlich (lib/oeffentlichePfade.ts).
// Google schickt das beim Anlegen hinterlegte Geheimnis im Authorization-
// Header jeder Benachrichtigung; es wird in konstanter Zeit verglichen, und
// ohne Uebereinstimmung endet der Aufruf mit 401, bevor irgendetwas passiert.
// Google signiert die Nutzlast zusaetzlich mit ECDSA (Header
// GOOGLE-HEALTH-API-SIGNATURE); der oeffentliche Schluessel und das genaue
// Verfahren sind in der Referenz (Stand 21.09.2026) nicht beschrieben —
// `pruefeSignatur` in lib/googleHealthWebhook.ts ist die eine Stelle, an die
// es kommt, sobald Google es nennt. Bis dahin traegt das Geheimnis allein.
//
// Wie bei Strava, WHOOP und COROS gilt: die Daten kommen NIE aus der
// Nutzlast, sondern immer aus dem anschliessenden Abruf mit dem eigenen
// Athleten-Token. Die Nutzlast ist nur der Ausloeser (welche healthUserId).
// Ihr genaues Format ist nicht dokumentiert — gelesen wird deshalb tolerant:
// jede Zeichenkette, die wie eine healthUserId aussieht, an den bekannten
// Stellen (healthUserId, user, userId, users/…). Findet sich keine, wird
// nichts ausgeloest und das protokolliert — lieber ein sichtbarer Abbruch als
// ein Sync fuer alle.

import { after } from "next/server";
import { getUserIdByExternalId } from "@/lib/repo";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { mitSyncSperre, sendPostWorkoutFeedback } from "@/lib/sync";
import { healthUserIdsAus, pruefeGeheimnis } from "@/lib/googleHealthWebhook";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Googles Pruefung beim Anlegen des Subscribers. Das Verfahren ist nicht
 * dokumentiert; beantwortet wird ein GET mit 200 und — falls mitgeschickt —
 * dem Wert eines Challenge-Parameters (`challenge`, `hub.challenge`,
 * `verificationToken`), so wie es Strava und Meta tun. Mehr laesst sich ohne
 * Beleg nicht bauen; scheitert das Anlegen, steht der Grund in Googles
 * Antwort (FailedPreconditionException) und dieser Handler ist die Stelle.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const challenge =
    url.searchParams.get("challenge") ?? url.searchParams.get("hub.challenge") ?? url.searchParams.get("verificationToken");
  if (challenge) return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
  return Response.json({ ok: true });
}

export async function POST(req: Request) {
  const check = pruefeGeheimnis(req.headers.get("authorization"), process.env.GOOGLE_HEALTH_WEBHOOK_SECRET);
  if (!check.ok) {
    console.warn(`Google-Health-Webhook abgewiesen: ${check.grund}`);
    return new Response("Nicht autorisiert.", { status: check.status });
  }

  const rawBody = await req.text();
  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return Response.json({ ok: true });
  }

  const ids = healthUserIdsAus(payload);
  if (ids.length === 0) {
    console.warn(`Google-Health-Webhook: keine healthUserId in der Nutzlast (${rawBody.slice(0, 200)}).`);
    return Response.json({ ok: true });
  }

  after(async () => {
    for (const healthUserId of ids) {
      try {
        const userId = await getUserIdByExternalId("google_health", healthUserId);
        if (!userId) {
          // Verbindung ohne gespeicherte healthUserId (Identitaet beim
          // Verbinden nicht abrufbar) — der naechste regulaere Sync traegt sie
          // nach, danach greift der Webhook auch fuer dieses Konto.
          console.warn(`Google-Health-Webhook: kein Nutzer zu healthUserId ${healthUserId}.`);
          continue;
        }
        const { syncGoogleHealthForUser } = await import("@/lib/googleHealth");
        // Warten statt ueberspringen: der Webhook ist die Nachricht, dass es
        // neue Daten gibt — sie zu verlieren waere ein Rueckschritt.
        await mitSyncSperre(userId, "google_health", () => syncGoogleHealthForUser(userId), { warten: true });
        // Neue Einheit -> Rueckmeldung nach dem Training; fertig gewertete
        // Nacht -> Morgennachricht. Beides dedupliziert sich selbst.
        await sendPostWorkoutFeedback(userId);
        dispatchProactiveCheck(userId);
      } catch (err) {
        console.error("Google-Health-Webhook: Verarbeitung fehlgeschlagen:", err);
      }
    }
  });

  return Response.json({ ok: true });
}
