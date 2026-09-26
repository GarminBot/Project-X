// Was WhatsApp kostet — nach Metas eigener Einstufung, nicht nach unserer.
//
// Seit dem 01.07.2025 rechnet Meta pro Nachricht ab, und nur Vorlagen kosten.
// Welche Kategorie Meta einer Vorlage gibt (UTILITY oder MARKETING), steht
// erst nach Metas Pruefung fest und kann sich aendern. Deshalb wird nicht
// beim Senden geschaetzt, sondern verbucht, was Meta im Status-Webhook
// meldet: `pricing.billable`, `pricing.category`. Freie Antworten im Fenster
// kommen dort mit billable=false und kosten nichts.
//
// Die Zeile landet in api_usage (Label "whatsapp_vorlage"), damit Budget,
// Notbremse und /admin sie mitzaehlen.

import { beanspruecheUpdate, getUserIdByExternalId } from "./repo";
import { protokolliereFestbetrag } from "./usage";

/**
 * Metas Preisliste in US-Dollar fuer den Markt "Rest of Western Europe", zu
 * dem die Schweiz gehoert — gueltig ab 01.07.2026. Die Euro-Liste nennt
 * 0.0142 € (Utility) und 0.049 € (Marketing); api_usage rechnet in Dollar.
 * Quelle: Metas Rate Card, wiedergegeben unter
 * ideas.gohighlevel.com/changelog/updated-whatsapp-per-message-pricing-effective-july-2026
 * (Meta selbst bietet sie nur als Download an). Bei einer Preisaenderung hier
 * nachziehen — alte Zeilen behalten ihren Betrag (api_usage speichert ihn).
 */
export const WHATSAPP_PREIS_USD: Record<string, number> = {
  utility: 0.018,
  marketing: 0.0622,
};

/** Unbekannte Kategorie: lieber zu hoch verbucht als uebersehen. */
export const WHATSAPP_PREIS_UNBEKANNT_USD = WHATSAPP_PREIS_USD.marketing;

export function whatsappPreis(kategorie: string | undefined): number {
  const k = (kategorie ?? "").toLowerCase();
  return WHATSAPP_PREIS_USD[k] ?? WHATSAPP_PREIS_UNBEKANNT_USD;
}

/**
 * Bezahlt? `billable`, solange Meta es liefert; sonst `type: "regular"`.
 * Meta fuehrt neben `billable` den `type` ein (regular, free_customer_service,
 * free_entry_point) — faellt `billable` weg, soll die Buchung nicht still
 * aufhoeren.
 */
export function istBezahlt(p: WhatsAppStatus["pricing"]): boolean {
  if (!p) return false;
  if (typeof p.billable === "boolean") return p.billable;
  return p.type === "regular";
}

export type WhatsAppStatus = {
  id?: string;
  status?: string;
  recipient_id?: string;
  pricing?: { billable?: boolean; category?: string; type?: string };
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
};

/**
 * Eine bezahlte Nachricht verbuchen — genau einmal je Nachricht.
 *
 * Meta schickt zu derselben Nachricht mehrere Status (sent, delivered, read),
 * und jede davon kann `pricing` tragen. Die Reservierung ueber die Kennung
 * sorgt dafuer, dass nur der erste zaehlt. Wirft nie.
 */
export async function verbucheWhatsAppStatus(s: WhatsAppStatus): Promise<boolean> {
  try {
    if (!s.id || !s.recipient_id || !istBezahlt(s.pricing)) return false;
    const userId = await getUserIdByExternalId("whatsapp", s.recipient_id);
    // Ohne Konto keine Zeile: api_usage.user_id ist Pflicht, und ein
    // gescheiterter Insert wuerde still geschluckt (siehe Kostenprotokoll).
    if (!userId) {
      console.warn(`WhatsApp-Kosten: ${s.id} an eine nicht verknuepfte Nummer — nicht verbucht.`);
      return false;
    }
    if (!(await beanspruecheUpdate("whatsapp-kosten", s.id))) return false;
    const kategorie = (s.pricing?.category ?? "unbekannt").toLowerCase();
    if (!(kategorie in WHATSAPP_PREIS_USD)) console.warn(`WhatsApp-Kosten: unbekannte Kategorie "${kategorie}" — verbucht zum Marketing-Preis.`);
    await protokolliereFestbetrag({
      userId,
      model: `whatsapp:${kategorie}`,
      label: "whatsapp_vorlage",
      costUsd: whatsappPreis(kategorie),
      provider: "meta",
    });
    return true;
  } catch (err) {
    console.error("WhatsApp-Kosten: Verbuchen fehlgeschlagen:", err);
    return false;
  }
}
