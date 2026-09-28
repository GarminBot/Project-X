// Empfänger für Strava-Push-Events (siehe lib/stravaWebhook.ts).
//
// ZWEI-SEKUNDEN-REGEL: Strava erwartet sowohl beim Validierungs-Handshake
// (GET) als auch bei jedem Event (POST) innerhalb von zwei Sekunden eine
// 200-Antwort, sonst wird bis zu dreimal erneut zugestellt und die
// Subscription irgendwann als kaputt betrachtet. Deshalb antwortet der
// POST-Handler SOFORT und erledigt Sync + Coach-Nachricht danach über
// after() — das läuft, nachdem die Antwort raus ist, aber noch innerhalb
// derselben Function-Laufzeit.
//
// Sicherheit: die Route ist zwangsläufig öffentlich (Strava kann kein
// Session-Cookie schicken, siehe proxy.ts). Beim Handshake prüfen wir das
// verify_token; die Event-POSTs selbst sind bei Strava nicht signiert, sie
// lösen aber nur einen Sync für den Athleten aus, dessen ID wir bereits
// gespeichert haben — ein gefälschter Aufruf könnte also höchstens einen
// zusätzlichen Sync anstossen, keine fremden Daten sehen oder verändern.
// Die eigentlichen Trainingsdaten kommen NIE aus dem Event-Payload, sondern
// immer aus dem anschliessenden Abruf mit unserem eigenen Athleten-Token.
//
// Warum hier after() genügt, obwohl es sich das Zeitbudget mit der Anfrage
// teilt (die Lektion aus der Plan-Regenerierung): dieser Handler antwortet
// nach wenigen Millisekunden, verbraucht vom 60-Sekunden-Budget also praktisch
// nichts. Anders als beim Chat, der zuvor eine ganze Antwort gestreamt hatte,
// steht der Folgearbeit hier fast das volle Budget zur Verfügung.

import { after } from "next/server";
import { syncGarminActivitiesForUser } from "@/lib/garminConnect";
import { deleteConnection, getUserIdByExternalId } from "@/lib/repo";
import { stravaVerifyToken } from "@/lib/stravaWebhook";
import { schreibeStravaBeschreibungen } from "@/lib/stravaBeschreibungAblauf";
import { mitSyncSperre, sendPostWorkoutFeedback, syncStravaForUser } from "@/lib/sync";
import { STRAVA_WEBHOOK_REGEL, pruefeUndZaehle } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

// Validierungs-Handshake beim Anlegen der Subscription.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const erwartet = stravaVerifyToken();
  // Ohne eingerichteten Token besteht NIEMAND den Handshake — auch nicht mit
  // einem leeren hub.verify_token.
  if (!erwartet || mode !== "subscribe" || token !== erwartet || !challenge) {
    return new Response("Ungültige Verifizierung.", { status: 403 });
  }
  // Genau dieses Feld erwartet Strava zurück — Punkt im Schlüsselnamen.
  return Response.json({ "hub.challenge": challenge });
}

type StravaEvent = {
  object_type?: string;
  aspect_type?: string;
  object_id?: number;
  owner_id?: number;
  event_time?: number;
  updates?: Record<string, string>;
};

export async function POST(req: Request) {
  let event: StravaEvent | null = null;
  try {
    event = (await req.json()) as StravaEvent;
  } catch {
    // Trotzdem 200: ein Fehler hier würde Strava nur zu Wiederholungen
    // veranlassen, an denen sich nichts ändert.
    return Response.json({ ok: true });
  }

  const ownerId = event?.owner_id;
  // Neue Aktivität → synchronisieren und einordnen. "update" (nur Titel/Typ
  // geändert) bewusst nicht, das erzeugte nur unnötige Läufe.
  const newActivity = event?.object_type === "activity" && event?.aspect_type === "create" && ownerId != null;
  // Athlet hat der App den Zugriff entzogen: die gespeicherten Tokens sind ab
  // sofort tot. Ohne diese Behandlung bliebe eine Verbindung stehen, die bei
  // jedem Sync scheitert.
  const deauthorized =
    event?.object_type === "athlete" && event?.updates?.authorized === "false" && ownerId != null;

  if (newActivity || deauthorized) {
    // Der Aufruf ist unsigniert (Strava bietet keine Signatur), und eine
    // Athleten-ID ist oeffentlich. Ohne Zaehler konnte jeder POST mit einer
    // bekannten owner_id einen Sync gegen das ANWENDUNGSWEITE Strava-
    // Kontingent anstossen. Acht je zehn Minuten und ID reichen fuer jedes
    // echte Training samt Nachbearbeitungen; danach 200 ohne Arbeit — ein
    // 429 wuerde Strava nur zum Wiederholen bringen.
    const drossel = await pruefeUndZaehle("strava-webhook", String(ownerId), STRAVA_WEBHOOK_REGEL);
    if (!drossel.erlaubt) {
      console.warn(`Strava-Webhook: owner_id ${ownerId} gedrosselt (${drossel.sperreSekunden}s).`);
      return Response.json({ ok: true, gedrosselt: true });
    }
    after(async () => {
      try {
        const userId = await getUserIdByExternalId("strava", String(ownerId));
        if (!userId) {
          console.warn(`Strava-Webhook: kein Nutzer zu owner_id ${ownerId} gefunden.`);
          return;
        }

        if (deauthorized) {
          await deleteConnection(userId, "strava");
          console.warn(`Strava-Webhook: Zugriff entzogen, Verbindung für ${userId} entfernt.`);
          return;
        }
        // Warten statt ueberspringen: der Webhook WEISS, dass es neue Daten
        // gibt. Laeuft gerade ein Cron-Sync — was hier der Normalfall ist, weil
        // beide durch dieselbe neue Aktivitaet ausgeloest werden —, waere ein
        // Ueberspringen der Verlust genau dieser Information.
        await mitSyncSperre(userId, "strava", () => syncStravaForUser(userId), { warten: true });

        // Danach die Garmin-Aufzeichnung derselben Einheit holen, BEVOR der
        // Coach sie einordnet: Garmin ist das Gerät, das tatsächlich gemessen
        // hat — Strava ist bei diesem Nutzer nur die automatische
        // Weiterleitung. Bewusst nur die Aktivitäten, nicht die
        // Gesundheitsdaten (die gehen Tag für Tag über eigene Abrufe und
        // wären hier unnötige Last auf einer inoffiziellen Schnittstelle).
        // Schlägt es fehl (keine Garmin-Verbindung, Sitzung abgelaufen), ist
        // das kein Grund, die Rückmeldung ausfallen zu lassen — dann steht
        // eben nur die Strava-Zeile zur Verfügung.
        try {
          await mitSyncSperre(userId, "garmin", () => syncGarminActivitiesForUser(userId), { warten: true });
        } catch (err) {
          console.warn("Strava-Webhook: Garmin-Aktivitäten konnten nicht ergänzt werden:", err);
        }

        // Die Zeile in der Strava-Beschreibung VOR der Rueckmeldung: sie
        // braucht zwei kurze Strava-Aufrufe und kein Modell, die Rueckmeldung
        // dagegen bis zu einer halben Minute — und after() teilt sich das
        // Zeitbudget dieser Function. Wirft nie (lib/stravaBeschreibungAblauf.ts).
        await schreibeStravaBeschreibungen(userId);

        await sendPostWorkoutFeedback(userId);
      } catch (err) {
        console.error("Strava-Webhook: Verarbeitung fehlgeschlagen:", err);
      }
    });
  }

  return Response.json({ ok: true });
}
