/**
 * Stripe-Webhook: POST /api/webhooks/stripe
 *
 * Oeffentlich (kein Session-Cookie — Stripe ruft von aussen), aber nicht
 * offen: jedes Ereignis traegt eine HMAC-Signatur ueber den ROHEN Rumpf mit
 * dem Endpunkt-Geheimnis (Stripe-Signature: t=…,v1=…), die lib/stripe.ts
 * prueft, inklusive 5-Minuten-Toleranz gegen Wiedereinspielen. Ohne gueltige
 * Signatur 400; ohne eingerichtetes Geheimnis 503 (Stripe wiederholt dann,
 * bis der Betreiber es setzt — nichts geht verloren).
 *
 * Bewusst ohne next/server (Request/Response reichen), damit der Test-Runner
 * die Route laden und den Handler mit einem signierten Rumpf aufrufen kann.
 *
 * Verarbeitet wird SYNCHRON, nicht ueber after(): es sind zwei bis drei
 * Datenbankzugriffe und hoechstens ein Stripe-Abruf — und Stripe soll die
 * Antwort erst bekommen, wenn der Zustand geschrieben ist. Scheitert etwas,
 * antwortet die Route 500, und Stripe versucht es erneut (bis zu drei Tage);
 * die Reservierung in verarbeitete_updates ist dann zurueckgegeben.
 */

import { beanspruecheUpdate, findeUserIdZuStripeCustomer, gibUpdateFrei, setzeAboZustand, setzeStripeCustomerId } from "@/lib/repo";
import { holeSubscription, leseStripeEvent, stripeKonfiguriert, stripeMcpPreise, stripePreise } from "@/lib/stripe";
import { setzeMcpAboZustand } from "@/lib/mcp/kontoRepo";
import { gewaehreEinladungsTage, holeZurueck, merkeErsteZahlung } from "@/lib/empfehlungen";
import { meldeZahlungsverzug } from "@/lib/verzugMail";
import { verarbeiteStripeEvent, type WebhookAbhaengigkeiten } from "@/lib/stripeWebhook";
import { sendeOpsAlarm } from "@/lib/opsAlarm";
import { merkeZahlung } from "@/lib/marketing/herkunftRepo";

export const runtime = "nodejs";
export const maxDuration = 60;

// Bewusst NICHT exportiert: eine Route-Datei darf neben den Handlern nichts
// exportieren (Next prueft die Exporte), und die echten Abhaengigkeiten
// gehoeren genau hierhin — der Test spielt den Handler mit einem signierten
// Rumpf gegen die echte Datenbank durch.
function standardAbhaengigkeiten(): WebhookAbhaengigkeiten {
  return {
    preise: stripePreise(),
    beansprucheUpdate: (quelle, id) => beanspruecheUpdate(quelle, id),
    gibUpdateFrei,
    holeSubscription,
    findeUserIdZuStripeCustomer,
    setzeStripeCustomerId,
    setzeAboZustand,
    merkeErsteZahlung,
    gewaehreEinladungsTage: (userId, abo, schonAngehaengt) => gewaehreEinladungsTage(userId, abo, schonAngehaengt),
    holeEmpfehlungZurueck: holeZurueck,
    meldeZahlungsverzug,
    merkeZahlung,
    mcpPreise: stripeMcpPreise(),
    setzeMcpAboZustand,
  };
}

export async function POST(req: Request): Promise<Response> {
  const k = stripeKonfiguriert();
  if (!k.ok) {
    return new Response(`Stripe nicht eingerichtet (fehlt: ${k.fehlt.join(", ")})`, { status: 503 });
  }
  const roh = await req.text();
  const signatur = req.headers.get("stripe-signature") ?? "";

  let event;
  try {
    event = leseStripeEvent(roh, signatur, k.webhookSecret);
  } catch (err) {
    console.warn("[Stripe-Webhook] Signatur ungueltig:", err instanceof Error ? err.message : err);
    return new Response("ungueltige Signatur", { status: 400 });
  }

  const ergebnis = await verarbeiteStripeEvent(event, standardAbhaengigkeiten());
  if (!ergebnis.ok) {
    // Bis zum 15.09.2026 sah den Fehlschlag nur Stripes Dashboard. Ein Ereignis,
    // das dreimal scheitert, ist danach WEG (Stripe wiederholt drei Tage, dann
    // nicht mehr) — und mit ihm ein Abo-Zustand, der bei uns nie ankommt.
    // Einmal am Tag reicht: sendeOpsAlarm reserviert je Art und Tag.
    const grund = "grund" in ergebnis && typeof ergebnis.grund === "string" ? ergebnis.grund : "unbekannt";
    // Abgewartet, nicht fire-and-forget: nach der Antwort friert Vercel die
    // Invocation ein, ein offener Telegram-Aufruf kaeme nie an.
    await sendeOpsAlarm(
      "stripe-webhook",
      `⚠️ Ein Stripe-Ereignis (${event.type}) liess sich nicht verarbeiten: ${grund}\n\n` +
        `Stripe wiederholt es bis zu drei Tage. Bleibt es dabei, kommt ein Abo-Zustand bei uns nie an — ` +
        `nachsehen im Stripe-Dashboard (Entwickler → Webhooks) und auf /admin.`,
    ).catch((err) => console.error("Ops-Alarm stripe-webhook fehlgeschlagen:", err));
    return Response.json(ergebnis, { status: 500 });
  }
  return Response.json(ergebnis, { status: 200 });
}
