// Empfehlungsprogramm — wer wen geworben hat, und was daraus wird.
//
// ── DIE INVARIANTE, AN DER ALLES HAENGT ────────────────────────────────────
//
// Pro echter Zahlung darf hoechstens der Wert dieser Zahlung ausgeschuettet
// werden. Wer das verletzt, baut ein Geschaeft fuer Selbst-Empfehler: zwei
// volle Gratismonate fuer die Zahlung eines Monats, und zwei
// Mailadressen genuegen. Deshalb sind die beiden Belohnungen NICHT dasselbe,
// obwohl beide "ein Monat gratis" heissen:
//
//   GEWORBENER  30 zusaetzliche Probetage, sofort bei der Registrierung.
//               Er haette in dieser Zeit ohnehin nicht bezahlt — das kostet
//               keinen Umsatz, nur Modellkosten (~1.20 $/Monat, gemessen).
//   WERBER      ein Monatspreis, aber erst wenn der Geworbene wirklich bezahlt hat.
//               Gedeckt durch genau diese Zahlung.
//
// Damit ist Selbst-Empfehlung ein Nullsummenspiel: ein Monatspreis rein, einer raus,
// plus der Aufwand, ein zweites Konto zu pflegen.
//
// ── WARUM DER GEWORBENEN-BONUS AM WERBER HAENGT ────────────────────────────
//
// Die Asymmetrie allein schliesst einen Weg nicht: wer nur die 44 Tage will,
// haengt mit neuen Mailadressen Konto an Konto und zahlt nie. Deshalb gibt es
// den Bonus NUR, wenn der Werber selbst schon zahlt — eine Kette aus
// Wegwerfkonten bricht damit am ersten Glied ab. Werben darf trotzdem jeder ab
// Tag 1; verdient wird nur, was ein zahlender Werber ausloest. WHOOP faehrt
// dasselbe Modell ("credits will not be applied until the trial member becomes
// a paying member").
//
// ── WARUM KUNDENGUTHABEN UND NICHT trial_end ───────────────────────────────
//
// Ein verschobenes Trial-Ende waere die elegantere Mechanik (keine
// Geldbewegung, Ruecknahme per UPDATE) — aber die Stripe-Doku widerspricht
// sich, ob der Abrechnungsanker dabei mitwandert: die Update-Referenz sagt ja,
// die Billing-Cycle-Seite sagt bei billing_mode=flexible nein, und flexible ist
// bei Checkout die Vorgabe. Solange das nicht an einer echten Subscription
// gemessen ist, baue ich darauf nichts. Das Kundenguthaben ist eindeutig
// dokumentiert: negativ = Gutschrift, wird automatisch auf die naechste
// Rechnung angewendet, der Rest bleibt stehen.

import { and, desc, eq, isNull, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, empfehlungen, inviteCodes, users } from "@/db/schema";
import { aboAktiv, PREISE } from "./abo";
import { erzeugeEinladung, normalisiereCode } from "./invites";
import { stripeClient, stripeKonfiguriert } from "./stripe";

/** Zusaetzliche Probetage fuer den Geworbenen — sein "Monat gratis". */
export const BONUS_TAGE = 30;

/**
 * So lange nach der ersten Zahlung des Geworbenen wird gewartet.
 *
 * 30 Tage, weil das beim Monatsabo mit der ZWEITEN Zahlung zusammenfaellt —
 * genau WHOOPs Regel ("after the referred member has passed their return
 * window or makes their second payment"). Wer einmal zahlt und sofort
 * kuendigt, loest damit keine Belohnung aus.
 */
export const HALTEFRIST_TAGE = 30;

/**
 * Was der Werber bekommt: ein Monatspreis, unabhaengig von seinem Plan.
 *
 * Gespeichert wird der Betrag je Empfehlung, wenn der Geworbene sich
 * registriert (empfehlungen.betrag_rappen), und gutgeschrieben wird genau
 * dieser. Eine Empfehlung von vor dem Preiswechsel am 20.11.2026 behaelt
 * deshalb ihre 39 CHF, wie es damals in den AGB stand.
 */
export const BELOHNUNG_RAPPEN = PREISE.monat.chf * 100;

/**
 * So viele Codes darf ein Athlet gleichzeitig offen haben.
 *
 * Die Einmaligkeit des Codes ist der eigentliche Schutz — ein persoenlicher,
 * beliebig oft einloesbarer Code waere der Moment, in dem sie faellt. Drei
 * offene reichen fuer einen echten Freundeskreis und begrenzen zugleich, wie
 * viele Zugaenge ein einzelnes Konto in Umlauf bringen kann.
 */
export const MAX_OFFENE_CODES = 3;

/**
 * Obergrenze der Belohnungen je Werber und Jahr.
 *
 * Tesla nahm 5, Revolut 5 pro Kampagne, Peloton 4 — und Peloton musste
 * dreimal nachtraeglich senken (12 auf 6 auf 4), was Kunden veraergert.
 * Deshalb von Anfang an ein Deckel, nicht nachtraeglich. Fuenf Empfehlungen
 * sind 195 CHF Risiko und stoeren in einem ehrlichen Freundeskreis nie.
 */
export const MAX_BELOHNUNGEN_PRO_JAHR = 5;

const TAG_MS = 86_400_000;

export type EmpfehlungsStatus = "offen" | "faellig" | "ausgeschuettet" | "abgelehnt" | "zurueckgeholt";

/**
 * Zahlt dieser Athlet gerade — im Sinne von "hat echtes Geld ueberwiesen"?
 *
 * `trialing` zaehlt ausdruecklich NICHT: seit der Probezeit-Anrechnung startet
 * jedes Abo mit einer Testphase, in der noch nichts abgebucht wurde. Wer das
 * uebersieht, verschenkt den Bonus an eine Kette, die nie zahlt.
 */
export function zahlenderKunde(abo: { status: string | null; bis: Date | string | null }, jetzt = new Date()): boolean {
  return abo.status !== "trialing" && aboAktiv(abo, jetzt);
}

// ── EINEN CODE ANFORDERN ───────────────────────────────────────────────────

export type CodeErgebnis = { ok: true; code: string } | { ok: false; fehler: string };

/**
 * Gibt dem Athleten einen neuen Empfehlungscode.
 *
 * Ab Tag 1 erlaubt, auch in der Probezeit (WHOOP-Modell) — die Belohnung
 * haengt an der eigenen Zahlung, nicht das Werben.
 */
export async function fordereCodeAn(userId: string): Promise<CodeErgebnis> {
  const [offen] = await db
    .select({ n: sql<number>`count(*)` })
    .from(inviteCodes)
    .where(and(eq(inviteCodes.createdBy, userId), eq(inviteCodes.art, "empfehlung"), isNull(inviteCodes.usedAt)));
  if (Number(offen?.n ?? 0) >= MAX_OFFENE_CODES) {
    return {
      ok: false,
      fehler: `Du hast schon ${MAX_OFFENE_CODES} offene Einladungen. Sobald eine davon eingelöst ist, kannst du eine neue erzeugen.`,
    };
  }
  const code = await erzeugeEinladung(userId, "Empfehlung", "empfehlung");
  return { ok: true, code };
}

/** Die Codes eines Athleten — offene zuerst, fuer die Anzeige auf /abo. */
export async function meineCodes(userId: string): Promise<Array<{ code: string; eingeloestAm: Date | null }>> {
  const rows = await db
    .select({ code: inviteCodes.code, eingeloestAm: inviteCodes.usedAt })
    .from(inviteCodes)
    .where(and(eq(inviteCodes.createdBy, userId), eq(inviteCodes.art, "empfehlung")))
    .orderBy(desc(inviteCodes.createdAt))
    .limit(20);
  return rows;
}

// ── DIE REGISTRIERUNG ──────────────────────────────────────────────────────

export type RegistrierungsErgebnis = {
  /** Zusaetzliche Probetage, die der Geworbene bekommt (0 = keine). */
  bonusTage: number;
  /** Fuer die Anzeige in der Einrichtung. */
  werberName: string | null;
  grund: string;
};

/**
 * Nach dem Anlegen des Kontos: aus einem eingeloesten Empfehlungscode eine
 * Empfehlung machen und den Bonus setzen.
 *
 * WIRFT NIE. Die Registrierung ist an dieser Stelle abgeschlossen — ein
 * Fehler in der Buchfuehrung darf sie nicht nachtraeglich scheitern lassen.
 */
export async function verarbeiteRegistrierung(p: {
  code: string;
  art: string;
  werberId: string | null;
  geworbenerId: string;
}): Promise<RegistrierungsErgebnis> {
  const nichts = (grund: string): RegistrierungsErgebnis => ({ bonusTage: 0, werberName: null, grund });
  try {
    if (p.art !== "empfehlung" || !p.werberId) return nichts("Kein Empfehlungscode — Betreiber-Einladung.");
    // Selbst-Empfehlung: dieselbe Person auf beiden Seiten. Kann bei uns nur
    // ueber zwei Konten passieren, und genau dann greift die Karten-Pruefung
    // spaeter — hier faellt nur der triviale Fall.
    if (p.werberId === p.geworbenerId) return nichts("Selbst-Empfehlung.");

    const [werber] = await db
      .select({
        name: users.name,
        status: athleteProfiles.aboStatus,
        bis: athleteProfiles.aboBis,
      })
      .from(users)
      .innerJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
      .where(eq(users.id, p.werberId))
      .limit(1);
    if (!werber) return nichts("Werber nicht gefunden.");

    // Der Bonus haengt daran, dass der Werber selbst zahlt — sonst waere eine
    // Kette aus Wegwerfkonten ein Weg zu endlosen Gratistagen.
    const zahlt = zahlenderKunde({ status: werber.status, bis: werber.bis });
    const bonusTage = zahlt ? BONUS_TAGE : 0;

    await db.insert(empfehlungen).values({
      werberId: p.werberId,
      geworbenerId: p.geworbenerId,
      code: normalisiereCode(p.code),
      status: "offen",
      betragRappen: BELOHNUNG_RAPPEN,
    });

    if (bonusTage > 0) {
      await db
        .update(athleteProfiles)
        .set({ probezeitBonusTage: bonusTage })
        .where(eq(athleteProfiles.userId, p.geworbenerId));
    }

    return {
      bonusTage,
      werberName: werber.name,
      grund: zahlt
        ? `${bonusTage} zusätzliche Probetage von ${werber.name}.`
        : "Empfehlung vermerkt — Bonustage gibt es, sobald dein Einladender selbst ein Abo hat.",
    };
  } catch (err) {
    console.error("[Empfehlung] Registrierung konnte nicht verbucht werden:", err);
    return nichts("Fehler bei der Verbuchung.");
  }
}

// ── DIE ERSTE ZAHLUNG DES GEWORBENEN ───────────────────────────────────────

/**
 * Vom Stripe-Webhook: der Geworbene hat zum ersten Mal ECHT bezahlt.
 *
 * Ausgeloest wird ausschliesslich von `invoice.paid` mit
 * `billing_reason === "subscription_create"` UND `amount_paid > 0` — nicht von
 * `checkout.session.completed`. Sonst wuerde ein 100-%-Gutschein (im Checkout
 * ist `allow_promotion_codes` an) eine Belohnung ausloesen, ohne dass ein
 * Franken geflossen ist.
 *
 * WIRFT NIE — der Webhook darf daran nicht scheitern.
 */
export async function merkeErsteZahlung(geworbenerId: string, jetzt = new Date()): Promise<void> {
  try {
    await db
      .update(empfehlungen)
      .set({ status: "faellig", ersteZahlungAm: jetzt, faelligAm: new Date(jetzt.getTime() + HALTEFRIST_TAGE * TAG_MS) })
      .where(and(eq(empfehlungen.geworbenerId, geworbenerId), eq(empfehlungen.status, "offen")));
  } catch (err) {
    console.error("[Empfehlung] erste Zahlung nicht verbucht:", err);
  }
}

// ── AUSSCHUETTEN ───────────────────────────────────────────────────────────

export type AusschuettungsBericht = {
  geprueft: number;
  ausgeschuettet: number;
  geparkt: number;
  abgelehnt: number;
  fehler: string[];
};

/**
 * Der Cron-Durchgang: faellige Belohnungen pruefen und ausschuetten.
 *
 * Reihenfolge der Pruefungen ist Absicht — erst die billigen, dann die, die
 * Stripe kosten.
 */
export async function schuetteFaelligeAus(jetzt = new Date()): Promise<AusschuettungsBericht> {
  const bericht: AusschuettungsBericht = { geprueft: 0, ausgeschuettet: 0, geparkt: 0, abgelehnt: 0, fehler: [] };
  const faellig = await db
    .select({
      id: empfehlungen.id,
      werberId: empfehlungen.werberId,
      geworbenerId: empfehlungen.geworbenerId,
      betragRappen: empfehlungen.betragRappen,
    })
    .from(empfehlungen)
    .where(and(eq(empfehlungen.status, "faellig"), isNotNull(empfehlungen.faelligAm), lte(empfehlungen.faelligAm, jetzt)))
    .limit(50);

  for (const e of faellig) {
    bericht.geprueft++;
    try {
      if (!e.werberId || !e.geworbenerId) {
        await ablehnen(e.id, "Konto geloescht.");
        bericht.abgelehnt++;
        continue;
      }
      // Hat der Geworbene inzwischen gekuendigt? Dann gibt es nichts.
      const [geworbener] = await db
        .select({ status: athleteProfiles.aboStatus, bis: athleteProfiles.aboBis, kuendigt: athleteProfiles.aboKuendigt })
        .from(athleteProfiles)
        .where(eq(athleteProfiles.userId, e.geworbenerId))
        .limit(1);
      if (!geworbener || !zahlenderKunde(geworbener) || geworbener.kuendigt) {
        await ablehnen(e.id, "Der Geworbene hat gekündigt oder zahlt nicht mehr.");
        bericht.abgelehnt++;
        continue;
      }
      // Deckel je Werber und Jahr.
      const seitJahr = new Date(jetzt.getTime() - 365 * TAG_MS);
      const [schon] = await db
        .select({ n: sql<number>`count(*)` })
        .from(empfehlungen)
        .where(
          and(
            eq(empfehlungen.werberId, e.werberId),
            eq(empfehlungen.status, "ausgeschuettet"),
            sql`${empfehlungen.ausgeschuettetAm} >= ${seitJahr}`,
          ),
        );
      if (Number(schon?.n ?? 0) >= MAX_BELOHNUNGEN_PRO_JAHR) {
        await ablehnen(e.id, `Obergrenze von ${MAX_BELOHNUNGEN_PRO_JAHR} Belohnungen im Jahr erreicht.`);
        bericht.abgelehnt++;
        continue;
      }

      const [werber] = await db
        .select({
          status: athleteProfiles.aboStatus,
          bis: athleteProfiles.aboBis,
          customerId: athleteProfiles.stripeCustomerId,
          guthaben: athleteProfiles.empfehlungsGuthabenRappen,
        })
        .from(athleteProfiles)
        .where(eq(athleteProfiles.userId, e.werberId))
        .limit(1);
      if (!werber) {
        await ablehnen(e.id, "Werber nicht gefunden.");
        bericht.abgelehnt++;
        continue;
      }

      // Werber zahlt noch nicht: die Belohnung wird GEPARKT statt verschenkt.
      // Sie wird beim Abschluss seines Abos verrechnet (siehe loeseGuthabenEin).
      if (!zahlenderKunde(werber) || !werber.customerId || !stripeKonfiguriert().ok) {
        await db
          .update(athleteProfiles)
          .set({ empfehlungsGuthabenRappen: (werber.guthaben ?? 0) + e.betragRappen })
          .where(eq(athleteProfiles.userId, e.werberId));
        await db
          .update(empfehlungen)
          .set({ status: "ausgeschuettet", ausgeschuettetAm: jetzt, grund: "Als Guthaben geparkt — wird beim Abo-Abschluss verrechnet." })
          .where(eq(empfehlungen.id, e.id));
        bericht.geparkt++;
        continue;
      }

      const referenz = await schreibeGutschrift(werber.customerId, e.betragRappen, e.id);
      await db
        .update(empfehlungen)
        .set({ status: "ausgeschuettet", ausgeschuettetAm: jetzt, stripeReferenz: referenz })
        .where(eq(empfehlungen.id, e.id));
      bericht.ausgeschuettet++;
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      bericht.fehler.push(`${e.id}: ${text}`);
      console.error("[Empfehlung] Ausschuettung fehlgeschlagen:", e.id, text);
    }
  }
  return bericht;
}

async function ablehnen(id: string, grund: string): Promise<void> {
  await db.update(empfehlungen).set({ status: "abgelehnt", grund }).where(eq(empfehlungen.id, id));
}

/**
 * Die Gutschrift bei Stripe. Negativ = Guthaben (englische Doku; die deutsche
 * Fassung hat Kredit und Debit an dieser Stelle vertauscht).
 */
async function schreibeGutschrift(customerId: string, rappen: number, empfehlungId: string): Promise<string> {
  const tx = await stripeClient().customers.createBalanceTransaction(
    customerId,
    {
      amount: -rappen,
      currency: "chf",
      description: "Empfehlungsprämie Sniixx",
      metadata: { empfehlung: empfehlungId },
    },
    // Idempotent je Empfehlung: bricht die Verbindung NACH Stripes Buchung
    // ab, wiederholt der naechste Lauf den Aufruf — und Stripe liefert dann
    // dieselbe Transaktion zurueck, statt die Praemie zweimal gutzuschreiben.
    { idempotencyKey: `empfehlung-${empfehlungId}-gutschrift` },
  );
  return tx.id;
}

/**
 * Beim Abschluss eines Abos: geparktes Guthaben in eine echte Stripe-Gutschrift
 * verwandeln. Gibt die verrechneten Rappen zurueck.
 *
 * WIRFT NIE — schlaegt es fehl, bleibt das Guthaben stehen und der naechste
 * Versuch holt es nach. Lieber zweimal versuchen als einem Athleten seine
 * verdiente Praemie stillschweigend verlieren.
 */
export async function loeseGuthabenEin(userId: string, customerId: string): Promise<number> {
  try {
    if (!stripeKonfiguriert().ok) return 0;
    const [p] = await db
      .select({ guthaben: athleteProfiles.empfehlungsGuthabenRappen })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1);
    const offen = p?.guthaben ?? 0;
    if (offen <= 0) return 0;
    // Erst abbuchen, dann gutschreiben: schlaegt Stripe fehl, ist das Guthaben
    // noch da. Andersherum waere es weg und die Gutschrift ausgeblieben.
    const rows = await db
      .update(athleteProfiles)
      .set({ empfehlungsGuthabenRappen: 0 })
      .where(and(eq(athleteProfiles.userId, userId), eq(athleteProfiles.empfehlungsGuthabenRappen, offen)))
      .returning({ userId: athleteProfiles.userId });
    if (rows.length === 0) return 0; // jemand war schneller
    try {
      await schreibeGutschrift(customerId, offen, `guthaben:${userId}`);
      return offen;
    } catch (err) {
      // Zurueckbuchen, damit nichts verloren geht.
      await db
        .update(athleteProfiles)
        .set({ empfehlungsGuthabenRappen: sql`${athleteProfiles.empfehlungsGuthabenRappen} + ${offen}` })
        .where(eq(athleteProfiles.userId, userId));
      throw err;
    }
  } catch (err) {
    console.error("[Empfehlung] Guthaben nicht eingeloest:", err);
    return 0;
  }
}

// ── ZURUECKHOLEN ───────────────────────────────────────────────────────────

/**
 * Rueckerstattung oder Rueckbuchung beim Geworbenen: die Belohnung wieder
 * einziehen.
 *
 * EHRLICHE GRENZE: war das Guthaben bei Stripe bereits auf eine Rechnung
 * angewendet, ist es weg — Stripe kennt keine Ruecknahme einer verbrauchten
 * Gutschrift. Die Gegenbuchung erhoeht dann die naechste Rechnung.
 */
export async function holeZurueck(geworbenerId: string, grund: string, jetzt = new Date()): Promise<number> {
  let zahl = 0;
  try {
    const offen = await db
      .select({ id: empfehlungen.id, werberId: empfehlungen.werberId, betragRappen: empfehlungen.betragRappen, status: empfehlungen.status })
      .from(empfehlungen)
      .where(and(eq(empfehlungen.geworbenerId, geworbenerId), sql`${empfehlungen.status} in ('faellig','ausgeschuettet')`));
    for (const e of offen) {
      if (e.status === "ausgeschuettet" && e.werberId) {
        const [w] = await db
          .select({ customerId: athleteProfiles.stripeCustomerId, guthaben: athleteProfiles.empfehlungsGuthabenRappen })
          .from(athleteProfiles)
          .where(eq(athleteProfiles.userId, e.werberId))
          .limit(1);
        // Geparktes Guthaben zuerst abziehen — das kostet nichts und ist sicher.
        const geparkt = Math.min(w?.guthaben ?? 0, e.betragRappen);
        if (geparkt > 0) {
          await db
            .update(athleteProfiles)
            .set({ empfehlungsGuthabenRappen: sql`${athleteProfiles.empfehlungsGuthabenRappen} - ${geparkt}` })
            .where(eq(athleteProfiles.userId, e.werberId));
        }
        const rest = e.betragRappen - geparkt;
        if (rest > 0 && w?.customerId && stripeKonfiguriert().ok) {
          try {
            await stripeClient().customers.createBalanceTransaction(
              w.customerId,
              {
                amount: rest, // positiv = Belastung
                currency: "chf",
                description: "Rücknahme Empfehlungsprämie",
                metadata: { empfehlung: e.id, grund },
              },
              // Eine Rueckerstattung wird von Stripe bis zu drei Tage lang
              // wiederholt zugestellt — der Schluessel haelt die Gegenbuchung
              // je Empfehlung auf genau eine.
              { idempotencyKey: `empfehlung-${e.id}-rueckbuchung` },
            );
          } catch (err) {
            console.error("[Empfehlung] Gegenbuchung fehlgeschlagen:", e.id, err);
          }
        }
      }
      await db.update(empfehlungen).set({ status: "zurueckgeholt", grund, ausgeschuettetAm: jetzt }).where(eq(empfehlungen.id, e.id));
      zahl++;
    }
  } catch (err) {
    console.error("[Empfehlung] Ruecknahme fehlgeschlagen:", err);
  }
  return zahl;
}

// ── ANZEIGE ────────────────────────────────────────────────────────────────

export type EmpfehlungsUebersicht = {
  offeneCodes: string[];
  eingeloest: number;
  ausgeschuettet: number;
  wartend: number;
  guthabenRappen: number;
  darfCodeAnfordern: boolean;
};

export async function uebersicht(userId: string): Promise<EmpfehlungsUebersicht> {
  const [codes, stand, profil] = await Promise.all([
    meineCodes(userId),
    db
      .select({ status: empfehlungen.status, n: sql<number>`count(*)` })
      .from(empfehlungen)
      .where(eq(empfehlungen.werberId, userId))
      .groupBy(empfehlungen.status),
    db
      .select({ guthaben: athleteProfiles.empfehlungsGuthabenRappen })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1),
  ]);
  const zahl = (s: string) => Number(stand.find((r) => r.status === s)?.n ?? 0);
  const offeneCodes = codes.filter((c) => c.eingeloestAm == null).map((c) => c.code);
  return {
    offeneCodes,
    eingeloest: codes.filter((c) => c.eingeloestAm != null).length,
    ausgeschuettet: zahl("ausgeschuettet"),
    wartend: zahl("offen") + zahl("faellig"),
    guthabenRappen: profil[0]?.guthaben ?? 0,
    darfCodeAnfordern: offeneCodes.length < MAX_OFFENE_CODES,
  };
}
