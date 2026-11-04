// Die Abo-Pause ausfuehren — EIN Weg fuer die Abo-Seite (Server Actions) und
// die Knoepfe in Telegram und WhatsApp (03.11.2026).
//
// Die Regeln stehen in lib/aboPause.ts (rein, ausfuehrbar getestet), Stripe
// spricht nur lib/stripe.ts. Hier kommt beides zusammen: die Lage lesen, den
// Plan rechnen, Stripe aufrufen, den zurueckgegebenen Zustand ueber
// setzeAboZustand schreiben (derselbe Weg wie Webhook und Abgleich) und den
// Zwischenspeicher der Gates leeren — sonst saehe der Coach im selben Zug noch
// die alte Pause.
//
// Wer pausiert, aktiviert oder das Ende verschiebt, kommt hier durch. Wer
// daneben einen zweiten Weg baut, rechnet die Daten anders als die Seite, auf
// der sie angezeigt wurden.

import { leseProbezeitAnker, setzeAboZustand } from "./repo";
import { zustandAusSubscription, type AboZustand } from "./abo";
import {
  PAUSE_ABLEHNUNG_TEXT,
  pauseZusammenfassung,
  planePause,
  planePauseEnde,
  planeReaktivierung,
  reaktiviertText,
  reaktivierungsText,
  type PauseAblehnung,
} from "./aboPause";
import { setzeAboTestphase, stripeKonfiguriert, stripePreise } from "./stripe";
import { probezeitCacheLeeren } from "./probezeit";
import { ABO_REGEL, pruefeUndZaehle } from "./rateLimit";
import { zeitzoneOderZurich } from "./time";

export type PauseErgebnis = { ok: true; text: string } | { ok: false; text: string; grund: PauseAblehnung | "stripe" | "zahlung" | "konfiguration" | "zuoft" };

/** Was der Athlet liest, wenn Stripe nicht mitmacht. */
export const STRIPE_TEXT = "Stripe hat gerade nicht geantwortet. Es wurde nichts geändert — versuch es in ein paar Minuten nochmals.";
export const ZAHLUNG_TEXT =
  "Die Zahlung hat nicht geklappt, deshalb bleibt dein Abo pausiert. Prüf dein Zahlungsmittel auf der Abo-Seite unter „Abo verwalten“ und versuch es dann nochmals.";
const KONFIGURATION_TEXT = "Die Zahlung ist gerade nicht eingerichtet — am Abo wurde nichts geändert.";
const ZUOFT_TEXT = "Du hast das in der letzten Stunde sehr oft versucht. Bitte in einer Stunde nochmals.";

/** Der Satz zu einem Fehler aus der Adresse (/abo?pauseFehler=…) — null bei Unbekanntem. */
export function pauseFehlerText(grund: string | undefined): string | null {
  if (!grund) return null;
  if (grund in PAUSE_ABLEHNUNG_TEXT) return PAUSE_ABLEHNUNG_TEXT[grund as PauseAblehnung];
  if (grund === "stripe") return STRIPE_TEXT;
  if (grund === "zahlung") return ZAHLUNG_TEXT;
  if (grund === "konfiguration") return KONFIGURATION_TEXT;
  if (grund === "zuoft") return ZUOFT_TEXT;
  return null;
}

async function lage(userId: string): Promise<{ abo: AboZustand | null; zone: string }> {
  const anker = await leseProbezeitAnker(userId);
  return { abo: anker?.abo ?? null, zone: zeitzoneOderZurich(anker?.timezone) };
}

/** Ein abgelehnter Plan als Ergebnis. */
const abgelehnt = (grund: PauseAblehnung): PauseErgebnis => ({ ok: false, grund, text: PAUSE_ABLEHNUNG_TEXT[grund] });

/** Konfiguration und Drossel — vor jedem Aufruf, der Stripe anfasst. */
async function vorStripe(userId: string): Promise<PauseErgebnis | null> {
  if (!stripeKonfiguriert().ok) return { ok: false, grund: "konfiguration", text: KONFIGURATION_TEXT };
  const limit = await pruefeUndZaehle("abo", userId, ABO_REGEL);
  if (!limit.erlaubt) return { ok: false, grund: "zuoft", text: ZUOFT_TEXT };
  return null;
}

/** Den Zustand aus Stripes Antwort schreiben und die Gates frisch lesen lassen. */
async function uebernimm(userId: string, sub: Parameters<typeof zustandAusSubscription>[0]): Promise<void> {
  const { zustand } = zustandAusSubscription(sub, stripePreise());
  await setzeAboZustand(userId, zustand, new Date());
  probezeitCacheLeeren();
}

/** Eine abgelehnte Karte (402) ist etwas anderes als ein Stripe, das nicht antwortet. */
function stripeFehler(err: unknown, wo: string): PauseErgebnis {
  const e = err as { type?: string; statusCode?: number; code?: string };
  console.error(`[Abo-Pause] ${wo} bei Stripe fehlgeschlagen:`, err instanceof Error ? err.message : err);
  if (e?.type === "StripeCardError" || e?.statusCode === 402) return { ok: false, grund: "zahlung", text: ZAHLUNG_TEXT };
  return { ok: false, grund: "stripe", text: STRIPE_TEXT };
}

/** Eine neue Pause vereinbaren. */
export async function pausiereAbo(userId: string, wunsch: { abIso: string; bisIso: string }, jetzt = new Date()): Promise<PauseErgebnis> {
  const { abo, zone } = await lage(userId);
  const r = planePause({ abo, abIso: wunsch.abIso, bisIso: wunsch.bisIso, zone, jetzt });
  if (!r.ok) return abgelehnt(r.grund);
  const sperre = await vorStripe(userId);
  if (sperre) return sperre;
  try {
    const sub = await setzeAboTestphase({
      subscriptionId: abo!.subscriptionId!,
      trialEnde: r.plan.zahlung,
      pause: { ab: r.plan.ab, bis: r.plan.bis },
      kuendigt: r.plan.gekuendigt,
      art: "pause",
    });
    await uebernimm(userId, sub);
  } catch (err) {
    return stripeFehler(err, "Pausieren");
  }
  return { ok: true, text: pauseZusammenfassung(r.plan, abo) };
}

/** Das Ende einer vereinbarten oder laufenden Pause verschieben. */
export async function verschiebePauseEnde(userId: string, wunsch: { bisIso: string }, jetzt = new Date()): Promise<PauseErgebnis> {
  const { abo, zone } = await lage(userId);
  const r = planePauseEnde({ abo, bisIso: wunsch.bisIso, zone, jetzt });
  if (!r.ok) return abgelehnt(r.grund);
  const sperre = await vorStripe(userId);
  if (sperre) return sperre;
  try {
    const sub = await setzeAboTestphase({
      subscriptionId: abo!.subscriptionId!,
      trialEnde: r.plan.zahlung,
      pause: { ab: r.plan.ab, bis: r.plan.bis },
      // Waehrend der Pause gekuendigt: das Ende wandert mit (cancel_at).
      kuendigt: r.plan.gekuendigt,
      art: "ende",
    });
    await uebernimm(userId, sub);
  } catch (err) {
    return stripeFehler(err, "Ende verschieben");
  }
  return { ok: true, text: pauseZusammenfassung(r.plan, abo) };
}

/** Der Satz ueber dem Bestaetigungsknopf — was „wieder aktivieren“ kostet. Ruft Stripe nicht. */
export async function reaktivierungsAngebot(userId: string, jetzt = new Date()): Promise<PauseErgebnis> {
  const { abo, zone } = await lage(userId);
  const r = planeReaktivierung({ abo, zone, jetzt });
  if (!r.ok) return abgelehnt(r.grund);
  return { ok: true, text: reaktivierungsText(r.plan, abo) };
}

/**
 * Wieder aktivieren: vor dem Beginn faellt die Pause weg, waehrend der Pause
 * ist der Coach sofort zurueck. Danach plant der Coach neu (Entscheid Fynn:
 * "Neuer Plan nach der Pause") — angestossen im Hintergrund, und falls das
 * scheitert, holt es die Planpflege nach (planRefreshNeed, Ausloeser
 * "Abo-Pause vorbei").
 */
export async function reaktiviereAbo(userId: string, jetzt = new Date()): Promise<PauseErgebnis> {
  const { abo, zone } = await lage(userId);
  const r = planeReaktivierung({ abo, zone, jetzt });
  if (!r.ok) return abgelehnt(r.grund);
  const sperre = await vorStripe(userId);
  if (sperre) return sperre;
  const plan = r.plan;
  try {
    const sub = await setzeAboTestphase({
      subscriptionId: abo!.subscriptionId!,
      trialEnde: plan.zahlung,
      // Zuruecknehmen: es gab keine Pause, also auch keine Spur davon. Frueher
      // zurueck: die Pause hat stattgefunden und endet JETZT — an diesem Ende
      // erkennt die Planpflege, dass neu geplant werden muss.
      pause: plan.art === "zuruecknehmen" ? { ab: null, bis: null } : { ab: new Date(abo!.pauseAb!), bis: jetzt },
      kuendigt: plan.gekuendigt,
      art: plan.art === "zuruecknehmen" ? "zurueck" : "frueher",
    });
    await uebernimm(userId, sub);
  } catch (err) {
    return stripeFehler(err, "Wieder aktivieren");
  }
  if (plan.art === "frueher") {
    try {
      const { deferPlanRegeneration } = await import("./plan");
      deferPlanRegeneration(userId, "Abo-Pause vorbei");
    } catch (err) {
      // Ausserhalb eines Request-Kontexts (lokaler Polling-Bot): die
      // Planpflege holt es in der Nacht nach.
      console.warn("[Abo-Pause] Neuplanung nicht angestossen:", err instanceof Error ? err.message : err);
    }
  }
  return { ok: true, text: reaktiviertText(plan, abo) };
}
