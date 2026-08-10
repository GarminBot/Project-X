// Produktions-Weg für Telegram: Telegram ruft diese URL bei jeder Nachricht
// auf (kein Dauerprozess nötig, funktioniert auf jedem Next.js-Host inkl.
// Vercel). Einmalig nach dem Hosten registrieren:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"

import { handleTelegramUpdate, sendMessage, type TgUpdate } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Telegrams eigener Webhook-Schutz.
 *
 * WARUM DAS NOETIG IST: Diese Route war vollstaendig ungeschuetzt. Wer die
 * Adresse kennt, konnte eine Nachricht im Namen eines verknuepften Athleten
 * faelschen — und der Coach fuehrt daraufhin WERKZEUGE aus: Trainings aendern
 * oder loeschen (edit_planned_workouts), Gedaechtnis-Eintraege loeschen
 * (manage_memory), Mahlzeiten erfassen. Dazu kostet jeder gefaelschte Aufruf
 * einen bezahlten Modellaufruf. Die Chat-ID ist eine Zahl, kein Geheimnis.
 *
 * Telegram sieht dafuer `secret_token` bei setWebhook vor und schickt den Wert
 * danach bei JEDEM Aufruf im Header `X-Telegram-Bot-Api-Secret-Token`.
 *
 * BEWUSST NICHT ERZWUNGEN, solange die Variable fehlt: sonst waere Telegram
 * ab dem naechsten Deploy sofort tot, bis der Webhook neu registriert ist.
 * Ist sie gesetzt, wird streng geprueft. Einrichtung siehe DEPLOYMENT.md.
 */
function istEchterTelegramAufruf(req: Request): boolean {
  const erwartet = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!erwartet) {
    console.warn(
      "Telegram-Webhook OHNE Geheimnis erreichbar — TELEGRAM_WEBHOOK_SECRET setzen und setWebhook mit secret_token erneut aufrufen (siehe DEPLOYMENT.md).",
    );
    return true;
  }
  return req.headers.get("x-telegram-bot-api-secret-token") === erwartet;
}

export async function POST(req: Request) {
  if (!istEchterTelegramAufruf(req)) {
    // Bewusst 401 und keine Antwort an irgendeinen Chat: ein gefaelschter
    // Aufruf darf weder etwas ausloesen noch dem Absender verraten, ob eine
    // Chat-ID existiert.
    return new Response("unauthorized", { status: 401 });
  }
  const update = (await req.json()) as TgUpdate;
  try {
    await handleTelegramUpdate(update);
  } catch (err) {
    console.error("Telegram-Webhook-Fehler:", err);
    // Nicht mehr schweigend abbrechen: bisher bekam der Athlet bei einem
    // Fehler GAR KEINE Antwort und musste raten, ob seine Nachricht
    // angekommen ist (live genau so passiert). Eine kurze Rückmeldung ist
    // ehrlicher als Stille — der eigentliche Fehler steht im Log.
    const chatId = update.message?.chat.id;
    if (chatId != null) {
      try {
        await sendMessage(chatId, "Da ist bei mir gerade etwas schiefgelaufen — deine Nachricht ist angekommen, aber ich konnte sie nicht verarbeiten. Schick sie mir bitte nochmal.");
      } catch (sendErr) {
        console.error("Telegram-Webhook: Fehlermeldung konnte nicht zugestellt werden:", sendErr);
      }
    }
  }
  // Immer 200 zurückgeben, sonst wiederholt Telegram das Update endlos.
  return new Response("ok");
}
