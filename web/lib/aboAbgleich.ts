// Den gespeicherten Abo-Stand mit Stripe abgleichen — fuer /abo.
//
// Die Kopie in athlete_profiles schreibt sonst nur der Webhook
// (lib/stripeWebhook.ts). Kommt der Athlet gerade von Stripe zurueck — nach
// dem Bezahlen (?erfolg=1) oder aus dem Kundenportal (?portal=1, seit dem
// 04.11.2026) —, ist die Weiterleitung oft schneller als das Ereignis. Dann
// holt /abo den Stand selbst: wer gerade bezahlt hat, liest "aktiv", wer
// gerade gekuendigt hat, "gekündigt" statt "verlängert sich". Sonst nur, wenn
// die Kopie sichtbar veraltet ist (laufender Status, aber ueber der Kulanz).
//
// Geschrieben wird ueber setzeAboZustand, denselben Weg wie der Webhook.

import { aboAktiv, zustandAusSubscription, type AboZustand } from "./abo";
import { setzeAboZustand } from "./repo";
import { holeNeuesteSubscription, stripeKonfiguriert, stripePreise } from "./stripe";

/** Frisch von Stripe, wenn es einen Grund gibt — sonst das Gespeicherte. Wirft nie. */
export async function gleicheAboAb(userId: string, abo: AboZustand, frischGeaendert: boolean): Promise<AboZustand> {
  if (!stripeKonfiguriert().ok || !abo.customerId) return abo;
  const veraltet = abo.status != null && ["active", "trialing", "past_due"].includes(abo.status) && !aboAktiv(abo);
  if (!frischGeaendert && !veraltet) return abo;
  try {
    // Nur Coach-Abos: ein MCP-Abo desselben Kunden gehoert nach mcp_konten (lib/mcp/).
    const sub = await holeNeuesteSubscription(abo.customerId, { ohneMcp: true });
    if (!sub) return abo;
    const { zustand } = zustandAusSubscription(sub, stripePreise());
    await setzeAboZustand(userId, zustand, new Date());
    return zustand;
  } catch (err) {
    console.warn("[Abo] Abgleich mit Stripe fehlgeschlagen — zeige den gespeicherten Stand:", err instanceof Error ? err.message : err);
    return abo;
  }
}
