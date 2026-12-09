// Die Schreibwege der Messung: Herkunft bei der Registrierung, Zahlungen aus
// Stripe, vorgemerkte Rueckmeldungen an Google/Meta.
//
// ── NICHTS HIER DARF EINE REGISTRIERUNG ODER EINE ZAHLUNG KIPPEN ───────────
//
// Jede Funktion faengt ihre Fehler selbst und loggt sie. Das Konto steht
// bereits, die Zahlung ist bei Stripe bereits gebucht — eine Marketing-Notiz,
// die nicht geschrieben werden konnte, ist ein Messfehler, kein Grund, dem
// Athleten einen Fehler zu zeigen oder Stripe wiederholen zu lassen.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { marketingHerkunft, marketingRueckmeldungen, marketingZahlungen, users } from "@/db/schema";
import {
  HERKUNFT_COOKIE,
  dekodiereHerkunft,
  istSelbstauskunft,
  kanalAus,
  rueckmeldbarePlattformen,
  type Herkunft,
  type Kontakt,
} from "./herkunft";

/** Das Herkunfts-Cookie der laufenden Anfrage — null, wenn es keins gibt oder es nicht lesbar ist. */
export async function herkunftAusCookie(): Promise<Herkunft | null> {
  try {
    const { cookies } = await import("next/headers");
    const c = await cookies();
    return dekodiereHerkunft(c.get(HERKUNFT_COOKIE)?.value);
  } catch {
    return null;
  }
}

/** Nach der Registrierung weg damit — es hat seinen Zweck erfuellt. */
export async function vergissHerkunftCookie(): Promise<void> {
  try {
    const { cookies } = await import("next/headers");
    (await cookies()).delete(HERKUNFT_COOKIE);
  } catch {
    // In einer Server-Komponente nicht schreibbar — dann laeuft es nach 30 Tagen ab.
  }
}

export type NeueHerkunft = {
  userId: string;
  herkunft: Herkunft | null;
  selbstauskunft?: unknown;
  selbstauskunftText?: unknown;
  empfohlen: boolean;
  /**
   * Der eingeloeste Aktionscode, so wie er in lib/aktionscodes.ts steht. Er
   * aendert den Kanal nicht: kam das Konto ueber Google, bleibt es Google.
   */
  aktionscode?: string | null;
  /** Das Haekchen bei der Registrierung — zaehlt nur, wenn es etwas zurueckzumelden gibt. */
  einwilligung: boolean;
  /** Der User-Agent der Registrierung — gespeichert NUR mit Einwilligung (Meta verlangt ihn fuer Website-Ereignisse). */
  userAgent?: string | null;
  jetzt?: Date;
};

/** Freitext zu „Anderes“: eine Zeile, begrenzt, ohne Steuerzeichen. */
export function sauberFreitext(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return s || null;
}

/**
 * Legt die Herkunft eines neuen Kontos an. Genau einmal je Konto: ein
 * zweiter Aufruf (Doppelklick, zweiter Tab) aendert nichts.
 */
export async function legeHerkunftAn(n: NeueHerkunft): Promise<void> {
  try {
    const jetzt = n.jetzt ?? new Date();
    const selbst = istSelbstauskunft(n.selbstauskunft) ? n.selbstauskunft : null;
    const einwilligung = n.einwilligung && rueckmeldbarePlattformen(n.herkunft).length > 0;
    const z = kanalAus({ herkunft: n.herkunft, selbstauskunft: selbst, empfohlen: n.empfohlen, registriertAm: jetzt });
    await db
      .insert(marketingHerkunft)
      .values({
        userId: n.userId,
        kanal: z.kanal,
        kampagne: z.kampagne,
        erster: n.herkunft?.erster ?? null,
        letzter: n.herkunft?.letzter ?? null,
        selbstauskunft: selbst,
        selbstauskunftText: selbst === "anderes" ? sauberFreitext(n.selbstauskunftText) : null,
        empfohlen: n.empfohlen,
        aktionscode: n.aktionscode ?? null,
        werbeEinwilligung: einwilligung,
        einwilligungAm: einwilligung ? jetzt : null,
        userAgent: einwilligung && typeof n.userAgent === "string" && n.userAgent.trim() ? n.userAgent.trim().slice(0, 400) : null,
      })
      .onConflictDoNothing();
    if (einwilligung) await vormerkeRueckmeldung(n.userId, "registrierung", null, jetzt);
  } catch (err) {
    console.error(`[Marketing] Herkunft fuer ${n.userId} nicht gespeichert:`, err);
  }
}

export type Ereignis = "registrierung" | "einrichtung" | "abo";

/**
 * Merkt eine Rueckmeldung an die Plattformen vor, ueber die das Konto kam —
 * nur mit Einwilligung und nur, wenn eine Klick-ID da ist. Gesendet wird im
 * Takt (lib/marketing/rueckmeldungSenden.ts); hier entsteht nur die Zeile.
 *
 * WARUM "einrichtung" das Ereignis ist, auf das Meta optimiert: Meta zaehlt
 * einen Klick nur 7 Tage lang, das Abo kommt aber erst nach der Probezeit
 * (14 Tage, bis zum 04.11.2026 waren es 30).
 * Ein Abo-Ereignis kann Meta deshalb gar keiner Anzeige mehr zuordnen. Google
 * zaehlt bis 90 Tage — dort traegt "abo" den echten Wert.
 */
export async function vormerkeRueckmeldung(
  userId: string,
  ereignis: Ereignis,
  wertRappen: number | null,
  am: Date,
): Promise<number> {
  try {
    const [h] = await db
      .select({ erster: marketingHerkunft.erster, letzter: marketingHerkunft.letzter, ja: marketingHerkunft.werbeEinwilligung })
      .from(marketingHerkunft)
      .where(eq(marketingHerkunft.userId, userId))
      .limit(1);
    if (!h?.ja) return 0;
    const herkunft = h.erster && h.letzter ? { erster: h.erster as Kontakt, letzter: h.letzter as Kontakt } : null;
    const plattformen = rueckmeldbarePlattformen(herkunft);
    let neu = 0;
    for (const plattform of plattformen) {
      const r = await db
        .insert(marketingRueckmeldungen)
        .values({ schluessel: `${plattform}:${ereignis}:${userId}`, userId, plattform, ereignis, wertRappen, ereignisAm: am })
        .onConflictDoNothing()
        .returning({ s: marketingRueckmeldungen.schluessel });
      neu += r.length;
    }
    return neu;
  } catch (err) {
    console.error(`[Marketing] Rueckmeldung ${ereignis} fuer ${userId} nicht vorgemerkt:`, err);
    return 0;
  }
}

export type ZahlungEingang = {
  /** Stripe-Rechnung oder "erstattung:<charge>". */
  id: string;
  userId: string;
  art: "erst" | "verlaengerung" | "sonstige" | "erstattung";
  plan: string | null;
  /** Rappen; bei einer Erstattung negativ und KUMULIERT (Stripe meldet amount_refunded als Summe). */
  betragRappen: number;
  waehrung: string;
  bezahltAm: Date;
};

/**
 * Eine Zahlung in die Bilanz des Marketings. Der Kanal wird KOPIERT, damit
 * die Bilanz eine Kontoloeschung ueberlebt (siehe Schema).
 *
 * Eine Erstattung kann mehrfach kommen (Teilerstattungen); Stripe meldet die
 * Summe, deshalb ueberschreibt sie ihren eigenen Eintrag statt zu addieren.
 */
export async function merkeZahlung(z: ZahlungEingang): Promise<void> {
  try {
    const [h] = await db
      .select({ kanal: marketingHerkunft.kanal, kampagne: marketingHerkunft.kampagne })
      .from(marketingHerkunft)
      .where(eq(marketingHerkunft.userId, z.userId))
      .limit(1);
    const [u] = await db.select({ am: users.createdAt }).from(users).where(eq(users.id, z.userId)).limit(1);
    const werte = {
      id: z.id,
      zahlerId: z.userId,
      kanal: h?.kanal ?? "unbekannt",
      kampagne: h?.kampagne ?? null,
      registriertAm: u?.am ?? null,
      art: z.art,
      plan: z.plan,
      betragRappen: z.betragRappen,
      waehrung: z.waehrung.toLowerCase(),
      bezahltAm: z.bezahltAm,
    };
    await db
      .insert(marketingZahlungen)
      .values(werte)
      .onConflictDoUpdate({ target: marketingZahlungen.id, set: { betragRappen: werte.betragRappen, bezahltAm: werte.bezahltAm } });
    if (z.art === "erst" && z.betragRappen > 0) await vormerkeRueckmeldung(z.userId, "abo", z.betragRappen, z.bezahltAm);
  } catch (err) {
    console.error(`[Marketing] Zahlung ${z.id} nicht gemerkt:`, err);
  }
}

/** Die Herkunft eines Kontos — fuer /admin/marketing und die Rueckmeldung. */
export async function herkunftVon(userId: string) {
  const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, userId)).limit(1);
  return h ?? null;
}
