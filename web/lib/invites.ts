// Codes — bis zum 09.09.2026 die Schranke vor der Registrierung, seither der
// Traeger des Empfehlungsprogramms.
//
// ── WARUM KEIN GEMEINSAMES GEHEIMNIS ───────────────────────────────────────
// Ein einziger Code fuer alle waere in einer Woche im Umlauf und liesse sich
// nicht zurueckziehen, ohne alle auszusperren. Ein Code pro Person ist
// einmalig einloesbar, einzeln widerrufbar, und auf /admin ist ablesbar, wer
// wen geworben hat. Genau diese Einmaligkeit ist der Grund, warum ein Athlet
// KEINEN persoenlichen, beliebig oft einloesbaren Code bekommt: er fordert
// einen an, das System gibt einen einmaligen aus.
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { inviteCodes } from "@/db/schema";
import { aktionscodeLage } from "./aktionscodes";

// ── SEIT DEM 09.09.2026 IST DIE REGISTRIERUNG OFFEN ────────────────────────
//
// einladungNoetig() ist entfallen, und mit ihr COACH_INVITE_REQUIRED. Ein Code
// ist kein EINTRITT mehr, sondern ein BONUS: wer einen hat, bringt einen
// Empfehlungscode mit und bekommt zusaetzliche Probetage (lib/empfehlungen.ts).
// Wer keinen hat, registriert sich ganz normal.
//
// WAS DAMIT WEGFAELLT, offen benannt: die Einmaligkeit des Codes war der Grund,
// warum bei uns Massen-Fake-Konten, Sybil-Cluster und Ketten strukturell
// unmoeglich waren. Ohne Schranke ist die groesste Kostenflanke wieder offen —
// jedes neue Konto bekommt 14 Gratistage (bis zum 04.11.2026: 30). Was jetzt dagegen steht:
//   1. Die E-Mail-Bestaetigung (lib/mail.ts) — es braucht eine echte Adresse.
//   2. Die Drossel auf der Registrierung (SIGNUP_REGEL, 20 pro Stunde und IP, dazu 5 je Adresse).
//   3. Das Gesamtbudget (COACH_GESAMT_BUDGET_USD) als harter Deckel.
//   4. Der Bonus fuer Geworbene gilt NUR, wenn der Werber selbst bezahlt hat —
//      damit bricht eine Kette aus Wegwerfkonten am ersten Glied ab.
//
// Die Tabelle bleibt: sie traegt jetzt die Empfehlungscodes, und die
// Einmaligkeit je Code bleibt der Kern (ein Code, eine Einloesung, sichtbar
// auf /admin).

// ── SPEZIALCODES (seit dem 28.11.2026) ─────────────────────────────────────
//
// Die eine Ausnahme von der Einmaligkeit: einen Spezialcode gibt der
// Betreiber auf /admin EINER Person (Fynn, 28.11.2026, fuer Kjetil:
// „er soll ein spezialcode erhalten: kjetil_250“). Er gilt mehrfach, damit sie
// ihn weitersagen kann. `createdBy` ist die Person, der er gehoert (wie bei
// einer Empfehlung der Werber), nicht der Betreiber. `usedAt` bleibt leer,
// solange er gilt; gesetzt heisst BEENDET (beendeSpezialcode). Geloescht wird
// er nie: die Auszahlung liest an seiner Art ab, dass fuer seine Empfehlungen
// kein Jahresdeckel gilt (lib/empfehlungen.ts, Spezialcodes).

/** Die Art eines Spezialcodes in invite_codes.art. */
export const SPEZIAL_ART = "spezial";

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

/**
 * Legt einen Code an.
 *
 * `art` unterscheidet, wer ihn ausgegeben hat: "admin" (Betreiber, kein Bonus),
 * "empfehlung" (ein Athlet hat ihn angefordert — er loest die Belohnung aus)
 * oder "partner" (ein Athlet laedt einen Trainingspartner ein, lib/partner.ts —
 * kein Eintritt, kein Bonus, nur die Freundschaft). `createdBy` ist in allen
 * Faellen der Aussteller.
 */
export async function erzeugeEinladung(
  adminId: string,
  notiz: string,
  art: "admin" | "empfehlung" | "partner" = "admin",
): Promise<string> {
  const code = neuerCode();
  await db.insert(inviteCodes).values({ code, notiz: notiz.trim() || null, createdBy: adminId, art });
  return code;
}

export type Einladung = {
  code: string;
  /** "admin", "empfehlung", "partner" oder SPEZIAL_ART — /admin zeigt Spezialcodes fuer sich. */
  art: string;
  notiz: string | null;
  createdAt: Date;
  usedAt: Date | null;
  usedBy: string | null;
};

export async function listeEinladungen(): Promise<Einladung[]> {
  return db
    .select({
      code: inviteCodes.code,
      art: inviteCodes.art,
      notiz: inviteCodes.notiz,
      createdAt: inviteCodes.createdAt,
      usedAt: inviteCodes.usedAt,
      usedBy: inviteCodes.usedBy,
    })
    .from(inviteCodes)
    .orderBy(desc(inviteCodes.createdAt))
    .limit(100);
}

/**
 * Nur ein noch nicht eingeloester Code laesst sich zurueckziehen. Ein
 * Spezialcode nie — er wird beendet, nicht geloescht (beendeSpezialcode).
 */
export async function widerrufeEinladung(code: string): Promise<boolean> {
  const weg = await db
    .delete(inviteCodes)
    .where(and(eq(inviteCodes.code, code), isNull(inviteCodes.usedAt), ne(inviteCodes.art, SPEZIAL_ART)))
    .returning({ code: inviteCodes.code });
  return weg.length > 0;
}

export type EingeloesterCode = {
  code: string;
  /** Wer den Code ausgegeben hat — bei einer Empfehlung ist das der Werber. */
  createdBy: string | null;
  art: string;
};

/**
 * Loest einen Code ein — ATOMAR.
 *
 * Das bedingte UPDATE ist der ganze Punkt: zwei gleichzeitige Registrierungen
 * mit demselben Code duerfen nicht beide durchkommen. Wer null zurueckbekommt,
 * war zu spaet (oder der Code existiert nicht).
 *
 * Geliefert wird der DATENSATZ statt nur "ja/nein": der Aufrufer braucht
 * `createdBy` (den Werber) und `art`, um zu entscheiden, ob daraus eine
 * Empfehlung wird. Ein blosses boolean haette einen zweiten SELECT gebraucht
 * und damit ein Fenster zwischen Einloesen und Lesen.
 *
 * `usedBy` wird erst NACH dem Anlegen des Kontos nachgetragen — zum Zeitpunkt
 * des Einloesens gibt es die Nutzer-Zeile noch nicht, und ein Fremdschluessel
 * auf nichts waere ein Fehler.
 *
 * Ein Spezialcode wird nur GELESEN: er gilt mehrfach, solange er nicht beendet
 * ist und die Person, der er gehoert, ein Konto hat. Ohne sie gaebe es
 * niemanden, dem die Empfehlung gutgeschrieben wird.
 */
export async function loeseEinladungEin(code: string): Promise<EingeloesterCode | null> {
  const roh = normalisiereCode(code);
  if (!roh) return null;
  const rows = await db
    .update(inviteCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(inviteCodes.code, roh), isNull(inviteCodes.usedAt), ne(inviteCodes.art, SPEZIAL_ART)))
    .returning({ code: inviteCodes.code, createdBy: inviteCodes.createdBy, art: inviteCodes.art });
  if (rows[0]) return rows[0];
  const [spezial] = await db
    .select({ code: inviteCodes.code, createdBy: inviteCodes.createdBy, art: inviteCodes.art })
    .from(inviteCodes)
    .where(
      and(
        eq(inviteCodes.code, roh),
        eq(inviteCodes.art, SPEZIAL_ART),
        isNull(inviteCodes.usedAt),
        isNotNull(inviteCodes.createdBy),
      ),
    )
    .limit(1);
  return spezial ?? null;
}

/** Gross, ohne Trennzeichen — dieselbe Form, in der die Codes gespeichert sind. */
export function normalisiereCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Traegt nach dem Anlegen nach, wer den Code benutzt hat. Bei einem
 * Spezialcode nicht: ihn benutzen viele, wer es war, steht in empfehlungen.
 */
export async function merkeEinloeser(code: string, userId: string): Promise<void> {
  try {
    const roh = normalisiereCode(code);
    await db
      .update(inviteCodes)
      .set({ usedBy: userId })
      .where(and(eq(inviteCodes.code, roh), ne(inviteCodes.art, SPEZIAL_ART)));
  } catch (err) {
    // Reine Buchfuehrung — darf die Registrierung nicht scheitern lassen.
    console.warn("merkeEinloeser fehlgeschlagen:", err);
  }
}

/**
 * Gibt einen Code wieder frei, wenn die Registrierung danach doch scheitert.
 * Einen Spezialcode nicht: er war nie reserviert, und `usedAt` heisst bei ihm
 * „beendet“ — eine gescheiterte Registrierung holte sonst einen Code zurueck,
 * den der Betreiber gerade beendet hat.
 */
export async function gibEinladungZurueck(code: string): Promise<void> {
  try {
    const roh = normalisiereCode(code);
    await db
      .update(inviteCodes)
      .set({ usedAt: null, usedBy: null })
      .where(and(eq(inviteCodes.code, roh), isNull(inviteCodes.usedBy), ne(inviteCodes.art, SPEZIAL_ART)));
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

export type SpezialcodeErgebnis = { ok: true; code: string } | { ok: false; fehler: string };

/**
 * Legt einen Spezialcode an (nur von /admin, adminActions). Gespeichert in der
 * Form, in der jedes Feld ihn liest: gross, ohne Trennzeichen. „kjetil_250“
 * wird KJETIL250, und so gilt er auch, wie er geschrieben wurde.
 */
export async function legeSpezialcodeAn(eingabe: string, werberId: string, notiz: string): Promise<SpezialcodeErgebnis> {
  const code = normalisiereCode(eingabe);
  // 40 wie im Feld auf /login, im Cookie und auf der Website — ein längerer kaeme dort gekuerzt an.
  if (code.length < 4 || code.length > 40) {
    return { ok: false, fehler: "Ein Spezialcode hat 4 bis 40 Buchstaben oder Ziffern." };
  }
  // Aktionscodes werden zuerst geprueft (lib/codeEinloesen.ts) — ein gleichnamiger Spezialcode gaelte nie.
  if (aktionscodeLage(code)) return { ok: false, fehler: `${code} ist schon ein Aktionscode.` };
  const rows = await db
    .insert(inviteCodes)
    .values({ code, notiz: notiz.trim() || null, createdBy: werberId, art: SPEZIAL_ART })
    .onConflictDoNothing()
    .returning({ code: inviteCodes.code });
  return rows[0] ? { ok: true, code } : { ok: false, fehler: `Den Code ${code} gibt es schon.` };
}

/**
 * Beendet einen Spezialcode: ab jetzt gilt er fuer keine neue Registrierung.
 * Was schon damit registriert ist, laeuft weiter wie vereinbart.
 */
export async function beendeSpezialcode(code: string): Promise<boolean> {
  const rows = await db
    .update(inviteCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(inviteCodes.code, normalisiereCode(code)), eq(inviteCodes.art, SPEZIAL_ART), isNull(inviteCodes.usedAt)))
    .returning({ code: inviteCodes.code });
  return rows.length > 0;
}
