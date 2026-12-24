// Antwort zuerst (R-140, Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026).
//
// Schreibt der Athlet, und in derselben Minute ist eine automatische Nachricht faellig (Bericht,
// Auswertung, Planaenderung, Erinnerung), kam sie zwischen seine Frage und die Antwort darauf. Er
// las dann eine Auswertung als Antwort, und das naechste «ja» hatte zwei moegliche Bezuege.
//
// Darum wartet jede automatische Nachricht, solange seine Nachricht hoechstens zwei Minuten alt und
// noch unbeantwortet ist. Danach geht sie hinaus, auch ohne Antwort: verloren geht nie eine.
//
// Gerufen wird das unmittelbar VOR dem Speichern oder Senden, von jedem Schreiber, der von sich aus
// schreibt (tests/antwortZuerst.test.mjs haelt die Liste). Die Antworten des Chats selbst warten nicht.

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { aktuelleSpur } from "./llm/kontext";
import { STARTWERTE } from "./startwerte";

const FRIST_MS = STARTWERTE.gespraech.antwortZuerstSekunden * 1000;
const PAUSE_MS = 2_000;
/** Seine Antwort ist gespeichert, bevor der Messenger sie zustellt. */
const NACHLAUF_MS = 2_500;
/** Speichern und Zustellen brauchen nach dem Warten noch Zeit — Vercel schneidet hart ab. */
const RESERVE_MS = 12_000;
/** Ohne bekannte Uhr der Function (Webhook, Knopf auf einer Seite) nur kurz. */
const OHNE_UHR_MS = 10_000;

const warte = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Wie lange die Antwort auf seine letzte Nachricht noch vorgeht, in Millisekunden. 0 = nichts steht aus.
 *
 * Zwei Zeichen: die letzte Zeile im Verlauf ist von ihm, oder sein Zug laeuft gerade (lib/chatZug.ts).
 * Die zweite braucht es, weil der Messenger seine Nachricht erst speichert, wenn der Kontext geladen ist.
 */
export async function antwortStehtAusMs(userId: string): Promise<number> {
  const r = await db.execute(sql`
    select
      (select case when m.role = 'user' then extract(epoch from (clock_timestamp() - m.created_at)) * 1000 end
         from (select role, created_at from coach_messages where user_id = ${userId} order by created_at desc limit 1) m) as nachricht,
      (select extract(epoch from (clock_timestamp() - z.fenster_start)) * 1000
         from rate_limits z where z.bucket = 'chat-zug' and z.schluessel = ${userId} and z.gesperrt_bis > clock_timestamp()) as zug
  `);
  const zeile = (r.rows[0] ?? {}) as { nachricht: string | number | null; zug: string | number | null };
  const rest = (seit: string | number | null): number => (seit == null ? 0 : Math.max(0, FRIST_MS - Number(seit)));
  return Math.max(rest(zeile.nachricht), rest(zeile.zug));
}

/**
 * Wartet, bis er seine Antwort hat, hoechstens zwei Minuten ab seiner Nachricht und nie laenger, als
 * die laufende Function noch Zeit hat. Wirft nie: im Zweifel geht die Nachricht hinaus.
 *
 * `reserveMs`: was danach noch laufen soll — ein Modellaufruf braucht mehr als eine Zustellung.
 */
export async function antwortZuerst(userId: string, opt: { reserveMs?: number; pauseMs?: number; nachlaufMs?: number } = {}): Promise<number> {
  const spur = aktuelleSpur();
  // Das IST die Antwort (oder eine Meldung aus seinem eigenen Zug): sie wartet nicht auf sich selbst.
  if (spur?.quelle === "web" || spur?.quelle === "messenger") return 0;
  const start = Date.now();
  const hoechstens = Math.min(FRIST_MS, spur?.budgetEndetUm ? spur.budgetEndetUm - start - (opt.reserveMs ?? RESERVE_MS) : OHNE_UHR_MS);
  let gewartet = false;
  try {
    for (;;) {
      const steht = await antwortStehtAusMs(userId);
      if (steht <= 0) break;
      const rest = hoechstens - (Date.now() - start);
      if (rest <= 0) {
        console.warn(`[antwort-zuerst] ${userId}: Antwort steht noch aus, die Zeit reicht nicht laenger — die automatische Nachricht geht hinaus.`);
        return Date.now() - start;
      }
      gewartet = true;
      await warte(Math.min(opt.pauseMs ?? PAUSE_MS, steht, rest));
    }
    if (gewartet) {
      await warte(Math.max(0, Math.min(opt.nachlaufMs ?? NACHLAUF_MS, hoechstens - (Date.now() - start))));
      console.log(`[antwort-zuerst] ${userId}: ${Math.round((Date.now() - start) / 1000)} s gewartet, seine Antwort ging vor.`);
    }
  } catch (err) {
    console.error(`[antwort-zuerst] ${userId}: nicht pruefbar — die Nachricht geht ohne Warten hinaus:`, err);
  }
  return Date.now() - start;
}
