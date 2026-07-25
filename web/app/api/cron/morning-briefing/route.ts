// Proaktives Morgen-Briefing (KONZEPT.md §2.2 "Proaktivität") — der Coach
// schreibt zuerst, ohne dass der Nutzer die Website öffnen muss. Gedacht für
// Vercel Cron (vercel.json), das diese Route periodisch aufruft; funktioniert
// aber mit jedem Cron-Dienst, solange der Bearer-Token mitgeschickt wird.
//
// Sicherheit: Vercel setzt bei über vercel.json konfigurierten Cron-Jobs
// automatisch den Header "Authorization: Bearer <CRON_SECRET>", wenn die
// Umgebungsvariable CRON_SECRET gesetzt ist — das prüfen wir hier. Ohne
// CRON_SECRET lehnt die Route jeden Aufruf ab (kein offener Endpoint). Die
// Route muss ausserdem in proxy.ts als öffentlich markiert sein (kein
// Session-Cookie vorhanden) — sonst würde der Proxy den Cron-Aufruf VOR
// dieser Prüfung schon auf /login umleiten.
//
// Zeitsteuerung: NICHT mehr rein uhrzeitbasiert — der Athlet soll das
// Briefing bekommen, sobald er wach ist (die Uhr die Schlafdaten der letzten
// Nacht ans primäre Gerät gemeldet hat), nicht stur um eine feste Zeit,
// unabhängig davon ob er schon wach ist. Der Cron synct dafür bei jedem
// Lauf zuerst frisch (sonst gäbe es nichts Neues zu prüfen), dann wird
// geprüft, ob für heute bereits ein Schlafwert vorliegt. Athleten ohne
// jedes schlaffähige Gerät (z.B. nur Strava verbunden) haben kein
// Aufwach-Signal — für sie bleibt die konfigurierte Uhrzeit als Fallback,
// sonst käme nie ein Briefing. morningBriefingLastSentDate verhindert in
// beiden Fällen Doppelversand. Alle Uhrzeiten in Europe/Zurich, da die App
// bisher nur für den CH-Raum ausgelegt ist (siehe CLAUDE.md).
//
// Auflösung: begrenzt durch das Cron-Intervall (stündlich empfohlen, siehe
// DEPLOYMENT.md) — "wach" wird erst beim nächsten Tick erkannt, nicht in
// Echtzeit. Für mehrere Nutzer gleichzeitig läuft dieser Loop sequenziell
// mit echten Provider-Syncs pro Nutzer — bei vielen aktiven Nutzern kann das
// an die 60s-maxDuration stossen (bekannte Grenze, aktuell für eine
// Handvoll Nutzer ausgelegt).

import { askCoach } from "@/lib/chatbot";
import {
  getConnection,
  getProfilesDueForMorningBriefing,
  hasEverReportedSleep,
  hasSleepDataForDate,
  markMorningBriefingSent,
} from "@/lib/repo";
import { syncAllProviders } from "@/lib/sync";
import { currentHourZurich, todayIsoZurich } from "@/lib/time";
import { sendMessage as sendTelegramMessage } from "@/lib/telegram";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;

const BRIEFING_PROMPT =
  "Erstelle mein kurzes Morgen-Briefing für heute: gestriges Training kurz einordnen, heutige Trainingsempfehlung, Wetter berücksichtigen, anstehende Termine/Wettkämpfe falls relevant. Maximal 5 Sätze, per Messenger-Stil (kein Markdown).";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const expected = process.env.CRON_SECRET;
  if (!expected || authHeader !== `Bearer ${expected}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const todayIso = todayIsoZurich();
  const currentHour = currentHourZurich();
  const due = await getProfilesDueForMorningBriefing(todayIso);

  let sent = 0;
  let skippedNoChannel = 0;
  let skippedWaitingForSleep = 0;
  const errors: string[] = [];

  for (const profile of due) {
    try {
      const [telegramConn, whatsappConn] = await Promise.all([
        getConnection(profile.userId, "telegram"),
        getConnection(profile.userId, "whatsapp"),
      ]);
      if (!telegramConn && !whatsappConn) {
        skippedNoChannel++;
        continue;
      }

      // Frisch synchronisieren, BEVOR geprüft wird, ob der Athlet schon wach
      // ist — sonst würden wir nur die evtl. von gestern stammenden Werte
      // sehen. Ein Sync-Fehler darf das Briefing nicht komplett blockieren
      // (fällt dann auf die zuletzt bekannten Daten zurück).
      try {
        await syncAllProviders(profile.userId, { force: false });
      } catch (err) {
        console.error(`morning-briefing: Sync fehlgeschlagen für User ${profile.userId}:`, err);
      }

      const canDetectWake = await hasEverReportedSleep(profile.userId);
      if (canDetectWake) {
        const awake = await hasSleepDataForDate(profile.userId, todayIso);
        if (!awake) {
          skippedWaitingForSleep++;
          continue;
        }
      } else {
        // Kein verbundenes Gerät hat je Schlafdaten geliefert — ohne
        // Aufwach-Signal bleibt nur die konfigurierte Uhrzeit als Fallback.
        const preferredHour = Number(profile.morningBriefingTime.split(":")[0] ?? "7");
        if (currentHour < preferredHour) continue;
      }

      const briefing = await askCoach(profile.userId, BRIEFING_PROMPT);

      // Sofort als versendet markieren, SOBALD der (teure) Claude-Aufruf
      // erfolgt ist — askCoach persistiert die Nachricht bereits im
      // Chatverlauf. Ein Zustellungsfehler danach darf NICHT dazu führen,
      // dass exakt derselbe Aufruf beim nächsten stündlichen Tick erneut
      // abgerechnet wird (dieselbe Fehlerklasse wie in lib/sync.ts
      // sendPostWorkoutFeedback, dort mit deutlich grösserem Schaden, siehe
      // dort für die ausführliche Begründung).
      await markMorningBriefingSent(profile.userId, todayIso);
      sent++;

      try {
        if (telegramConn?.externalId) await sendTelegramMessage(Number(telegramConn.externalId), briefing);
        if (whatsappConn?.externalId) await sendWhatsAppMessage(whatsappConn.externalId, briefing);
      } catch (err) {
        console.error(`morning-briefing: Zustellung fehlgeschlagen für User ${profile.userId}:`, err);
      }
    } catch (err) {
      errors.push(`${profile.userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, sent, skippedNoChannel, skippedWaitingForSleep, checked: due.length, errors });
}
