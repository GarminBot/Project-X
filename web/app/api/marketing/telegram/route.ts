// Webhook des eigenen Telegram-Bots fuer Freigaben (Bewertungen, Instagram).
//
// Registriert wird er nur ueber /admin/einstellungen („Marketing-Bot
// verbinden“, lib/marketing/telegramBotAblauf.ts) — und dabei immer mit dem
// Geheimnis. Ohne den richtigen Kopf X-Telegram-Bot-Api-Secret-Token: 401,
// ohne Ausnahme und ohne offenen Anfangszustand (anders als der Coach-Bot,
// der schon vor seinem Geheimnis lief). Oeffentlich in lib/oeffentlichePfade.ts.
//
// Wie beim Coach-Bot: die Antwort an Telegram geht sofort, die Arbeit laeuft
// in after() — ein Ja kann eine Veroeffentlichung ausloesen, die laenger
// dauert, als Telegram wartet; und Telegram wiederholt ein Update, solange die
// Antwort ausbleibt. Die update_id wird vorher reserviert.

import { after } from "next/server";
import { beanspruecheUpdate } from "@/lib/repo";
import type { TgUpdate } from "@/lib/telegram";
import { istEchterMarketingAufruf } from "@/lib/marketing/telegramBot";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  if (!istEchterMarketingAufruf(req)) return new Response("unauthorized", { status: 401 });
  let update: TgUpdate;
  try {
    update = (await req.json()) as TgUpdate;
  } catch {
    return new Response("ok");
  }
  if (update?.update_id != null && !(await beanspruecheUpdate("telegram-marketing", update.update_id))) {
    return new Response("ok");
  }
  after(async () => {
    try {
      const { handleMarketingTelegramUpdate } = await import("@/lib/marketing/telegramBotAblauf");
      await handleMarketingTelegramUpdate(update);
    } catch (err) {
      const { ohneTelegramSchluessel } = await import("@/lib/telegram");
      console.error("[Marketing] Telegram-Webhook:", ohneTelegramSchluessel(err instanceof Error ? (err.stack ?? err.message) : String(err)));
    }
  });
  // Immer 200, sonst wiederholt Telegram das Update endlos.
  return new Response("ok");
}
