// Datenschicht fuer Trainingspartner: Freundschaft, Verfuegbarkeit,
// Verabredung — und die EINE Ladefunktion fuer gemeinsame Termine, die
// Plansicht, Planung und Kontext benutzen (ladeGemeinsameTermine).
//
// Eigenes Modul statt lib/repo.ts (6'400 Zeilen), aber mit derselben Regel:
// jede Funktion nimmt die userId aus der Sitzung entgegen und prueft, dass die
// Zeile dem Athleten gehoert — eine Verabredung gehoert BEIDEN, also darf jeder
// der beiden sie sehen und aendern, sonst niemand.
//
// BEWUSST KEIN Import aus lib/plan.ts: plan.ts importiert dieses Modul (fuer
// das Overlay), und ein Zyklus liefert zur Laufzeit je nach Reihenfolge
// undefined statt der Funktion. Was einen Plan braucht (der Vergleich), liegt
// in lib/partner.ts.

import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  inviteCodes,
  partnerVerabredungen,
  partnerVerfuegbarkeit,
  trainingspartner,
  users,
  type PartnerVerabredungZeile,
  type PartnerVerfuegbarkeitZeile,
} from "@/db/schema";
import { vorname } from "./vorname";
import {
  loeseVerabredungen,
  termineImZeitraum,
  type GemeinsamerTermin,
  type GemeinsamTyp,
  type VerabredungStatus,
} from "./partnerTermine";
import type { Fenster } from "./partnerMatch";
import { ladeRunclubTermine } from "./runclubRepo";

/**
 * Obergrenze aktiver Freundschaften je Athlet (E8) — kein Sicherheits-,
 * sondern ein Rechenargument: der Vergleich laeuft ueber Freunde x angebotene
 * Tage, und diese Grenze haelt den Seitenaufbau berechenbar.
 */
export const MAX_FREUNDE = 20;

export type Partnerschaft = {
  id: string;
  partnerId: string;
  /** Vorname des Freundes — mehr zeigt die App nie. */
  partnerName: string;
  seit: Date;
  eingeladenVon: string;
  beendetAm: Date | null;
  beendetVon: string | null;
};

function sortiertesPaar(a: string, b: string): { aId: string; bId: string } {
  return a < b ? { aId: a, bId: b } : { aId: b, bId: a };
}

async function zeilen(userId: string): Promise<Partnerschaft[]> {
  const rows = await db
    .select({
      id: trainingspartner.id,
      aId: trainingspartner.aId,
      bId: trainingspartner.bId,
      seit: trainingspartner.seit,
      eingeladenVon: trainingspartner.eingeladenVon,
      beendetAm: trainingspartner.beendetAm,
      beendetVon: trainingspartner.beendetVon,
    })
    .from(trainingspartner)
    .where(or(eq(trainingspartner.aId, userId), eq(trainingspartner.bId, userId)))
    .orderBy(asc(trainingspartner.seit));
  if (rows.length === 0) return [];
  const andere = rows.map((r) => (r.aId === userId ? r.bId : r.aId));
  const namen = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, andere));
  const nameVon = new Map(namen.map((n) => [n.id, vorname(n.name) || "Partner"]));
  return rows.map((r) => {
    const partnerId = r.aId === userId ? r.bId : r.aId;
    return {
      id: r.id,
      partnerId,
      partnerName: nameVon.get(partnerId) ?? "Partner",
      seit: r.seit,
      eingeladenVon: r.eingeladenVon,
      beendetAm: r.beendetAm,
      beendetVon: r.beendetVon,
    };
  });
}

/**
 * Die Freunde eines Athleten: aktive, plus die vom ANDEREN beendeten (E6:
 * "nicht mehr verfuegbar", bis man sie selbst wegklickt). Was man selbst
 * beendet hat, ist fuer einen selbst sofort weg.
 */
export async function ladePartnerschaften(userId: string): Promise<{ aktive: Partnerschaft[]; beendete: Partnerschaft[] }> {
  const alle = await zeilen(userId);
  return {
    aktive: alle.filter((p) => !p.beendetAm),
    beendete: alle.filter((p) => p.beendetAm && p.beendetVon !== userId),
  };
}

/** Eine Freundschaft — nur, wenn der Athlet dazugehoert und sie aktiv ist. */
export async function ladePartnerschaft(userId: string, id: string): Promise<Partnerschaft | null> {
  const alle = await zeilen(userId);
  return alle.find((p) => p.id === id && !p.beendetAm) ?? null;
}

export async function zaehleAktiveFreunde(userId: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)` })
    .from(trainingspartner)
    .where(and(or(eq(trainingspartner.aId, userId), eq(trainingspartner.bId, userId)), isNull(trainingspartner.beendetAm)));
  return Number(r?.n ?? 0);
}

/**
 * Legt die Freundschaft an — oder belebt eine beendete wieder. Gibt die id
 * zurueck. Dieselbe Person auf beiden Seiten ist kein Paar.
 */
export async function legePartnerschaftAn(einladenderId: string, annehmenderId: string): Promise<string | null> {
  if (einladenderId === annehmenderId) return null;
  const paar = sortiertesPaar(einladenderId, annehmenderId);
  const [vorhanden] = await db
    .select({ id: trainingspartner.id, beendetAm: trainingspartner.beendetAm })
    .from(trainingspartner)
    .where(and(eq(trainingspartner.aId, paar.aId), eq(trainingspartner.bId, paar.bId)))
    .limit(1);
  if (vorhanden) {
    if (vorhanden.beendetAm) {
      await db
        .update(trainingspartner)
        .set({ beendetAm: null, beendetVon: null, seit: new Date(), eingeladenVon: einladenderId })
        .where(eq(trainingspartner.id, vorhanden.id));
    }
    return vorhanden.id;
  }
  const [row] = await db
    .insert(trainingspartner)
    .values({ ...paar, eingeladenVon: einladenderId })
    .returning({ id: trainingspartner.id });
  return row.id;
}

/**
 * Freund entfernen (E6). Hat der andere die Freundschaft schon beendet, ist
 * das der zweite Klick — dann ist die Zeile weg. Sonst bleibt sie mit
 * beendetAm stehen, bis der andere sie wegklickt. Kuenftige Verabredungen
 * verfallen mit; vergangene bleiben in der Historie, solange die Zeile steht.
 */
export async function beendePartnerschaft(userId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select({ aId: trainingspartner.aId, bId: trainingspartner.bId, beendetAm: trainingspartner.beendetAm, beendetVon: trainingspartner.beendetVon })
    .from(trainingspartner)
    .where(eq(trainingspartner.id, id))
    .limit(1);
  if (!row || (row.aId !== userId && row.bId !== userId)) return false;
  if (row.beendetAm && row.beendetVon !== userId) {
    await db.delete(trainingspartner).where(eq(trainingspartner.id, id));
    return true;
  }
  await db
    .update(trainingspartner)
    .set({ beendetAm: new Date(), beendetVon: userId })
    .where(eq(trainingspartner.id, id));
  // Kuenftige Verabredungen verfallen — vergangene bleiben in der Historie.
  const heute = new Date().toISOString().slice(0, 10);
  await db
    .delete(partnerVerabredungen)
    .where(
      and(
        eq(partnerVerabredungen.partnerschaftId, id),
        or(isNull(partnerVerabredungen.datum), sql`${partnerVerabredungen.datum} >= ${heute}`),
      ),
    );
  return true;
}

// ── VERFUEGBARKEIT ──────────────────────────────────────────────────────────

export async function ladeVerfuegbarkeit(userId: string): Promise<PartnerVerfuegbarkeitZeile[]> {
  return db
    .select()
    .from(partnerVerfuegbarkeit)
    .where(eq(partnerVerfuegbarkeit.userId, userId))
    .orderBy(asc(partnerVerfuegbarkeit.createdAt));
}

export async function addVerfuegbarkeit(
  userId: string,
  werte: { partnerschaftId?: string | null; weekdays: number[]; startTime?: string | null; endTime?: string | null },
): Promise<PartnerVerfuegbarkeitZeile> {
  const [row] = await db
    .insert(partnerVerfuegbarkeit)
    .values({
      userId,
      partnerschaftId: werte.partnerschaftId ?? null,
      weekdays: werte.weekdays,
      startTime: werte.startTime ?? null,
      endTime: werte.endTime ?? null,
    })
    .returning();
  return row;
}

/**
 * Die Verfuegbarkeit fuer einen Geltungsbereich (alle Freunde: null, oder eine
 * Freundschaft) auf EINE Angabe setzen — ersetzt, was dort stand.
 *
 * Die Seite zeigt je Bereich eine Wochenleiste und ein Zeitfenster, nicht
 * eine Liste von Regeln: "Mo, Mi, Fr, 17-21 Uhr" ist, was ein Athlet sagt.
 * `null` (oder keine Wochentage) loescht die Angabe des Bereichs — bei einer
 * Freundschaft gelten dann wieder die allgemeinen.
 */
export async function ersetzeVerfuegbarkeit(
  userId: string,
  partnerschaftId: string | null,
  werte: { weekdays: number[]; startTime?: string | null; endTime?: string | null } | null,
): Promise<void> {
  await db
    .delete(partnerVerfuegbarkeit)
    .where(
      and(
        eq(partnerVerfuegbarkeit.userId, userId),
        partnerschaftId ? eq(partnerVerfuegbarkeit.partnerschaftId, partnerschaftId) : isNull(partnerVerfuegbarkeit.partnerschaftId),
      ),
    );
  if (!werte || werte.weekdays.length === 0) return;
  await addVerfuegbarkeit(userId, { partnerschaftId, ...werte });
}

export async function deleteVerfuegbarkeit(userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(partnerVerfuegbarkeit)
    .where(and(eq(partnerVerfuegbarkeit.userId, userId), eq(partnerVerfuegbarkeit.id, id)))
    .returning({ id: partnerVerfuegbarkeit.id });
  return rows.length > 0;
}

/**
 * Was ein Athlet fuer EINE Freundschaft anbietet: die Angaben nur fuer diesen
 * Freund, sonst die allgemeinen. Fuer den Vergleich (lib/partner.ts) — und
 * die Datenschutzgrenze: nur diese Tage werden ueber ihn ausgewertet.
 */
export function fensterFuer(zeilen: PartnerVerfuegbarkeitZeile[], partnerschaftId: string): Fenster[] {
  const speziell = zeilen.filter((z) => z.partnerschaftId === partnerschaftId);
  const quelle = speziell.length > 0 ? speziell : zeilen.filter((z) => !z.partnerschaftId);
  return quelle.map((z) => ({ weekdays: z.weekdays, startTime: z.startTime, endTime: z.endTime }));
}

// ── VERABREDUNGEN ───────────────────────────────────────────────────────────

/** Die Zeilen aller genannten Freundschaften — Regeln, Einzeltermine, Ausnahmen. */
export async function ladeVerabredungen(partnerschaftIds: string[]): Promise<PartnerVerabredungZeile[]> {
  if (partnerschaftIds.length === 0) return [];
  return db
    .select()
    .from(partnerVerabredungen)
    .where(inArray(partnerVerabredungen.partnerschaftId, partnerschaftIds))
    .orderBy(asc(partnerVerabredungen.createdAt));
}

export type NeueVerabredung =
  | { datum: string; weekdays?: null; startTime: string | null; dauerMin: number | null; typ: GemeinsamTyp }
  | { datum?: null; weekdays: number[]; startTime: string | null; dauerMin: number | null; typ: GemeinsamTyp };

/** Legt eine Verabredung an — der Athlet muss zur Freundschaft gehoeren. */
export async function addVerabredung(userId: string, partnerschaftId: string, v: NeueVerabredung): Promise<string | null> {
  const p = await ladePartnerschaft(userId, partnerschaftId);
  if (!p) return null;
  const [row] = await db
    .insert(partnerVerabredungen)
    .values({
      partnerschaftId,
      datum: v.datum ?? null,
      weekdays: v.weekdays ?? null,
      startTime: v.startTime,
      dauerMin: v.dauerMin,
      typ: v.typ,
      erstelltVon: userId,
    })
    .returning({ id: partnerVerabredungen.id });
  return row.id;
}

async function gehoertZu(userId: string, verabredungId: string): Promise<PartnerVerabredungZeile | null> {
  const [row] = await db.select().from(partnerVerabredungen).where(eq(partnerVerabredungen.id, verabredungId)).limit(1);
  if (!row) return null;
  const p = await ladePartnerschaft(userId, row.partnerschaftId);
  return p ? row : null;
}

/**
 * Loescht eine Verabredung (eine Regel nimmt ihre Ausnahmen mit, Cascade) und
 * gibt die geloeschte Zeile zurueck — der Aufrufer braucht ihr Datum bzw. ihre
 * Wochentage, um zu entscheiden, ob die Plaene neu gerechnet werden muessen.
 */
export async function deleteVerabredung(userId: string, id: string): Promise<PartnerVerabredungZeile | null> {
  const row = await gehoertZu(userId, id);
  if (!row) return null;
  await db.delete(partnerVerabredungen).where(eq(partnerVerabredungen.id, id));
  return row;
}

/**
 * Status an EINEM Tag setzen: gehalten / kleiner / abgesagt (E5 Fall B, 9).
 *
 * Bei einer Regel entsteht (oder wechselt) die Ausnahme-Zeile dieses Tages —
 * zwei Ausnahmen fuer denselben Tag waeren zwei Wahrheiten. Bei einem
 * Einzeltermin steht der Status auf der Zeile selbst. Kein Freitext.
 */
export async function setzeVerabredungStatus(
  userId: string,
  verabredungId: string,
  datum: string,
  status: VerabredungStatus,
): Promise<boolean> {
  const row = await gehoertZu(userId, verabredungId);
  if (!row) return false;
  const jetzt = new Date();
  if (row.datum && !row.regelId) {
    if (row.datum !== datum) return false;
    // "gehalten" aendert an der Einheit nichts — der Zeitstempel bleibt, sonst
    // hielte die Planpflege (planRefreshNeed) die Verabredung fuer neu und
    // baute in BEIDEN Konten einen bezahlten Neuaufbau, der nichts aendert.
    await db
      .update(partnerVerabredungen)
      .set({ status, statusVon: userId, ...(status === "gehalten" ? {} : { updatedAt: jetzt }) })
      .where(eq(partnerVerabredungen.id, verabredungId));
    return true;
  }
  // Eine Ausnahme wurde uebergeben? Dann gilt ihre Regel.
  const regelId = row.regelId ?? row.id;
  await db
    .delete(partnerVerabredungen)
    .where(and(eq(partnerVerabredungen.regelId, regelId), eq(partnerVerabredungen.datum, datum)));
  await db.insert(partnerVerabredungen).values({
    partnerschaftId: row.partnerschaftId,
    datum,
    regelId,
    status,
    statusVon: userId,
    erstelltVon: userId,
    typ: row.typ,
  });
  return true;
}

// ── DIE EINE LADEFUNKTION FUER GEMEINSAME TERMINE ───────────────────────────

/**
 * Alle gemeinsamen Termine eines Athleten in einem Zeitraum — Verabredungen
 * mit aktiven Freunden UND Clublaeufe, bei denen er dabei ist. Aufgeloest
 * ueber lib/partnerTermine.ts; das ist die Liste, die ladePlanSicht als
 * Overlay ueber den Plan legt und die Planung als feste Termine erzwingt.
 */
export async function ladeGemeinsameTermine(userId: string, vonIso: string, bisIso: string): Promise<GemeinsamerTermin[]> {
  const { aktive } = await ladePartnerschaften(userId);
  const namen = new Map(aktive.map((p) => [p.id, p.partnerName]));
  const [verabredungen, clubTermine] = await Promise.all([
    ladeVerabredungen(aktive.map((p) => p.id)),
    ladeRunclubTermine(userId, vonIso, bisIso),
  ]);
  const eigene = termineImZeitraum((d) => loeseVerabredungen(verabredungen, d, namen), vonIso, bisIso);
  return [...eigene, ...clubTermine].sort((a, b) =>
    a.datum !== b.datum ? (a.datum < b.datum ? -1 : 1) : (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"),
  );
}

// ── EINLADUNG ───────────────────────────────────────────────────────────────

export type PartnerEinladung = { code: string; vonId: string; vonName: string; createdAt: Date };

/** Der offene Partner-Code eines Athleten — oder null. */
export async function offenePartnerEinladung(userId: string): Promise<PartnerEinladung | null> {
  const [row] = await db
    .select({ code: inviteCodes.code, createdAt: inviteCodes.createdAt })
    .from(inviteCodes)
    .where(and(eq(inviteCodes.createdBy, userId), eq(inviteCodes.art, "partner"), isNull(inviteCodes.usedAt)))
    .orderBy(sql`${inviteCodes.createdAt} desc`)
    .limit(1);
  if (!row) return null;
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return { code: row.code, vonId: userId, vonName: vorname(u?.name) || "Ein Athlet", createdAt: row.createdAt };
}

/** Alte, nicht eingeloeste Partner-Codes des Athleten wegraeumen (vor einem neuen Link). */
export async function loescheOffenePartnerEinladungen(userId: string): Promise<void> {
  await db
    .delete(inviteCodes)
    .where(and(eq(inviteCodes.createdBy, userId), eq(inviteCodes.art, "partner"), isNull(inviteCodes.usedAt)));
}

/**
 * Eine Einladung lesen, OHNE sie einzuloesen — fuer die Annahme-Seite. Nur
 * ein unbenutzter Partner-Code mit lebendem Aussteller zaehlt; mehr als den
 * Vornamen des Ausstellers gibt es hier nicht.
 */
export async function lesePartnerEinladung(code: string): Promise<PartnerEinladung | null> {
  const [row] = await db
    .select({ code: inviteCodes.code, createdBy: inviteCodes.createdBy, createdAt: inviteCodes.createdAt, name: users.name })
    .from(inviteCodes)
    .innerJoin(users, eq(users.id, inviteCodes.createdBy))
    .where(and(eq(inviteCodes.code, code), eq(inviteCodes.art, "partner"), isNull(inviteCodes.usedAt)))
    .limit(1);
  if (!row || !row.createdBy) return null;
  return { code: row.code, vonId: row.createdBy, vonName: vorname(row.name) || "Ein Athlet", createdAt: row.createdAt };
}
