// Die Datenbank-Seite von /admin/marketing/finanzen: die Zahlen lesen
// (gerechnet wird in lib/finanzen.ts) und die eigenen Buchungen schreiben —
// die Server-Aktionen (lib/finanzenActions.ts) pruefen nur und rufen hierher.
//
// ── NUR FUER DEN BETREIBER ─────────────────────────────────────────────────
//
// Anders als lib/marketing/kennzahlenLaden.ts traegt diese Datei NAMEN: wer
// bezahlt hat und was jedes Konto an Modellen kostet. Das ist Buchfuehrung
// fuer die Seite und den CSV-Export des Inhabers. Nichts davon geht an eine
// Marketing-Rolle oder ein Modell — tests/finanzen.test.mjs prueft, dass
// lib/marketing/ diese Datei nicht laedt.
//
// ── WAS ZAEHLT ─────────────────────────────────────────────────────────────
//
// Jede echte Geldbewegung, auch von Betreiber- und Familienkonten: anders als
// die Kennzahlen des Marketings (dort verfaelschten sie die Quoten) ist hier
// jeder Franken ein Franken. Abo-Zahlungen stehen seit dem Start der
// Marketing-Zentrale (09.10.2026) in marketing_zahlungen; Modellkosten eines
// geloeschten Kontos sind mit dem Konto weg (api_usage kaskadiert).
//
// Datumswerte kommen aus JavaScript (jetzt), nie aus SQL-now(): die
// Bildserie stellt die Uhr der App um (CLAUDE.md).

import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsage, athleteProfiles, finanzBuchungen, marketingKosten, marketingZahlungen, users } from "@/db/schema";
import { aboAktiv } from "./abo";
import {
  alleBuchungen,
  erstesDatum,
  laufendeAbos,
  laufendeFixkosten,
  letzteMonate,
  monatsUebersicht,
  summen,
  zeitraumAus,
  type Buchung,
  type EigenePosten,
  type Kurse,
  type MonatsZeile,
  type NeuerPosten,
  type Rhythmus,
  type Richtung,
  type Summen,
  type VerbrauchRoh,
  type Waehrung,
  type WerbungRoh,
  type ZahlungRoh,
  type Zeitraum,
} from "./finanzen";
import { ladeEinstellungen } from "./marketing/einstellungen";
import { istRolle, ROLLE_VON } from "./marketing/rollen";
import { dayRangeZurich, zurichDayKey } from "./time";

/** Das Etikett der Marketing-Rollen in api_usage — derselbe Text wie MARKETING_LABEL_PRAEFIX in kennzahlenLaden.ts (dort mit der Bilanz verdrahtet). */
const AGENTEN_PRAEFIX = "marketing:";
const WHATSAPP_LABEL = "whatsapp_vorlage";
/** Wie viele Monate die Uebersicht zeigt. */
export const UEBERSICHT_MONATE = 12;

/** Fehlt die Tabelle noch (Migration 0118 nicht angewendet)? Dann zeigt die Seite alles andere und sagt es. */
export function istFehlendeTabelle(err: unknown): boolean {
  const code = (e: unknown) => (e && typeof e === "object" && "code" in e ? (e as { code?: unknown }).code : undefined);
  const cause = err && typeof err === "object" && "cause" in err ? (err as { cause?: unknown }).cause : undefined;
  return code(err) === "42P01" || code(cause) === "42P01";
}

export async function ladeEigenePosten(): Promise<EigenePosten[]> {
  const rows = await db.select().from(finanzBuchungen).orderBy(asc(finanzBuchungen.datum), asc(finanzBuchungen.createdAt));
  return rows.map((r) => ({
    id: r.id,
    richtung: r.richtung as Richtung,
    name: r.name,
    kategorie: r.kategorie,
    betragRappen: r.betragRappen,
    waehrung: r.waehrung as Waehrung,
    rhythmus: r.rhythmus as Rhythmus,
    datum: r.datum,
    bis: r.bis,
    notiz: r.notiz,
  }));
}

async function ladeZahlungen(seit: Date | null): Promise<ZahlungRoh[]> {
  const rows = await db
    .select({
      id: marketingZahlungen.id,
      bezahltAm: marketingZahlungen.bezahltAm,
      name: users.name,
      art: marketingZahlungen.art,
      plan: marketingZahlungen.plan,
      betragRappen: marketingZahlungen.betragRappen,
      waehrung: marketingZahlungen.waehrung,
      kanal: marketingZahlungen.kanal,
    })
    .from(marketingZahlungen)
    .leftJoin(users, sql`${users.id} = ${marketingZahlungen.zahlerId}`)
    .where(seit ? gte(marketingZahlungen.bezahltAm, seit) : undefined);
  return rows.map((r) => ({
    id: r.id,
    datum: zurichDayKey(r.bezahltAm),
    name: r.name ?? null,
    art: r.art,
    plan: r.plan,
    betragRappen: r.betragRappen,
    waehrung: r.waehrung,
    kanal: r.kanal,
  }));
}

/**
 * api_usage je Zuercher Monat: der Coach je Konto, die Agenten je Rolle,
 * WhatsApp gesamt. EINE gruppierte Abfrage — die Tabelle waechst mit jedem
 * Aufruf, die Seite liest nur Summen.
 */
async function ladeVerbrauch(seit: Date | null): Promise<VerbrauchRoh[]> {
  const ortszeit = sql`(${apiUsage.createdAt} at time zone 'Europe/Zurich')`;
  const istAgent = sql`${apiUsage.label} like ${`${AGENTEN_PRAEFIX}%`}`;
  const istWhatsapp = sql`${apiUsage.label} = ${WHATSAPP_LABEL}`;
  const rows = await db
    .select({
      monat: sql<string>`to_char(${ortszeit}, 'YYYY-MM')`,
      art: sql<string>`case when ${istAgent} then 'agenten' when ${istWhatsapp} then 'whatsapp' else 'modelle' end`,
      wer: sql<string>`case when ${istAgent} then substr(${apiUsage.label}, ${AGENTEN_PRAEFIX.length + 1}) when ${istWhatsapp} then 'alle' else ${apiUsage.userId}::text end`,
      usd: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)`,
      aufrufe: sql<number>`count(*)`,
      letzterTag: sql<string>`to_char(max(${ortszeit}), 'YYYY-MM-DD')`,
    })
    .from(apiUsage)
    .where(seit ? gte(apiUsage.createdAt, seit) : undefined)
    .groupBy(sql`1`, sql`2`, sql`3`);
  const kontoIds = [...new Set(rows.filter((r) => r.art === "modelle").map((r) => r.wer))];
  const namen = new Map<string, string>();
  if (kontoIds.length) {
    for (const u of await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, kontoIds))) namen.set(u.id, u.name);
  }
  return rows.map((r) => {
    const art = r.art as VerbrauchRoh["art"];
    const name = art === "modelle" ? namen.get(r.wer) ?? "Gelöschtes Konto" : art === "agenten" ? (istRolle(r.wer) ? ROLLE_VON[r.wer].name : r.wer) : "alle Konten";
    return { monat: r.monat, art, wer: r.wer, name, usd: Number(r.usd), aufrufe: Number(r.aufrufe), letzterTag: r.letzterTag };
  });
}

async function ladeWerbung(seit: string | null): Promise<WerbungRoh[]> {
  const rows = await db
    .select({
      datum: marketingKosten.datum,
      plattform: marketingKosten.plattform,
      kampagneId: marketingKosten.kampagneId,
      kampagneName: marketingKosten.kampagneName,
      kostenRappen: marketingKosten.kostenRappen,
      klicks: marketingKosten.klicks,
    })
    .from(marketingKosten)
    .where(seit ? gte(marketingKosten.datum, seit) : undefined);
  return rows;
}

async function ladeAbos(jetzt: Date) {
  const rows = await db
    .select({ status: athleteProfiles.aboStatus, bis: athleteProfiles.aboBis, plan: athleteProfiles.aboPlan, kuendigt: athleteProfiles.aboKuendigt })
    .from(athleteProfiles)
    .where(and(isNotNull(athleteProfiles.aboStatus), isNotNull(athleteProfiles.aboPlan)));
  return rows.map((r) => ({ status: r.status, plan: r.plan, kuendigt: r.kuendigt, aktiv: aboAktiv({ status: r.status, bis: r.bis }, jetzt) }));
}

export type FinanzLage = {
  heute: string;
  zeitraum: Zeitraum;
  kurse: Kurse;
  /** Die Buchungen im gewaehlten Zeitraum, neueste zuerst. */
  buchungen: Buchung[];
  summen: Summen;
  /** Die letzten zwoelf Monate, aeltester zuerst. */
  monate: MonatsZeile[];
  fixkosten: { rappenJeMonat: number; posten: number };
  abos: { anzahl: number; gekuendigt: number; rappenJeMonat: number };
  /** Alle eigenen Buchungen, fuer die Verwaltung — leer, wenn die Tabelle fehlt. */
  eigene: EigenePosten[];
  /** Migration 0118 ist (noch) nicht angewendet: eigene Buchungen gehen nicht. */
  eigeneFehlt: boolean;
  /** Jahre mit irgendeiner Buchung, neuestes zuerst — fuer die Zeitraum-Knoepfe. */
  jahre: string[];
};

export async function ladeFinanzen(p: { zeitraum?: string | null; jetzt?: Date } = {}): Promise<FinanzLage> {
  const jetzt = p.jetzt ?? new Date();
  const heute = zurichDayKey(jetzt);
  const monateListe = letzteMonate(heute, UEBERSICHT_MONATE);
  // "alles" braucht den ersten Tag — der steht erst nach dem Lesen fest, also
  // wird dann ohne Untergrenze gelesen. Sonst ab dem frueheren Anfang von
  // Zeitraum und Uebersicht, ganze Zuercher Monate (die Monatssummen der
  // Modelle sollen nicht mitten im Monat beginnen).
  const vorlaeufig = zeitraumAus(p.zeitraum, heute, null);
  const allesLesen = (p.zeitraum ?? "").trim() === "alles";
  const seitTag = allesLesen ? null : [vorlaeufig.von, `${monateListe[0]}-01`].reduce((a, b) => (a < b ? a : b)).slice(0, 7) + "-01";
  const seit = seitTag ? dayRangeZurich(seitTag).start : null;

  const [einst, zahlungen, verbrauch, werbung, abos, eigeneErgebnis] = await Promise.all([
    ladeEinstellungen(),
    ladeZahlungen(seit),
    ladeVerbrauch(seit),
    ladeWerbung(seitTag),
    ladeAbos(jetzt),
    ladeEigenePosten().then(
      (eigene) => ({ eigene, fehlt: false }),
      (err) => {
        if (istFehlendeTabelle(err)) return { eigene: [] as EigenePosten[], fehlt: true };
        throw err;
      },
    ),
  ]);
  const kurse: Kurse = { usdChf: einst.usdChf, eurChf: einst.eurChf };
  const roh = { zahlungen, verbrauch, werbung, eigene: eigeneErgebnis.eigene };
  const erstes = erstesDatum(roh);
  const zeitraum = zeitraumAus(p.zeitraum, heute, erstes);
  const fensterVon = [zeitraum.von, `${monateListe[0]}-01`].reduce((a, b) => (a < b ? a : b));
  const alle = alleBuchungen(roh, kurse, fensterVon, heute);
  const imZeitraum = alle.filter((b) => b.datum >= zeitraum.von && b.datum <= zeitraum.bis);
  const jahre: string[] = [];
  for (let j = Number(heute.slice(0, 4)); j >= Number((erstes ?? heute).slice(0, 4)); j--) jahre.push(String(j));
  return {
    heute,
    zeitraum,
    kurse,
    buchungen: imZeitraum,
    summen: summen(imZeitraum),
    monate: monatsUebersicht(alle, monateListe, heute),
    fixkosten: laufendeFixkosten(eigeneErgebnis.eigene, heute, kurse),
    abos: laufendeAbos(abos),
    eigene: eigeneErgebnis.eigene,
    eigeneFehlt: eigeneErgebnis.fehlt,
    jahre,
  };
}

// ── Schreiben (nur ueber die Server-Aktionen, nach requireAdmin) ───────────

export async function legeEigeneBuchungAn(p: NeuerPosten): Promise<string> {
  const [r] = await db.insert(finanzBuchungen).values(p).returning({ id: finanzBuchungen.id });
  return r.id;
}

/**
 * Eine wiederkehrende Buchung beenden: ab dem Tag NACH `bis` faellt sie nicht
 * mehr. Nur eine, die an diesem Tag noch laeuft — ein frueheres Ende wird nie
 * nach hinten geschoben, eine einmalige hat keins. Vor ihr erstes Datum laesst
 * die Datenbank das Ende nicht (bis >= datum): dann wirft der Aufruf.
 * Gibt den Namen zurueck, oder null, wenn keine Zeile passte.
 */
export async function beendeEigeneBuchung(id: string, bis: string): Promise<string | null> {
  const r = await db
    .update(finanzBuchungen)
    .set({ bis, updatedAt: new Date() })
    .where(and(eq(finanzBuchungen.id, id), ne(finanzBuchungen.rhythmus, "einmalig"), or(isNull(finanzBuchungen.bis), gt(finanzBuchungen.bis, bis))))
    .returning({ name: finanzBuchungen.name });
  return r[0]?.name ?? null;
}

/** Eine eigene Buchung ganz entfernen, auch aus den vergangenen Monaten. Gibt den Namen zurueck, oder null, wenn es sie nicht gab. */
export async function loescheEigeneBuchung(id: string): Promise<string | null> {
  const r = await db.delete(finanzBuchungen).where(eq(finanzBuchungen.id, id)).returning({ name: finanzBuchungen.name });
  return r[0]?.name ?? null;
}
