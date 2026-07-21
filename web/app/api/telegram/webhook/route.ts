// Produktions-Weg für Telegram: Telegram ruft diese URL bei jeder Nachricht
// auf (kein Dauerprozess nötig, funktioniert auf jedem Next.js-Host inkl.
// Vercel). Einmalig nach dem Hosten registrieren:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"

import { handleTelegramUpdate, type TgUpdate } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const update = (await req.json()) as TgUpdate;
  try {
    await handleTelegramUpdate(update);
  } catch (err) {
    console.error("Telegram-Webhook-Fehler:", err);
  }
  // Immer 200 zurückgeben, sonst wiederholt Telegram das Update endlos.
  return new Response("ok");
}
