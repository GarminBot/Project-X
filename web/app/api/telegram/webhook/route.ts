// Produktions-Weg für Telegram: Telegram ruft diese URL bei jeder Nachricht
// auf (kein Dauerprozess nötig, funktioniert auf jedem Next.js-Host inkl.
// Vercel). Einmalig nach dem Hosten registrieren:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"

import { handleTelegramUpdate, sendMessage, type TgUpdate } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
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
