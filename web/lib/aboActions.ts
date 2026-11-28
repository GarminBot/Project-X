"use server";

// Die Handgriffe der Abo-Seite: zur Zahlung bei Stripe, ins Kundenportal
// (Kuendigung, Zahlungsmittel, Rechnungen) und seit dem 03.11.2026 die Pause
// (vereinbaren, Ende verschieben, wieder aktivieren — lib/aboPauseAblauf.ts).
// Zahlung und Portal enden in einer Weiterleitung zu Stripe — hier wird nichts
// gespeichert ausser der Kundennummer beim ersten Mal. Ob bezahlt wurde,
// entscheidet allein der Webhook (lib/stripeWebhook.ts).
//
// Jeder Fehlerweg fuehrt zurueck auf /abo mit einem Grund in der Adresse; die
// Seite uebersetzt ihn in einen Satz. Ein roher Stripe-Fehler gehoert nicht
// vor den Athleten.

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireExistingUser } from "./auth";
import { bonusTageBeimAbschluss, fordereCodeAn, loeseGuthabenEin } from "./empfehlungen";
import { leseAbo, leseProbezeitAnker, setzeKassenBestaetigung, setzeStripeCustomerId } from "./repo";
import { agbFassung } from "./einwilligung";
import { inhaltsSeite } from "./landingDoc";
import { probezeitLage, testphaseTage } from "./probezeit";
import { erstelleCheckoutUrl, erstellePortalUrl, findeOderErstelleKunde, stripeKonfiguriert } from "./stripe";
import { ABO_REGEL, pruefeUndZaehle } from "./rateLimit";
import { aboAktiv, type AboPlan } from "./abo";
import { pausiereAbo, reaktiviereAbo, verschiebePauseEnde } from "./aboPauseAblauf";

export type AboFehler = "plan" | "agb" | "konfiguration" | "zuoft" | "stripe" | "kein-kunde" | "schon-aktiv";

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
  // Der ausdrueckliche Wunsch nach sofortigem Beginn (AGB §7, Widerrufsrecht
  // in der EU) ist eine eigene Erklaerung — seit 24.09.2026 ein eigenes Haekchen.
  if (formData.get("sofortbeginn") !== "on") zurueck("agb");
  if (!stripeKonfiguriert().ok) zurueck("konfiguration");
  const limit = await pruefeUndZaehle("abo", user.sub, ABO_REGEL);
  if (!limit.erlaubt) zurueck("zuoft");
  // Beide Bestaetigungen MIT Nachweis: bis zum 24.09.2026 wurde das Haekchen
  // geprueft und dann vergessen. Festgehalten vor der Weiterleitung zu
  // Stripe — bricht der Athlet dort ab, steht der Nachweis trotzdem, und das
  // ist richtig: bestaetigt hat er ihn.
  await setzeKassenBestaetigung(user.sub, agbFassung(inhaltsSeite("agb").text));

  let url: string;
  try {
    // Ein Aufruf statt zwei: der Anker traegt den Abo-Zustand mit, und wir
    // brauchen beides — die Kundennummer und die restlichen Probetage.
    const anker = await leseProbezeitAnker(user.sub);
    const abo = anker?.abo ?? null;
    // ── KEIN ZWEITES ABO ────────────────────────────────────────────────────
    //
    // Bis zum 15.09.2026 fehlte diese Zeile: wer mit laufendem Abo erneut auf
    // "Weiter zur Zahlung" klickte (ein zweiter Reiter, ein Bookmark, der
    // Rueckweg nach einem Abbruch), bekam eine ZWEITE Checkout-Sitzung — und
    // Stripe legt daraus eine zweite Subscription an, die doppelt abbucht.
    // Dieselbe Regel wie die Kopie in athlete_profiles: gilt das Abo (aktiv,
    // in Testphase, oder in der Kulanz-/Verzugsfrist), gibt es nichts zu
    // kaufen; wer den Plan wechseln oder kuendigen will, tut das im
    // Kundenportal.
    if (aboAktiv(abo)) zurueck("schon-aktiv");
    const customerId = await findeOderErstelleKunde({
      userId: user.sub,
      email: user.email,
      name: user.name,
      customerId: abo?.customerId ?? null,
    });
    if (customerId !== abo?.customerId) await setzeStripeCustomerId(user.sub, customerId);

    // Geparkte Empfehlungspraemien werden jetzt zu echtem Guthaben bei Stripe.
    // WHOOPs Regel: "credits will not be applied until the trial member becomes
    // a paying member" — genau dieser Moment. Idempotent: ist das Guthaben
    // einmal gebucht, steht die Spalte auf 0 und ein zweiter Anlauf tut nichts.
    // Wirft nie; scheitert es, bleibt die Praemie stehen und der naechste
    // Versuch holt sie nach.
    await loeseGuthabenEin(user.sub, customerId);

    // ── DIE RESTTAGE WERDEN ANGERECHNET ───────────────────────────────────
    //
    // Bis zum 09.09.2026 verfielen sie beim Abschluss. Jetzt laufen sie als
    // Stripe-Testphase vorne dran: wer an Tag 10 von 14 abschliesst, zahlt
    // erst in 5 Tagen — und bekommt danach seinen vollen Monat.
    //
    // verbleibend + 1, weil "verbleibend" die Tage NACH heute zaehlt und der
    // heutige Tag noch frei ist. Am letzten Probetag ergibt das genau 1 — die
    // Untergrenze, die Stripe verlangt.
    //
    // Nur bei einer laufenden Probezeit: eine Freischaltung ist ein Geschenk
    // des Betreibers und kein Guthaben, und ohne aktive Probezeit gibt es
    // nichts anzurechnen.
    //
    // ── DIE TAGE EINER EINLADUNG KOMMEN JETZT DAZU (seit 28.11.2026) ───────
    //
    // Fynn: „die andere person soll die 15 tage erst bekommen wenn sie ein
    // abo abgeschlossen hat nicht schon vorher“. Sie haengen an die Resttage
    // an; einmal, beim ersten Abo (bonusTageBeimAbschluss, wirft nie).
    const lage = anker ? probezeitLage(anker) : null;
    const bonus = await bonusTageBeimAbschluss(user.sub);
    const trialTage = testphaseTage(lage, bonus.tage);

    url = await erstelleCheckoutUrl({ userId: user.sub, customerId, plan: plan as AboPlan, trialTage });
  } catch (err) {
    unstable_rethrow(err);
    console.error("[Abo] Checkout konnte nicht gestartet werden:", err);
    zurueck("stripe");
  }
  redirect(url);
}

/**
 * Einen Empfehlungscode anfordern.
 *
 * Ab Tag 1 erlaubt, auch in der Probezeit (WHOOP-Modell): werben darf jeder,
 * verdient wird nur, was ein zahlender Werber ausloest. Die Grenze von drei
 * offenen Codes haelt die Einmaligkeit aufrecht — ein persoenlicher, beliebig
 * oft einloesbarer Code waere der Moment, in dem die Registrierungsschranke
 * endgueltig faellt.
 */
export async function fordereEmpfehlungsCodeAction(): Promise<void> {
  const user = await requireExistingUser();
  const limit = await pruefeUndZaehle("abo", user.sub, ABO_REGEL);
  if (!limit.erlaubt) zurueck("zuoft");
  const r = await fordereCodeAn(user.sub);
  if (!r.ok) redirect(`/abo?codeFehler=${encodeURIComponent(r.fehler)}`);
  revalidatePath("/abo");
  redirect("/abo?neuerCode=1");
}

// ── DIE PAUSE (lib/aboPause.ts, lib/aboPauseAblauf.ts) ─────────────────────
//
// Drei Handgriffe, jeder nach einer Vorschau, die die Seite aus denselben
// Regeln rechnet (planePause, planeReaktivierung): bestaetigen, Ende
// verschieben, wieder aktivieren. Das Ergebnis steht danach als Lage auf der
// Seite — die Adresse traegt nur, OB es geklappt hat, nie einen Text.

function zurueckZurPause(ergebnis: { ok: true } | { ok: false; grund: string }, erfolg: string): never {
  redirect(ergebnis.ok ? `/abo?${erfolg}=1#pause` : `/abo?pauseFehler=${encodeURIComponent(ergebnis.grund)}#pause`);
}

const isoAus = (formData: FormData, name: string): string => {
  const wert = formData.get(name);
  return typeof wert === "string" ? wert.trim() : "";
};

export async function bestaetigePauseAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const r = await pausiereAbo(user.sub, { abIso: isoAus(formData, "ab"), bisIso: isoAus(formData, "bis") });
  revalidatePath("/abo");
  zurueckZurPause(r, "pausiert");
}

export async function verschiebePauseEndeAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const r = await verschiebePauseEnde(user.sub, { bisIso: isoAus(formData, "bis") });
  revalidatePath("/abo");
  zurueckZurPause(r, "verschoben");
}

export async function reaktiviereAboAction(): Promise<void> {
  const user = await requireExistingUser();
  const r = await reaktiviereAbo(user.sub);
  revalidatePath("/abo");
  zurueckZurPause(r, "aktiviert");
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
