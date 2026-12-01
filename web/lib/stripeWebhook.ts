// Stripe-Webhook — der EINZIGE Weg, auf dem ein Abo-Zustand entsteht.
//
// ── WELCHE EREIGNISSE, UND WARUM GERADE DIE ────────────────────────────────
//
// checkout.session.completed   der Athlet hat bezahlt: Kundennummer merken,
//                              die entstandene Subscription holen und speichern
// customer.subscription.*      created/updated/deleted: der Zustand selbst —
//                              Status, Periodenende, Kuendigung zum Ende
// invoice.paid                 die Verlaengerung ist bezahlt: Periodenende
//                              rueckt weiter (die Subscription wird geholt,
//                              nicht aus der Rechnung geraten)
// invoice.payment_failed       Abbuchung fehlgeschlagen: Stripe setzt die
//                              Subscription auf past_due — wir holen sie
//
// Alles andere wird mit 200 quittiert und ignoriert. Stripe schickt nur die
// im Dashboard abonnierten Typen; ein unbekannter Typ ist kein Fehler.
//
// ── DREI REGELN, DIE DIESES MODUL EINHAELT ─────────────────────────────────
//
// 1. Jedes Ereignis genau einmal (verarbeitete_updates, Quelle "stripe",
//    Schluessel event.id — ein INSERT ist die Reservierung). Stripe
//    wiederholt Zustellungen, auch erfolgreiche, wenn die Antwort zu spaet kam.
// 2. Kein Zustand aus dem Ereignis raten, wenn Stripe ihn liefern kann:
//    bei Rechnungs- und Checkout-Ereignissen wird die Subscription frisch
//    geholt. Nur customer.subscription.* traegt den Zustand selbst.
// 3. Aelter darf Neuer nicht ueberschreiben: der Zeitpunkt des Ereignisses
//    geht als `stand` mit, und setzeAboZustand schreibt nur, wenn er nicht
//    hinter dem gespeicherten liegt (Stripe garantiert keine Reihenfolge).
//
// Bei einem Fehler wird die Reservierung zurueckgegeben und 500 geantwortet —
// dann wiederholt Stripe, bis zu drei Tage lang. Das ist gewollt: lieber ein
// zweiter Versuch als ein Athlet, der bezahlt hat und gesperrt bleibt.
//
// Die Abhaengigkeiten kommen als Parameter, damit das Modul ohne Netz und mit
// der echten Datenbank testbar ist; die Route verdrahtet die echten.

import { EINLADUNG_METADATUM, idVon, istMcpSubscription, rechnungAus, zustandAusSubscription, type AboZustand, type SubscriptionAehnlich, type VerzugRechnung } from "./abo";

export const STRIPE_QUELLE = "stripe";

/** Die Typen, die im Stripe-Dashboard fuer den Endpunkt abonniert sein muessen (DEPLOYMENT 12f). */
export const RELEVANTE_EREIGNISSE = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  // Empfehlungsprogramm: eine zurueckerstattete oder zurueckgebuchte Zahlung
  // zieht die Praemie wieder ein (lib/empfehlungen.ts).
  "charge.refunded",
  "charge.dispute.closed",
] as const;

export type EventAehnlich = {
  id: string;
  type: string;
  /** Unix-Sekunden. */
  created: number;
  data: { object: unknown };
};

export type WebhookAbhaengigkeiten = {
  preise: { monat: string | null; jahr: string | null };
  beansprucheUpdate: (quelle: string, id: string) => Promise<boolean>;
  gibUpdateFrei: (quelle: string, id: string) => Promise<void>;
  holeSubscription: (id: string) => Promise<SubscriptionAehnlich>;
  findeUserIdZuStripeCustomer: (customerId: string) => Promise<string | null>;
  setzeStripeCustomerId: (userId: string, customerId: string) => Promise<void>;
  setzeAboZustand: (userId: string, z: AboZustand, stand: Date) => Promise<"geschrieben" | "veraltet" | "unbekannt">;
  /** Empfehlungsprogramm: der Geworbene hat zum ersten Mal echt bezahlt. */
  merkeErsteZahlung: (userId: string) => Promise<void>;
  /**
   * Empfehlungsprogramm (seit 28.11.2026): nach der ersten echten Zahlung die
   * naechste um die Einladungstage nach hinten schieben (lib/empfehlungen.ts
   * gewaehreEinladungsTage). `schonAngehaengt`: das Metadatum steht schon an
   * der Subscription. Wirft bei einem Stripe-Fehler — dann stellt Stripe neu zu.
   */
  gewaehreEinladungsTage?: (userId: string, abo: AboZustand, schonAngehaengt: boolean) => Promise<string>;
  /** Empfehlungsprogramm: Rueckerstattung/Rueckbuchung — Praemie einziehen. */
  holeEmpfehlungZurueck: (userId: string, grund: string) => Promise<number>;
  /**
   * Zahlungsverzug (lib/verzugMail.ts): die Abbuchung ist fehlgeschlagen und
   * die Subscription steht auf past_due — der Athlet bekommt eine Mail mit
   * unserer Frist. Wirft nie; der Rueckgabewert landet nur im Ergebnis-Text.
   */
  meldeZahlungsverzug: (userId: string, rechnung: VerzugRechnung, zustand: AboZustand) => Promise<{ status: string; grund: string }>;
  /**
   * Marketing-Bilanz (lib/marketing/herkunftRepo.ts): jede echte Zahlung und
   * jede Erstattung, mit dem Kanal des Kontos. Wirft nie. Optional, damit ein
   * Aufrufer ohne Marketing (Tests) nichts nachreichen muss.
   */
  merkeZahlung?: (z: ZahlungFuerBilanz) => Promise<void>;
  /**
   * Das MCP-Abo (lib/mcp/zugang.ts): seine Preise und der Schreibweg nach
   * mcp_konten. Optional — ohne sie verhaelt sich der Webhook wie vorher. Eine
   * MCP-Subscription (Preis oder Metadatum produkt: mcp) geht NIE in die
   * Spalten des Coachs, auch nicht, wenn hier etwas fehlt: dann wird sie
   * uebergangen.
   */
  mcpPreise?: { monat: string | null; jahr: string | null };
  setzeMcpAboZustand?: (userId: string, z: AboZustand, stand: Date) => Promise<"geschrieben" | "veraltet">;
};

/** Was die Bilanz von einer Zahlung braucht — aus der Rechnung bzw. der Charge gelesen. */
export type ZahlungFuerBilanz = {
  id: string;
  userId: string;
  art: "erst" | "verlaengerung" | "sonstige" | "erstattung";
  plan: string | null;
  betragRappen: number;
  waehrung: string;
  bezahltAm: Date;
};

/**
 * Die Zahlung einer bezahlten Rechnung fuer die Bilanz — null bei 0 Franken
 * (100-%-Gutschein, Probe-Rechnung): die hat kein Geld bewegt.
 */
export function zahlungAusRechnung(rechnung: unknown, userId: string, plan: string | null, eventZeit: Date): ZahlungFuerBilanz | null {
  const r = obj(rechnung);
  const id = str(r.id);
  const betrag = typeof r.amount_paid === "number" ? r.amount_paid : 0;
  if (!id || betrag <= 0) return null;
  const grund = str(r.billing_reason);
  const art = grund === "subscription_create" ? "erst" : grund === "subscription_cycle" ? "verlaengerung" : "sonstige";
  const transitions = obj(r.status_transitions);
  const bezahlt = typeof transitions.paid_at === "number" ? new Date(transitions.paid_at * 1000) : eventZeit;
  return { id, userId, art, plan, betragRappen: betrag, waehrung: str(r.currency) ?? "chf", bezahltAm: bezahlt };
}

export type WebhookErgebnis =
  | { ok: true; typ: string; ergebnis: string; userId?: string }
  | { ok: false; typ: string; fehler: string };

type Objekt = Record<string, unknown>;
const obj = (x: unknown): Objekt => (x && typeof x === "object" ? (x as Objekt) : {});
const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const ref = (x: unknown): string | null => idVon(x as string | { id: string } | null | undefined);

/**
 * Hat diese Rechnung echtes Geld bewegt? Dann kann sie die ERSTE echte Zahlung
 * eines Geworbenen sein. Ob sie es ist, sagt merkeErsteZahlung
 * (lib/empfehlungen.ts): sie bewegt nur eine Empfehlung, die noch "offen"
 * steht — jede spaetere Rechnung findet keine mehr.
 *
 * Bis zum 28.11.2026 zaehlte nur billing_reason "subscription_create". Seit
 * dem 09.09. rechnet der Checkout die restlichen Probetage aber als
 * Stripe-Testphase an: wer WAEHREND der Probezeit abschliesst (der Normalfall),
 * bekommt zuerst eine Rechnung ueber 0 CHF mit "subscription_create", und das
 * erste Geld kommt nach der Testphase mit "subscription_cycle". Diese Zahlung
 * wurde uebergangen, die Empfehlung blieb offen, der Werber bekam nie etwas.
 * Der 100-%-Gutschein bleibt draussen (amount_paid 0): allow_promotion_codes
 * ist an, das ist kein theoretischer Fall.
 *
 * Rein und exportiert, damit ein Test sie AUSFUEHREN kann statt sie im
 * Quelltext zu suchen — die Regel entscheidet ueber Geld.
 */
export function istEchteZahlung(rechnung: unknown): boolean {
  const r = obj(rechnung);
  const betrag = typeof r.amount_paid === "number" ? r.amount_paid : 0;
  return betrag > 0;
}

/** Aus einer Rechnung die Subscription-ID — auf der Rechnung selbst (aeltere API) oder unter parent (basil). */
export function subscriptionIdAusRechnung(rechnung: unknown): string | null {
  const r = obj(rechnung);
  const direkt = ref(r.subscription);
  if (direkt) return direkt;
  const parent = obj(r.parent);
  const details = obj(parent.subscription_details);
  return ref(details.subscription);
}

export async function verarbeiteStripeEvent(event: EventAehnlich, deps: WebhookAbhaengigkeiten): Promise<WebhookErgebnis> {
  const typ = event.type;
  if (!(RELEVANTE_EREIGNISSE as readonly string[]).includes(typ)) {
    return { ok: true, typ, ergebnis: "ignoriert: nicht abonnierter Typ" };
  }
  const neu = await deps.beansprucheUpdate(STRIPE_QUELLE, event.id);
  if (!neu) return { ok: true, typ, ergebnis: "ignoriert: schon verarbeitet" };

  try {
    const ergebnis = await verarbeite(event, deps);
    return { ok: true, typ, ...ergebnis };
  } catch (err) {
    // Reservierung zurueck, damit Stripes Wiederholung nicht an "schon
    // verarbeitet" scheitert — sonst bliebe genau dieses Ereignis fuer immer
    // unverarbeitet, und ein bezahlter Athlet gesperrt.
    await deps.gibUpdateFrei(STRIPE_QUELLE, event.id);
    const fehler = err instanceof Error ? err.message : String(err);
    console.error(`[Stripe-Webhook] ${typ} ${event.id} fehlgeschlagen:`, err);
    return { ok: false, typ, fehler };
  }
}

async function speichere(
  deps: WebhookAbhaengigkeiten,
  sub: SubscriptionAehnlich,
  stand: Date,
  userIdHinweis: string | null,
): Promise<{ ergebnis: string; userId?: string; zustand?: AboZustand; mcp?: boolean }> {
  if (istMcpSubscription(sub, deps.mcpPreise ?? {})) {
    const { zustand, userId: ausMetadaten } = zustandAusSubscription(sub, deps.mcpPreise ?? {});
    let userId = userIdHinweis ?? ausMetadaten;
    if (!userId && zustand.customerId) userId = await deps.findeUserIdZuStripeCustomer(zustand.customerId);
    if (!userId) return { ergebnis: "ignoriert: MCP-Subscription ohne Konto", mcp: true };
    if (!deps.setzeMcpAboZustand) return { ergebnis: "ignoriert: MCP-Subscription, aber kein Schreibweg eingerichtet", userId, mcp: true };
    const r = await deps.setzeMcpAboZustand(userId, zustand, stand);
    return { ergebnis: `mcp ${r}: ${zustand.status}${zustand.plan ? ` (${zustand.plan})` : ""}`, userId, zustand, mcp: true };
  }
  const { zustand, userId: ausMetadaten } = zustandAusSubscription(sub, deps.preise);
  let userId = userIdHinweis ?? ausMetadaten;
  if (!userId && zustand.customerId) userId = await deps.findeUserIdZuStripeCustomer(zustand.customerId);
  if (!userId) return { ergebnis: "ignoriert: kein Konto zu dieser Subscription (weder userId-Metadatum noch bekannte Kundennummer)" };
  const r = await deps.setzeAboZustand(userId, zustand, stand);
  return { ergebnis: `${r}: ${zustand.status}${zustand.plan ? ` (${zustand.plan})` : ""}`, userId, zustand };
}

async function verarbeite(event: EventAehnlich, deps: WebhookAbhaengigkeiten): Promise<{ ergebnis: string; userId?: string }> {
  const o = obj(event.data.object);
  const eventZeit = new Date(event.created * 1000);

  switch (event.type) {
    case "checkout.session.completed": {
      if (o.mode !== "subscription") return { ergebnis: "ignoriert: keine Abo-Sitzung" };
      const userId = str(o.client_reference_id) ?? str(obj(o.metadata).userId);
      const customerId = ref(o.customer);
      if (userId && customerId) await deps.setzeStripeCustomerId(userId, customerId);
      const subId = ref(o.subscription);
      if (!subId) return { ergebnis: "Kunde gemerkt, noch keine Subscription auf der Sitzung", ...(userId ? { userId } : {}) };
      // Frisch geholt: die Sitzung traegt nur die ID, den Zustand hat Stripe.
      const sub = await deps.holeSubscription(subId);
      return speichere(deps, sub, new Date(), userId);
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = o as unknown as SubscriptionAehnlich;
      if (!sub.id || !sub.status) throw new Error("Subscription-Ereignis ohne id/status");
      return speichere(deps, sub, eventZeit, null);
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const subId = subscriptionIdAusRechnung(o);
      if (!subId) return { ergebnis: "ignoriert: Rechnung ohne Subscription" };
      const sub = await deps.holeSubscription(subId);
      const r = await speichere(deps, sub, new Date(), null);
      // ── DIE ERSTE ECHTE ZAHLUNG ───────────────────────────────────────
      //
      // Jede bezahlte Rechnung mit Betrag (istEchteZahlung); dass es die
      // ERSTE ist, haelt merkeErsteZahlung fest (nur eine offene Empfehlung
      // wird faellig). NICHT nur "subscription_create": nach einer
      // angerechneten Testphase kommt das erste Geld mit "subscription_cycle"
      // — bis zum 28.11.2026 ging es so verloren. amount_paid > 0, sonst
      // wuerde ein 100-%-Gutschein eine Praemie ausloesen, ohne dass ein
      // Franken geflossen ist.
      //
      // BEWUSST NICHT an checkout.session.completed: dort steht noch gar
      // nicht fest, ob bezahlt wurde.
      // Das Empfehlungsprogramm belohnt ein Coach-Abo, nicht das MCP-Abo.
      let einladung = "";
      if (event.type === "invoice.paid" && r.userId && !r.mcp && istEchteZahlung(o)) {
        await deps.merkeErsteZahlung(r.userId);
        // Erst zahlen, dann die Tage (Fynn, 28.11.2026): direkt nach der
        // ersten echten Zahlung rueckt die naechste nach hinten.
        if (deps.gewaehreEinladungsTage && r.zustand) {
          const angehaengt = Boolean(obj(sub.metadata)[EINLADUNG_METADATUM]);
          einladung = `; ${await deps.gewaehreEinladungsTage(r.userId, r.zustand, angehaengt)}`;
        }
      }
      if (event.type === "invoice.paid" && r.userId && deps.merkeZahlung) {
        const plan = r.zustand?.plan ?? null;
        const zahlung = zahlungAusRechnung(o, r.userId, r.mcp ? `mcp-${plan ?? "?"}` : plan, eventZeit);
        if (zahlung) await deps.merkeZahlung(zahlung);
      }
      // ── DIE ABBUCHUNG IST FEHLGESCHLAGEN ──────────────────────────────
      //
      // Nur wenn die Subscription danach wirklich auf past_due steht: eine
      // nie abgeschlossene Erstzahlung (incomplete) ist kein Verzug, und
      // ein Ereignis zu einem schon gekuendigten Abo auch nicht. Die Mail
      // ist eine Zugabe — ihr Ergebnis steht im Text, ein Fehler wirft
      // nicht (sonst wiederholte Stripe das Schreiben des Zustands).
      // Die Verzug-Mail spricht vom Coach und seinen Preisen. Beim MCP-Abo
      // erinnert Stripe selbst; der Zugang laeuft dieselbe Frist (aboAktiv).
      if (event.type === "invoice.payment_failed" && r.userId && !r.mcp && r.zustand?.status === "past_due") {
        const rechnung = rechnungAus(o);
        if (rechnung) {
          const m = await deps.meldeZahlungsverzug(r.userId, rechnung, r.zustand);
          return { ergebnis: `${r.ergebnis}; Verzug-Mail: ${m.status}${m.grund ? ` (${m.grund})` : ""}`, userId: r.userId };
        }
      }
      return { ergebnis: r.ergebnis + einladung, userId: r.userId };
    }
    case "charge.refunded":
    case "charge.dispute.closed": {
      // Eine Rueckerstattung oder eine verlorene Rueckbuchung: die Praemie,
      // die diese Zahlung ausgeloest hat, wird wieder eingezogen.
      if (event.type === "charge.dispute.closed" && o.status !== "lost") {
        return { ergebnis: `ignoriert: Dispute ${String(o.status)} — nur "lost" zieht zurueck` };
      }
      const customerId = ref(o.customer);
      if (!customerId) return { ergebnis: "ignoriert: Charge ohne Kunde" };
      const userId = await deps.findeUserIdZuStripeCustomer(customerId);
      if (!userId) return { ergebnis: "ignoriert: kein Konto zu dieser Kundennummer" };
      const grund = event.type === "charge.refunded" ? "Zahlung zurueckerstattet" : "Rueckbuchung verloren";
      // Fuer die Marketing-Bilanz: Stripe meldet die SUMME aller Erstattungen
      // dieser Charge (amount_refunded) — ein Eintrag je Charge, ueberschrieben.
      // Eine verlorene Rueckbuchung kostet den vollen Betrag.
      const chargeId = str(o.id);
      if (chargeId && deps.merkeZahlung) {
        const zurueck =
          event.type === "charge.refunded"
            ? typeof o.amount_refunded === "number" ? o.amount_refunded : 0
            : typeof o.amount === "number" ? o.amount : 0;
        if (zurueck > 0) {
          await deps.merkeZahlung({
            id: `erstattung:${chargeId}`,
            userId,
            art: "erstattung",
            plan: null,
            betragRappen: -zurueck,
            waehrung: str(o.currency) ?? "chf",
            bezahltAm: eventZeit,
          });
        }
      }
      const zahl = await deps.holeEmpfehlungZurueck(userId, grund);
      return { ergebnis: `${zahl} Empfehlung(en) zurueckgeholt (${grund})`, userId };
    }
    default:
      return { ergebnis: "ignoriert" };
  }
}
