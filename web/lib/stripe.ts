// Stripe — die eine Stelle, die mit Stripe spricht.
//
// Fuenf Dinge, sonst nichts: einen Kunden finden oder anlegen, eine
// Checkout-Sitzung fuer eines der zwei Abos bauen, das Kundenportal oeffnen
// (Kuendigung, Zahlungsmittel, Rechnungen), ein Webhook-Ereignis auf
// Echtheit pruefen und — nur lesend — nachsehen, welche Zahlungsarten die
// Kasse anbietet (leseKassenLage, fuer /admin/technik). Seit dem 03.11.2026
// ein sechstes: die Testphase einer Abo-Pause setzen (setzeAboTestphase).
// Der Abo-ZUSTAND kommt nie von hier — geschrieben wird er nur ueber
// setzeAboZustand aus dem Subscription-Objekt, das Stripe liefert: vom
// Webhook, vom Abgleich auf /abo und nach einer Pause-Aenderung aus der
// Antwort des Aufrufs (lib/aboPauseAblauf.ts).
//
// ── OHNE SCHLUESSEL LAEUFT ALLES WEITER ────────────────────────────────────
//
// stripeKonfiguriert() sagt, ob die vier Variablen stehen. Fehlt eine, zeigt
// /abo ehrlich "Zahlung noch nicht eingerichtet", die Probezeit bleibt, wie
// sie ist, und der Webhook antwortet 503. Kein Pfad darf hier werfen, nur
// weil ein Schluessel fehlt — dieselbe Verriegelung wie beim Mailversand.
//
// ── WAS STRIPE ENTSCHEIDET, NICHT WIR ──────────────────────────────────────
//
// Zahlungsarten (Karte, TWINT) werden im Stripe-Dashboard eingeschaltet, nicht
// im Code: Checkout waehlt dann selbst, was zum Land des Kunden passt. TWINT
// verlangt CHF und einen Schweizer Kunden — beides ist ueber die Preise und
// die Adresse gegeben. Ein fest verdrahtetes payment_method_types haette
// jede neue Zahlungsart zu einem Deploy gemacht.

import Stripe from "stripe";
import { publicAppUrl } from "./appUrl";
import type { AboPlan } from "./abo";
import { istMcpSubscription, planAusPreisId } from "./abo";
import { PAUSE_METADATEN } from "./aboPause";

export type StripeKonfiguration =
  | { ok: true; secretKey: string; webhookSecret: string; preise: { monat: string; jahr: string } }
  | { ok: false; fehlt: string[] };

type StripeUmgebung = { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_PRICE_MONAT?: string; STRIPE_PRICE_JAHR?: string };

/**
 * Die vier Variablen, als woertliche Lesungen — tests/umgebung.test.mjs haelt
 * die /admin-Liste gegen genau diese Form (process.env.<Variable>), damit eine neue
 * Variable dort weder als "fehlt" noch als "ok" untergeht. Tests reichen eine
 * eigene Umgebung herein und umgehen so den Prozess.
 */
function stripeUmgebung(env?: NodeJS.ProcessEnv): StripeUmgebung {
  // ProcessEnv ist ein Index-Typ und damit eine Obermenge — die Zusicherung sagt nur das.
  if (env) return env as StripeUmgebung;
  return {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_MONAT: process.env.STRIPE_PRICE_MONAT,
    STRIPE_PRICE_JAHR: process.env.STRIPE_PRICE_JAHR,
  };
}

/** Welche Variablen es braucht, und welche fehlen. Gelesen bei jedem Aufruf, damit Tests sie setzen koennen. */
export function stripeKonfiguriert(env?: NodeJS.ProcessEnv): StripeKonfiguration {
  const e = stripeUmgebung(env);
  const fehlt: string[] = [];
  for (const name of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"] as const) {
    if (!e[name]?.trim()) fehlt.push(name);
  }
  if (fehlt.length) return { ok: false, fehlt };
  return {
    ok: true,
    secretKey: e.STRIPE_SECRET_KEY!.trim(),
    webhookSecret: e.STRIPE_WEBHOOK_SECRET!.trim(),
    preise: { monat: e.STRIPE_PRICE_MONAT!.trim(), jahr: e.STRIPE_PRICE_JAHR!.trim() },
  };
}

/** Die Preis-IDs aus der Umgebung — auch ohne vollstaendige Konfiguration lesbar (fuer die Plan-Zuordnung im Webhook-Test). */
export function stripePreise(env?: NodeJS.ProcessEnv): { monat: string | null; jahr: string | null } {
  const e = stripeUmgebung(env);
  return { monat: e.STRIPE_PRICE_MONAT?.trim() || null, jahr: e.STRIPE_PRICE_JAHR?.trim() || null };
}

export function preisIdFuer(plan: AboPlan, env?: NodeJS.ProcessEnv): string {
  const k = stripeKonfiguriert(env);
  if (!k.ok) throw new Error(`Stripe nicht eingerichtet — es fehlt: ${k.fehlt.join(", ")}`);
  return k.preise[plan];
}

export function planFuerPreisId(priceId: string | null | undefined, env?: NodeJS.ProcessEnv): AboPlan | null {
  return planAusPreisId(priceId, stripePreise(env));
}

/**
 * Die zwei Preise des MCP-Abos (lib/mcp/zugang.ts, 9 bzw. 69 CHF) — ein eigenes
 * Produkt in Stripe. Optional: ohne sie gibt es auf /ki keinen Checkout, sonst
 * aendert sich nichts. Woertlich gelesen wie die vier oben (tests/umgebung).
 */
export function stripeMcpPreise(env?: NodeJS.ProcessEnv): { monat: string | null; jahr: string | null } {
  const monat = env ? env.STRIPE_PRICE_MCP_MONAT : process.env.STRIPE_PRICE_MCP_MONAT;
  const jahr = env ? env.STRIPE_PRICE_MCP_JAHR : process.env.STRIPE_PRICE_MCP_JAHR;
  return { monat: monat?.trim() || null, jahr: jahr?.trim() || null };
}



// Modul-Zustand mit Absicht: der SDK-Client haelt nur den Schluessel und einen
// HTTP-Agenten, keine Athletendaten. Er wird je Invocation einmal gebaut; auf
// Vercel lebt er genau so lange wie die Invocation. Aendert sich der Schluessel
// (Tests), wird neu gebaut.
let client: { key: string; stripe: Stripe } | null = null;

export function stripeClient(env?: NodeJS.ProcessEnv): Stripe {
  const k = stripeKonfiguriert(env);
  if (!k.ok) throw new Error(`Stripe nicht eingerichtet — es fehlt: ${k.fehlt.join(", ")}`);
  if (!client || client.key !== k.secretKey) {
    client = {
      key: k.secretKey,
      stripe: new Stripe(k.secretKey, {
        appInfo: { name: "Sniixx", url: "https://sniixx.com" },
        // Der SDK-Standard sind 80 Sekunden je Versuch und zwei Wiederholungen
        // — laenger als jede Server Action hier lebt. 15 s reichen Stripe
        // reichlich; EINE Wiederholung faengt den Netzaussetzer, ohne dass ein
        // Checkout-Klick eine Minute lang haengt. Doppelte Schreibvorgaenge
        // verhindert der Idempotency-Key, nicht die Zurueckhaltung beim Retry.
        timeout: 15_000,
        maxNetworkRetries: 1,
      }),
    };
  }
  return client.stripe;
}

/** Nur fuer Tests: einen vorgefertigten Client unterschieben (kein Netz). */
export function setzeStripeClientFuerTest(stripe: Stripe | null, key = "test"): void {
  client = stripe ? { key, stripe } : null;
}

function basisUrl(): string {
  return publicAppUrl().replace(/\/+$/, "");
}

/**
 * Den Stripe-Kunden zu einem Athleten — vorhandene Kundennummer zuerst, sonst
 * neu anlegen. Die userId geht als Metadatum mit: sie ist der Rueckweg vom
 * Ereignis zum Konto, auch wenn die Kundennummer bei uns noch nicht steht.
 */
export async function findeOderErstelleKunde(p: {
  userId: string;
  email: string;
  name?: string | null;
  customerId?: string | null;
}): Promise<string> {
  const stripe = stripeClient();
  if (p.customerId) {
    try {
      const c = await stripe.customers.retrieve(p.customerId);
      if (!("deleted" in c && c.deleted)) return p.customerId;
    } catch (err) {
      // Eine Kundennummer, die Stripe nicht mehr kennt (Testmodus geleert,
      // Kunde im Dashboard geloescht): neu anlegen statt scheitern. NUR dann —
      // bis zum 15.09.2026 legte jeder Fehler des Abrufs (Netz, 5xx, Frist)
      // einen zweiten Kunden an, und die alte Nummer mit ihrem Abo war fuer
      // uns weg. Ein Netzfehler wird geworfen; der Athlet sieht "Stripe hat
      // gerade nicht geantwortet" und versucht es nochmal.
      const code = (err as { code?: string }).code;
      if (code !== "resource_missing") throw err;
      console.warn("[Stripe] Kunde nicht mehr vorhanden, lege neu an:", p.customerId);
    }
  }
  // Idempotent je Konto und Minute: zwei gleichzeitige erste Checkouts
  // (Doppelklick vor dem Speichern der Nummer) ergeben EINEN Stripe-Kunden,
  // keinen Waisen. Die Minute gehoert dazu — Stripe haelt einen Schluessel 24 h
  // und antwortet dann mit dem ALTEN Ergebnis; nach einem geloeschten Kunden
  // soll ein neuer entstehen, nicht die Nummer des geloeschten zurueckkommen.
  const neu = await stripe.customers.create(
    {
      email: p.email,
      name: p.name?.trim() || undefined,
      metadata: { userId: p.userId },
    },
    { idempotencyKey: `kunde-${p.userId}-${Math.floor(Date.now() / 60_000)}` },
  );
  return neu.id;
}

/**
 * Loescht den Stripe-Kunden — das Gegenstueck zu findeOderErstelleKunde.
 *
 * ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
 *
 * Beim Loeschen eines Kontos raeumte die Kaskade unsere Datenbank restlos ab,
 * bei Stripe blieb der Kunde mit NAME UND E-MAIL stehen (gemessen am
 * 08.09.2026 an einem Testkonto). Das ist genau die Leiche, gegen die
 * loescheKontoUeberall gebaut ist, nur eine Ebene weiter aussen.
 *
 * ── WAS DABEI MIT DEN RECHNUNGEN PASSIERT ──────────────────────────────────
 *
 * Stripe behaelt Rechnungen und Zahlungen eines geloeschten Kunden — genau
 * richtig: die brauchen wir zehn Jahre (siehe Datenschutzerklaerung), die
 * Kontaktdaten nicht. Eine laufende Subscription wird von Stripe beim Loeschen
 * sofort beendet; wer sein Konto loescht, kuendigt damit auch sein Abo.
 *
 * WIRFT NIE. Ein Fehler bei Stripe darf die Kontoloeschung nicht aufhalten —
 * das Recht auf Loeschung wiegt schwerer als ein aufgeraeumtes Stripe-Konto.
 * Der Grund landet im Log, der Rueckgabewert erlaubt dem Aufrufer, es zu
 * melden.
 */
export async function loescheStripeKunde(customerId: string): Promise<{ ok: boolean; fehler?: string }> {
  if (!customerId.trim()) return { ok: true };
  if (!stripeKonfiguriert().ok) return { ok: false, fehler: "Stripe ist nicht eingerichtet." };
  try {
    await stripeClient().customers.del(customerId);
    return { ok: true };
  } catch (err) {
    // Einen Kunden, den Stripe nicht (mehr) kennt, muessen wir nicht loeschen —
    // der gewuenschte Zustand ist bereits erreicht.
    if (err && typeof err === "object" && "code" in err && err.code === "resource_missing") return { ok: true };
    const text = err instanceof Error ? err.message : String(err);
    console.error("[Stripe] Kunde konnte nicht geloescht werden:", customerId, text);
    return { ok: false, fehler: text };
  }
}

/**
 * Eine Checkout-Sitzung fuer eines der zwei Abos. Der Rueckweg traegt
 * ?erfolg=1 bzw. ?abbruch=1 — die Seite zeigt danach die Lage aus der
 * Datenbank, nicht aus der Adresse: ob bezahlt wurde, weiss nur der Webhook.
 */
export async function erstelleCheckoutUrl(p: {
  userId: string;
  customerId: string;
  plan: AboPlan;
  /**
   * Welches Produkt: der Coach (Standard, Preise STRIPE_PRICE_MONAT/_JAHR,
   * zurueck auf /abo) oder das MCP-Abo (STRIPE_PRICE_MCP_*, zurueck auf /ki).
   * Das Metadatum `produkt` geht an die Subscription — daran erkennt der
   * Webhook sie auch, wenn die Preis-Variablen fehlen (lib/stripeWebhook.ts).
   */
  produkt?: "coach" | "mcp";
  /**
   * Restliche Probetage, die angerechnet werden — als Stripe-Testphase.
   *
   * Bis zum 09.09.2026 VERFIELEN sie: wer an Tag 20 abschloss, verschenkte
   * zehn Tage. Jetzt laufen sie vorne dran: Trial ueber die Resttage, danach
   * die erste Belastung und ein voller Monat. Aus 10 Resttagen werden also
   * 10 + 30 = 40 Tage bis zur naechsten Zahlung.
   */
  trialTage?: number;
}): Promise<string> {
  const stripe = stripeClient();
  const basis = basisUrl();
  // Stripe verlangt mindestens 1; 0 oder negativ heisst "keine Testphase".
  const roh = Number(p.trialTage);
  // Math.max(0, NaN) ist NaN, nicht 0 — ohne die Endlichkeitspruefung ginge ein
  // kaputter Wert als Trial-Dauer an Stripe.
  const trial = Number.isFinite(roh) ? Math.max(0, Math.trunc(roh)) : 0;
  const mcp = p.produkt === "mcp";
  const mcpPreis = mcp ? stripeMcpPreise()[p.plan] : null;
  if (mcp && !mcpPreis) throw new Error("MCP-Abo nicht eingerichtet — es fehlt STRIPE_PRICE_MCP_MONAT oder STRIPE_PRICE_MCP_JAHR");
  const seite = mcp ? "ki" : "abo";
  const metadaten: Record<string, string> = mcp ? { userId: p.userId, plan: p.plan, produkt: "mcp" } : { userId: p.userId, plan: p.plan };
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    customer: p.customerId,
    line_items: [{ price: mcpPreis ?? preisIdFuer(p.plan), quantity: 1 }],
    success_url: `${basis}/${seite}?erfolg=1`,
    cancel_url: `${basis}/${seite}?abbruch=1`,
    // Beide Wege zurueck zum Konto: client_reference_id auf der Sitzung, die
    // userId als Metadatum auf der Subscription, die daraus entsteht.
    client_reference_id: p.userId,
    metadata: metadaten,
    subscription_data: {
      metadata: metadaten,
      ...(trial > 0
        ? {
            trial_period_days: trial,
            // ── OHNE DIESE ZEILE LANDET JEDER IN ZAHLUNGSVERZUG ──────────
            //
            // Was Stripe tut, wenn eine Testphase ohne hinterlegte Karte
            // endet, entscheidet dieses Feld — und die Vorgabe ist in der
            // Doku NIRGENDS zugesagt. Das einzige Indiz (ein Beispiel-JSON)
            // deutet auf "create_invoice", und dann gilt woertlich: "Wenn bei
            // der Finalisierung der Rechnung keine Zahlungsmethode angegeben
            // wird, wird das Abonnement in past_due verschoben."
            //
            // "cancel" ist der ehrliche Ausgang: kein Zugang ohne Zahlung,
            // aber auch keine offene Rechnung. Zusammen mit der Kartenpflicht
            // unten sollte der Fall gar nicht eintreten — das hier ist das
            // Netz darunter.
            trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
          }
        : {}),
    },
    locale: "de",
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    // ── KEINE KARTE, WENN HEUTE NICHTS FAELLIG IST ─────────────────────────
    //
    // Ohne diese Zeile verlangt Checkout eine Zahlungsmethode, auch wenn ein
    // Gutschein den Betrag auf 0.00 CHF senkt ("ZAHLUNGSMETHODE ERFORDERLICH",
    // gemessen am 08.09.2026). Ein 100-%-Gutschein war damit wertlos: er
    // ersparte die Zahlung, nicht die Kartenabfrage.
    //
    // "if_required" heisst woertlich: Karte nur, wenn fuer die ERSTE
    // Abrechnungsperiode etwas faellig ist. Fuer zahlende Athleten aendert
    // sich damit nichts (der Preis des Abos ist faellig, die Karte wird
    // abgefragt) — nur der Null-Fall kommt ohne aus.
    //
    // DIE KEHRSEITE, damit sie niemand spaeter sucht: bei einem BEFRISTETEN
    // Gutschein (duration: repeating/once) liegt danach keine Karte vor, und
    // die erste echte Rechnung scheitert — die Subscription geht auf
    // past_due, unsere Kulanzfrist laeuft, dann ist Schluss. Wer dauerhaft
    // gratis schenken will, nimmt die Freischaltung auf /admin
    // (probezeit_frei_*), nicht einen Gutschein.
    //
    // ── MIT ANGERECHNETEN PROBETAGEN GILT DAS UMGEKEHRTE ──────────────────
    //
    // Die Stripe-Doku nennt den Free Trial ausdruecklich als Fall, in dem
    // "if_required" KEINE Karte verlangt ("This may occur if the Checkout
    // Session includes a free trial or a discount"). Fuer eine Akquise-
    // Testphase ist das richtig — fuer uns waere es genau falsch: der Athlet
    // hat "Abo abschliessen" geklickt, er WILL zahlen. Ohne Karte scheitert
    // die erste Belastung nach den Resttagen, und aus einem gewollten Kauf
    // wird eine Kuendigung.
    //
    // Deshalb: sobald etwas angerechnet wird, ist die Karte Pflicht.
    payment_method_collection: trial > 0 ? "always" : "if_required",
    // Die AGB bestaetigt der Athlet auf UNSERER Seite (Pflichtfeld vor dem
    // Knopf) — dort stehen sie, dort ist der Haken nachvollziehbar.
  };
  // ── EIN DOPPELKLICK ERGIBT EINE SITZUNG, NICHT ZWEI ─────────────────────
  //
  // Stripe fuehrt denselben Idempotency-Key 24 Stunden lang auf dieselbe
  // Antwort zurueck. Der Schluessel haengt an Konto, Plan und Minute: zwei
  // Klicks in derselben Minute (Doppelklick, ungeduldiger Reload waehrend der
  // Weiterleitung) landen in derselben Checkout-Sitzung, statt zwei offene
  // Sitzungen zu hinterlassen, die beide bezahlt werden koennten. Ein neuer
  // Versuch eine Minute spaeter darf dagegen eine neue Sitzung bekommen —
  // etwa nachdem der Athlet den Plan gewechselt hat (anderer Schluessel).
  const minute = Math.floor(Date.now() / 60_000);
  const s = await stripe.checkout.sessions.create(params, {
    idempotencyKey: `checkout-${p.userId}-${mcp ? "mcp-" : ""}${p.plan}-${minute}`,
  });
  if (!s.url) throw new Error("Stripe hat keine Checkout-Adresse geliefert.");
  return s.url;
}

/**
 * Die Abo-Pause bei Stripe (lib/aboPause.ts): EIN Aufruf schreibt das neue
 * trial_end und die Pause-Metadaten zusammen — pausieren, das Ende
 * verschieben, zuruecknehmen, frueher zurueckkommen.
 *
 * proration_behavior "none": die angehaengten Tage sind schon bezahlt, Stripe
 * soll weder gutschreiben noch nachbelasten. Bei "jetzt" endet die Testphase
 * sofort und Stripe bucht ab; error_if_incomplete laesst den Aufruf dann
 * scheitern, statt das Abo in den Zahlungsverzug zu schieben — die Pause
 * bleibt bestehen, und der Athlet liest, dass die Zahlung nicht ging.
 *
 * Ein Metadatum mit leerem Wert loescht Stripe — so faellt eine gestrichene
 * Pause weg, ohne die uebrigen Metadaten (userId, plan) anzufassen.
 *
 * ── EIN GEKUENDIGTES ABO ────────────────────────────────────────────────────
 *
 * Im flexiblen Modus steht die Kuendigung in cancel_at, und Stripe rueckt sie
 * NICHT nach, wenn sich das Periodenende aendert (docs.stripe.com/billing/
 * subscriptions/billing-mode/compare, "Kündigungen im Kundenportal"). Ein
 * frueheres trial_end allein hiesse: Stripe verlaengert am neuen Zahltag und
 * belastet bis zum alten Kuendigungstag — eine Zahlung, die der Athlet
 * abbestellt hat. Ein spaeteres hiesse: das Abo endet mitten in der Pause, und
 * die angehaengten Tage sind weg. Deshalb geht dasselbe Datum als cancel_at
 * mit — als Zahl, nicht als "max_period_end", damit das Ergebnis nicht davon
 * abhaengt, wie Stripe die Periode einer Testphase aufloest. Klassische Abos
 * (cancel_at_period_end, das Stripe selbst nachfuehrt) entstehen bei uns
 * nicht: der Checkout laeuft mit 2026-08-26.dahlia, also flexibel.
 */
export async function setzeAboTestphase(p: {
  subscriptionId: string;
  trialEnde: Date | "jetzt";
  pause: { ab: Date | null; bis: Date | null };
  /** Gekuendigt: das Abo endet am neuen trial_end, statt zu zahlen. */
  kuendigt: boolean;
  /** Was getan wird ("pause", "ende", "zurueck", "frueher") — Teil des Idempotency-Keys. */
  art: string;
}): Promise<Stripe.Subscription> {
  // planeReaktivierung lehnt das schon ab ("gekuendigt-ohne-tage"). Hier die
  // letzte Sperre: "jetzt" hiesse eine neue Zahlung, und die ist abbestellt.
  if (p.kuendigt && p.trialEnde === "jetzt") throw new Error("Ein gekündigtes Abo wird nicht sofort neu belastet.");
  const stripe = stripeClient();
  const ende = p.trialEnde === "jetzt" ? "now" : Math.floor(p.trialEnde.getTime() / 1000);
  const ab = p.pause.ab ? p.pause.ab.toISOString() : "";
  const bis = p.pause.bis ? p.pause.bis.toISOString() : "";
  const params: Stripe.SubscriptionUpdateParams = {
    trial_end: ende,
    proration_behavior: "none",
    metadata: { [PAUSE_METADATEN.ab]: ab, [PAUSE_METADATEN.bis]: bis },
    ...(ende === "now" ? { payment_behavior: "error_if_incomplete" as const } : {}),
    ...(p.kuendigt && ende !== "now" ? { cancel_at: ende } : {}),
  };
  // Ein Doppelklick (oder zwei Tipps im Chat) ergibt EINEN Aufruf. Die Minute
  // gehoert dazu: Stripe haelt einen Schluessel 24 h und gaebe sonst einem
  // spaeteren, gleichen Wunsch die alte Antwort zurueck, ohne etwas zu tun.
  // "-k" trennt den Aufruf mit cancel_at von dem ohne.
  const minute = Math.floor(Date.now() / 60_000);
  return stripe.subscriptions.update(p.subscriptionId, params, {
    idempotencyKey: `abo-${p.art}-${p.subscriptionId}-${ende}-${bis || "-"}${p.kuendigt ? "-k" : ""}-${minute}`,
  });
}

/**
 * Das Kundenportal: Kuendigung, Zahlungsmittel, Rechnungen — alles bei Stripe,
 * nichts bei uns. Zurueck kommt der Athlet mit ?portal=1: /abo holt den Stand
 * dann frisch bei Stripe, statt auf den Webhook zu warten — wer gerade
 * gekuendigt hat, soll "gekündigt" lesen, nicht "verlängert sich".
 */
export async function erstellePortalUrl(customerId: string): Promise<string> {
  const stripe = stripeClient();
  const s = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: `${basisUrl()}/abo?portal=1` });
  return s.url;
}

export async function holeSubscription(id: string): Promise<Stripe.Subscription> {
  return stripeClient().subscriptions.retrieve(id);
}

/**
 * Die juengste Subscription eines Kunden — fuer den Abgleich auf /abo direkt
 * nach dem Checkout, wenn das Webhook-Ereignis noch unterwegs ist. Stripe
 * liefert absteigend nach Erstellung; status "all", damit eine gerade
 * gekuendigte auch gefunden wird (sonst zeigte die Seite "kein Abo").
 */
export async function holeNeuesteSubscription(customerId: string, opts: { ohneMcp?: boolean } = {}): Promise<Stripe.Subscription | null> {
  // Ein Kunde kann neben dem Coach-Abo ein MCP-Abo haben. Der Abgleich auf
  // /abo schreibt in die Spalten des COACHS — dort darf ein MCP-Abo nie
  // landen, sonst schaltete es den Coach fuer 9 CHF frei.
  const liste = await stripeClient().subscriptions.list({ customer: customerId, status: "all", limit: opts.ohneMcp ? 10 : 1 });
  const mcpPreise = stripeMcpPreise();
  return liste.data.find((s) => !opts.ohneMcp || !istMcpSubscription(s as never, mcpPreise)) ?? null;
}

/**
 * Ein Webhook-Ereignis auf Echtheit pruefen: HMAC-SHA256 ueber "t.rohkoerper"
 * mit dem Endpunkt-Geheimnis, Zeitstempel hoechstens 5 Minuten alt (Schutz
 * gegen Wiedereinspielen). Wirft bei jeder Abweichung — der Aufrufer
 * antwortet dann 400, und Stripe zeigt den Fehlschlag im Dashboard.
 */
export function leseStripeEvent(rohkoerper: string, signatur: string, webhookSecret: string): Stripe.Event {
  // constructEvent braucht keinen Schluessel — Stripe.webhooks ist statisch;
  // ueber eine Instanz mit Platzhalter-Schluessel bleibt es dieselbe Pruefung.
  return new Stripe("sk_platzhalter").webhooks.constructEvent(rohkoerper, signatur, webhookSecret);
}

// ── WAS DIE KASSE ANBIETET (nur lesend, fuer /admin/technik) ───────────────
//
// Am 11.10.2026 schloss ein Athlet ab und sah an der Kasse kein TWINT, obwohl
// es auf der Website stand. Am Code lag es nicht: die Sitzung legt keine
// Zahlungsarten fest, die Stripe-Fassung (2026-08-26.dahlia) ist juenger als
// die, ab der TWINT Abos kann (2026-05-27.dahlia), die Preise sind in CHF.
// Was Stripe anbietet, entscheidet allein das Konto: ob TWINT freigeschaltet
// ist (TWINT prueft vorher die Website, bis dahin "pending"), ob es in der
// Standard-Konfiguration eingeschaltet ist — und was eine Sitzung daraus
// tatsaechlich machte. Das Letzte ist der Beweis: jede Checkout-Sitzung traegt
// in payment_method_types, was sie angeboten hat.
//
// Ohne diese Anzeige blieb nur der Blick ins Stripe-Dashboard — und der zeigt
// den heutigen Stand, nicht den der Sitzung, bei der es fehlte.

/** Die Namen, wie sie an der Kasse stehen. Unbekanntes bleibt beim Stripe-Namen. */
const ZAHLUNGSART_NAME: Record<string, string> = {
  card: "Karte",
  twint: "TWINT",
  link: "Link",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  paypal: "PayPal",
  klarna: "Klarna",
  sepa_debit: "SEPA-Lastschrift",
  revolut_pay: "Revolut Pay",
  amazon_pay: "Amazon Pay",
};

export function zahlungsartName(typ: string): string {
  return ZAHLUNGSART_NAME[typ] ?? typ;
}

export type KassenSitzung = { am: Date; status: string | null; angeboten: string[] };

export type KassenLage =
  | { ok: false; grund: string }
  | {
      ok: true;
      /** Die Freischaltung durch Stripe/TWINT — "pending", solange TWINT die Website prueft. */
      twintFreischaltung: "active" | "pending" | "inactive" | "unbekannt";
      /** In der Standard-Konfiguration: verfuegbar UND eingeschaltet. null = keine Standard-Konfiguration gefunden. */
      twintEingeschaltet: boolean | null;
      /** Alles, was die Standard-Konfiguration anbietet (verfuegbar und an), in Stripe-Namen. */
      eingeschaltet: string[];
      /** Die juengsten Checkout-Sitzungen, neueste zuerst — was sie tatsaechlich angeboten haben. */
      sitzungen: KassenSitzung[];
    };

type Anzeige = { available?: boolean; display_preference?: { value?: string | null } | null };

/**
 * Reine Auswertung der drei Antworten — ohne Netz pruefbar. Die Konfiguration
 * ist ein Objekt mit einem Eintrag je Zahlungsart ({ available, display_preference });
 * alles andere darin (id, active, is_default, name …) ist kein Eintrag.
 */
export function kassenLageAus(p: {
  freischaltung: string | null | undefined;
  konfigurationen: Array<Record<string, unknown> & { is_default?: boolean; active?: boolean }>;
  sitzungen: Array<{ created: number; status?: string | null; payment_method_types?: string[] | null }>;
}): KassenLage & { ok: true } {
  const standard =
    p.konfigurationen.find((k) => k.is_default && k.active !== false) ?? p.konfigurationen.find((k) => k.is_default) ?? null;
  const eingeschaltet: string[] = [];
  if (standard) {
    for (const [typ, wert] of Object.entries(standard)) {
      if (!wert || typeof wert !== "object" || Array.isArray(wert)) continue;
      const a = wert as Anzeige;
      if (typeof a.available !== "boolean") continue;
      if (a.available && a.display_preference?.value === "on") eingeschaltet.push(typ);
    }
  }
  const f = p.freischaltung;
  return {
    ok: true,
    twintFreischaltung: f === "active" || f === "pending" || f === "inactive" ? f : "unbekannt",
    twintEingeschaltet: standard ? eingeschaltet.includes("twint") : null,
    eingeschaltet,
    sitzungen: p.sitzungen.map((s) => ({
      am: new Date(s.created * 1000),
      status: s.status ?? null,
      angeboten: [...(s.payment_method_types ?? [])],
    })),
  };
}

/**
 * Liest Freischaltung, Standard-Konfiguration und die letzten fuenf
 * Checkout-Sitzungen. WIRFT NIE — die Admin-Seite soll auch dann laden, wenn
 * Stripe gerade nicht antwortet. Kurze Frist und keine Wiederholung: es ist
 * eine Anzeige, kein Zahlungsweg.
 */
export async function leseKassenLage(): Promise<KassenLage> {
  if (!stripeKonfiguriert().ok) return { ok: false, grund: "Stripe ist nicht eingerichtet." };
  const opts = { timeout: 8_000, maxNetworkRetries: 0 };
  try {
    const stripe = stripeClient();
    const [konto, konfigurationen, sitzungen] = await Promise.all([
      stripe.accounts.retrieveCurrent(undefined, opts),
      stripe.paymentMethodConfigurations.list({ limit: 20 }, opts),
      stripe.checkout.sessions.list({ limit: 5 }, opts),
    ]);
    return kassenLageAus({
      freischaltung: konto.capabilities?.twint_payments ?? null,
      konfigurationen: konfigurationen.data as unknown as Array<Record<string, unknown> & { is_default?: boolean; active?: boolean }>,
      sitzungen: sitzungen.data,
    });
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    console.error("[Stripe] Kassen-Lage nicht lesbar:", text);
    return { ok: false, grund: `Stripe hat nicht geantwortet: ${text}` };
  }
}

// ── Stripes eigene Buchungsliste (Balance Transactions) ─────────────────────
//
// Fuer /admin/marketing/finanzen: die Gebuehren, die Stripe WIRKLICH abgezogen
// hat, statt der Schaetzung 2.9 % + 30 Rappen. Dort steht auch, was die
// Schaetzung gar nicht kennt: die Gebuehr fuer die Abo-Verwaltung (Stripe
// Billing, eine eigene Buchung je Monat), Rueckbuchungen samt ihrer Gebuehr
// und die Saetze von TWINT. Nur lesend.

export type StripeSaldoZeile = {
  id: string;
  erstellt: Date;
  /** BalanceTransaction.type — charge, refund, stripe_fee, payout … */
  typ: string;
  /** BalanceTransaction.reporting_category — die Einteilung, die Stripe fuer die Buchhaltung empfiehlt. */
  kategorie: string;
  /** In der kleinsten Einheit der Waehrung, mit Vorzeichen (eine Erstattung ist negativ). */
  betrag: number;
  /** Was Stripe an dieser Buchung abgezogen hat, in derselben Einheit. */
  gebuehr: number;
  netto: number;
  waehrung: string;
  beschreibung: string | null;
};

/** Hoechstens so viele Buchungen je Aufruf der Seite — darueber gilt die Liste als unvollstaendig. */
export const STRIPE_SALDO_MAX = 3000;

/**
 * Liest Stripes Buchungsliste von `seit` (null = alles) bis `bis`, Seite fuer
 * Seite (100 je Seite, neueste zuerst). WIRFT NIE: eine Seite, die Stripe nicht
 * liefert, macht die ganze Liste unbrauchbar — dann gibt es einen Grund statt
 * halber Zahlen, und die Finanz-Seite faellt sichtbar auf die Schaetzung zurueck.
 * Kurze Frist je Seite und eine Gesamtfrist: es ist eine Anzeige.
 */
export async function leseStripeSaldo(p: {
  seit: Date | null;
  bis: Date;
  fristMs?: number;
  maxZeilen?: number;
}): Promise<{ ok: true; zeilen: StripeSaldoZeile[]; testmodus: boolean } | { ok: false; grund: string }> {
  const k = stripeKonfiguriert();
  if (!k.ok) return { ok: false, grund: `Stripe ist nicht eingerichtet (es fehlt ${k.fehlt.join(", ")}).` };
  // Ein Testschluessel liest die Buchungen des Testmodus — die Seite sagt es dazu.
  const testmodus = /^(sk|rk)_test_/.test(k.secretKey);
  const ende = Date.now() + (p.fristMs ?? 12_000);
  const max = p.maxZeilen ?? STRIPE_SALDO_MAX;
  const created = { ...(p.seit ? { gte: Math.floor(p.seit.getTime() / 1000) } : {}), lt: Math.ceil(p.bis.getTime() / 1000) };
  const zeilen: StripeSaldoZeile[] = [];
  try {
    const stripe = stripeClient();
    let nach: string | undefined;
    for (;;) {
      const rest = ende - Date.now();
      if (rest <= 0) return { ok: false, grund: "Stripe hat nicht rechtzeitig geantwortet." };
      const seite = await stripe.balanceTransactions.list(
        { limit: 100, created, ...(nach ? { starting_after: nach } : {}) },
        { timeout: Math.min(8_000, rest), maxNetworkRetries: 0 },
      );
      for (const bt of seite.data) {
        zeilen.push({
          id: bt.id,
          erstellt: new Date(bt.created * 1000),
          typ: bt.type,
          kategorie: bt.reporting_category,
          betrag: bt.amount,
          gebuehr: bt.fee,
          netto: bt.net,
          waehrung: bt.currency,
          beschreibung: bt.description ?? null,
        });
      }
      if (zeilen.length > max) return { ok: false, grund: `Stripe meldet in diesem Zeitraum mehr als ${max} Buchungen — wähle einen kürzeren Zeitraum.` };
      if (!seite.has_more || seite.data.length === 0) return { ok: true, zeilen, testmodus };
      nach = seite.data[seite.data.length - 1].id;
    }
  } catch (err) {
    // Stripes Fehlertext nennt bei fehlenden Rechten den Schluessel (gekuerzt,
    // aber mit Anfang und Ende) — der gehoert weder auf die Seite noch ins Protokoll.
    const text = ohneStripeSchluessel(err instanceof Error ? err.message : String(err));
    console.error("[Stripe] Buchungsliste nicht lesbar:", text);
    const e = err as { type?: unknown; statusCode?: unknown };
    if (e?.type === "StripePermissionError" || e?.statusCode === 403) {
      return { ok: false, grund: "Der Stripe-Schlüssel darf die Buchungsliste nicht lesen (es fehlt das Recht „Balance transactions: Read“)." };
    }
    return { ok: false, grund: `Stripe hat die Buchungsliste nicht geliefert: ${text}` };
  }
}

/** Jeder Stripe-Schluessel in einem Text wird zu „…“ — fuer Fehlertexte, die angezeigt oder protokolliert werden. */
export function ohneStripeSchluessel(text: string): string {
  return text.replace(/\b(sk|rk|pk|whsec)_(live_|test_)?[A-Za-z0-9*]{4,}/g, "…");
}
