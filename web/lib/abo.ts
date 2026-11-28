// Abo — die Regel, ob ein Konto bezahlt hat.
//
// ── WO DIE WAHRHEIT LIEGT ──────────────────────────────────────────────────
//
// Bei Stripe. Was hier in athlete_profiles steht (abo_status, abo_bis,
// abo_plan, abo_kuendigt), ist eine KOPIE, die der Stripe-Webhook schreibt
// (lib/stripeWebhook.ts) und die /abo beim Oeffnen abgleicht. Kein Formular
// und kein Werkzeug des Coachs schreibt sie — ein Abo entsteht nur, weil
// Stripe sagt, dass bezahlt wurde.
//
// ── WARUM abo_bis MIT KULANZ GILT, NICHT NUR DER STATUS ────────────────────
//
// Stripe schickt Webhooks, aber garantiert weder Reihenfolge noch Ankunft:
// nach drei Tagen mit Fehlern hoert es auf, es erneut zu versuchen. Ein Konto,
// das auf "active" steht, weil das "canceled"-Ereignis nie ankam, wuerde ewig
// weitergelten. Deshalb gilt der Zugang nur bis zum Ende der bezahlten
// Periode (abo_bis) plus eine Kulanz von wenigen Tagen — laeuft die
// Verlaengerung normal, kommt vorher das naechste invoice.paid und schiebt
// abo_bis weiter. Bleibt es aus, laeuft der Zugang von selbst aus.
//
// ── ZAHLUNGSVERZUG (past_due) ──────────────────────────────────────────────
//
// Schlaegt die Abbuchung fehl, wiederholt Stripe sie ueber mehrere Tage
// ("Smart Retries") und benachrichtigt den Kunden. In dieser Zeit den Zugang
// zu sperren, hiesse, den zahlungswilligen Kunden fuer eine abgelaufene
// Karte zu bestrafen. Er behaelt den Zugang bis ZAHLUNGSVERZUG_TAGE nach dem
// Periodenende — genau die Frist, die in den AGB steht (Abschnitt 5).
//
// Rein: keine Datenbank, kein Stripe-Import. Die Stripe-Objekte kommen als
// strukturell getypte Form herein, damit dieses Modul ohne SDK testbar ist.

import { zonenTeile } from "./time";

export type AboPlan = "monat" | "jahr";

/**
 * Die zwei Abos (Entscheid des Betreibers, 08.09.2026). Preise in CHF.
 *
 * Seit dem 20.11.2026 29 statt 39 und 299 statt 399 CHF (Entscheid der
 * Gruender). Abgebucht wird bei Stripe ueber die Preis-IDs in
 * STRIPE_PRICE_MONAT und STRIPE_PRICE_JAHR, nicht ueber diese Zahlen: wer hier
 * etwas aendert, legt dort zuerst die neuen Preise an und stellt die
 * bestehenden Abos um (DEPLOYMENT.md, 12f „Preis ändern“). Alle Texte an
 * einen Athleten („Nächste Zahlung … 29 CHF“) nehmen an, dass sein Abo zum
 * Preis von hier laeuft. Die Website liest beide Zahlen per Regex
 * (site/lib/zahlen.ts): die Form der zwei Zeilen unten bleibt, wie sie ist.
 */
export const PREISE: Record<AboPlan, { chf: number; name: string; laufzeit: string; jeMonat: number }> = {
  monat: { chf: 29, name: "Monatlich", laufzeit: "pro Monat", jeMonat: 29 },
  jahr: { chf: 299, name: "Jährlich", laufzeit: "pro Jahr", jeMonat: Math.round((299 / 12) * 100) / 100 },
};

/** Was das Jahresabo gegenueber zwoelf Monatsabos spart, in CHF (299 gegen 12 × 29: 49). */
export const JAHR_ERSPARNIS_CHF = PREISE.monat.chf * 12 - PREISE.jahr.chf;

/** Tage nach dem Periodenende, in denen "active" noch gilt (Webhook-Verzug). */
export const ABO_KULANZ_TAGE = 3;
/** Tage nach dem Periodenende, in denen eine offene Zahlung den Zugang nicht kostet (AGB 5). */
export const ZAHLUNGSVERZUG_TAGE = 7;

export type AboZustand = {
  /** Stripe-Status: trialing, active, past_due, canceled, unpaid, incomplete, incomplete_expired, paused — oder null (nie ein Abo). */
  status: string | null;
  /** Ende der bezahlten Periode — bei einem Abo, das frueher endet, sein Ende. */
  bis: Date | string | null;
  plan: AboPlan | null;
  /**
   * Gekuendigt: nach `bis` wird nichts mehr belastet. Klassisch steht das in
   * cancel_at_period_end, im flexiblen Modus (unsere Abos) nur in cancel_at —
   * zustandAusSubscription liest beides.
   */
  kuendigt: boolean;
  subscriptionId: string | null;
  customerId: string | null;
  /**
   * Die Pause (lib/aboPause.ts): ab wann und bis wann der Coach ruht. Steht als
   * Metadatum an der Subscription (pause_ab, pause_bis) und bleibt nach dem
   * Ende stehen — an pauseBis erkennt die Planpflege den Neustart.
   */
  pauseAb: Date | string | null;
  pauseBis: Date | string | null;
};

/**
 * Das Metadatum an der Subscription, das sagt: die Einladungstage haengen schon
 * an (lib/empfehlungen.ts gewaehreEinladungsTage, seit 28.11.2026). Hier, damit
 * der Webhook (lib/stripeWebhook.ts) es lesen kann, ohne die Datenbank zu laden.
 */
export const EINLADUNG_METADATUM = "einladung_tage";

export const LEERES_ABO: AboZustand = {
  status: null,
  bis: null,
  plan: null,
  kuendigt: false,
  subscriptionId: null,
  customerId: null,
  pauseAb: null,
  pauseBis: null,
};

function alsDatum(wert: Date | string | null | undefined): Date | null {
  if (wert == null) return null;
  const d = wert instanceof Date ? wert : new Date(wert);
  return Number.isFinite(d.getTime()) ? d : null;
}

const TAG_MS = 86_400_000;

/**
 * Gilt das Abo gerade — darf der Coach arbeiten?
 *
 * active/trialing: bis zum Periodenende plus Kulanz. past_due: bis zum
 * Periodenende plus Zahlungsverzugs-Frist. Alles andere (canceled, unpaid,
 * incomplete, paused, null): nein. Ein aktiver Status OHNE Periodenende
 * (sollte Stripe das je liefern) gilt — lieber einem zahlenden Kunden den
 * Zugang lassen als ihn an einem fehlenden Feld scheitern zu lassen.
 */
export function aboAktiv(z: Pick<AboZustand, "status" | "bis"> | null | undefined, jetzt: Date = new Date()): boolean {
  if (!z || !z.status) return false;
  const bis = alsDatum(z.bis);
  const bisPlus = (tage: number) => bis == null || jetzt.getTime() <= bis.getTime() + tage * TAG_MS;
  switch (z.status) {
    case "active":
    case "trialing":
      return bisPlus(ABO_KULANZ_TAGE);
    case "past_due":
      return bisPlus(ZAHLUNGSVERZUG_TAGE);
    default:
      return false;
  }
}

// ── DIE PAUSE (lib/aboPause.ts) ────────────────────────────────────────────
//
// Getragen von einer Stripe-Testphase (trial_end): solange sie laeuft, bucht
// Stripe nichts ab. Deshalb zaehlt eine Pause nur bei Status "trialing" —
// beendet jemand die Testphase im Stripe-Dashboard, zahlt der Athlet wieder,
// und dann darf der Coach auch nicht mehr ruhen. Ohne gueltiges Paar
// (ab vor bis) gibt es keine Pause.

function pausePaar(z: Pick<AboZustand, "status" | "pauseAb" | "pauseBis">): { ab: Date; bis: Date } | null {
  if (z.status !== "trialing") return null;
  const ab = alsDatum(z.pauseAb);
  const bis = alsDatum(z.pauseBis);
  if (!ab || !bis || bis.getTime() <= ab.getTime()) return null;
  return { ab, bis };
}

/** Ruht der Coach gerade, weil das Abo pausiert ist? */
export function aboPausiert(z: Pick<AboZustand, "status" | "pauseAb" | "pauseBis"> | null | undefined, jetzt: Date = new Date()): boolean {
  const p = z ? pausePaar(z) : null;
  return p != null && p.ab.getTime() <= jetzt.getTime() && jetzt.getTime() < p.bis.getTime();
}

/** Ist eine Pause vereinbart, die noch nicht begonnen hat? */
export function aboPauseGeplant(z: Pick<AboZustand, "status" | "pauseAb" | "pauseBis"> | null | undefined, jetzt: Date = new Date()): boolean {
  const p = z ? pausePaar(z) : null;
  return p != null && jetzt.getTime() < p.ab.getTime();
}

export type AboLage = {
  aktiv: boolean;
  status: string | null;
  plan: AboPlan | null;
  /** Ende der bezahlten Periode als ISO-Tag in der Zeitzone des Athleten. */
  bis: string | null;
  kuendigt: boolean;
  /** Zahlung offen (past_due) — der Zugang laeuft auf Frist. */
  verzug: boolean;
  /** Letzter Tag, an dem der Zugang trotz offener Zahlung noch gilt (nur bei verzug). */
  verzugBis: string | null;
  /** Eine vereinbarte oder laufende Pause — ab (erster Pausentag) und bis (der Coach ist zurueck), als ISO-Tage. */
  pause: { ab: string; bis: string; laeuft: boolean } | null;
  text: string;
};

function isoTag(d: Date | null, timezone?: string | null): string | null {
  return d ? zonenTeile(d, timezone).iso : null;
}

/** Das Datum, wie es ein Mensch liest: 08.10.2026. */
export function datumText(iso: string | null): string {
  if (!iso) return "—";
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/** Der Satz zum Ende eines gekuendigten Abos — auf /abo, im Chat und in der Erinnerung derselbe. */
export function aboEndeSatz(endeIso: string | null): string {
  return `Dein Abo ist gekündigt und endet am ${datumText(endeIso)} — belastet wird nichts mehr.`;
}

/** Die Lage fuer Anzeige und Admin — eine Zeile, die stimmt, egal welcher Status. */
export function aboLage(z: AboZustand | null | undefined, opts: { jetzt?: Date; timezone?: string | null } = {}): AboLage {
  const jetzt = opts.jetzt ?? new Date();
  const zustand = z ?? LEERES_ABO;
  const aktiv = aboAktiv(zustand, jetzt);
  const bisDatum = alsDatum(zustand.bis);
  const bis = isoTag(bisDatum, opts.timezone);
  const verzug = zustand.status === "past_due";
  const verzugBis = verzug && bisDatum ? isoTag(new Date(bisDatum.getTime() + ZAHLUNGSVERZUG_TAGE * TAG_MS), opts.timezone) : null;
  const name = zustand.plan ? PREISE[zustand.plan].name : "Abo";
  const laeuft = aboPausiert(zustand, jetzt);
  const geplant = aboPauseGeplant(zustand, jetzt);
  const pause =
    laeuft || geplant
      ? { ab: isoTag(alsDatum(zustand.pauseAb), opts.timezone)!, bis: isoTag(alsDatum(zustand.pauseBis), opts.timezone)!, laeuft }
      : null;
  // Nach einer Pause laeuft die Testphase noch ueber die angehaengten Tage —
  // das ist bezahlte Zeit, keine Testphase, und so soll es auch heissen.
  const nachPause = zustand.status === "trialing" && alsDatum(zustand.pauseAb) != null;

  // Wer waehrend einer Pause kuendigt, zahlt nicht mehr: dann endet das Abo
  // an dem Tag, an dem sonst die naechste Zahlung kaeme.
  const nachDerPause = zustand.kuendigt ? aboEndeSatz(bis) : `Nächste Zahlung am ${datumText(bis)}.`;

  let text: string;
  if (!zustand.status) {
    text = "Kein Abo.";
  } else if (pause?.laeuft) {
    text = `${name} pausiert bis ${datumText(pause.bis)} — der Coach ruht, deine Trainings werden weiter synchronisiert. ${nachDerPause}`;
  } else if (pause) {
    text = `${name} aktiv — Pause vom ${datumText(pause.ab)} bis ${datumText(pause.bis)} vereinbart. ${nachDerPause}`;
  } else if (aktiv && nachPause && !zustand.kuendigt) {
    text = `${name} aktiv — nächste Zahlung am ${datumText(bis)}.`;
  } else if (aktiv && verzug) {
    text = `Zahlung offen — Stripe versucht die Abbuchung erneut. Der Zugang bleibt bis ${datumText(verzugBis)} bestehen; bitte das Zahlungsmittel im Kundenportal prüfen.`;
  } else if (aktiv && zustand.kuendigt) {
    text = `${name} gekündigt — läuft noch bis ${datumText(bis)}, danach wird nichts mehr belastet.`;
  } else if (aktiv) {
    // "trialing" ist bei uns nie eine Werbe-Testphase: die angerechneten
    // Probetage vor der ersten Zahlung oder, seit dem 28.11.2026, die
    // Einladungstage NACH ihr (lib/empfehlungen.ts) — beides heisst fuer den
    // Athleten: so lange zahlt er nichts.
    text = zustand.status === "trialing" ? `${name} aktiv — nächste Zahlung am ${datumText(bis)}.` : `${name} aktiv — verlängert sich am ${datumText(bis)}.`;
  } else if (zustand.status === "past_due" || zustand.status === "unpaid") {
    text = "Zahlung fehlgeschlagen — das Abo pausiert, bis die Zahlung nachgeholt ist.";
  } else if (zustand.status === "canceled" || zustand.status === "incomplete_expired") {
    text = bis ? `Abo beendet am ${datumText(bis)}.` : "Abo beendet.";
  } else if (zustand.status === "incomplete") {
    text = "Die Zahlung wurde nicht abgeschlossen — das Abo ist noch nicht aktiv.";
  } else if (zustand.status === "paused") {
    text = "Abo pausiert.";
  } else {
    text = `Abo-Status: ${zustand.status}.`;
  }

  return { aktiv, status: zustand.status, plan: zustand.plan, bis, kuendigt: zustand.kuendigt, verzug, verzugBis, pause, text };
}

// ── Aus dem Stripe-Objekt in unseren Zustand ───────────────────────────────

/** Die Felder einer Stripe-Subscription, die wir lesen — strukturell, ohne SDK-Import. */
export type SubscriptionAehnlich = {
  id: string;
  status: string;
  customer: string | { id: string } | null;
  /** Klassischer Modus: gekuendigt zum Periodenende. */
  cancel_at_period_end?: boolean | null;
  /** Geplantes Ende (Sekunden) — im flexiblen Modus traegt NUR dieses Feld die Kuendigung. */
  cancel_at?: number | null;
  /** Bis API-Version 2025-03-31 auf der Subscription selbst … */
  current_period_end?: number | null;
  /** … seit "basil" (2025-03-31) auf jeder Position. */
  items?: {
    data?: Array<{ current_period_end?: number | null; price?: { id?: string | null; recurring?: PreisTakt | null } | null }> | null;
  } | null;
  metadata?: Record<string, string> | null;
};

export function idVon(x: string | { id: string } | null | undefined): string | null {
  if (!x) return null;
  return typeof x === "string" ? x : (x.id ?? null);
}

/** Der Takt eines wiederkehrenden Stripe-Preises (`price.recurring`). */
export type PreisTakt = { interval?: string | null; interval_count?: number | null };

/**
 * Welcher unserer zwei Plaene hinter einem Stripe-Preis steht.
 *
 * Zuerst die Preis-IDs aus der Umgebung (STRIPE_PRICE_MONAT/_JAHR). Kennt
 * sie die ID nicht, entscheidet der Takt des Preises selbst: ein Preis, der
 * jeden Monat abbucht, ist ein Monatsabo, einer, der jedes Jahr abbucht, ein
 * Jahresabo. Geraten wird nichts — ohne Takt, oder bei einem anderen (alle
 * drei Monate), bleibt der Plan leer.
 *
 * ── WARUM DER TAKT (Preiswechsel vom 20.11.2026) ───────────────────────────
 *
 * Ein Preis ist bei Stripe unveraenderlich: aus 39 wird 29 CHF nur ueber
 * einen NEUEN Preis mit neuer ID, und die Umgebung nennt danach nur noch
 * diese. Die bestehenden Abos laufen aber auf der alten ID, bis der Betreiber
 * sie umstellt (DEPLOYMENT.md, 12f „Preis ändern“). Ohne den Takt stuende
 * jedes davon ab dem Wechsel ohne Plan da: „Abo“ statt „Monatlich“ auf /abo,
 * in den Finanzen nicht mehr unter den laufenden Abos, und eine
 * Jahreszahlung zaehlte im Rohertrag nur einen Monat Modellkosten.
 */
export function planAusPreisId(
  priceId: string | null | undefined,
  preise: { monat?: string | null; jahr?: string | null },
  takt?: PreisTakt | null,
): AboPlan | null {
  if (!priceId) return null;
  if (preise.monat && priceId === preise.monat) return "monat";
  if (preise.jahr && priceId === preise.jahr) return "jahr";
  if (!takt || (takt.interval_count != null && takt.interval_count !== 1)) return null;
  if (takt.interval === "month") return "monat";
  if (takt.interval === "year") return "jahr";
  return null;
}

/**
 * Gehoert diese Subscription zum MCP-Abo (lib/mcp/zugang.ts)? Am Preis — oder
 * am Metadatum `produkt: mcp`, das unser Checkout setzt. Das Metadatum allein
 * genuegt: fehlen die Preis-Variablen, darf ein MCP-Abo trotzdem nie in die
 * Spalten des Coachs geraten und ihn fuer 9 CHF freischalten.
 */
export function istMcpSubscription(
  sub: Pick<SubscriptionAehnlich, "items" | "metadata">,
  mcpPreise: { monat?: string | null; jahr?: string | null },
): boolean {
  if (sub.metadata?.produkt === "mcp") return true;
  const preis = sub.items?.data?.[0]?.price?.id ?? null;
  return preis != null && (preis === mcpPreise.monat || preis === mcpPreise.jahr);
}

const ausSekunden = (sek: number | null | undefined): Date | null =>
  typeof sek === "number" && Number.isFinite(sek) ? new Date(sek * 1000) : null;

/**
 * Stripe-Subscription -> unser Zustand. `current_period_end` wird zuerst auf
 * der Position gesucht (API "basil"), dann auf der Subscription (aeltere
 * Versionen) — je nachdem, welche Version der Webhook-Endpunkt eingestellt
 * hat, kommt das Feld an der einen oder anderen Stelle.
 *
 * ── DIE KUENDIGUNG STEHT IN ZWEI FELDERN ────────────────────────────────────
 *
 * Kuendigt ein Athlet im Kundenportal, setzt Stripe im klassischen Modus
 * cancel_at_period_end. Im flexiblen Modus — Standard seit API 2025-09-30,
 * also bei jedem unserer Abos — setzt es NUR cancel_at, und
 * cancel_at_period_end bleibt false (docs.stripe.com/billing/subscriptions/
 * billing-mode/compare, "Kündigungen im Kundenportal"). Bis zum 04.11.2026
 * las diese Funktion nur das alte Feld: ein gekuendigtes Abo stand weiter als
 * "verlaengert sich am …", in den Finanzen als laufend, und die Pause liess
 * sich darauf noch vereinbaren.
 *
 * Endet das Abo vor dem Periodenende (ein Kuendigungstermin von Hand im
 * Dashboard), ist dieser Termin sein Ende — so laeuft auch der Zugang nicht
 * laenger als das Abo.
 */
export function zustandAusSubscription(
  sub: SubscriptionAehnlich,
  preise: { monat?: string | null; jahr?: string | null },
): { zustand: AboZustand; userId: string | null } {
  const position = sub.items?.data?.[0];
  const periodenende = ausSekunden(position?.current_period_end ?? sub.current_period_end ?? null);
  const kuendigung = ausSekunden(sub.cancel_at);
  const bis = kuendigung && (!periodenende || kuendigung.getTime() < periodenende.getTime()) ? kuendigung : periodenende;
  const userId = sub.metadata?.userId?.trim() || null;
  return {
    zustand: {
      status: sub.status,
      bis,
      plan: planAusPreisId(position?.price?.id ?? null, preise, position?.price?.recurring),
      kuendigt: sub.cancel_at_period_end === true || kuendigung != null,
      subscriptionId: sub.id,
      customerId: idVon(sub.customer),
      // Die Pause steht als Metadatum an der Subscription (lib/aboPause.ts,
      // PAUSE_METADATEN). Ein leeres oder unlesbares Feld heisst: keine Pause.
      pauseAb: alsDatum(sub.metadata?.pause_ab?.trim() || null),
      pauseBis: alsDatum(sub.metadata?.pause_bis?.trim() || null),
    },
    userId,
  };
}

// ── Die fehlgeschlagene Rechnung ───────────────────────────────────────────

export type VerzugRechnung = {
  /** Stripes Rechnungs-ID (in_…) — der Dedup-Schluessel der Verzug-Mail. */
  id: string;
  /** Stripes gehostete Rechnungsseite, auf der die Zahlung nachgeholt werden kann. */
  link: string | null;
  /** Offener Betrag in Rappen, falls bekannt. */
  betragRappen: number | null;
  waehrung: string | null;
};

/** Aus dem rohen Stripe-Rechnungsobjekt — rein, ohne SDK (lib/verzugMail.ts). */
export function rechnungAus(o: Record<string, unknown>): VerzugRechnung | null {
  const id = typeof o.id === "string" && o.id.trim() ? o.id.trim() : null;
  if (!id) return null;
  return {
    id,
    link: typeof o.hosted_invoice_url === "string" && o.hosted_invoice_url.startsWith("https://") ? o.hosted_invoice_url : null,
    betragRappen: typeof o.amount_due === "number" && Number.isFinite(o.amount_due) ? o.amount_due : null,
    waehrung: typeof o.currency === "string" ? o.currency.toUpperCase() : null,
  };
}
