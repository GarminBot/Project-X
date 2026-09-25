// WhatsApp Cloud API (Meta) — Webhook-basiert, gleiches Verknüpfungsprinzip
// wie Telegram (lib/chatbot.ts). Setup: https://developers.facebook.com/ →
// App anlegen → Produkt "WhatsApp" hinzufügen → Cloud API. WHATSAPP_TOKEN
// (permanentes System-User-Token empfohlen), WHATSAPP_PHONE_NUMBER_ID und
// einen selbst gewählten WHATSAPP_VERIFY_TOKEN in web/.env.local eintragen,
// dann im Meta-Dashboard als Webhook-URL <APP_URL>/api/whatsapp/webhook mit
// demselben Verify-Token registrieren.

import { askCoach, coachNameFuer, linkCodeEinloesen } from "./chatbot";
import { getUserIdByExternalId } from "./repo";
import { strippeMarker } from "./chatMarker";
import { publicAppUrl } from "./appUrl";
import { teileText, zuWhatsApp } from "./textFormat";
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

/** WhatsApps Textgrenze. Geteilt wird der ROHE Text (siehe teileText). */
const WHATSAPP_ROH_MAX = 3900;

async function sendeStueck(to: string, roh: string) {
  // WhatsApp nimmt dieselben drei Auszeichnungen wie Telegram entgegen, nur
  // mit je EINEM Zeichen (*fett*, _kursiv_, ~…~). Die Uebersetzung steht in
  // lib/textFormat.ts, samt der ehrlichen Einschraenkung, dass ~ dort
  // durchgestrichen und nicht unterstrichen bedeutet.
  const text = zuWhatsApp(roh);
  // Ein leeres Stueck lehnt Meta ab — und frueher lief die Schleife fuer
  // einen leeren Text gar nicht erst (dieselbe Regel wie in lib/telegram.ts).
  if (!text.trim()) return;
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

export async function sendWhatsAppMessage(to: string, rohtext: string) {
  // Marker hier entfernen, aus demselben Grund wie in lib/telegram.ts
  // sendMessage(): das ist der einzige Ausgang zu WhatsApp, und ein
  // vergessener Aufrufer wäre für den Athleten sofort sichtbar.
  //
  // Ein zu langer Text wurde hier bisher stillschweigend bei 4096 Zeichen
  // ABGESCHNITTEN — jetzt wird er wie bei Telegram in mehrere Nachrichten
  // geteilt, bevorzugt an einem Zeilenumbruch.
  // Mit der App-Adresse: Verweise ([[link: …]]) sind in Telegram Knoepfe,
  // hier stehen sie als Adresse da.
  const text = strippeMarker(rohtext, publicAppUrl());
  for (const stueck of teileText(text, WHATSAPP_ROH_MAX)) {
    await sendeStueck(to, stueck);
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
      const userId = code ? await linkCodeEinloesen("whatsapp", code, from) : null;
      if (!userId) {
        await sendWhatsAppMessage(
          from,
          "Dieser Code ist ungültig oder abgelaufen (oder fehlt). Hol dir im Coach-Chat der App einen neuen und schick: LINK DEINCODE",
        );
        continue;
      }
      // Wie bei Telegram: EIN Bot, der Coach stellt sich mit seinem Namen vor.
      const name = await coachNameFuer(userId).catch(() => "");
      await sendWhatsAppMessage(
        from,
        `${name ? `Hey, ich bin ${name} — dein Coach. ` : "Verbunden! "}Ab jetzt schreibe ich dir hier. Du kannst mir jederzeit schreiben — ich kenne dein Training, deinen Plan und deine Daten.`,
      );
      continue;
    }

    const userId = await getUserIdByExternalId("whatsapp", from);
    if (!userId) {
      await sendWhatsAppMessage(
        from,
        "Diese Nummer ist noch nicht mit einem Konto verknüpft. Hol dir im Coach-Chat der App einen Code und schick mir dann: LINK DEINCODE",
      );
      continue;
    }

    const reply = await askCoach(userId, text);
    await sendWhatsAppMessage(from, reply);
  }
}
