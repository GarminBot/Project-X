// COROS Workout-Push (Abschnitt 5.3): die "Workout Data Receiving Endpoint
// URL" aus dem Partner-Antrag. COROS prueft alle fuenf Minuten, ob es neue
// oder liegengebliebene Einheiten gibt, und schickt die Zusammenfassung
// hierher — mit `client` und `secret` im Header.
//
// ── DIE NUTZLAST IST DER AUSLOESER, NICHT DIE DATENQUELLE ──────────────────
//
// Dieselbe Regel wie beim Strava-, WHOOP- und Wahoo-Webhook, und hier aus
// demselben Grund wie bei Wahoo: die Echtheit haengt an einem geteilten
// Geheimnis, nicht an einer Signatur ueber den Rumpf. Also wird aus dem Push
// nur gelesen, WER betroffen ist (openId), und der anschliessende Sync holt
// mit dem eigenen Athleten-Token, was wirklich bei COROS liegt — inklusive der
// FIT-Datei fuer Puls und Runden, die der Push ohnehin nicht traegt.
//
// COROS pusht dieselbe Einheit u.U. mehrfach ("Partner platform needs to be
// compatible with duplicate workout data"). Der Sync ist ein Upsert, die
// Rueckmeldung nach dem Training hat ihre eigene Reservierung — Doppeltes
// entsteht daraus nicht.
//
// Die Antwort MUSS {"result":"0000","message":"ok"} sein (5.3.4) — COROS liest
// den Rumpf, nicht den Statuscode. Sie geht sofort raus; Sync und Einordnung
// laufen ueber after(), wie bei den anderen Webhooks.

import { after } from "next/server";
import { corosAbgelehnt, corosOk, eindeutigeOpenIds, leseSportPush, pruefeCorosPush } from "@/lib/corosWebhook";
import { getUserIdByExternalId } from "@/lib/repo";
import { mitSyncSperre, sendPostWorkoutFeedback } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const pruefung = pruefeCorosPush(req.headers, new URL(req.url));
  if (!pruefung.ok) {
    console.warn(`COROS-Push abgewiesen: ${pruefung.grund}`);
    return corosAbgelehnt(pruefung);
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    // Unlesbar: trotzdem 0000, sonst wiederholt COROS denselben Rumpf noch
    // zweimal, und an dem aendert sich nichts.
    return corosOk();
  }

  const eintraege = leseSportPush(body);
  const openIds = eindeutigeOpenIds(eintraege);
  if (openIds.length === 0) return corosOk();

  after(async () => {
    for (const openId of openIds) {
      try {
        const userId = await getUserIdByExternalId("coros", openId);
        if (!userId) {
          console.warn(`COROS-Push: kein Nutzer zu openId ${openId.slice(0, 8)}… gefunden.`);
          continue;
        }
        const { syncCorosForUser } = await import("@/lib/coros");
        // Warten statt ueberspringen: der Push WEISS, dass es neue Daten gibt.
        await mitSyncSperre(userId, "coros", () => syncCorosForUser(userId), { warten: true });
        await sendPostWorkoutFeedback(userId);
      } catch (err) {
        console.error("COROS-Push: Verarbeitung fehlgeschlagen:", err);
      }
    }
  });

  return corosOk();
}

/** Nur POST ist ein Push. Der Status-Check hat seine eigene Adresse (./status). */
export async function GET() {
  return new Response("COROS-Push: nur POST.", { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
}
