// WhatsApp Cloud API (Meta) — Webhook-basiert, gleiches Verknüpfungsprinzip
// wie Telegram (lib/chatbot.ts). Setup: https://developers.facebook.com/ →
// App anlegen → Produkt "WhatsApp" hinzufügen → Cloud API. WHATSAPP_TOKEN
// (permanentes System-User-Token empfohlen), WHATSAPP_PHONE_NUMBER_ID und
// einen selbst gewählten WHATSAPP_VERIFY_TOKEN in web/.env.local eintragen,
// dann im Meta-Dashboard als Webhook-URL <APP_URL>/api/whatsapp/webhook mit
// demselben Verify-Token registrieren.

import { askCoach, tryLinkCode } from "./chatbot";
import { getUserIdByExternalId } from "./repo";
import { strippeMarker } from "./chatMarker";
import { anbieterFetch } from "./anbieterFetch";

const GRAPH_VERSION = "v21.0";

function phoneNumberId(): string {
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!id) throw new Error("WHATSAPP_PHONE_NUMBER_ID fehlt (siehe web/.env.local).");
  return id;
}

function accessToken(): string {
  const t = process.env.WHATSAPP_TOKEN;
  if (!t) throw new Error("WHATSAPP_TOKEN fehlt (siehe web/.env.local).");
  return t;
}

export async function sendWhatsAppMessage(to: string, rohtext: string) {
  // Marker hier entfernen, aus demselben Grund wie in lib/telegram.ts
  // sendMessage(): das ist der einzige Ausgang zu WhatsApp, und ein
  // vergessener Aufrufer wäre für den Athleten sofort sichtbar.
  const text = strippeMarker(rohtext);
  const res = await anbieterFetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId()}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 4096) } }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`WhatsApp-Sendefehler ${res.status}: ${body}`);
  }
}

export type WhatsAppWebhookBody = {
  entry?: {
    changes?: {
      value?: {
        messages?: { from: string; type: string; text?: { body: string } }[];
      };
    }[];
  }[];
};

export async function handleWhatsAppUpdate(body: WhatsAppWebhookBody) {
  const messages = body.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.messages ?? []) ?? []) ?? [];

  for (const message of messages) {
    if (message.type !== "text" || !message.text?.body) continue;
    const from = message.from; // Telefonnummer im internationalen Format, ohne "+"
    const text = message.text.body.trim();

    if (/^link\b/i.test(text)) {
      const code = text.replace(/^link/i, "").trim();
      const ok = code ? await tryLinkCode("whatsapp", code, from) : false;
      await sendWhatsAppMessage(
        from,
        ok
          ? "Verbunden! Schreib mir einfach — ich kenne jetzt dein Training, deinen Plan und deine Daten."
          : "Dieser Code ist ungültig oder abgelaufen (oder fehlt). Generiere einen neuen im Dashboard unter Verbindungen und schick: LINK DEINCODE",
      );
      continue;
    }

    const userId = await getUserIdByExternalId("whatsapp", from);
    if (!userId) {
      await sendWhatsAppMessage(
        from,
        "Diese Nummer ist noch nicht mit einem Konto verknüpft. Öffne dein Dashboard → Verbindungen → WhatsApp, um einen Code zu bekommen, und schick mir dann: LINK DEINCODE",
      );
      continue;
    }

    const reply = await askCoach(userId, text);
    await sendWhatsAppMessage(from, reply);
  }
}
