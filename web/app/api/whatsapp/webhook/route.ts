import { after } from "next/server";
import { handleWhatsAppUpdate, type WhatsAppWebhookBody } from "@/lib/whatsapp";
import { verifyWhatsAppSignature } from "@/lib/whatsappWebhook";

export const runtime = "nodejs";
// 120 statt 60, und die Antwort geht vorher raus — dieselbe Begruendung wie
// beim Telegram-Webhook (dort ausfuehrlich): die tatsaechliche Modellfrist lag
// bei ~25 s und damit mitten in der normalen Antwortdauer, und Meta wiederholt
// die Zustellung, solange die Antwort ausbleibt.
export const maxDuration = 120;

// Meta ruft diesen Endpunkt beim Einrichten des Webhooks einmalig per GET auf
// (Verifizierungs-Handshake) — muss den challenge-Wert zurückgeben, wenn das
// Verify-Token übereinstimmt.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  // ROHEN Body lesen, nicht req.json(): die Signatur gilt fuer genau diese
  // Bytes. Ein Parse-und-wieder-Serialisieren aendert Reihenfolge oder
  // Escaping und laesst jede gueltige Signatur scheitern.
  const rawBody = await req.text();

  const signatur = verifyWhatsAppSignature(rawBody, req.headers.get("x-hub-signature-256"));
  if (!signatur.ok) {
    // 401 und NICHT 200: bei einem abgelehnten Request soll Meta es nicht
    // wiederholen lassen, und ein Angreifer soll kein "ok" bekommen.
    console.warn(`WhatsApp-Webhook abgelehnt: ${signatur.grund}`);
    return new Response("Unauthorized", { status: 401 });
  }

  let body: WhatsAppWebhookBody;
  try {
    body = JSON.parse(rawBody) as WhatsAppWebhookBody;
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  after(async () => {
    try {
      await handleWhatsAppUpdate(body);
    } catch (err) {
      console.error("WhatsApp-Webhook-Fehler:", err);
    }
  });
  // Immer 200, sonst wiederholt Meta die Zustellung.
  return new Response("ok");
}
