"use server";

// Die zwei Handgriffe der Abo-Seite: zur Zahlung bei Stripe, und ins
// Kundenportal (Kuendigung, Zahlungsmittel, Rechnungen). Beide enden in einer
// Weiterleitung zu Stripe — hier wird nichts gespeichert ausser der
// Kundennummer beim ersten Mal. Ob bezahlt wurde, entscheidet allein der
// Webhook (lib/stripeWebhook.ts).
//
// Jeder Fehlerweg fuehrt zurueck auf /abo mit einem Grund in der Adresse; die
// Seite uebersetzt ihn in einen Satz. Ein roher Stripe-Fehler gehoert nicht
// vor den Athleten.

import { redirect, unstable_rethrow } from "next/navigation";
import { requireExistingUser } from "./auth";
import { leseAbo, setzeStripeCustomerId } from "./repo";
import { erstelleCheckoutUrl, erstellePortalUrl, findeOderErstelleKunde, stripeKonfiguriert } from "./stripe";
import { ABO_REGEL, pruefeUndZaehle } from "./rateLimit";
import type { AboPlan } from "./abo";

export type AboFehler = "plan" | "agb" | "konfiguration" | "zuoft" | "stripe" | "kein-kunde";

function zurueck(fehler: AboFehler): never {
  redirect(`/abo?fehler=${fehler}`);
}

export async function starteCheckoutAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const plan = formData.get("plan");
  if (plan !== "monat" && plan !== "jahr") zurueck("plan");
  // Die AGB werden auf UNSERER Seite bestaetigt — ein Pflichtfeld vor dem
  // Knopf, kein Stripe-Haekchen. Ohne Bestaetigung keine Weiterleitung.
  if (formData.get("agb") !== "on") zurueck("agb");
  if (!stripeKonfiguriert().ok) zurueck("konfiguration");
  const limit = await pruefeUndZaehle("abo", user.sub, ABO_REGEL);
  if (!limit.erlaubt) zurueck("zuoft");

  let url: string;
  try {
    const abo = await leseAbo(user.sub);
    const customerId = await findeOderErstelleKunde({
      userId: user.sub,
      email: user.email,
      name: user.name,
      customerId: abo?.customerId ?? null,
    });
    if (customerId !== abo?.customerId) await setzeStripeCustomerId(user.sub, customerId);
    url = await erstelleCheckoutUrl({ userId: user.sub, customerId, plan: plan as AboPlan });
  } catch (err) {
    unstable_rethrow(err);
    console.error("[Abo] Checkout konnte nicht gestartet werden:", err);
    zurueck("stripe");
  }
  redirect(url);
}

export async function oeffnePortalAction(): Promise<void> {
  const user = await requireExistingUser();
  if (!stripeKonfiguriert().ok) zurueck("konfiguration");
  const limit = await pruefeUndZaehle("abo", user.sub, ABO_REGEL);
  if (!limit.erlaubt) zurueck("zuoft");

  let url: string;
  try {
    const abo = await leseAbo(user.sub);
    if (!abo?.customerId) zurueck("kein-kunde");
    url = await erstellePortalUrl(abo.customerId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("[Abo] Kundenportal konnte nicht geoeffnet werden:", err);
    zurueck("stripe");
  }
  redirect(url);
}
