// Welcher Telegram-Bot fuer die Marketing-Zentrale spricht — an EINER Stelle.
//
// Ist MARKETING_TELEGRAM_BOT_TOKEN gesetzt, geht ALLES Marketing-Telegram
// (Freigaben, Bilder vor der Freigabe, Umschreiben nach der Entscheidung,
// „ausgeführt/fehlgeschlagen“, Bericht und Notbremse) ueber diesen eigenen
// Bot — der Inhaber will das nicht im Chat seines Coachs lesen. Fehlt er,
// laeuft alles wie vorher ueber den Bot des Coachs.
//
// Bewusst OHNE Laufzeit-Importe (nur node:crypto und ein Typ): die Datei
// lesen freigabeTelegram.ts, die Webhook-Route und die Einstellungsseite,
// und keiner davon soll ueber sie die Coach-Logik nachladen.
//
// Was hier NICHT steht: mit welchem Bot eine schon gesendete Nachricht
// umgeschrieben wird. Das sagt der Vermerk an der Aktion (telegram.bot),
// nicht die Umgebung von heute — eine Nachricht kann nur der Bot bearbeiten,
// der sie geschickt hat (freigabeTelegram.ts senderBot).

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { TelegramBot } from "../telegram";

/**
 * Die Kennung des Bots in einem BotFather-Schluessel: die Zahl vor dem
 * Doppelpunkt — dieselbe, die getMe als `id` liefert. Ohne diese Form zaehlt
 * der ganze Schluessel.
 */
function botKennung(schluessel: string): string {
  const s = schluessel.trim();
  return /^(\d+):/.exec(s)?.[1] ?? s;
}

/**
 * Gehoeren die beiden Schluessel zum SELBEN Bot? Verglichen wird die Kennung,
 * nicht der ganze Text: nach /revoke hat derselbe Bot einen anderen
 * Schluessel. Rein (nur die zwei Werte), damit lib/umgebung.ts dieselbe Regel
 * fuer /admin/technik nimmt.
 */
export function gleicherTelegramBot(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a?.trim() || !b?.trim()) return false;
  return botKennung(a) === botKennung(b);
}

/** Steht in MARKETING_TELEGRAM_BOT_TOKEN ein Schluessel des Coach-Bots (TELEGRAM_BOT_TOKEN)? */
export function marketingSchluesselIstCoach(): boolean {
  return gleicherTelegramBot(process.env.MARKETING_TELEGRAM_BOT_TOKEN, process.env.TELEGRAM_BOT_TOKEN);
}

/** Was „verbinden“, „Testnachricht“ und die Karte sagen, wenn beide Variablen denselben Bot meinen. Enthaelt keinen Wert. */
export const GLEICHER_SCHLUESSEL =
  "In MARKETING_TELEGRAM_BOT_TOKEN steht der Schlüssel des Coach-Bots (TELEGRAM_BOT_TOKEN). Trag in Vercel den Schlüssel des neuen Bots ein und stell neu bereit — bis dahin läuft das Marketing über den Coach-Bot.";

/**
 * Der Bot fuer neue Marketing-Nachrichten.
 *
 * Derselbe Bot wie der Coach ist KEIN eigener Bot: dann laeuft alles wie ohne
 * Variable. Sonst setzte „Marketing-Bot verbinden“ den Webhook des COACHS auf
 * die Marketing-Route — jede Nachricht der Athleten landete dort und fiele
 * still weg, weil sie keine Admins sind.
 */
export function marketingBot(): TelegramBot {
  if (!process.env.MARKETING_TELEGRAM_BOT_TOKEN?.trim()) return "coach";
  return marketingSchluesselIstCoach() ? "coach" : "marketing";
}

/** Die Zeile unter einer Nachricht, die ersatzweise ueber den Coach-Bot kam, weil der Marketing-Bot noch nicht schreiben darf. */
export const START_HINWEIS = "Drück im Marketing-Bot einmal Start, dann kommen die Freigaben dort.";

/** Dieselbe Zeile, wenn Telegram den Schluessel selbst ablehnt (401/404) — dann hilft kein Start. */
export const SCHLUESSEL_HINWEIS = "Telegram lehnt den Schlüssel des Marketing-Bots ab — prüf MARKETING_TELEGRAM_BOT_TOKEN in Vercel.";

/** Was Telegram dem Marketing-Bot schicken soll: die Knoepfe und Nachrichten (fuer „Start“). */
export const MARKETING_UPDATES = ["callback_query", "message"] as const;

/** Der Pfad des Webhooks (app/api/marketing/telegram/route.ts, oeffentlich in lib/oeffentlichePfade.ts). */
export const MARKETING_WEBHOOK_PFAD = "/api/marketing/telegram";

/**
 * Das Geheimnis, das Telegram im Kopf X-Telegram-Bot-Api-Secret-Token
 * mitschickt. ABGELEITET, nicht konfiguriert — wie beim Coach-Bot
 * (lib/telegramWebhook.ts) aus SESSION_SECRET, hier zusaetzlich ueber den
 * Schluessel des Marketing-Bots: ein neuer Schluessel (BotFather /revoke)
 * ergibt ein neues Geheimnis, und „Marketing-Bot verbinden“ setzt beides.
 *
 * Leer, wenn eines fehlt oder der Schluessel der des Coachs ist — dann weist
 * die Route JEDEN Aufruf ab. Anders als beim Coach gibt es keinen offenen
 * Anfangszustand: registriert wird nur ueber den Knopf, und der setzt das
 * Geheimnis gleich mit.
 */
export function marketingWebhookGeheimnis(): string {
  const schluessel = process.env.MARKETING_TELEGRAM_BOT_TOKEN?.trim();
  const basis = process.env.SESSION_SECRET;
  if (!schluessel || !basis || marketingSchluesselIstCoach()) return "";
  // Telegram erlaubt 1-256 Zeichen aus A-Z, a-z, 0-9, _ und - — Hex passt.
  return createHmac("sha256", basis).update(`marketing-telegram-webhook:${schluessel}`).digest("hex");
}

/** Ist der Aufruf von Telegram? Vergleich in konstanter Zeit (gleich lange Hashes, timingSafeEqual). */
export function istEchterMarketingAufruf(req: Request): boolean {
  const erwartet = marketingWebhookGeheimnis();
  const mitgeschickt = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!erwartet || !mitgeschickt) return false;
  const a = createHash("sha256").update(erwartet).digest();
  const b = createHash("sha256").update(mitgeschickt).digest();
  return timingSafeEqual(a, b);
}
