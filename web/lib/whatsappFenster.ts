// Metas 24-Stunden-Fenster — und die Nachrichten, die auf ein Antippen warten.
//
// ── DIE REGEL ─────────────────────────────────────────────────────────────
// Freier Text geht nur innerhalb von 24 Stunden nach der letzten Nachricht
// des Athleten AN UNS AUF WHATSAPP. Eine Nachricht im Web-Chat oder bei
// Telegram oeffnet dieses Fenster nicht — deshalb reicht coach_messages
// dafuer nicht (dort steht nicht, ueber welchen Kanal etwas kam), und der
// Zeitpunkt wird hier eigens gemerkt.
//
// Bis zum 26.09.2026 kannte der Code das Fenster gar nicht: er schickte immer
// freien Text, und Meta lehnte nach 24 h Stille ab (131047). Getroffen haette
// das genau die Athleten, die selten schreiben — und damit die, fuer die die
// Nachrichten von sich aus gedacht sind.
//
// ── WO DER ZUSTAND LIEGT ──────────────────────────────────────────────────
// In `connections.meta` der WhatsApp-Verbindung, keine eigene Tabelle und
// keine Migration: beides gehoert zu genau dieser Verknuepfung und verschwindet
// mit ihr (Trennen, neu Verknuepfen, Kontoloeschung). Die Datenbank ist die
// einzige Stelle — auf Vercel hat jede Invocation ihren eigenen Speicher.
//
//   letzteEingehende  ISO-Zeit der letzten Nachricht des Athleten auf WhatsApp
//   ausstehend        [{ id, text, am }] — Nachrichten, zu denen eine Vorlage
//                     rausging; ein Tipp auf "Ganze Nachricht" holt sie ab
//   letzterFehler     { code, titel, am } — Metas letzte Zustell-Absage
//                     (Status-Webhook), fuer /admin/whatsapp

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { connections } from "@/db/schema";

export const FENSTER_MS = 24 * 60 * 60 * 1000;
/**
 * Reserve vor dem Ende. Eine Nachricht, die 23 h 58 min nach der letzten des
 * Athleten startet und in mehreren Stuecken rausgeht, kaeme sonst zur Haelfte
 * nach Ablauf an. Zehn Minuten kosten schlimmstenfalls eine Vorlage zu viel.
 */
export const FENSTER_RESERVE_MS = 10 * 60 * 1000;

/** Ist das Fenster offen — gemessen an der letzten eingehenden Nachricht? */
export function fensterOffen(letzteEingehende: string | Date | null | undefined, jetzt: Date = new Date()): boolean {
  if (!letzteEingehende) return false;
  const t = new Date(letzteEingehende).getTime();
  if (!Number.isFinite(t)) return false;
  const alter = jetzt.getTime() - t;
  // Eine Zeit in der Zukunft (Uhrenabweichung) zaehlt als eben.
  return alter < FENSTER_MS - FENSTER_RESERVE_MS;
}

export type Ausstehend = { id: string; text: string; am: string };
/** Wie viele Nachrichten hoechstens warten — die aeltesten fallen zuerst. */
export const AUSSTEHEND_MAX = 10;
/** Nach so vielen Tagen ist eine wartende Nachricht vorbei; sie steht ohnehin im Web-Chat. */
export const AUSSTEHEND_TAGE = 14;

export type WhatsAppStand = {
  to: string | null;
  letzteEingehende: string | null;
  ausstehend: Ausstehend[];
  letzterFehler: { code: number | null; titel: string; am: string } | null;
};

function leseAusstehend(wert: unknown, jetzt: Date): Ausstehend[] {
  if (!Array.isArray(wert)) return [];
  const grenze = jetzt.getTime() - AUSSTEHEND_TAGE * 24 * 60 * 60 * 1000;
  return wert
    .filter(
      (e): e is Ausstehend =>
        typeof e === "object" && e !== null && typeof e.id === "string" && typeof e.text === "string" && typeof e.am === "string",
    )
    .filter((e) => new Date(e.am).getTime() > grenze)
    .sort((a, b) => a.am.localeCompare(b.am))
    .slice(-AUSSTEHEND_MAX);
}

const whatsappVon = (userId: string) => and(eq(connections.userId, userId), eq(connections.provider, "whatsapp"));

export async function ladeWhatsAppStand(userId: string, jetzt: Date = new Date()): Promise<WhatsAppStand> {
  const [row] = await db
    .select({ externalId: connections.externalId, meta: connections.meta })
    .from(connections)
    .where(whatsappVon(userId))
    .limit(1);
  const meta = (row?.meta ?? {}) as Record<string, unknown>;
  const fehler = meta.letzterFehler as WhatsAppStand["letzterFehler"] | undefined;
  return {
    to: row?.externalId ?? null,
    letzteEingehende: typeof meta.letzteEingehende === "string" ? meta.letzteEingehende : null,
    ausstehend: leseAusstehend(meta.ausstehend, jetzt),
    letzterFehler: fehler && typeof fehler === "object" && typeof fehler.am === "string" ? fehler : null,
  };
}

/**
 * Der Athlet hat uns auf WhatsApp geschrieben: das Fenster ist offen.
 *
 * Ueber die Nummer, nicht den Athleten — der Eingang kennt zuerst nur sie.
 * Eine einzige Anweisung (jsonb_set), also ohne Lesen-dann-Schreiben: zwei
 * gleichzeitige Nachrichten koennen sich nicht gegenseitig ueberschreiben.
 * Die Zeit kommt aus der Datenbank, nicht aus der Uhr der Function.
 */
export async function merkeEingang(from: string): Promise<void> {
  await db
    .update(connections)
    .set({ meta: sql`jsonb_set(coalesce(${connections.meta}, '{}'::jsonb), '{letzteEingehende}', to_jsonb(to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))` })
    .where(and(eq(connections.provider, "whatsapp"), eq(connections.externalId, from)));
}

/** Metas letzte Absage fuer diese Nummer merken — sichtbar auf /admin/whatsapp. */
export async function merkeZustellFehler(to: string, fehler: { code: number | null; titel: string }): Promise<void> {
  const eintrag = JSON.stringify({ code: fehler.code, titel: fehler.titel.slice(0, 300), am: new Date().toISOString() });
  await db
    .update(connections)
    .set({ meta: sql`jsonb_set(coalesce(${connections.meta}, '{}'::jsonb), '{letzterFehler}', ${eintrag}::jsonb)` })
    .where(and(eq(connections.provider, "whatsapp"), eq(connections.externalId, to)));
}

/**
 * Eine Nachricht ablegen, zu der gleich eine Vorlage rausgeht.
 *
 * Idempotent ueber die id: lib/deliver.ts wiederholt eine gescheiterte
 * Zustellung mit DERSELBEN id — ein zweiter Versuch legt nichts doppelt ab.
 * Gesperrte Zeile (FOR UPDATE) statt Lesen-dann-Schreiben ohne Riegel: die
 * Morgennachricht und die Rueckmeldung nach dem Training koennen im selben
 * Takt kommen, und dann darf keine die andere ueberschreiben.
 */
export async function legeAusstehendAb(userId: string, eintrag: Ausstehend): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ meta: connections.meta }).from(connections).where(whatsappVon(userId)).for("update");
    if (!row) return false;
    const meta = { ...((row.meta ?? {}) as Record<string, unknown>) };
    const liste = leseAusstehend(meta.ausstehend, new Date(eintrag.am));
    if (!liste.some((e) => e.id === eintrag.id)) liste.push(eintrag);
    meta.ausstehend = liste.slice(-AUSSTEHEND_MAX);
    await tx.update(connections).set({ meta }).where(whatsappVon(userId));
    return true;
  });
}

/** Eine wartende Nachricht herausnehmen (und damit verbrauchen). null = gibt es nicht (mehr). */
export async function nimmAusstehend(userId: string, id: string, jetzt: Date = new Date()): Promise<Ausstehend | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ meta: connections.meta }).from(connections).where(whatsappVon(userId)).for("update");
    if (!row) return null;
    const meta = { ...((row.meta ?? {}) as Record<string, unknown>) };
    const liste = leseAusstehend(meta.ausstehend, jetzt);
    const treffer = liste.find((e) => e.id === id) ?? null;
    meta.ausstehend = liste.filter((e) => e.id !== id);
    await tx.update(connections).set({ meta }).where(whatsappVon(userId));
    return treffer;
  });
}

/** Die juengste eingehende Nachricht ueber ALLE Verknuepfungen — fuer /admin/whatsapp. */
export async function letzterEingangInsgesamt(): Promise<string | null> {
  const [row] = await db
    .select({ zeit: sql<string | null>`max(${connections.meta}->>'letzteEingehende')` })
    .from(connections)
    .where(eq(connections.provider, "whatsapp"));
  return row?.zeit ?? null;
}
