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
import { holeSubscription, leseStripeEvent, stripeKonfiguriert, stripePreise } from "@/lib/stripe";
import { holeZurueck, merkeErsteZahlung } from "@/lib/empfehlungen";
import { verarbeiteStripeEvent, type WebhookAbhaengigkeiten } from "@/lib/stripeWebhook";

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
    holeEmpfehlungZurueck: holeZurueck,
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
    return Response.json(ergebnis, { status: 500 });
  }
  return Response.json(ergebnis, { status: 200 });
}
