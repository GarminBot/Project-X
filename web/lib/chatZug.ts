// Ein Chat-Zug je Athlet zur selben Zeit.
//
// ── DER ANLASS (alle Chats vom 10.08. bis 30.10.2026 gelesen) ───────────────
// Telegram und WhatsApp rufen fuer JEDE Nachricht den Webhook einzeln auf, und
// jede lief bisher als eigener Zug — gleichzeitig, jeder mit demselben Stand
// des Verlaufs. Schickte ein Athlet zwei Nachrichten oder mehrere Fotos kurz
// hintereinander, kamen ebenso viele Antworten in derselben Minute, die sich
// gegenseitig nicht kannten:
//   - Erich, 19.09.: sieben Feldtest-Screenshots, sieben Antworten mit drei
//     verschiedenen Schwellenpaces (4:32, 4:47, 4:28 /km). Bis zum 25.10. in
//     ueber 18 solchen Folgen.
//   - Robin: Mahlzeiten doppelt und dreifach gespeichert, weil zwei Zuege
//     dieselbe Mahlzeit eintrugen.
//   - Christof, 18.08.: eine lange Nachricht, von Telegram in Teile zerlegt,
//     bekam auf jedes Teil eine eigene Antwort.
//
// Jetzt wartet ein Zug, bis der vorige fertig ist. Dann steht dessen Antwort
// im Verlauf (getCoachMessages), und der naechste baut darauf auf, statt ihr
// zu widersprechen.
//
// ── WARUM IN DER DATENBANK ──────────────────────────────────────────────────
// Auf Vercel laeuft jeder Webhook-Aufruf in seiner eigenen Invocation; ein
// Merker im Speicher saehe den anderen Zug nie (CLAUDE.md, Regel 6). Die
// Sperre ist eine Zeile in rate_limits (Vorgang "chat-zug", Schluessel die
// Konto-Kennung) — dieselbe Tabelle wie die Drosseln, ohne neue Migration.
// Sie verfaellt nach ZUG_FRIST_SEKUNDEN: eine hart abgebrochene Function
// (Vercel-Zeitdeckel, umgeht jedes finally) haelt sie nicht fuer immer.
//
// ── NIE EINE NACHRICHT VERLIEREN ────────────────────────────────────────────
// Wer zu lange wartet (MAX_WARTEN_MS), laeuft trotzdem — lieber eine
// gleichzeitige Antwort wie bisher als gar keine. Und scheitert die Sperre
// selbst (Datenbank), laeuft der Zug ohne sie.

import { randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

const VORGANG = "chat-zug";

/**
 * Nach so vielen Sekunden gilt eine Sperre als verwaist. So lang wie die
 * laengste Function, die sie halten kann (maxDuration der Webhooks: 300 s).
 */
export const ZUG_FRIST_SEKUNDEN = 300;

/**
 * So lange wartet ein Zug hoechstens auf den vorigen. Ein normaler Zug dauert
 * 10 bis 60 s; die Wartezeit geht vom Zeitbudget der Invocation ab (siehe
 * askCoach in lib/chatbot.ts), deshalb nicht laenger.
 */
export const MAX_WARTEN_MS = 120_000;

const PAUSE_MS = 1_500;

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Belegt die Sperre, wenn sie frei oder verwaist ist. true = dieser Zug haelt sie. */
async function belege(userId: string, marke: number): Promise<boolean> {
  const r = await db.execute(sql`
    insert into rate_limits (bucket, schluessel, fenster_start, treffer, gesperrt_bis)
    values (${VORGANG}, ${userId}, now(), ${marke}, now() + make_interval(secs => ${ZUG_FRIST_SEKUNDEN}))
    on conflict (bucket, schluessel) do update
      set fenster_start = now(), treffer = excluded.treffer, gesperrt_bis = excluded.gesperrt_bis
      where rate_limits.gesperrt_bis is null or rate_limits.gesperrt_bis < now()
    returning treffer
  `);
  return Number(r.rowCount ?? 0) > 0;
}

/**
 * Gibt die Sperre frei — nur die eigene. Die Marke (eine Zufallszahl in
 * `treffer`) verhindert, dass ein Zug, dessen Sperre verfallen und von einem
 * anderen uebernommen wurde, die fremde loescht.
 */
async function gibFrei(userId: string, marke: number): Promise<void> {
  await db.execute(sql`
    delete from rate_limits where bucket = ${VORGANG} and schluessel = ${userId} and treffer = ${marke}
  `);
}

/** Laeuft fuer dieses Konto gerade ein Chat-Zug? (Fuer proaktive Nachrichten.) */
export async function chatZugLaeuft(userId: string): Promise<boolean> {
  try {
    const r = await db.execute(sql`
      select 1 from rate_limits
      where bucket = ${VORGANG} and schluessel = ${userId} and gesperrt_bis > now()
    `);
    return Number(r.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * Fuehrt `zug` aus, sobald fuer dieses Konto kein anderer Chat-Zug laeuft.
 *
 * `opt.warten` und `opt.maxWartenMs` sind fuer Tests; im Betrieb gelten
 * PAUSE_MS und MAX_WARTEN_MS.
 */
export async function mitChatZug<T>(
  userId: string,
  zug: () => Promise<T>,
  opt: { maxWartenMs?: number; pauseMs?: number } = {},
): Promise<T> {
  const marke = randomInt(1, 2_000_000_000);
  const maxWarten = opt.maxWartenMs ?? MAX_WARTEN_MS;
  const pause = opt.pauseMs ?? PAUSE_MS;
  const start = Date.now();
  let gehalten = false;
  try {
    for (;;) {
      if (await belege(userId, marke)) {
        gehalten = true;
        break;
      }
      if (Date.now() - start >= maxWarten) {
        console.warn(`[chat-zug] ${userId}: nach ${Math.round((Date.now() - start) / 1000)} s noch belegt — laeuft trotzdem.`);
        break;
      }
      await warte(pause);
    }
  } catch (err) {
    console.error(`[chat-zug] Sperre fuer ${userId} nicht pruefbar — laeuft ohne:`, err);
  }
  const gewartet = Date.now() - start;
  if (gewartet > 3_000) console.log(`[chat-zug] ${userId}: ${Math.round(gewartet / 1000)} s auf den vorigen Zug gewartet.`);
  try {
    return await zug();
  } finally {
    if (gehalten) {
      await gibFrei(userId, marke).catch((err) => console.error(`[chat-zug] Freigabe fuer ${userId} fehlgeschlagen:`, err));
    }
  }
}
