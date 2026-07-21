import { handleWhatsAppUpdate, type WhatsAppWebhookBody } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;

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
  const body = (await req.json()) as WhatsAppWebhookBody;
  try {
    await handleWhatsAppUpdate(body);
  } catch (err) {
    console.error("WhatsApp-Webhook-Fehler:", err);
  }
  // Immer 200, sonst wiederholt Meta die Zustellung.
  return new Response("ok");
}
