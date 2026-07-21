// Proaktives Morgen-Briefing (KONZEPT.md §2.2 "Proaktivität") — der Coach
// schreibt zuerst, ohne dass der Nutzer die Website öffnen muss. Gedacht für
// Vercel Cron (vercel.json), das diese Route periodisch aufruft; funktioniert
// aber mit jedem Cron-Dienst, solange der Bearer-Token mitgeschickt wird.
//
// Sicherheit: Vercel setzt bei über vercel.json konfigurierten Cron-Jobs
// automatisch den Header "Authorization: Bearer <CRON_SECRET>", wenn die
// Umgebungsvariable CRON_SECRET gesetzt ist — das prüfen wir hier. Ohne
// CRON_SECRET lehnt die Route jeden Aufruf ab (kein offener Endpoint).
//
// Zeitsteuerung: Der Cron kann öfter laufen als nötig (z.B. stündlich) —
// gesendet wird trotzdem nur einmal pro Tag und Nutzer (morningBriefingTime
// als "ab dieser Stunde", nicht auf die Minute genau; morningBriefingLastSentDate
// verhindert Doppelversand). Alle Uhrzeiten in Europe/Zurich, da die App
// bisher nur für den CH-Raum ausgelegt ist (siehe CLAUDE.md).

import { askCoach } from "@/lib/chatbot";
import { getConnection, getProfilesDueForMorningBriefing, markMorningBriefingSent } from "@/lib/repo";
import { sendMessage as sendTelegramMessage } from "@/lib/telegram";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;

const BRIEFING_PROMPT =
  "Erstelle mein kurzes Morgen-Briefing für heute: gestriges Training kurz einordnen, heutige Trainingsempfehlung, Wetter berücksichtigen, anstehende Termine/Wettkämpfe falls relevant. Maximal 5 Sätze, per Messenger-Stil (kein Markdown).";

function todayIsoZurich(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function currentHourZurich(): number {
  return Number(new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", hour12: false }).format(new Date()));
}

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
  const errors: string[] = [];

  for (const profile of due) {
    const preferredHour = Number(profile.morningBriefingTime.split(":")[0] ?? "7");
    if (currentHour < preferredHour) continue;

    try {
      const [telegramConn, whatsappConn] = await Promise.all([
        getConnection(profile.userId, "telegram"),
        getConnection(profile.userId, "whatsapp"),
      ]);
      if (!telegramConn && !whatsappConn) {
        skippedNoChannel++;
        continue;
      }

      const briefing = await askCoach(profile.userId, BRIEFING_PROMPT);
      if (telegramConn?.externalId) await sendTelegramMessage(Number(telegramConn.externalId), briefing);
      if (whatsappConn?.externalId) await sendWhatsAppMessage(whatsappConn.externalId, briefing);

      await markMorningBriefingSent(profile.userId, todayIso);
      sent++;
    } catch (err) {
      errors.push(`${profile.userId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return Response.json({ ok: true, sent, skippedNoChannel, checked: due.length, errors });
}
