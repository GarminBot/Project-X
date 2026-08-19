// Einladungscodes — die Schranke vor der Registrierung.
//
// ── WARUM ES SIE BRAUCHT ───────────────────────────────────────────────────
// Die Registrierung war offen, und jedes neue Konto bekommt sofort ein eigenes
// Modellbudget. Das ist die groesste offene Kostenflanke des Projekts: die
// Ausgaben wachsen linear mit jedem Fremden, der sich anmeldet. Ein globales
// Kostenlimit deckelt den Schaden, aber es verhindert ihn nicht — und es
// trifft dann auch die echten Athleten.
//
// ── WARUM KEIN GEMEINSAMES GEHEIMNIS ───────────────────────────────────────
// Ein einziger Code fuer alle waere in einer Woche im Umlauf und liesse sich
// nicht zurueckziehen, ohne alle auszusperren. Ein Code pro Person ist
// einmalig einloesbar, einzeln widerrufbar, und auf /admin ist ablesbar, wer
// wen eingeladen hat.
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { inviteCodes } from "@/db/schema";

/**
 * Ist die Schranke ueberhaupt aktiv?
 *
 * Steht COACH_INVITE_REQUIRED auf "0", ist die Registrierung offen wie vorher.
 * BEWUSST STANDARDMAESSIG AN: der sichere Zustand soll der sein, den man
 * bekommt, wenn niemand etwas einstellt — die Umkehrung waere genau der
 * Fehler, den dieses Projekt bei den Uhr-Trainings schon einmal hatte
 * (Auto-Push-Vorgabe aus, aber niemand wusste davon).
 */
export function einladungNoetig(): boolean {
  return process.env.COACH_INVITE_REQUIRED !== "0";
}

/**
 * Lesbar, aber nicht ratbar: 8 Zeichen aus einem Alphabet ohne die Paare, die
 * man beim Abtippen verwechselt (0/O, 1/I/l). 32^8 ist mehr als genug fuer
 * einen Code, der ohnehin nur einmal gilt und einzeln widerrufbar ist.
 */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function neuerCode(): string {
  const b = randomBytes(8);
  return Array.from(b, (n) => ALPHABET[n % ALPHABET.length]).join("");
}

export async function erzeugeEinladung(adminId: string, notiz: string): Promise<string> {
  const code = neuerCode();
  await db.insert(inviteCodes).values({ code, notiz: notiz.trim() || null, createdBy: adminId });
  return code;
}

export type Einladung = {
  code: string;
  notiz: string | null;
  createdAt: Date;
  usedAt: Date | null;
  usedBy: string | null;
};

export async function listeEinladungen(): Promise<Einladung[]> {
  return db
    .select({
      code: inviteCodes.code,
      notiz: inviteCodes.notiz,
      createdAt: inviteCodes.createdAt,
      usedAt: inviteCodes.usedAt,
      usedBy: inviteCodes.usedBy,
    })
    .from(inviteCodes)
    .orderBy(desc(inviteCodes.createdAt))
    .limit(100);
}

/** Nur ein noch nicht eingeloester Code laesst sich zurueckziehen. */
export async function widerrufeEinladung(code: string): Promise<boolean> {
  const weg = await db
    .delete(inviteCodes)
    .where(and(eq(inviteCodes.code, code), isNull(inviteCodes.usedAt)))
    .returning({ code: inviteCodes.code });
  return weg.length > 0;
}

/**
 * Loest einen Code ein — ATOMAR.
 *
 * Das bedingte UPDATE ist der ganze Punkt: zwei gleichzeitige Registrierungen
 * mit demselben Code duerfen nicht beide durchkommen. Wer 0 Zeilen
 * zurueckbekommt, war zu spaet (oder der Code existiert nicht).
 *
 * `usedBy` wird erst NACH dem Anlegen des Kontos nachgetragen — zum Zeitpunkt
 * des Einloesens gibt es die Nutzer-Zeile noch nicht, und ein Fremdschluessel
 * auf nichts waere ein Fehler.
 */
export async function loeseEinladungEin(code: string): Promise<boolean> {
  const roh = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!roh) return false;
  const rows = await db
    .update(inviteCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(inviteCodes.code, roh), isNull(inviteCodes.usedAt)))
    .returning({ code: inviteCodes.code });
  return rows.length > 0;
}

/** Traegt nach dem Anlegen nach, wer den Code benutzt hat. */
export async function merkeEinloeser(code: string, userId: string): Promise<void> {
  try {
    const roh = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    await db.update(inviteCodes).set({ usedBy: userId }).where(eq(inviteCodes.code, roh));
  } catch (err) {
    // Reine Buchfuehrung — darf die Registrierung nicht scheitern lassen.
    console.warn("merkeEinloeser fehlgeschlagen:", err);
  }
}

/** Gibt einen Code wieder frei, wenn die Registrierung danach doch scheitert. */
export async function gibEinladungZurueck(code: string): Promise<void> {
  try {
    const roh = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    await db
      .update(inviteCodes)
      .set({ usedAt: null, usedBy: null })
      .where(and(eq(inviteCodes.code, roh), isNull(inviteCodes.usedBy)));
  } catch (err) {
    console.warn("gibEinladungZurueck fehlgeschlagen:", err);
  }
}

/** Wie viele Codes offen sind — fuer die Anzeige auf /admin. */
export async function offeneEinladungen(): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)` })
    .from(inviteCodes)
    .where(isNull(inviteCodes.usedAt));
  return Number(r?.n ?? 0);
}
