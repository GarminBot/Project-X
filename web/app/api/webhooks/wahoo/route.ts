// Empfänger für Wahoo-Push-Events.
//
// Einrichtung: im Wahoo-Developer-Portal bei der App die URL
// `<APP_URL>/api/webhooks/wahoo` eintragen und dort denselben Token hinterlegen,
// der hier als WAHOO_WEBHOOK_TOKEN steht.
//
// ── SICHERHEIT: SCHWÄCHER ALS BEI WHOOP, UND DAS GEHÖRT GESAGT ─────────────
//
// Wahoo signiert seine Events NICHT. Die Dokumentation nennt als einzigen
// Schutz einen selbst gewählten Token, den Wahoo im Rumpf mitschickt: "specify
// a token that you would like us to send. Any request that doesn't include
// this token should be ignored." Es gibt also kein HMAC wie bei WHOOP und
// nichts, was den Absender beweist — wer den Token kennt, kann Ereignisse
// erfinden.
//
// Daraus folgt die wichtigste Entscheidung hier: die Nutzlast wird
// AUSSCHLIESSLICH als Auslöser gelesen, nie als Datenquelle. Was gespeichert
// wird, holt der anschliessende Sync mit dem eigenen Athleten-Token. Selbst
// mit geleaktem Token kann ein Fremder damit höchstens einen Sync auslösen,
// keine erfundene Trainingseinheit einschleusen. (Beim Strava-Webhook gilt
// dieselbe Regel, dort ebenfalls mangels Signatur.)
//
// Ohne gesetzten Token wird ABGEWIESEN statt durchgelassen: eine offene Route
// ist der schlechtere Ausfall als eine, die vorübergehend nichts annimmt.

import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { getUserIdByExternalId } from "@/lib/repo";
import { mitSyncSperre, sendPostWorkoutFeedback } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

type WahooEvent = {
  event_type?: string;
  webhook_token?: string;
  user?: { id?: number | string };
};

/**
 * Token-Vergleich in konstanter Zeit.
 *
 * Ein `===` auf einem Geheimnis bricht beim ersten abweichenden Zeichen ab und
 * verrät über die Laufzeit, wie viele Zeichen stimmten. Bei einem Wert, der
 * hier der EINZIGE Schutz ist, ist das keine Kleinigkeit.
 */
function tokenStimmt(gesendet: string | undefined, erwartet: string): boolean {
  if (!gesendet) return false;
  const a = Buffer.from(gesendet);
  const b = Buffer.from(erwartet);
  // Ungleiche Länge ist ohnehin falsch — und timingSafeEqual wirft dann.
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const erwartet = process.env.WAHOO_WEBHOOK_TOKEN;
  if (!erwartet) {
    console.warn("Wahoo-Webhook: WAHOO_WEBHOOK_TOKEN ist nicht gesetzt — Aufruf abgewiesen.");
    return new Response("Webhook ist nicht konfiguriert.", { status: 503 });
  }

  let event: WahooEvent | null = null;
  try {
    event = (await req.json()) as WahooEvent;
  } catch {
    return new Response("Ungültige Nutzlast.", { status: 400 });
  }

  if (!tokenStimmt(event?.webhook_token, erwartet)) {
    console.warn("Wahoo-Webhook abgewiesen: Token fehlt oder stimmt nicht.");
    return new Response("Nicht autorisiert.", { status: 401 });
  }

  const wahooUserId = event?.user?.id;
  const typ = event?.event_type ?? "";
  if (wahooUserId == null) return Response.json({ ok: true });

  after(async () => {
    try {
      const userId = await getUserIdByExternalId("wahoo", String(wahooUserId));
      if (!userId) {
        // Verbindung ohne gespeicherte Wahoo-Kennung (der Abruf beim Verbinden
        // darf scheitern, ohne das Verbinden zu verhindern). Der reguläre Sync
        // läuft weiter, nur der Webhook greift für dieses Konto noch nicht.
        console.warn(`Wahoo-Webhook: kein Nutzer zu user.id ${wahooUserId} gefunden (${typ}).`);
        return;
      }

      const { syncWahooForUser } = await import("@/lib/wahoo");
      await mitSyncSperre(userId, "wahoo", () => syncWahooForUser(userId), { warten: true });

      // "workout_summary" ist laut Dokumentation das einzige Ereignis — es
      // heisst: eine Einheit ist fertig gewertet. Genau der Moment für die
      // Einordnung. Die Dedup über coach_note_claimed_at verhindert Doppeltes,
      // falls parallel der Cron läuft.
      await sendPostWorkoutFeedback(userId);
    } catch (err) {
      console.error("Wahoo-Webhook: Verarbeitung fehlgeschlagen:", err);
    }
  });

  return Response.json({ ok: true });
}
