// Die Rechnung hinter /admin/finanzen — rein: keine Datenbank, kein
// Netz, keine Uhr. "Heute" kommt als Parameter (die Bildserie stellt die Uhr
// der App um, CLAUDE.md), die Zeilen kommen fertig gelesen aus
// lib/finanzenRepo.ts.
//
// ── EIN JOURNAL AUS SECHS QUELLEN ──────────────────────────────────────────
//
// Was die App selbst weiss, liest sie aus ihren eigenen Tabellen — nie ein
// zweites Mal von Hand:
//
//   Abo-Zahlungen und Erstattungen   marketing_zahlungen (Stripe-Webhook)
//   Stripe-Gebuehren                 Stripes eigene Buchungsliste (Balance
//                                    Transactions), live gelesen — exakt, samt
//                                    der Gebuehr fuer die Abo-Verwaltung; nur
//                                    wenn Stripe nicht lesbar ist, geschaetzt
//                                    wie in lib/marketing/kennzahlen.ts
//   KI-Modelle des Coachs            api_usage, je Konto und Monat — der
//                                    Betrag, den OpenRouter je Aufruf
//                                    abgerechnet hat (usage.cost, lib/pricing.ts)
//   Marketing-Agenten                api_usage mit Etikett marketing:<rolle> —
//                                    bis 28.12.2026, seither ausserhalb der App
//   WhatsApp-Vorlagen                api_usage mit Etikett whatsapp_vorlage —
//                                    geschaetzt nach Metas Preisliste
//   Werbung                          marketing_kosten (Plattformen, bis
//                                    28.12.2026 auch von Hand)
//
// ── EXAKT ODER GESCHAETZT ──────────────────────────────────────────────────
//
// Jede Buchung sagt es selbst (`geschaetzt`), und die Seite zeigt es an jedem
// Betrag. Eine Schaetzung, die wie eine Messung aussieht, ist auf einer
// Finanz-Seite schlimmer als keine Zahl (Fynn, 03.11.2026: „sonst bringts mir
// nicht so viel wenns nur eine schaetzung ist“).
//
// Was keine Schnittstelle kennt (Vercel, Supabase, Domain, Claude-Abo,
// Treuhand …), traegt der Betreiber ein: finanz_buchungen, einmalig, monatlich
// oder jaehrlich. Eine Wiederholung wird hier ausgerollt, nie als Zeile je
// Monat gespeichert — sonst muesste jemand im Januar daran denken, dass Vercel
// auch im Februar kostet.
//
// ── VORZEICHEN ─────────────────────────────────────────────────────────────
//
// `rappen` ist der Betrag in CHF-Rappen aus Sicht der Richtung: eine Einnahme
// ist positiv, eine Erstattung als Einnahme negativ, eine Ausgabe positiv.
// Was die Buchung am Ergebnis aendert, sagt `wirkung()`: Einnahmen plus,
// Ausgaben minus. So steht eine Erstattung bei den Einnahmen (sie mindert den
// Umsatz) und nicht als Kosten, wie in jeder Buchhaltung.
//
// ── KURSE ──────────────────────────────────────────────────────────────────
//
// Dollar und Euro werden mit den Kursen aus /admin/einstellungen
// umgerechnet, fuer die ganze Geschichte mit dem HEUTIGEN Kurs. Der
// Originalbetrag bleibt an der Buchung sichtbar.

import { PREISE, type AboPlan } from "./abo";
import { KANAL_NAMEN, type Kanal } from "./marketing/herkunft";
import { stripeGebuehrRappen, STRIPE_FIX_RAPPEN, STRIPE_PROZENT } from "./marketing/kennzahlen";

export type Richtung = "einnahme" | "ausgabe";
export type Waehrung = "chf" | "usd" | "eur";
export type Rhythmus = "einmalig" | "monatlich" | "jaehrlich";
/** Woher eine Buchung kommt. Alles ausser "eigen" rechnet die App selbst. */
export type Quelle = "stripe" | "stripe-gebuehr" | "modelle" | "agenten" | "whatsapp" | "werbung" | "eigen";

export const WAEHRUNGEN: readonly Waehrung[] = ["chf", "usd", "eur"];
export const WAEHRUNG_ZEICHEN: Record<Waehrung, string> = { chf: "CHF", usd: "USD", eur: "EUR" };
export const RHYTHMEN: readonly Rhythmus[] = ["einmalig", "monatlich", "jaehrlich"];
export const RHYTHMUS_TEXT: Record<Rhythmus, string> = { einmalig: "einmalig", monatlich: "monatlich", jaehrlich: "jährlich" };

type Kategorie = { name: string; richtung: Richtung; eigen: boolean; beispiel?: string };

/**
 * Die Kategorien — die automatischen kommen aus den Tabellen der App, die
 * eigenen waehlt der Betreiber im Formular. Die Richtung haengt an der
 * Kategorie: wer "Hosting" waehlt, traegt eine Ausgabe ein. So braucht das
 * Formular kein zweites Feld, das dem ersten widersprechen koennte.
 */
export const KATEGORIEN = {
  abo: { name: "Abos (Stripe)", richtung: "einnahme", eigen: false },
  erstattung: { name: "Erstattungen", richtung: "einnahme", eigen: false },
  "stripe-gebuehr": { name: "Stripe-Gebühren", richtung: "ausgabe", eigen: false },
  modelle: { name: "KI-Modelle (Coach)", richtung: "ausgabe", eigen: false },
  agenten: { name: "Marketing-Agenten", richtung: "ausgabe", eigen: false },
  whatsapp: { name: "WhatsApp-Vorlagen", richtung: "ausgabe", eigen: false },
  werbung: { name: "Werbung", richtung: "ausgabe", eigen: false },
  hosting: { name: "Hosting & Datenbank", richtung: "ausgabe", eigen: true, beispiel: "Vercel, Supabase" },
  software: { name: "Software & Dienste", richtung: "ausgabe", eigen: true, beispiel: "Claude-Abo, Resend, Domain, Apple Developer" },
  marketing: { name: "Marketing & Druck", richtung: "ausgabe", eigen: true, beispiel: "Flyer, Päckli, Startgeld" },
  recht: { name: "Recht, Treuhand & Versicherung", richtung: "ausgabe", eigen: true },
  material: { name: "Geräte & Material", richtung: "ausgabe", eigen: true },
  "kosten-sonstige": { name: "Sonstige Kosten", richtung: "ausgabe", eigen: true },
  verkauf: { name: "Verkauf ausserhalb Stripe", richtung: "einnahme", eigen: true },
  partner: { name: "Sponsoring & Partner", richtung: "einnahme", eigen: true },
  "einnahme-sonstige": { name: "Sonstige Einnahmen", richtung: "einnahme", eigen: true },
} as const satisfies Record<string, Kategorie>;

export type KategorieId = keyof typeof KATEGORIEN;

export function istKategorie(v: unknown): v is KategorieId {
  return typeof v === "string" && Object.hasOwn(KATEGORIEN, v);
}

/** Die Kategorien, die der Betreiber selbst waehlen kann — getrennt nach Richtung, fuer das Formular. */
export function eigeneKategorien(richtung: Richtung): KategorieId[] {
  return (Object.keys(KATEGORIEN) as KategorieId[]).filter((k) => {
    const kat: Kategorie = KATEGORIEN[k];
    return kat.eigen && kat.richtung === richtung;
  });
}

export function kategorieName(k: string): string {
  return istKategorie(k) ? KATEGORIEN[k].name : k;
}

export type Kurse = { usdChf: number; eurChf: number };

/** Ein Betrag in der kleinsten Einheit seiner Waehrung → CHF-Rappen. Unbekannte Waehrung zaehlt wie Franken. */
export function inChfRappen(betrag: number, waehrung: string, kurse: Kurse): number {
  const w = waehrung.toLowerCase();
  if (w === "usd") return Math.round(betrag * kurse.usdChf);
  if (w === "eur") return Math.round(betrag * kurse.eurChf);
  return Math.round(betrag);
}

export type Buchung = {
  /** Stabil je Buchung — fuer React-Keys und den Export. */
  schluessel: string;
  /** YYYY-MM-DD, Zuercher Kalendertag. */
  datum: string;
  richtung: Richtung;
  kategorie: KategorieId;
  quelle: Quelle;
  name: string;
  details: string | null;
  /** CHF-Rappen aus Sicht der Richtung (siehe Kopf): Einnahme +, Erstattung −, Ausgabe +. */
  rappen: number;
  /** Der Betrag vor der Umrechnung (kleinste Einheit), wenn er nicht in Franken war. */
  original: { betrag: number; waehrung: Waehrung } | null;
  /**
   * Gerechnet statt belegt: die Stripe-Gebuehren, wenn Stripes Buchungsliste
   * nicht lesbar war, und die WhatsApp-Vorlagen (Metas Preisliste). Die Seite
   * zeigt es an jedem Betrag.
   */
  geschaetzt: boolean;
  /** Bei eigenen Buchungen: die Zeile in finanz_buchungen. */
  eigeneId: string | null;
};

/** Was eine Buchung am Ergebnis aendert: Einnahmen plus, Ausgaben minus. */
export function wirkung(b: Pick<Buchung, "richtung" | "rappen">): number {
  return b.richtung === "einnahme" ? b.rappen : -b.rappen;
}

// ── Datums-Rechnung (reine Kalenderarithmetik auf YYYY-MM-DD) ──────────────

const zwei = (n: number) => String(n).padStart(2, "0");
const isoAus = (j: number, m: number, t: number) => `${j}-${zwei(m)}-${zwei(t)}`;
/** Tage im Monat m (1–12) des Jahres j. */
const tageImMonat = (j: number, m: number) => new Date(Date.UTC(j, m, 0)).getUTCDate();
const monatsEnde = (monat: string) => {
  const [j, m] = monat.split("-").map(Number);
  return isoAus(j, m, tageImMonat(j, m));
};
const kleiner = (a: string, b: string) => (a < b ? a : b);

export function istIsoDatum(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [j, m, t] = v.split("-").map(Number);
  return m >= 1 && m <= 12 && t >= 1 && t <= tageImMonat(j, m);
}

/** YYYY-MM, n Monate vor (negativ) oder nach dem Monat von `iso`. */
export function monatVerschoben(iso: string, n: number): string {
  const [j, m] = iso.split("-").map(Number);
  const index = j * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${zwei((index % 12) + 1)}`;
}

/** Die letzten n Monate bis und mit dem Monat von `heute`, aeltester zuerst. */
export function letzteMonate(heute: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => monatVerschoben(heute, i - n + 1));
}

const MONATSNAMEN = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** "Oktober 2026" — ohne Intl, damit Server und Test dasselbe sehen. */
export function monatTitel(monat: string): string {
  const [j, m] = monat.split("-").map(Number);
  return `${MONATSNAMEN[m - 1]} ${j}`;
}

/** "Okt 2026" — fuer Knoepfe und enge Spalten. */
export function monatKurz(monat: string): string {
  const [j, m] = monat.split("-").map(Number);
  return `${MONATSNAMEN[m - 1].slice(0, 3)} ${j}`;
}

/** "31.10.2026" */
export function datumText(iso: string): string {
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/**
 * Die Tage, an denen eine eigene Buchung im Fenster [von, bis] faellt (beide
 * eingeschlossen). Monatlich faellt sie am selben Tag des Monats wie das erste
 * Datum — am 31. gestartet, faellt sie im Februar auf den letzten Tag, im
 * Maerz wieder auf den 31. Jaehrlich ebenso (29.02. → 28.02.).
 */
export function termine(p: { rhythmus: Rhythmus; datum: string; bis: string | null }, von: string, bis: string): string[] {
  const ende = p.bis ? kleiner(p.bis, bis) : bis;
  if (ende < von || p.datum > ende) return [];
  if (p.rhythmus === "einmalig") return p.datum >= von ? [p.datum] : [];
  const [j0, m0, t0] = p.datum.split("-").map(Number);
  const schritt = p.rhythmus === "jaehrlich" ? 12 : 1;
  const tage: string[] = [];
  // Hoechstens 1200 Schritte (100 Jahre monatlich) — das Fenster endet lange vorher.
  for (let i = 0; i < 1200; i++) {
    const index = m0 - 1 + i * schritt;
    const j = j0 + Math.floor(index / 12);
    const m = (index % 12) + 1;
    const tag = isoAus(j, m, Math.min(t0, tageImMonat(j, m)));
    if (tag > ende) break;
    if (tag >= von) tage.push(tag);
  }
  return tage;
}

// ── Zeitraum ───────────────────────────────────────────────────────────────

export type Zeitraum = {
  /** Was in der Adresse steht: "2026-10", "2026" oder "alles". */
  schluessel: string;
  art: "monat" | "jahr" | "alles";
  von: string;
  /** Hoechstens heute — was noch nicht passiert ist, steht in keinem Journal. */
  bis: string;
  titel: string;
  /** Reicht bis heute (laufender Monat bzw. laufendes Jahr). */
  laufend: boolean;
};

/**
 * Der Zeitraum aus dem Adressparameter. Ein Monat oder Jahr in der Zukunft,
 * Unsinn oder nichts: der laufende Monat.
 */
export function zeitraumAus(param: string | null | undefined, heute: string, erstesDatum: string | null): Zeitraum {
  const p = (param ?? "").trim();
  const monatHeute = heute.slice(0, 7);
  const jahrHeute = heute.slice(0, 4);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(p) && p <= monatHeute && p >= "2020-01") {
    const ende = monatsEnde(p);
    return { schluessel: p, art: "monat", von: `${p}-01`, bis: kleiner(ende, heute), titel: monatTitel(p), laufend: p === monatHeute };
  }
  if (/^\d{4}$/.test(p) && p <= jahrHeute && p >= "2020") {
    return { schluessel: p, art: "jahr", von: `${p}-01-01`, bis: kleiner(`${p}-12-31`, heute), titel: `Jahr ${p}`, laufend: p === jahrHeute };
  }
  if (p === "alles") {
    const von = erstesDatum && erstesDatum < heute ? erstesDatum : heute;
    return { schluessel: "alles", art: "alles", von, bis: heute, titel: "Seit Beginn", laufend: true };
  }
  return { schluessel: monatHeute, art: "monat", von: `${monatHeute}-01`, bis: heute, titel: monatTitel(monatHeute), laufend: true };
}

// ── Rohzeilen (so liefert sie lib/finanzenRepo.ts) ─────────────────────────

export type ZahlungRoh = {
  /** Stripe-Rechnung bzw. "erstattung:ch_…". */
  id: string;
  /** Zuercher Kalendertag der Zahlung. */
  datum: string;
  /** Der Zeitpunkt (ms seit 1970) — fuer den Abgleich mit Stripe, der auf die Minute sucht, nicht auf den Tag. */
  zeit: number;
  /** Name des Kontos — null, wenn es geloescht ist (die Zeile bleibt als Buchfuehrung). */
  name: string | null;
  art: string;
  plan: string | null;
  betragRappen: number;
  waehrung: string;
  kanal: string;
};

export type VerbrauchRoh = {
  /** YYYY-MM (Zuerich). */
  monat: string;
  art: "modelle" | "agenten" | "whatsapp";
  /** Konto (modelle), Rolle (agenten) oder "alle" (whatsapp) — macht die Buchung eindeutig. */
  wer: string;
  /** Was in der Buchung steht: Name des Kontos bzw. der Rolle. */
  name: string;
  usd: number;
  aufrufe: number;
  /** Letzter Tag mit einem Aufruf in diesem Monat — das Datum der Monatsbuchung. */
  letzterTag: string;
};

export type WerbungRoh = {
  datum: string;
  plattform: string;
  kampagneId: string;
  kampagneName: string | null;
  kostenRappen: number;
  klicks: number;
};

export type EigenePosten = {
  id: string;
  richtung: Richtung;
  name: string;
  kategorie: string;
  betragRappen: number;
  waehrung: Waehrung;
  rhythmus: Rhythmus;
  datum: string;
  bis: string | null;
  notiz: string | null;
};

// ── Buchungen je Quelle ────────────────────────────────────────────────────

const ART_TEXT: Record<string, string> = { erst: "erstes Abo", verlaengerung: "Verlängerung", sonstige: "Rechnung", erstattung: "Erstattung" };
const PLAN_TEXT: Record<string, string> = { monat: "Monatsabo", jahr: "Jahresabo" };
const PLATTFORM_TEXT: Record<string, string> = { google: "Google Ads", meta: "Meta-Werbung", tiktok: "TikTok-Werbung", manuell: "Werbung von Hand" };
const tausender = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
const original = (betrag: number, waehrung: string): Buchung["original"] => {
  const w = waehrung.toLowerCase();
  return w === "usd" || w === "eur" ? { betrag, waehrung: w } : null;
};

/** Jede Abo-Zahlung und jede Erstattung einzeln — mit dem Namen des Kontos. */
export function buchungenAusZahlungen(zahlungen: ZahlungRoh[], kurse: Kurse): Buchung[] {
  return zahlungen
    .filter((z) => z.betragRappen !== 0)
    .map((z) => {
      const erstattung = z.art === "erstattung" || z.betragRappen < 0;
      const wer = z.name?.trim() || "Gelöschtes Konto";
      const kanal = KANAL_NAMEN[z.kanal as Kanal];
      const details = [ART_TEXT[z.art] ?? z.art, z.plan ? PLAN_TEXT[z.plan] ?? z.plan : null, kanal && z.kanal !== "unbekannt" ? `kam über ${kanal}` : null]
        .filter(Boolean)
        .join(" · ");
      return {
        schluessel: `stripe:${z.id}`,
        datum: z.datum,
        richtung: "einnahme" as const,
        kategorie: erstattung ? ("erstattung" as const) : ("abo" as const),
        quelle: "stripe" as const,
        name: erstattung ? `Erstattung · ${wer}` : `Abo · ${wer}`,
        details: details || null,
        rappen: inChfRappen(z.betragRappen, z.waehrung, kurse),
        original: original(z.betragRappen, z.waehrung),
        geschaetzt: false,
        eigeneId: null,
      };
    });
}

/**
 * NUR DER RUECKFALL, wenn Stripes Buchungsliste nicht lesbar ist: die
 * Stripe-Gebuehren je Monat, geschaetzt mit derselben Regel wie der Rohertrag
 * (2.9 % + 30 Rappen je Zahlung, Karten-Tarif — TWINT ist guenstiger, so wird
 * eher zu viel als zu wenig abgezogen). Die Gebuehr fuer die Abo-Verwaltung
 * kennt die Schaetzung nicht. Eine Erstattung bringt die Gebuehr nicht zurueck.
 */
export function stripeGebuehren(zahlungen: ZahlungRoh[], kurse: Kurse): Buchung[] {
  const jeMonat = new Map<string, { rappen: number; anzahl: number; letzterTag: string }>();
  for (const z of zahlungen) {
    if (z.betragRappen <= 0 || z.art === "erstattung") continue;
    const monat = z.datum.slice(0, 7);
    const m = jeMonat.get(monat) ?? { rappen: 0, anzahl: 0, letzterTag: z.datum };
    m.rappen += stripeGebuehrRappen(inChfRappen(z.betragRappen, z.waehrung, kurse));
    m.anzahl++;
    if (z.datum > m.letzterTag) m.letzterTag = z.datum;
    jeMonat.set(monat, m);
  }
  const satz = `${(STRIPE_PROZENT * 100).toFixed(1)} % + ${(STRIPE_FIX_RAPPEN / 100).toFixed(2)} CHF`;
  return [...jeMonat.entries()].map(([monat, m]) => ({
    schluessel: `stripe-gebuehr:${monat}`,
    datum: m.letzterTag,
    richtung: "ausgabe" as const,
    kategorie: "stripe-gebuehr" as const,
    quelle: "stripe-gebuehr" as const,
    name: `Stripe-Gebühren ${monatTitel(monat)}`,
    details: `geschätzt: ${m.anzahl} ${m.anzahl === 1 ? "Zahlung" : "Zahlungen"} · je ${satz} — Stripe war nicht lesbar`,
    rappen: m.rappen,
    original: null,
    geschaetzt: true,
    eigeneId: null,
  }));
}

/** Eine Zeile aus Stripes Buchungsliste (lib/stripe.ts leseStripeSaldo), mit Zuercher Kalendertag. */
export type StripeSaldoRoh = {
  id: string;
  datum: string;
  /** BalanceTransaction.created in ms seit 1970. */
  zeit: number;
  /** BalanceTransaction.type — charge, payment, refund, stripe_fee, payout … */
  typ: string;
  /** BalanceTransaction.reporting_category — charge, refund, fee, dispute, payout … */
  kategorie: string;
  /** Kleinste Einheit der Waehrung, mit Vorzeichen. */
  betrag: number;
  gebuehr: number;
  netto: number;
  waehrung: string;
  beschreibung: string | null;
};

// Wie Stripes Buchungen ins Journal kommen. Geprueft wird Kategorie UND Typ:
// Stripe fuehrt beide (docs.stripe.com/reports/reporting-categories und
// …/balance-transaction-types), und nicht jeder Typ hat eine eigene Kategorie.

/**
 * Zahlungen, Erstattungen und ihre Gegenbuchungen. Ihr BETRAG steht schon aus
 * marketing_zahlungen im Journal, mit Namen — auch eine verlorene Rueckbuchung
 * (Dispute), die der Webhook als Erstattung bucht (lib/stripeWebhook.ts).
 * Von Stripe zaehlt hier nur ihre Gebuehr.
 */
const STRIPE_ZAHLUNGSFLUSS = new Set(["charge", "refund", "partial_capture_reversal", "charge_failure", "refund_failure", "dispute", "dispute_reversal"]);
/** Davon die, die der Abgleich mit der App vergleicht — Rueckbuchungen bucht die App erst, wenn sie verloren sind, Wochen spaeter. */
const STRIPE_ABGLEICH = new Set(["charge", "refund", "partial_capture_reversal", "charge_failure", "refund_failure"]);
/** Gebuehren und Steuern, die Stripe als eigene Buchung abzieht: die Abo-Verwaltung (Billing), der Waehrungstausch, Steuer auf Gebuehren. */
const STRIPE_DIENST = new Set(["fee", "tax", "stripe_fee", "stripe_fx_fee", "tax_fee"]);
const DIENST_NAME: Record<string, string> = {
  stripe_fx_fee: "Gebühr für den Währungstausch",
  tax_fee: "Steuer auf Stripe-Gebühren",
};
/** Geld, das nur den Ort wechselt — aufs Bankkonto, in eine Reserve und zurueck: weder Einnahme noch Kosten. */
const STRIPE_BEWEGUNG = new Set([
  "payout",
  "payout_reversal",
  "payout_cancel",
  "payout_failure",
  "payout_minimum_balance_hold",
  "payout_minimum_balance_release",
  "transfer",
  "transfer_reversal",
  "topup",
  "topup_reversal",
  "advance",
  "advance_funding",
  "risk_reserved_funds",
  "risk_released_funds",
  "reserved_funds",
  "reserve_hold",
  "reserve_release",
  "reserve_transaction",
  "connect_reserved_funds",
  "connect_released_funds",
  "payment_network_reserve_hold",
  "payment_network_reserve_release",
  "currency_conversion",
  "balance_transfer_inbound",
  "balance_transfer_outbound",
  "tax_fund",
]);
const gehoertZu = (menge: Set<string>, z: Pick<StripeSaldoRoh, "kategorie" | "typ">) => menge.has(z.kategorie) || menge.has(z.typ);

/**
 * Die Stripe-Kosten aus Stripes eigener Buchungsliste — exakt:
 *  - je Monat EINE Buchung mit allem, was Stripe an Zahlungen, Erstattungen,
 *    Rueckbuchungen und Auszahlungen abgezogen hat (das Feld `fee`);
 *  - jede Gebuehr fuer einen Stripe-Dienst einzeln (z. B. die Abo-Verwaltung
 *    „Billing“) — dort IST der ganze Betrag die Gebuehr, `fee` steht meist
 *    auf 0, deshalb zaehlt, was vom Saldo abging (`net`);
 *  - was keine der Mengen oben kennt (ein Klima-Beitrag, eine sonstige
 *    Anpassung), einzeln nach Vorzeichen — nichts verschwindet still.
 * Betraege von Zahlungen und Erstattungen stehen schon aus
 * marketing_zahlungen im Journal; Auszahlungen aufs Bankkonto sind weder
 * Einnahme noch Kosten.
 */
export function buchungenAusStripe(saldo: StripeSaldoRoh[], kurse: Kurse): Buchung[] {
  const aus: Buchung[] = [];
  const jeMonat = new Map<string, { rappen: number; zahlungen: number; letzterTag: string }>();
  for (const z of saldo) {
    const text = z.beschreibung?.trim() || null;
    if (gehoertZu(STRIPE_DIENST, z)) {
      const rappen = inChfRappen(-z.netto, z.waehrung, kurse);
      if (rappen === 0) continue;
      aus.push({
        schluessel: `stripe-dienst:${z.id}`,
        datum: z.datum,
        richtung: "ausgabe",
        kategorie: "stripe-gebuehr",
        quelle: "stripe-gebuehr",
        name: `Stripe · ${text ?? DIENST_NAME[z.typ] ?? "Gebühr für einen Stripe-Dienst"}`,
        details: "laut Stripe",
        rappen,
        original: original(-z.netto, z.waehrung),
        geschaetzt: false,
        eigeneId: null,
      });
      continue;
    }
    const istZahlung = z.kategorie === "charge" && z.betrag > 0;
    if (z.gebuehr !== 0 || istZahlung) {
      const monat = z.datum.slice(0, 7);
      const m = jeMonat.get(monat) ?? { rappen: 0, zahlungen: 0, letzterTag: z.datum };
      m.rappen += inChfRappen(z.gebuehr, z.waehrung, kurse);
      if (istZahlung) m.zahlungen++;
      if (z.datum > m.letzterTag) m.letzterTag = z.datum;
      jeMonat.set(monat, m);
    }
    if (z.betrag === 0 || gehoertZu(STRIPE_ZAHLUNGSFLUSS, z) || gehoertZu(STRIPE_BEWEGUNG, z)) continue;
    const einnahme = z.betrag > 0;
    aus.push({
      schluessel: `stripe-sonst:${z.id}`,
      datum: z.datum,
      richtung: einnahme ? "einnahme" : "ausgabe",
      kategorie: einnahme ? "einnahme-sonstige" : "kosten-sonstige",
      quelle: "stripe",
      name: `Stripe · ${text ?? z.typ}`,
      details: `laut Stripe · ${z.kategorie}`,
      rappen: inChfRappen(Math.abs(z.betrag), z.waehrung, kurse),
      original: original(Math.abs(z.betrag), z.waehrung),
      geschaetzt: false,
      eigeneId: null,
    });
  }
  for (const [monat, m] of jeMonat) {
    if (m.rappen === 0) continue;
    aus.push({
      schluessel: `stripe-gebuehr:${monat}`,
      datum: m.letzterTag,
      richtung: "ausgabe",
      kategorie: "stripe-gebuehr",
      quelle: "stripe-gebuehr",
      name: `Stripe-Gebühren ${monatTitel(monat)}`,
      details: m.zahlungen ? `laut Stripe · ${m.zahlungen} ${m.zahlungen === 1 ? "Zahlung" : "Zahlungen"}` : "laut Stripe",
      rappen: m.rappen,
      original: null,
      geschaetzt: false,
      eigeneId: null,
    });
  }
  return aus;
}

/** Eine Zahlung oder Erstattung, die nur auf einer Seite des Abgleichs steht. */
export type AbgleichPosten = { datum: string; rappen: number; text: string };

export type StripeAbgleich = {
  /** Zahlungen minus Erstattungen im Zeitraum, wie Stripe sie gebucht hat. */
  stripeRappen: number;
  stripeZahlungen: number;
  /** Dasselbe aus marketing_zahlungen — was die App erfasst hat. */
  appRappen: number;
  appZahlungen: number;
  /** Bei Stripe gebucht, in der App nicht gefunden. */
  nurStripe: AbgleichPosten[];
  /** In der App erfasst, bei Stripe nicht gefunden. */
  nurApp: AbgleichPosten[];
};

/**
 * So weit duerfen Stripe und App beim selben Betrag auseinanderliegen. Beide
 * Zeiten stammen von Stripe (die Buchung und `paid_at` der Rechnung bzw. das
 * Ereignis der Erstattung) und liegen Sekunden auseinander. Ein ganzer Tag war
 * zu grob: beim Standardbetrag von 39.00 CHF verdeckte eine fremde Zahlung vom
 * Vortag eine, die fehlte (gefunden in der Sichtpruefung, 03.11.2026).
 */
export const ABGLEICH_TOLERANZ_MS = 60 * 60 * 1000;
const tagNummer = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const tagText = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const ABGLEICH_TEXT: Record<string, string> = { charge: "Zahlung", refund: "Erstattung", partial_capture_reversal: "Teilerstattung", charge_failure: "Zahlung gescheitert", refund_failure: "Erstattung gescheitert" };

/**
 * Hat die App jede Zahlung, die Stripe gebucht hat — und umgekehrt? Jede
 * Zahlung und Erstattung im Zeitraum [von, bis] wird einzeln gesucht: gleicher
 * Betrag, hoechstens ABGLEICH_TOLERANZ_MS daneben, der naechste zuerst — auch
 * ueber Mitternacht und den Rand des Zeitraums hinweg (Stripe bucht um 23:59,
 * der Webhook meldet um 00:00). Was keinen Partner findet, steht in nurStripe
 * bzw. nurApp: ein verlorener Webhook, eine Zahlung vor dem Start der
 * Erfassung (09.10.2026), eine Teilerstattung, die die App als Summe je
 * Zahlung fuehrt — oder eine verlorene Rueckbuchung, die Stripe als Dispute
 * bucht und die App als Erstattung.
 */
export function stripeAbgleich(saldo: StripeSaldoRoh[], zahlungen: ZahlungRoh[], von: string, bis: string, kurse: Kurse): StripeAbgleich {
  // Kandidaten einen Tag ueber den Rand hinaus — gemeldet wird nur, was im Zeitraum liegt.
  const randVon = tagText(tagNummer(von) - 1);
  const randBis = tagText(tagNummer(bis) + 1);
  type Posten = AbgleichPosten & { zeit: number; zahlung: boolean; partner: boolean };
  const nachDatum = (a: Posten, b: Posten) => a.zeit - b.zeit || a.rappen - b.rappen;
  const stripe: Posten[] = saldo
    .filter((z) => z.betrag !== 0 && gehoertZu(STRIPE_ABGLEICH, z) && z.datum >= randVon && z.datum <= randBis)
    .map((z) => {
      const art = ABGLEICH_TEXT[z.kategorie] ?? z.kategorie;
      const text = z.beschreibung?.trim();
      return { datum: z.datum, zeit: z.zeit, rappen: inChfRappen(z.betrag, z.waehrung, kurse), text: text ? `${art} · ${text}` : art, zahlung: z.kategorie === "charge" && z.betrag > 0, partner: false };
    })
    .sort(nachDatum);
  const app: Posten[] = zahlungen
    .filter((z) => z.betragRappen !== 0 && z.datum >= randVon && z.datum <= randBis)
    .map((z) => ({
      datum: z.datum,
      zeit: z.zeit,
      rappen: inChfRappen(z.betragRappen, z.waehrung, kurse),
      text: `${z.name?.trim() || "Gelöschtes Konto"} · ${ART_TEXT[z.art] ?? z.art}`,
      zahlung: z.art !== "erstattung" && z.betragRappen > 0,
      partner: false,
    }))
    .sort(nachDatum);
  // Je Betrag ein Topf: verglichen wird nur, was gleich viel ist.
  const toepfe = new Map<number, Posten[]>();
  for (const a of app) toepfe.set(a.rappen, [...(toepfe.get(a.rappen) ?? []), a]);
  for (const s of stripe) {
    let bester: Posten | null = null;
    for (const a of toepfe.get(s.rappen) ?? []) {
      const abstand = Math.abs(a.zeit - s.zeit);
      if (!a.partner && abstand <= ABGLEICH_TOLERANZ_MS && (!bester || abstand < Math.abs(bester.zeit - s.zeit))) bester = a;
    }
    if (bester) s.partner = bester.partner = true;
  }
  const imZeitraum = (p: Posten) => p.datum >= von && p.datum <= bis;
  const nurPosten = (p: Posten): AbgleichPosten => ({ datum: p.datum, rappen: p.rappen, text: p.text });
  const sStripe = stripe.filter(imZeitraum);
  const sApp = app.filter(imZeitraum);
  return {
    stripeRappen: sStripe.reduce((n, p) => n + p.rappen, 0),
    stripeZahlungen: sStripe.filter((p) => p.zahlung).length,
    appRappen: sApp.reduce((n, p) => n + p.rappen, 0),
    appZahlungen: sApp.filter((p) => p.zahlung).length,
    nurStripe: sStripe.filter((p) => !p.partner).map(nurPosten),
    nurApp: sApp.filter((p) => !p.partner).map(nurPosten),
  };
}

/**
 * Die Gegenprobe der Modellkosten: was OpenRouter fuer den Schluessel der App
 * im laufenden UTC-Monat abgerechnet hat, neben dem, was die App fuer Aufrufe
 * ueber OpenRouter erfasst hat (dieselben Monatsgrenzen in UTC).
 */
export type OpenRouterAbgleich =
  | { ok: true; monat: string; openrouterUsd: number; appUsd: number }
  | { ok: false; monat: string; grund: string; appUsd: number };

/**
 * Deckt sich die App mit OpenRouter — auf 2 Cent oder 1 % genau? Beide
 * zaehlen dieselben Aufrufe; was dazwischen liegt, ist ein Aufruf, der gerade
 * laeuft, oder Rundung (api_usage.cost_usd ist `real`).
 */
export function deckenSich(openrouterUsd: number, appUsd: number): boolean {
  // Der winzige Zuschlag faengt die Gleitkomma-Rundung ab: 1.02 − 1 ist in JavaScript 0.020000000000000018.
  return Math.abs(openrouterUsd - appUsd) <= Math.max(0.02, openrouterUsd * 0.01) + 1e-9;
}

/** Modelle, Agenten und WhatsApp je Monat — eine Buchung je Konto bzw. Rolle, datiert auf den letzten Tag mit einem Aufruf. */
export function buchungenAusVerbrauch(verbrauch: VerbrauchRoh[], kurse: Kurse): Buchung[] {
  const aus: Buchung[] = [];
  for (const v of verbrauch) {
    const cent = Math.round(v.usd * 100);
    const rappen = inChfRappen(cent, "usd", kurse);
    if (rappen <= 0) continue;
    const titel = monatTitel(v.monat);
    const name =
      v.art === "modelle" ? `KI-Modelle · ${v.name}` : v.art === "agenten" ? `Marketing-Agent · ${v.name}` : "WhatsApp-Vorlagen";
    const menge =
      v.art === "whatsapp"
        ? `${tausender(v.aufrufe)} ${v.aufrufe === 1 ? "Vorlage" : "Vorlagen"}`
        : `${tausender(v.aufrufe)} ${v.aufrufe === 1 ? "Aufruf" : "Aufrufe"}`;
    aus.push({
      schluessel: `${v.art}:${v.monat}:${v.wer}`,
      datum: v.letzterTag,
      richtung: "ausgabe",
      kategorie: v.art,
      quelle: v.art,
      name,
      // Modelle und Agenten: der Betrag, den OpenRouter fuer jeden Aufruf
      // abgerechnet hat. WhatsApp: Metas Preis je Vorlage aus unserer Liste
      // (lib/whatsappKosten.ts) — Meta rechnet selbst ab, deshalb geschaetzt.
      details: v.art === "whatsapp" ? `${titel} · ${menge} · geschätzt nach Metas Preisliste` : `${titel} · ${menge}`,
      rappen,
      original: { betrag: cent, waehrung: "usd" },
      geschaetzt: v.art === "whatsapp",
      eigeneId: null,
    });
  }
  return aus;
}

/** Werbung je Monat und Kampagne; von Hand eingetragene Kosten haben je eine eigene Kampagne und bleiben einzeln. */
export function buchungenAusWerbung(kosten: WerbungRoh[]): Buchung[] {
  const gruppen = new Map<string, { k: WerbungRoh; rappen: number; klicks: number; letzterTag: string }>();
  for (const k of kosten) {
    if (k.kostenRappen <= 0) continue;
    const s = `${k.datum.slice(0, 7)}|${k.plattform}|${k.kampagneId}`;
    const g = gruppen.get(s) ?? { k, rappen: 0, klicks: 0, letzterTag: k.datum };
    g.rappen += k.kostenRappen;
    g.klicks += k.klicks;
    if (k.datum > g.letzterTag) g.letzterTag = k.datum;
    gruppen.set(s, g);
  }
  return [...gruppen.entries()].map(([s, g]) => {
    const plattform = PLATTFORM_TEXT[g.k.plattform] ?? g.k.plattform;
    const kampagne = g.k.kampagneName?.trim() || g.k.kampagneId || null;
    const vonHand = g.k.plattform === "manuell";
    return {
      schluessel: `werbung:${s}`,
      datum: g.letzterTag,
      richtung: "ausgabe" as const,
      kategorie: "werbung" as const,
      quelle: "werbung" as const,
      name: kampagne ? `${plattform} · ${kampagne}` : plattform,
      details: vonHand ? "unter Einstellungen von Hand eingetragen" : `${monatTitel(g.letzterTag.slice(0, 7))}${g.klicks ? ` · ${tausender(g.klicks)} Klicks` : ""}`,
      rappen: g.rappen,
      original: null,
      geschaetzt: false,
      eigeneId: null,
    };
  });
}

/** Die eigenen Buchungen, ausgerollt auf jeden Tag, an dem sie im Fenster fallen. */
export function buchungenAusEigenen(posten: EigenePosten[], von: string, bis: string, kurse: Kurse): Buchung[] {
  const aus: Buchung[] = [];
  for (const p of posten) {
    const kategorie: KategorieId = istKategorie(p.kategorie) ? p.kategorie : p.richtung === "einnahme" ? "einnahme-sonstige" : "kosten-sonstige";
    const details = [p.rhythmus === "einmalig" ? null : RHYTHMUS_TEXT[p.rhythmus], p.notiz?.trim() || null].filter(Boolean).join(" · ");
    for (const tag of termine(p, von, bis)) {
      aus.push({
        schluessel: `eigen:${p.id}:${tag}`,
        datum: tag,
        richtung: p.richtung,
        kategorie,
        quelle: "eigen",
        name: p.name,
        details: details || null,
        rappen: inChfRappen(p.betragRappen, p.waehrung, kurse),
        original: original(p.betragRappen, p.waehrung),
        geschaetzt: false,
        eigeneId: p.id,
      });
    }
  }
  return aus;
}

export type Rohdaten = {
  zahlungen: ZahlungRoh[];
  verbrauch: VerbrauchRoh[];
  werbung: WerbungRoh[];
  eigene: EigenePosten[];
  /** Stripes Buchungsliste — null (oder fehlend), wenn sie nicht lesbar war: dann werden die Gebuehren geschaetzt. */
  stripe?: StripeSaldoRoh[] | null;
};

/** Alle Buchungen im Fenster [von, bis], neueste zuerst. */
export function alleBuchungen(roh: Rohdaten, kurse: Kurse, von: string, bis: string): Buchung[] {
  const alle = [
    ...buchungenAusZahlungen(roh.zahlungen, kurse),
    ...(roh.stripe ? buchungenAusStripe(roh.stripe, kurse) : stripeGebuehren(roh.zahlungen, kurse)),
    ...buchungenAusVerbrauch(roh.verbrauch, kurse),
    ...buchungenAusWerbung(roh.werbung),
    ...buchungenAusEigenen(roh.eigene, von, bis, kurse),
  ];
  return alle
    .filter((b) => b.datum >= von && b.datum <= bis)
    .sort((a, b) => b.datum.localeCompare(a.datum) || (a.richtung === b.richtung ? 0 : a.richtung === "einnahme" ? -1 : 1) || a.name.localeCompare(b.name, "de"));
}

// ── Summen ─────────────────────────────────────────────────────────────────

export type KategorieSumme = { kategorie: KategorieId; name: string; richtung: Richtung; rappen: number; anzahl: number; geschaetzt: boolean };

export type Summen = {
  /** Einnahmen nach Erstattungen. */
  einnahmenRappen: number;
  kostenRappen: number;
  ergebnisRappen: number;
  kategorien: KategorieSumme[];
  zahlungen: number;
  erstattungen: number;
  /** Wie viel der Kosten geschaetzt statt belegt ist (Rappen) — 0, wenn alles exakt ist. */
  geschaetztRappen: number;
};

export function summen(buchungen: Buchung[]): Summen {
  const s: Summen = { einnahmenRappen: 0, kostenRappen: 0, ergebnisRappen: 0, kategorien: [], zahlungen: 0, erstattungen: 0, geschaetztRappen: 0 };
  const jeKategorie = new Map<KategorieId, KategorieSumme>();
  for (const b of buchungen) {
    if (b.richtung === "einnahme") s.einnahmenRappen += b.rappen;
    else s.kostenRappen += b.rappen;
    if (b.quelle === "stripe") {
      if (b.kategorie === "erstattung") s.erstattungen++;
      else s.zahlungen++;
    }
    if (b.geschaetzt) s.geschaetztRappen += Math.abs(b.rappen);
    const k = jeKategorie.get(b.kategorie) ?? { kategorie: b.kategorie, name: KATEGORIEN[b.kategorie].name, richtung: b.richtung, rappen: 0, anzahl: 0, geschaetzt: false };
    k.rappen += b.rappen;
    k.anzahl++;
    if (b.geschaetzt) k.geschaetzt = true;
    jeKategorie.set(b.kategorie, k);
  }
  s.ergebnisRappen = s.einnahmenRappen - s.kostenRappen;
  s.kategorien = [...jeKategorie.values()].sort((a, b) => (a.richtung === b.richtung ? b.rappen - a.rappen : a.richtung === "einnahme" ? -1 : 1));
  return s;
}

export type MonatsZeile = { monat: string; titel: string; einnahmenRappen: number; kostenRappen: number; ergebnisRappen: number; laufend: boolean };

/** Je Monat Einnahmen, Kosten, Ergebnis — aus denselben Buchungen wie das Journal. */
export function monatsUebersicht(buchungen: Buchung[], monate: string[], heute: string): MonatsZeile[] {
  const zeilen = new Map(monate.map((m) => [m, { monat: m, titel: monatTitel(m), einnahmenRappen: 0, kostenRappen: 0, ergebnisRappen: 0, laufend: m === heute.slice(0, 7) }]));
  for (const b of buchungen) {
    const z = zeilen.get(b.datum.slice(0, 7));
    if (!z) continue;
    if (b.richtung === "einnahme") z.einnahmenRappen += b.rappen;
    else z.kostenRappen += b.rappen;
  }
  for (const z of zeilen.values()) z.ergebnisRappen = z.einnahmenRappen - z.kostenRappen;
  return [...zeilen.values()];
}

/**
 * Was die laufenden Fixkosten im Monat ausmachen: jede wiederkehrende eigene
 * Ausgabe, die heute laeuft — eine jaehrliche zaehlt mit einem Zwoelftel.
 * Einmalige zaehlen nicht, sie kommen nicht wieder.
 */
export function laufendeFixkosten(posten: EigenePosten[], heute: string, kurse: Kurse): { rappenJeMonat: number; posten: number } {
  let summe = 0;
  let anzahl = 0;
  for (const p of posten) {
    if (p.richtung !== "ausgabe" || p.rhythmus === "einmalig") continue;
    if (p.datum > heute || (p.bis && p.bis < heute)) continue;
    const rappen = inChfRappen(p.betragRappen, p.waehrung, kurse);
    summe += p.rhythmus === "jaehrlich" ? rappen / 12 : rappen;
    anzahl++;
  }
  return { rappenJeMonat: Math.round(summe), posten: anzahl };
}

export type AboRoh = {
  status: string | null;
  plan: string | null;
  kuendigt: boolean;
  aktiv: boolean;
  /** Gerade in einer Abo-Pause (lib/aboPause.ts) — bringt bis zu ihrem Ende nichts. */
  pausiert?: boolean;
};

/**
 * Was die laufenden Abos im Monat bringen, nach Listenpreis (lib/abo.ts
 * PREISE): ein Jahresabo mit einem Zwoelftel. Wer zum Periodenende
 * gekuendigt hat, zahlt nicht wieder und zaehlt nur als gekuendigt; wer
 * pausiert, zahlt bis zum Ende der Pause nicht und zaehlt nur als pausiert.
 * Ein Gutschein oder Empfehlungsguthaben ist hier nicht abgezogen — die
 * echten Betraege stehen im Journal.
 */
export function laufendeAbos(abos: AboRoh[]): { anzahl: number; gekuendigt: number; pausiert: number; rappenJeMonat: number } {
  let anzahl = 0;
  let gekuendigt = 0;
  let pausiert = 0;
  let rappen = 0;
  for (const a of abos) {
    if (a.pausiert) {
      pausiert++;
      continue;
    }
    // "trialing" hat noch nichts bezahlt — eine Probezeit ist kein Abo.
    if (!a.aktiv || a.status === "trialing") continue;
    if (a.kuendigt) {
      gekuendigt++;
      continue;
    }
    const plan = a.plan === "jahr" || a.plan === "monat" ? (a.plan as AboPlan) : null;
    if (!plan) continue;
    anzahl++;
    rappen += plan === "jahr" ? (PREISE.jahr.chf * 100) / 12 : PREISE.monat.chf * 100;
  }
  return { anzahl, gekuendigt, pausiert, rappenJeMonat: Math.round(rappen) };
}

/** Der frueheste Tag, an dem irgendetwas gebucht ist — der Anfang von "Seit Beginn". */
export function erstesDatum(roh: Rohdaten): string | null {
  const tage = [
    ...roh.zahlungen.map((z) => z.datum),
    ...roh.verbrauch.map((v) => `${v.monat}-01`),
    ...roh.werbung.map((w) => w.datum),
    ...roh.eigene.map((e) => e.datum),
    ...(roh.stripe ?? []).map((z) => z.datum),
  ];
  return tage.length ? tage.reduce((a, b) => (a < b ? a : b)) : null;
}

// ── Eingabe einer eigenen Buchung ──────────────────────────────────────────

export type NeuerPosten = Omit<EigenePosten, "id">;

/** Hoechster Betrag einer eigenen Buchung — ein Tippfehler mit drei Nullen zu viel soll auffallen, nicht das Ergebnis kippen. */
export const BETRAG_MAX_RAPPEN = 10_000_000;

/** "1'234.50", "1234,5", "20" → Rappen; null, wenn es keine positive Zahl mit hoechstens zwei Nachkommastellen ist. */
export function betragAusText(text: string): number | null {
  const t = text.trim().replace(/['’\s]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [ganz, rest = ""] = t.split(".");
  const rappen = Number(ganz) * 100 + Number(rest.padEnd(2, "0"));
  return Number.isSafeInteger(rappen) && rappen > 0 ? rappen : null;
}

/**
 * Prueft, was das Formular schickt. Die Richtung kommt aus der Kategorie
 * (siehe KATEGORIEN), ein "bis" gilt nur fuer Wiederkehrendes, und das Datum
 * darf hoechstens ein Jahr in der Zukunft liegen — wer die Domain fuer
 * naechsten Herbst schon eintraegt, soll das koennen.
 */
export function pruefeEigeneEingabe(
  f: { name?: string; kategorie?: string; betrag?: string; waehrung?: string; rhythmus?: string; datum?: string; bis?: string; notiz?: string },
  heute: string,
): { ok: true; posten: NeuerPosten } | { ok: false; fehler: string } {
  const name = (f.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, fehler: "Gib der Buchung einen Namen, zum Beispiel „Vercel Pro“." };
  if (name.length > 120) return { ok: false, fehler: "Der Name ist zu lang (höchstens 120 Zeichen)." };
  const kategorie = f.kategorie ?? "";
  if (!istKategorie(kategorie) || !(KATEGORIEN[kategorie] as Kategorie).eigen) return { ok: false, fehler: "Wähle eine Kategorie." };
  const betragRappen = betragAusText(f.betrag ?? "");
  if (betragRappen == null) return { ok: false, fehler: "Der Betrag muss eine positive Zahl sein, zum Beispiel 20 oder 19.90." };
  if (betragRappen > BETRAG_MAX_RAPPEN) return { ok: false, fehler: "Der Betrag ist unplausibel hoch (über 100'000). Bitte prüfen." };
  const waehrung = (f.waehrung ?? "chf").toLowerCase();
  if (!(WAEHRUNGEN as readonly string[]).includes(waehrung)) return { ok: false, fehler: "Unbekannte Währung." };
  const rhythmus = f.rhythmus ?? "einmalig";
  if (!(RHYTHMEN as readonly string[]).includes(rhythmus)) return { ok: false, fehler: "Unbekannter Rhythmus." };
  const datum = (f.datum ?? "").trim();
  if (!istIsoDatum(datum)) return { ok: false, fehler: "Das Datum fehlt oder ist ungültig." };
  const [j, m, t] = heute.split("-").map(Number);
  const spaetestens = isoAus(j + 1, m, Math.min(t, tageImMonat(j + 1, m)));
  if (datum < "2020-01-01" || datum > spaetestens) return { ok: false, fehler: "Das Datum liegt ausserhalb von 2020 bis ein Jahr ab heute." };
  let bis: string | null = (f.bis ?? "").trim() || null;
  if (rhythmus === "einmalig") bis = null;
  if (bis != null) {
    if (!istIsoDatum(bis)) return { ok: false, fehler: "Das Enddatum ist ungültig." };
    if (bis < datum) return { ok: false, fehler: "Das Enddatum liegt vor dem ersten Datum." };
  }
  const notiz = (f.notiz ?? "").trim().replace(/\s+/g, " ") || null;
  if (notiz && notiz.length > 300) return { ok: false, fehler: "Die Notiz ist zu lang (höchstens 300 Zeichen)." };
  return {
    ok: true,
    posten: { richtung: KATEGORIEN[kategorie].richtung, name, kategorie, betragRappen, waehrung: waehrung as Waehrung, rhythmus: rhythmus as Rhythmus, datum, bis, notiz },
  };
}

// ── Darstellung ────────────────────────────────────────────────────────────

/** "1'234.56" ohne Waehrung — fuer Spalten, ueber denen "in CHF" steht. Mit Vorzeichen "+74.33" / "−142.91". */
export function zahlText(rappen: number, vorzeichen = false): string {
  const betrag = Math.abs(Math.round(rappen));
  const text = `${tausender(Math.floor(betrag / 100))}.${String(betrag % 100).padStart(2, "0")}`;
  if (betrag === 0) return text;
  if (rappen < 0) return `−${text}`;
  return vorzeichen ? `+${text}` : text;
}

/** "+39.00 CHF" / "−17.40 CHF" — das Vorzeichen sagt, was der Betrag am Ergebnis aendert. */
export function chfMitVorzeichen(rappen: number): string {
  return `${zahlText(rappen, true)} CHF`;
}

/** "12.34 USD" — der Originalbetrag einer umgerechneten Buchung. */
export function originalText(o: NonNullable<Buchung["original"]>): string {
  const betrag = Math.abs(o.betrag);
  return `${tausender(Math.floor(betrag / 100))}.${String(betrag % 100).padStart(2, "0")} ${WAEHRUNG_ZEICHEN[o.waehrung]}`;
}

// ── Export ─────────────────────────────────────────────────────────────────

/**
 * Eine Textzelle fuer CSV: immer in Anfuehrungszeichen, und was Excel als
 * Formel liest (=, +, -, @, Tab, Zeilenumbruch am Anfang), bekommt ein
 * Hochkomma davor. Die Namen kommen aus den Konten — jeder Athlet kann sich
 * "=HYPERLINK(…)" nennen, und der Treuhaender oeffnet die Datei in Excel.
 */
export function csvZelle(text: string | null): string {
  let t = (text ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

const betragCsv = (rappen: number) => `${rappen < 0 ? "-" : ""}${Math.floor(Math.abs(rappen) / 100)}.${String(Math.abs(rappen) % 100).padStart(2, "0")}`;

/**
 * Das Journal als CSV fuer Excel und den Treuhaender: Semikolon (Excel mit
 * Schweizer Einstellung), Punkt als Dezimalzeichen, UTF-8 mit BOM (sonst
 * zeigt Excel die Umlaute falsch), aeltestes zuerst. Der Betrag hat das
 * Vorzeichen seiner Wirkung: Einnahmen plus, Ausgaben minus.
 */
export function alsCsv(buchungen: Buchung[]): string {
  const kopf = ["Datum", "Art", "Kategorie", "Name", "Details", "Betrag CHF", "Originalbetrag", "Währung", "Quelle", "Geschätzt"].join(";");
  const zeilen = [...buchungen]
    .sort((a, b) => a.datum.localeCompare(b.datum) || a.schluessel.localeCompare(b.schluessel))
    .map((b) =>
      [
        b.datum,
        b.richtung === "einnahme" ? "Einnahme" : "Ausgabe",
        csvZelle(KATEGORIEN[b.kategorie].name),
        csvZelle(b.name),
        csvZelle(b.details),
        betragCsv(wirkung(b)),
        b.original ? betragCsv(b.richtung === "einnahme" ? b.original.betrag : -b.original.betrag) : "",
        b.original ? WAEHRUNG_ZEICHEN[b.original.waehrung] : "CHF",
        b.quelle === "eigen" ? "eigene Buchung" : b.quelle === "stripe" || b.quelle === "stripe-gebuehr" ? "Stripe" : b.quelle === "werbung" ? "Werbekonten" : "App",
        b.geschaetzt ? "ja" : "",
      ].join(";"),
    );
  return `\uFEFF${[kopf, ...zeilen].join("\r\n")}\r\n`;
}
