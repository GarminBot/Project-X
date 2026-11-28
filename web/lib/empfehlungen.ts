// Empfehlungsprogramm — wer wen geworben hat, und was daraus wird.
//
// ── DIE INVARIANTE, AN DER ALLES HAENGT ────────────────────────────────────
//
// Pro echter Zahlung darf hoechstens der Wert dieser Zahlung ausgeschuettet
// werden. Wer das verletzt, baut ein Geschaeft fuer Selbst-Empfehler: zweimal
// Gratistage fuer die Zahlung eines Monats, und zwei Mailadressen genuegen.
// Deshalb sind die beiden Belohnungen NICHT dasselbe, obwohl beide "15 Tage
// gratis" heissen (bis zum 28.11.2026 "ein Monat gratis", 30 Tage):
//
//   GEWORBENER  15 Tage gratis NACH seiner ersten Zahlung (seit dem
//               28.11.2026; vorher zusaetzliche Probetage bei der
//               Registrierung): die naechste Zahlung rueckt 15 Tage nach
//               hinten, beim Monatsabo 45 statt 30 Tage. Erst echtes Geld,
//               dann die Tage — wer vorher kuendigt, bekommt nichts.
//   WERBER      der Wert von 15 Tagen (ein halber Monatspreis), aber erst wenn
//               der Geworbene wirklich bezahlt hat. Gedeckt durch genau diese
//               Zahlung.
//
// Damit ist Selbst-Empfehlung ein Nullsummenspiel: ein Monatspreis rein, einer raus,
// plus der Aufwand, ein zweites Konto zu pflegen.
//
// ── WARUM DER GEWORBENEN-BONUS AM WERBER HAENGT ────────────────────────────
//
// Die Asymmetrie allein schliesst einen Weg nicht: als der Bonus noch die
// Probezeit verlaengerte, haette eine Kette aus neuen Mailadressen Konto an
// Konto gehaengt und nie gezahlt. Deshalb gibt es den Bonus NUR, wenn der
// Werber selbst schon zahlt — eine Kette aus Wegwerfkonten bricht damit am
// ersten Glied ab. Seit er erst nach der ersten Zahlung kommt, ist die Kette
// teurer; die Bedingung bleibt, geprueft bei dieser Zahlung. Werben darf trotzdem jeder ab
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
// Rechnung angewendet, der Rest bleibt stehen. Deshalb heisst "15 Tage" fuer
// den Werber ein Betrag (belohnungRappen), keine verschobene Rechnung.
//
// ── SPEZIALCODES (seit dem 28.11.2026) ─────────────────────────────────────
//
// Fynn, 28.11.2026: „nur für kjetil: wenn er jemand bringen kann und diese
// person dann auch ein abo abschliesst, bekommt er 30 tage und die andere
// person normal 15. er soll ein spezialcode erhalten: kjetil_250“.
//
// Ein Spezialcode gehoert EINER Person, angelegt vom Betreiber auf /admin
// (invite_codes.art SPEZIAL_ART, lib/invites.ts), und gilt mehrfach. Drei
// Abweichungen von der Empfehlung, alle bewusst:
//   1. Der Geworbene bekommt BONUS_TAGE, auch wenn der Werber selbst nicht
//      zahlt. Die Bedingung bricht Ketten aus Wegwerfkonten ab — einen
//      Spezialcode kann keine Kette erzeugen, nur der Betreiber.
//   2. Der Werber bekommt SPEZIAL_WERBER_TAGE (30) statt WERBER_TAGE.
//   3. Kein Jahresdeckel (MAX_BELOHNUNGEN_PRO_JAHR), und seine Praemien
//      zaehlen nicht gegen den Deckel seiner gewoehnlichen Einladungen —
//      ausdruecklich so gewollt (Fynn, 28.11.2026: „bei kjetil soll es auch
//      nicht auf 5 oder so begrenzt sein“). Jede Praemie ist durch die
//      Zahlung gedeckt, aus der sie kommt (die Invariante oben: 29 CHF
//      Guthaben fuer mindestens 29 CHF Zahlung).
// Sonst alles wie bei einer Empfehlung: erst die erste echte Zahlung, dann die
// Haltefrist, Ruecknahme bei Rueckerstattung, Guthaben geparkt, solange der
// Werber selbst nicht zahlt.

import { and, desc, eq, inArray, isNull, isNotNull, lte, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, empfehlungen, inviteCodes, marketingZahlungen, users } from "@/db/schema";
import { aboAktiv, aboPausiert, aboPauseGeplant, EINLADUNG_METADATUM, PREISE, type AboZustand } from "./abo";
import { erzeugeEinladung, normalisiereCode, SPEZIAL_ART } from "./invites";
import { stripeClient, stripeKonfiguriert } from "./stripe";

/**
 * Die Tage, die der Geworbene nach seiner ersten Zahlung dazubekommt.
 *
 * 15 seit dem 28.11.2026 (Fynn: „im moment bekommen beide parteien 30 tage.
 * das auf 15 tage kürzen“), vorher 30 — und seit demselben Tag nach der
 * ersten Zahlung (gewaehreEinladungsTage: die naechste Zahlung rueckt nach
 * hinten), nicht mehr als Probetage bei der Registrierung. Wer vorher kam,
 * behaelt seine Bonustage (athlete_profiles.probezeit_bonus_tage).
 * Getippt steht die Zahl nirgends (Waechter in tests/empfehlungen.test.mjs):
 * am 28.11. stand die 30 noch dreimal im Anmeldeformular und auf der Startseite.
 */
export const BONUS_TAGE = 15;

/**
 * Was der Werber bekommt, in Tagen — so viele wie der Geworbene.
 *
 * Gutgeschrieben als Guthaben bei Stripe (Abschnitt oben), also als Betrag:
 * der Wert dieser Tage im Monatsabo (belohnungRappen), bei 15 ein halber
 * Monatspreis. Bis zum 28.11.2026 ein ganzer ("ein Monat gratis").
 */
export const WERBER_TAGE = 15;

/** Was der Werber eines Spezialcodes je zahlender Empfehlung bekommt (Abschnitt oben). */
export const SPEZIAL_WERBER_TAGE = 30;

/** "Ein Monat gratis" waren 30 Tage — so rechnen Tage in einen Teil des Monatspreises um. */
const MONAT_TAGE = 30;

/**
 * Der Wert von `tage` Tagen Monatsabo in Rappen: 15 Tage 1450, 30 Tage ein
 * ganzer Monatspreis (2900). Aus PREISE gerechnet, nie getippt.
 */
export function belohnungRappen(tage: number): number {
  return Math.round((PREISE.monat.chf * 100 * tage) / MONAT_TAGE);
}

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
 * Was der Werber bekommt: der Wert von WERBER_TAGE Tagen, unabhaengig von
 * seinem Plan.
 *
 * Gespeichert wird der Betrag je Empfehlung, wenn der Geworbene sich
 * registriert (empfehlungen.betrag_rappen), und gutgeschrieben wird genau
 * dieser. Eine Empfehlung von vor dem Preiswechsel am 20.11.2026 behaelt
 * deshalb ihre 39 CHF, eine von vor dem 28.11.2026 ihren ganzen Monatspreis,
 * wie es damals in den AGB stand.
 */
export const BELOHNUNG_RAPPEN = belohnungRappen(WERBER_TAGE);

/** Die Praemie je zahlender Empfehlung ueber einen Spezialcode, gespeichert wie oben. */
export const SPEZIAL_BELOHNUNG_RAPPEN = belohnungRappen(SPEZIAL_WERBER_TAGE);

/** 1450 -> "14.50", 2900 -> "29" — wie die Website (site/lib/zahlen.ts chf). */
export function chfText(rappen: number): string {
  return rappen % 100 === 0 ? String(rappen / 100) : (rappen / 100).toFixed(2);
}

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
 * sind fuenf halbe Monatspreise Risiko (bis zum 20.11.2026: 195 CHF) und
 * stoeren in einem ehrlichen Freundeskreis nie. Fuer Spezialcodes gilt er
 * nicht (Abschnitt oben).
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
  /** Ob daraus eine Empfehlung wurde (eine Zeile in empfehlungen). */
  vermerkt: boolean;
  /** Fuer die Anzeige in der Einrichtung. */
  werberName: string | null;
  grund: string;
};

/**
 * Nach dem Anlegen des Kontos: aus einem eingeloesten Empfehlungscode eine
 * Empfehlung machen. Probetage gibt es dafuer seit dem 28.11.2026 keine mehr —
 * die Tage kommen nach der ersten Zahlung (gewaehreEinladungsTage).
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
  const nichts = (grund: string): RegistrierungsErgebnis => ({ vermerkt: false, werberName: null, grund });
  try {
    const spezial = p.art === SPEZIAL_ART;
    if ((p.art !== "empfehlung" && !spezial) || !p.werberId) return nichts("Kein Empfehlungscode — Betreiber-Einladung.");
    // Selbst-Empfehlung: dieselbe Person auf beiden Seiten. Kann bei uns nur
    // ueber zwei Konten passieren, und genau dann greift die Karten-Pruefung
    // spaeter — hier faellt nur der triviale Fall.
    if (p.werberId === p.geworbenerId) return nichts("Selbst-Empfehlung.");

    const [werber] = await db.select({ name: users.name }).from(users).where(eq(users.id, p.werberId)).limit(1);
    if (!werber) return nichts("Werber nicht gefunden.");

    await db.insert(empfehlungen).values({
      werberId: p.werberId,
      geworbenerId: p.geworbenerId,
      code: normalisiereCode(p.code),
      status: "offen",
      betragRappen: spezial ? SPEZIAL_BELOHNUNG_RAPPEN : BELOHNUNG_RAPPEN,
    });

    return {
      vermerkt: true,
      werberName: werber.name,
      grund: `Empfehlung von ${werber.name} vermerkt — ${BONUS_TAGE} Tage gratis nach der ersten Zahlung.`,
    };
  } catch (err) {
    console.error("[Empfehlung] Registrierung konnte nicht verbucht werden:", err);
    return nichts("Fehler bei der Verbuchung.");
  }
}

// ── DIE TAGE DES GEWORBENEN, NACH DER ERSTEN ZAHLUNG ─────────────────────
//
// Fynn, 28.11.2026: „die andere person soll die 15 tage erst bekommen wenn sie
// ein abo abgeschlossen hat nicht schon vorher“ und, per Rueckfrage
// entschieden: erst zahlen, dann 45 Tage. Die Probezeit bleibt 14 Tage, die
// Kasse rechnet nur die Resttage an (testphaseTage). Nach der ersten echten
// Zahlung rueckt die NAECHSTE Zahlung um BONUS_TAGE nach hinten: bei Stripe
// trial_end = Periodenende + 15 Tage, proration "none" — dieselbe Mechanik wie
// die Abo-Pause ("Zeit anhaengen", lib/stripe.ts setzeAboTestphase). Die
// Subscription steht dann bis zum neuen Zahltag auf "trialing", obwohl schon
// bezahlt ist: deshalb zaehlt werberZahlt eine Testphase nach echter Zahlung
// als zahlend, und die Ausschuettung prueft den Geworbenen mit aboAktiv.

export type EinladungsTage = { tage: number; werberName: string | null };

/** Echtes Coach-Geld dieses Kontos (marketing_zahlungen, seit Migration 0112). */
async function hatEchtBezahlt(userId: string): Promise<boolean> {
  const [z] = await db
    .select({ n: sql<number>`count(*)` })
    .from(marketingZahlungen)
    .where(
      and(
        eq(marketingZahlungen.zahlerId, userId),
        sql`${marketingZahlungen.betragRappen} > 0`,
        sql`${marketingZahlungen.art} <> 'erstattung'`,
        sql`(${marketingZahlungen.plan} is null or ${marketingZahlungen.plan} not like 'mcp-%')`,
      ),
    );
  return Number(z?.n ?? 0) > 0;
}

/**
 * Zahlt dieser Werber? Wie zahlenderKunde, und dazu eine Testphase NACH echter
 * Zahlung (seine eigenen Einladungstage oder eine Pause): dort ist bezahlt, nur
 * der naechste Zahltag liegt spaeter. Ohne das verloere ein Werber, der selbst
 * eingeladen wurde, 15 Tage lang seine Ketten-Freigabe.
 */
async function werberZahlt(userId: string, abo: { status: string | null; bis: Date | string | null }): Promise<boolean> {
  if (zahlenderKunde(abo)) return true;
  return abo.status === "trialing" && aboAktiv(abo) && (await hatEchtBezahlt(userId));
}

/**
 * Bekommt dieser Geworbene nach seiner ersten Zahlung Tage dazu — und von
 * wem? Fuer /abo VOR der ersten Zahlung (die Empfehlung steht noch "offen")
 * und fuer gewaehreEinladungsTage DANACH (`nachErsterZahlung`: die Empfehlung
 * ist gerade faellig geworden, die erste Zahlung liegt hoechstens
 * ERSTZAHLUNG_FENSTER_TAGE zurueck — so bekommt kein Bestandskunde die Tage
 * bei einer spaeteren Verlaengerung nachgeworfen).
 *
 * Keine, wer seine Tage schon als Probetage bei der Registrierung bekam (bis
 * zum 28.11.2026, probezeit_bonus_tage). Bei einer gewoehnlichen Einladung muss
 * der Werber JETZT selbst zahlen (die Ketten-Sperre oben), beim Spezialcode
 * nicht. WIRFT NIE — dann eben keine Tage.
 */
export async function einladungsTage(
  geworbenerId: string,
  opts: { nachErsterZahlung?: boolean; jetzt?: Date } = {},
): Promise<EinladungsTage> {
  const keine: EinladungsTage = { tage: 0, werberName: null };
  const jetzt = opts.jetzt ?? new Date();
  try {
    const [e] = await db
      .select({
        code: empfehlungen.code,
        werberId: empfehlungen.werberId,
        status: empfehlungen.status,
        ersteZahlungAm: empfehlungen.ersteZahlungAm,
        bonusSchon: athleteProfiles.probezeitBonusTage,
      })
      .from(empfehlungen)
      .innerJoin(athleteProfiles, eq(athleteProfiles.userId, empfehlungen.geworbenerId))
      .where(eq(empfehlungen.geworbenerId, geworbenerId))
      .limit(1);
    if (!e?.werberId || (e.bonusSchon ?? 0) > 0) return keine;
    if (opts.nachErsterZahlung) {
      const vor = e.ersteZahlungAm ? jetzt.getTime() - new Date(e.ersteZahlungAm).getTime() : Number.POSITIVE_INFINITY;
      if (e.status !== "faellig" || vor > ERSTZAHLUNG_FENSTER_TAGE * TAG_MS) return keine;
    } else if (e.status !== "offen") {
      return keine;
    }
    const [werber] = await db
      .select({ name: users.name, status: athleteProfiles.aboStatus, bis: athleteProfiles.aboBis })
      .from(users)
      .innerJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
      .where(eq(users.id, e.werberId))
      .limit(1);
    if (!werber) return keine;
    const spezial = (await spezialcodes()).has(e.code);
    if (!spezial && !(await werberZahlt(e.werberId, { status: werber.status, bis: werber.bis }))) return keine;
    return { tage: BONUS_TAGE, werberName: werber.name };
  } catch (err) {
    console.error("[Empfehlung] Einladungstage nicht bestimmbar:", err);
    return keine;
  }
}

/** So lange nach der ersten Zahlung darf der Webhook die Tage noch anhaengen (Stripe stellt bis zu 3 Tage lang erneut zu). */
const ERSTZAHLUNG_FENSTER_TAGE = 7;

/**
 * Ein neuer Zahltag mindestens so viele Tage hinter jetzt — sonst ist das
 * Periodenende nicht das einer frisch bezahlten Periode, und ein trial_end
 * darauf wuerde die bezahlte Zeit KUERZEN statt verlaengern.
 */
const MINDEST_RESTPERIODE_TAGE = 20;

export type Zahltagverschiebung = (p: { subscriptionId: string; neuerZahltag: Date; tage: number }) => Promise<void>;

/** Bei Stripe: trial_end auf den neuen Zahltag, ohne Verrechnung — die Tage sind geschenkt, nicht bezahlt. */
const verschiebeBeiStripe: Zahltagverschiebung = async ({ subscriptionId, neuerZahltag, tage }) => {
  await stripeClient().subscriptions.update(
    subscriptionId,
    {
      trial_end: Math.floor(neuerZahltag.getTime() / 1000),
      proration_behavior: "none",
      metadata: { [EINLADUNG_METADATUM]: String(tage) },
    },
    // Je Subscription EIN Mal: eine erneute Zustellung innert 24 h bekommt die alte Antwort.
    { idempotencyKey: `einladung-tage-${subscriptionId}` },
  );
};

/**
 * Vom Stripe-Webhook, direkt nach merkeErsteZahlung: die naechste Zahlung des
 * Geworbenen um seine Einladungstage nach hinten schieben.
 *
 * Nur wenn: das Metadatum fehlt (sonst haengen die Tage schon an — eine
 * erneute Zustellung tut nichts), das Abo nicht gekuendigt ist (wer geht,
 * bekommt nichts angehaengt) und keine Pause vereinbart ist (die rechnet mit
 * ihrem eigenen trial_end), das Periodenende eine frisch bezahlte Periode ist,
 * und einladungsTage sie nach der ersten Zahlung gewaehrt.
 *
 * WIRFT bei einem Stripe-Fehler: dann scheitert der Webhook, Stripe stellt
 * das Ereignis erneut zu, und der naechste Versuch holt es nach.
 */
export async function gewaehreEinladungsTage(
  geworbenerId: string,
  abo: AboZustand,
  schonAngehaengt: boolean,
  jetzt: Date = new Date(),
  verschiebe: Zahltagverschiebung = verschiebeBeiStripe,
): Promise<string> {
  if (schonAngehaengt) return "Einladungstage hängen schon an";
  if (!abo.subscriptionId || abo.kuendigt || aboPausiert(abo, jetzt) || aboPauseGeplant(abo, jetzt)) return "keine Einladungstage (gekündigt oder Pause)";
  const bis = abo.bis ? new Date(abo.bis) : null;
  if (!bis || !Number.isFinite(bis.getTime()) || bis.getTime() - jetzt.getTime() < MINDEST_RESTPERIODE_TAGE * TAG_MS) {
    return "keine Einladungstage (Periodenende unklar)";
  }
  const anspruch = await einladungsTage(geworbenerId, { nachErsterZahlung: true, jetzt });
  if (anspruch.tage <= 0) return "keine Einladungstage";
  if (verschiebe === verschiebeBeiStripe && !stripeKonfiguriert().ok) return "keine Einladungstage (Stripe nicht eingerichtet)";
  const neuerZahltag = new Date(bis.getTime() + anspruch.tage * TAG_MS);
  await verschiebe({ subscriptionId: abo.subscriptionId, neuerZahltag, tage: anspruch.tage });
  return `${anspruch.tage} Einladungstage angehängt, nächste Zahlung ${neuerZahltag.toISOString().slice(0, 10)}`;
}

// ── DIE ERSTE ZAHLUNG DES GEWORBENEN ───────────────────────────────────────

/**
 * Vom Stripe-Webhook: der Geworbene hat zum ersten Mal ECHT bezahlt.
 *
 * Ausgeloest von `invoice.paid` mit `amount_paid > 0` (istEchteZahlung,
 * lib/stripeWebhook.ts), nicht von `checkout.session.completed` — und nicht
 * mehr nur bei "subscription_create": nach einer angerechneten Testphase kommt
 * das erste Geld mit "subscription_cycle" (bis zum 28.11.2026 ging es so
 * verloren). Ein 100-%-Gutschein loest nichts aus, es floss kein Franken.
 *
 * DIE ERSTE ZAHLUNG ZAEHLT: nur eine noch OFFENE Empfehlung wird faellig. Jede
 * weitere Rechnung findet keine mehr, die Haltefrist beginnt also an der
 * ersten Zahlung und wird von keiner Verlaengerung verschoben.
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

/**
 * Holt erste Zahlungen nach, die der Webhook nicht erkannt hat.
 *
 * Bis zum 28.11.2026 zaehlte nur "subscription_create" (istEchteZahlung,
 * lib/stripeWebhook.ts): wer waehrend der Probezeit abschloss, zahlte zuerst
 * 0 CHF und danach mit "subscription_cycle", und seine Empfehlung blieb
 * "offen". Jede echte Zahlung steht aber in marketing_zahlungen (seit
 * Migration 0112, zahlungAusRechnung): eine offene Empfehlung, deren
 * Geworbener dort nach seiner Registrierung mit einer Coach-Zahlung steht,
 * wird faellig — gerechnet ab dieser ersten Zahlung, wie im Webhook. Ob er noch
 * zahlt, prueft die Ausschuettung wie immer (gekuendigt oder zurueckerstattet:
 * abgelehnt). Laeuft vor jeder Ausschuettung, faengt also auch einen
 * verlorenen Webhook auf. Gibt die Zahl der nachgeholten Empfehlungen zurueck.
 */
export async function holeErsteZahlungenNach(): Promise<number> {
  const r = await db.execute(sql`
    with erste as (
      select e.id, min(z.bezahlt_am) as am
        from empfehlungen e
        join marketing_zahlungen z on z.zahler_id = e.geworbener_id
       where e.status = 'offen'
         and z.betrag_rappen > 0
         and z.art <> 'erstattung'
         and (z.plan is null or z.plan not like 'mcp-%')
         and z.bezahlt_am >= e.created_at
       group by e.id
    )
    update empfehlungen e
       set status = 'faellig',
           erste_zahlung_am = erste.am,
           faellig_am = erste.am + (${HALTEFRIST_TAGE}::int * interval '1 day')
      from erste
     where e.id = erste.id
       and e.status = 'offen'
    returning e.id`);
  return r.rows.length;
}

// ── AUSSCHUETTEN ───────────────────────────────────────────────────────────

export type AusschuettungsBericht = {
  /** Erste Zahlungen, die der Webhook nicht erkannt hatte (holeErsteZahlungenNach). */
  nachgeholt: number;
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
  const bericht: AusschuettungsBericht = { nachgeholt: 0, geprueft: 0, ausgeschuettet: 0, geparkt: 0, abgelehnt: 0, fehler: [] };
  try {
    bericht.nachgeholt = await holeErsteZahlungenNach();
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    bericht.fehler.push(`nachholen: ${text}`);
    console.error("[Empfehlung] erste Zahlungen nicht nachgeholt:", text);
  }
  const faellig = await db
    .select({
      id: empfehlungen.id,
      werberId: empfehlungen.werberId,
      geworbenerId: empfehlungen.geworbenerId,
      betragRappen: empfehlungen.betragRappen,
      code: empfehlungen.code,
    })
    .from(empfehlungen)
    .where(and(eq(empfehlungen.status, "faellig"), isNotNull(empfehlungen.faelligAm), lte(empfehlungen.faelligAm, jetzt)))
    .limit(50);
  if (faellig.length === 0) return bericht;
  // Fuer Spezialcodes gilt kein Jahresdeckel (Abschnitt oben). Auch beendete
  // zaehlen: was unter ihnen registriert wurde, laeuft weiter wie vereinbart.
  const spezial = await spezialcodes();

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
      // aboAktiv statt zahlenderKunde: er HAT bezahlt (sonst stuende die
      // Empfehlung nicht auf faellig), und in seinen Einladungstagen oder einer
      // Pause steht das Abo auf "trialing".
      if (!geworbener || !aboAktiv(geworbener) || geworbener.kuendigt) {
        await ablehnen(e.id, "Der Geworbene hat gekündigt oder zahlt nicht mehr.");
        bericht.abgelehnt++;
        continue;
      }
      // Deckel je Werber und Jahr — nur fuer gewoehnliche Empfehlungen, und
      // nur sie zaehlen dagegen.
      if (!spezial.has(e.code)) {
        const seitJahr = new Date(jetzt.getTime() - 365 * TAG_MS);
        const [schon] = await db
          .select({ n: sql<number>`count(*)` })
          .from(empfehlungen)
          .where(
            and(
              eq(empfehlungen.werberId, e.werberId),
              eq(empfehlungen.status, "ausgeschuettet"),
              sql`${empfehlungen.ausgeschuettetAm} >= ${seitJahr}`,
              spezial.size > 0 ? notInArray(empfehlungen.code, [...spezial]) : undefined,
            ),
          );
        if (Number(schon?.n ?? 0) >= MAX_BELOHNUNGEN_PRO_JAHR) {
          await ablehnen(e.id, `Obergrenze von ${MAX_BELOHNUNGEN_PRO_JAHR} Belohnungen im Jahr erreicht.`);
          bericht.abgelehnt++;
          continue;
        }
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
      if (!(await werberZahlt(e.werberId, werber)) || !werber.customerId || !stripeKonfiguriert().ok) {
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

/** Alle Spezialcodes, auch beendete — es sind eine Handvoll. */
async function spezialcodes(): Promise<Set<string>> {
  const rows = await db.select({ code: inviteCodes.code }).from(inviteCodes).where(eq(inviteCodes.art, SPEZIAL_ART));
  return new Set(rows.map((r) => r.code));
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

export type SpezialcodeStand = {
  code: string;
  /** Wem er gehoert — null, wenn das Konto geloescht ist. */
  werberId: string | null;
  werberName: string | null;
  /** Nicht beendet, und es gibt das Konto noch (wie in loeseEinladungEin). */
  aktiv: boolean;
  /** Konten, die sich damit registriert haben. */
  anmeldungen: number;
  /** Davon haben bezahlt: die Haltefrist laeuft, oder die Praemie ist gutgeschrieben. */
  bezahlt: number;
  /** Praemien gutgeschrieben (bei Stripe oder als Guthaben geparkt). */
  gutgeschrieben: number;
};

/**
 * Die Spezialcodes mit ihren Zahlen — alle fuer /admin, mit `werberId` nur die
 * aktiven dieser Person fuer /abo.
 */
export async function spezialcodeStand(werberId?: string): Promise<SpezialcodeStand[]> {
  const codes = await db
    .select({ code: inviteCodes.code, werberId: inviteCodes.createdBy, werberName: users.name, beendet: inviteCodes.usedAt })
    .from(inviteCodes)
    .leftJoin(users, eq(users.id, inviteCodes.createdBy))
    .where(
      werberId
        ? and(eq(inviteCodes.art, SPEZIAL_ART), eq(inviteCodes.createdBy, werberId), isNull(inviteCodes.usedAt))
        : eq(inviteCodes.art, SPEZIAL_ART),
    )
    .orderBy(desc(inviteCodes.createdAt));
  if (codes.length === 0) return [];
  const stand = await db
    .select({ code: empfehlungen.code, status: empfehlungen.status, n: sql<number>`count(*)` })
    .from(empfehlungen)
    .where(inArray(empfehlungen.code, codes.map((c) => c.code)))
    .groupBy(empfehlungen.code, empfehlungen.status);
  const zahl = (code: string, status: string[]) =>
    stand.filter((s) => s.code === code && status.includes(s.status)).reduce((summe, s) => summe + Number(s.n), 0);
  return codes.map((c) => ({
    code: c.code,
    werberId: c.werberId,
    werberName: c.werberName,
    aktiv: c.beendet == null && c.werberId != null,
    anmeldungen: zahl(c.code, ["offen", "faellig", "ausgeschuettet", "abgelehnt", "zurueckgeholt"]),
    bezahlt: zahl(c.code, ["faellig", "ausgeschuettet"]),
    gutgeschrieben: zahl(c.code, ["ausgeschuettet"]),
  }));
}

export type EmpfehlungsUebersicht = {
  offeneCodes: string[];
  eingeloest: number;
  ausgeschuettet: number;
  wartend: number;
  guthabenRappen: number;
  darfCodeAnfordern: boolean;
  /** Die aktiven Spezialcodes dieser Person — meist keiner. */
  spezialcodes: SpezialcodeStand[];
};

export async function uebersicht(userId: string): Promise<EmpfehlungsUebersicht> {
  const [codes, stand, profil, spezialcodes] = await Promise.all([
    meineCodes(userId),
    // Nur die gewoehnlichen Einladungen: die Zahlen stehen auf /abo neben
    // „eingelöst“, und ein Spezialcode zeigt seine eigenen.
    db
      .select({ status: empfehlungen.status, n: sql<number>`count(*)` })
      .from(empfehlungen)
      .where(
        and(
          eq(empfehlungen.werberId, userId),
          notInArray(empfehlungen.code, db.select({ code: inviteCodes.code }).from(inviteCodes).where(eq(inviteCodes.art, SPEZIAL_ART))),
        ),
      )
      .groupBy(empfehlungen.status),
    db
      .select({ guthaben: athleteProfiles.empfehlungsGuthabenRappen })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1),
    spezialcodeStand(userId),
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
    spezialcodes,
  };
}
