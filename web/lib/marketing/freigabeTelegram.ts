// Meldungen an den Betreiber per Telegram, die ein Ja oder Nein brauchen:
// neue Bewertungen und markierte Instagram-Beitraege.
//
// Ziel ist das Betreiber-Konto mit Telegram (dieselbe Verknuepfung wie die
// Betriebsalarme; ein Mitgruender bekommt keine, lib/rollen.ts).
//
// WELCHER BOT: neue Nachrichten nimmt marketingBot() (lib/marketing/telegramBot.ts),
// umgeschrieben wird mit dem Bot, der gesendet hat (`bot` am Vermerk, alte
// ohne Feld = Coach). Darf der Marketing-Bot noch nicht schreiben (403, der
// Inhaber hat nie „Start“ gedrueckt), geht dieselbe Nachricht ueber den
// Coach-Bot hinaus, mit der Zeile START_HINWEIS — nichts geht verloren.
// Wer anderswo telegramAufruf fuer solche Meldungen nimmt, umgeht beides.
//
// Bis zum 28.12.2026 liefen hier auch die Freigaben und Berichte des
// Marketing-Teams.

import type { Knopf } from "../instagram";
import { getBetreiberTelegramZiele } from "../repo";
import { TelegramApiError, telegramAufruf, type TelegramBot } from "../telegram";
import { marketingBot, SCHLUESSEL_HINWEIS, START_HINWEIS } from "./telegramBot";

/** Telegram nimmt unter einem Bild hoechstens 1024 Zeichen (lib/instagram.ts haelt die Meldung darunter). */
const BILDTEXT_MAX = 1024;

const kurz = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Mit welchem Bot eine schon gesendete Nachricht umgeschrieben wird — nur der Absender kann es. Alte Vermerke ohne Feld stammen vom Coach-Bot. */
export function senderBot(t: { bot?: unknown } | null | undefined): TelegramBot {
  return t?.bot === "marketing" ? "marketing" : "coach";
}

/**
 * Darf der Ersatzweg ueber den Coach-Bot? Nur wenn Telegram selbst geantwortet
 * hat — dann steht fest, dass NICHTS zugestellt wurde (wie in lib/telegram.ts
 * sendeStueck). Bei einem Netzfehler oder einer Zeitueberschreitung koennte
 * die Nachricht angekommen sein; ein zweiter Weg schickte sie doppelt.
 *
 * 403 heisst „bot can't initiate conversation“ (nie Start gedrueckt) oder
 * „bot was blocked“; ein nie gesehener Chat kommt als 400 „chat not found“.
 * 401/404: der Schluessel selbst ist falsch — dann ein anderer Hinweis.
 */
export function ersatzGrund(err: unknown): string | null {
  if (!(err instanceof TelegramApiError)) return null;
  if (err.status === 403 || (err.status === 400 && /chat not found/i.test(err.description))) return START_HINWEIS;
  if (err.status === 401 || err.status === 404) return SCHLUESSEL_HINWEIS;
  return null;
}

/** Ein Versand an den Inhaber: mit welchem Bot er gerade laeuft, und welcher Hinweis unter umgeleitete Nachrichten gehoert. */
type Versand = { bot: TelegramBot; hinweis: string | null };

const neuerVersand = (): Versand => ({ bot: marketingBot(), hinweis: null });

/**
 * Ein Aufruf an den Inhaber. Kann der Marketing-Bot nicht schreiben, geht
 * DIESER und jeder weitere Aufruf desselben Versands ueber den Coach-Bot.
 */
async function anInhaber(v: Versand, method: "sendMessage" | "sendPhoto", params: Record<string, unknown>) {
  // Der Hinweis gehoert unter den Text — bei einem Bild mit Text (Instagram-Meldung) unter die Bildunterschrift, die hoechstens 1024 Zeichen tragen darf.
  const mitHinweis = (p: Record<string, unknown>) => {
    if (!v.hinweis) return p;
    if (typeof p.text === "string") return { ...p, text: `${p.text}\n\n${v.hinweis}` };
    if (typeof p.caption === "string") return { ...p, caption: `${kurz(p.caption, Math.max(0, BILDTEXT_MAX - v.hinweis.length - 2))}\n\n${v.hinweis}` };
    return p;
  };
  try {
    return await telegramAufruf(method, mitHinweis(params), v.bot);
  } catch (err) {
    const grund = v.bot === "marketing" ? ersatzGrund(err) : null;
    if (!grund) throw err;
    console.warn(`[Marketing] Marketing-Bot durfte nicht schreiben (${(err as TelegramApiError).status}) — ersatzweise über den Coach-Bot.`);
    v.bot = "coach";
    v.hinweis = grund;
    return telegramAufruf(method, mitHinweis(params), "coach");
  }
}

// ── BEWERTUNGEN (lib/bewertungFreigabe.ts, seit dem 18.10.2026) ──────────────
//
// Die Knoepfe tragen "bf:j:<id>" bzw. "bf:n:<id>" (lib/telegramTasten.ts).

export type BewertungsKnopf = { text: string; callback_data: string };

/** Eine Bewertung an den Inhaber. null = kein Betreiber-Konto mit Telegram. */
export async function meldeBewertungAnInhaber(
  text: string,
  knoepfe: BewertungsKnopf[][] | null,
): Promise<{ chatId: number; messageId: number | null; bot: TelegramBot } | null> {
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  if (!ziele.length) return null;
  const v = neuerVersand();
  const r = (await anInhaber(v, "sendMessage", {
    chat_id: ziele[0].chatId,
    text: kurz(text, 4000),
    ...(knoepfe ? { reply_markup: { inline_keyboard: knoepfe } } : {}),
    disable_web_page_preview: true,
  })) as { message_id?: number };
  return { chatId: ziele[0].chatId, messageId: r?.message_id ?? null, bot: v.bot };
}

/** Nach dem Entscheid: Text mit Ergebnis, Knoepfe weg — mit dem Bot, der gesendet hat. */
export async function schliesseBewertungsNachricht(t: { chatId?: number; messageId?: number | null; bot?: unknown } | null, text: string): Promise<void> {
  if (!t?.chatId || !t.messageId) return;
  await telegramAufruf(
    "editMessageText",
    { chat_id: t.chatId, message_id: t.messageId, text: kurz(text, 4000), reply_markup: { inline_keyboard: [] }, disable_web_page_preview: true },
    senderBot(t),
  ).catch((err) => console.warn("[Bewertung] Nachricht liess sich nicht umschreiben:", err instanceof Error ? err.message : err));
}

// ── INSTAGRAM (lib/instagramFreigabe.ts, seit dem 20.10.2026) ────────────────
//
// Der Beitrag kommt als BILD mit Text und Knoepfen in EINER Nachricht
// (sendPhoto mit caption): Telegram holt das Bild selbst von Instagrams
// Adresse. Klappt das nicht (die Adresse ist abgelaufen, Telegram kommt nicht
// hin), dieselbe Meldung ohne Bild — der Knopf „Beitrag öffnen“ zeigt es dann.
// Umgeschrieben wird ein Bild mit
// editMessageCaption, ein Text mit editMessageText; `foto` am Vermerk sagt,
// welches. Die Knoepfe tragen "ig:<j|n|w>:<id>" (lib/telegramTasten.ts).

export type InstagramVermerk = { chatId: number; messageId: number | null; bot: TelegramBot; foto: boolean };

/** Ein markierter Beitrag an den Inhaber. null = kein Betreiber-Konto mit Telegram. */
export async function meldeInstagramAnInhaber(text: string, knoepfe: Knopf[][], bildUrl: string | null): Promise<InstagramVermerk | null> {
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  if (!ziele.length) return null;
  const v = neuerVersand();
  const chatId = ziele[0].chatId;
  const reply_markup = { inline_keyboard: knoepfe };
  if (bildUrl) {
    try {
      const r = (await anInhaber(v, "sendPhoto", { chat_id: chatId, photo: bildUrl, caption: kurz(text, BILDTEXT_MAX), reply_markup })) as { message_id?: number };
      return { chatId, messageId: r?.message_id ?? null, bot: v.bot, foto: true };
    } catch (err) {
      console.warn("[Instagram] Bild nicht gesendet — die Meldung geht ohne:", err instanceof Error ? err.message : err);
    }
  }
  const r = (await anInhaber(v, "sendMessage", { chat_id: chatId, text: kurz(text, 4000), reply_markup, disable_web_page_preview: true })) as { message_id?: number };
  return { chatId, messageId: r?.message_id ?? null, bot: v.bot, foto: false };
}

/** Nach dem Entscheid: Text mit Ergebnis, die neuen Knoepfe (oft keine) — mit dem Bot, der gesendet hat. */
export async function schliesseInstagramNachricht(t: unknown, text: string, knoepfe: Knopf[][]): Promise<void> {
  const v = t as { chatId?: number; messageId?: number | null; bot?: unknown; foto?: unknown } | null;
  if (!v?.chatId || !v.messageId) return;
  const reply_markup = { inline_keyboard: knoepfe };
  const aufruf = v.foto
    ? telegramAufruf("editMessageCaption", { chat_id: v.chatId, message_id: v.messageId, caption: kurz(text, BILDTEXT_MAX), reply_markup }, senderBot(v))
    : telegramAufruf("editMessageText", { chat_id: v.chatId, message_id: v.messageId, text: kurz(text, 4000), reply_markup, disable_web_page_preview: true }, senderBot(v));
  await aufruf.catch((err) => console.warn("[Instagram] Nachricht liess sich nicht umschreiben:", err instanceof Error ? err.message : err));
}
