// Gemeinsame Telegram-Logik — genutzt sowohl von der Webhook-Route
// (app/api/telegram/webhook/route.ts, für produktives Hosting) als auch vom
// optionalen lokalen Polling-Skript (scripts/telegram-bot.ts, für Tests ohne
// öffentliche URL). Die eigentliche Coach-Logik ist in lib/chatbot.ts
// geteilt (auch von WhatsApp genutzt).

import { askCoach, tryLinkCode } from "./chatbot";
import { getUserIdByExternalId } from "./repo";

function token(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN fehlt (siehe web/.env.local).");
  return t;
}

async function tg(method: string, params?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

export async function sendMessage(chatId: number, text: string) {
  for (let i = 0; i < text.length; i += 4000) {
    await tg("sendMessage", { chat_id: chatId, text: text.slice(i, i + 4000) });
  }
}

export async function getMe() {
  return tg("getMe") as Promise<{ username: string }>;
}

export type TgUpdate = {
  update_id: number;
  message?: { chat: { id: number; first_name?: string }; text?: string };
};

async function linkAndReply(chatId: number, code: string) {
  const ok = await tryLinkCode("telegram", code, String(chatId), { chatId });
  await sendMessage(
    chatId,
    ok
      ? "Verbunden! Schreib mir einfach — ich kenne jetzt dein Training, deinen Plan und deine Daten."
      : "Dieser Code ist ungültig oder abgelaufen. Generiere einen neuen im Dashboard unter Verbindungen.",
  );
}

export async function handleTelegramUpdate(update: TgUpdate) {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id;
  const text = msg.text.trim();

  if (text.startsWith("/start")) {
    // Deep-Link (t.me/<bot>?start=CODE) schickt den Code als Parameter direkt
    // mit — Telegram sendet ihn als "/start CODE". Ohne Parameter: normale
    // Begrüssung (z.B. wenn jemand den Bot manuell sucht und öffnet).
    const payload = text.slice("/start".length).trim();
    if (payload) {
      await linkAndReply(chatId, payload);
      return;
    }
    await sendMessage(
      chatId,
      `Hey ${msg.chat.first_name ?? "du"}! Ich bin dein AI-Coach.\n\nUm mich mit deinem Account zu verknüpfen: öffne im Dashboard "Verbindungen" → Telegram → "Verbinden" und tippe auf den Link, der dort erscheint.`,
    );
    return;
  }

  if (text.startsWith("/link")) {
    const code = text.replace("/link", "").trim();
    if (!code) {
      await sendMessage(chatId, "Bitte so verwenden: /link DEINCODE");
      return;
    }
    await linkAndReply(chatId, code);
    return;
  }

  const userId = await getUserIdByExternalId("telegram", String(chatId));
  if (!userId) {
    await sendMessage(
      chatId,
      "Dieser Chat ist noch nicht mit einem Konto verknüpft. Öffne dein Dashboard → Verbindungen → Telegram, um einen Code zu bekommen, und schick mir dann /link DEINCODE.",
    );
    return;
  }

  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  const reply = await askCoach(userId, text);
  await sendMessage(chatId, reply);
}
