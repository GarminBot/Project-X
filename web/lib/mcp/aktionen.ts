"use server";

// Die Handgriffe auf /ki: eine KI-App trennen und das MCP-Abo abschliessen.
// Wie auf /abo endet jeder Fehlerweg auf der Seite mit einem Grund in der
// Adresse — nie mit einem rohen Stripe-Fehler vor dem Athleten.

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireExistingUser } from "../auth";
import { agbFassung } from "../einwilligung";
import { inhaltsSeite } from "../landingDoc";
import { ABO_REGEL, pruefeUndZaehle } from "../rateLimit";
import { leseProbezeitAnker, setzeKassenBestaetigung, setzeStripeCustomerId } from "../repo";
import { erstelleCheckoutUrl, findeOderErstelleKunde, stripeKonfiguriert, stripeMcpPreise } from "../stripe";
import { trenneVerbindung } from "./oauthRepo";
import { ladeMcpZugang } from "./zugang";

export type McpAboFehler = "plan" | "agb" | "konfiguration" | "zuoft" | "stripe" | "inbegriffen" | "schon-aktiv";

function zurueck(fehler: McpAboFehler): never {
  redirect(`/ki?abofehler=${fehler}#abo`);
}

export async function trenneMcpVerbindungAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const id = formData.get("id");
  if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) await trenneVerbindung(user.sub, id);
  revalidatePath("/ki");
  redirect("/ki?getrennt=1");
}

export async function starteMcpCheckoutAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const plan = formData.get("plan");
  if (plan !== "monat" && plan !== "jahr") zurueck("plan");
  // Dieselben zwei Erklaerungen wie beim Coach-Abo (/abo): AGB samt Alter und
  // der ausdrueckliche sofortige Beginn (AGB §7, Widerrufsrecht in der EU).
  if (formData.get("agb") !== "on" || formData.get("sofortbeginn") !== "on") zurueck("agb");
  if (!stripeKonfiguriert().ok || !stripeMcpPreise()[plan]) zurueck("konfiguration");
  const limit = await pruefeUndZaehle("abo", user.sub, ABO_REGEL);
  if (!limit.erlaubt) zurueck("zuoft");

  const lage = await ladeMcpZugang(user.sub);
  // Wer den Coach hat, hat den MCP schon — ein zweites Abo waere doppelt bezahlt.
  if (lage.status === "coach") zurueck("inbegriffen");
  if (lage.status === "abo") zurueck("schon-aktiv");
  await setzeKassenBestaetigung(user.sub, agbFassung(inhaltsSeite("agb").text));

  let url: string;
  try {
    const anker = await leseProbezeitAnker(user.sub);
    const customerId = await findeOderErstelleKunde({ userId: user.sub, email: user.email, name: user.name, customerId: anker?.abo.customerId ?? null });
    if (customerId !== anker?.abo.customerId) await setzeStripeCustomerId(user.sub, customerId);
    // Die Resttage der MCP-Probezeit laufen als Stripe-Testphase vorne dran —
    // dieselbe Regel wie beim Coach-Abo (lib/aboActions.ts).
    const trialTage = lage.status === "probe" ? lage.verbleibend + 1 : 0;
    url = await erstelleCheckoutUrl({ userId: user.sub, customerId, plan, trialTage, produkt: "mcp" });
  } catch (err) {
    unstable_rethrow(err);
    console.error("[MCP] Checkout konnte nicht gestartet werden:", err);
    zurueck("stripe");
  }
  redirect(url);
}
