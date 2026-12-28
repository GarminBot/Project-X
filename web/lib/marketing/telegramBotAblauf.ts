// Der eigene Telegram-Bot fuer Freigaben (Marketing-Bot): was ankommt, und
// was /admin/einstellungen mit ihm tut (Lage, verbinden, Testnachricht).
//
// Welcher Bot spricht, entscheidet lib/marketing/telegramBot.ts; gesendet
// wird in lib/marketing/freigabeTelegram.ts. Hier kommen die Ja/Nein-Knoepfe
// unter Bewertungen (lib/bewertungFreigabe.ts) und markierten Instagram-
// Beitraegen (lib/instagramFreigabe.ts) an, und ein „Start“.
//
// Die Knoepfe des Marketing-Teams („mk:“) stehen noch unter alten Nachrichten.
// Das Team laeuft seit dem 28.12.2026 ausserhalb der App: ein Tipp entscheidet
// nichts mehr und sagt das auch (ALTE_FREIGABE) — in beiden Bots.
//
// Kein Text, der hier zurueckgeht oder ins Protokoll faellt, darf den
// Schluessel enthalten (er steht in jeder Telegram-Adresse): Fehler laufen
// durch ohneTelegramSchluessel.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { publicAppUrl } from "../appUrl";
import { getBetreiberTelegramZiele } from "../repo";
import { ohneTelegramSchluessel, TelegramApiError, telegramAufruf, type TgUpdate } from "../telegram";
import { leseTastenDaten } from "../telegramTasten";
import { geheimnisFingerabdruck } from "../telegramWebhook";
import { ersatzGrund } from "./freigabeTelegram";
import {
  GLEICHER_SCHLUESSEL,
  MARKETING_UPDATES,
  MARKETING_WEBHOOK_PFAD,
  marketingBot,
  marketingSchluesselIstCoach,
  marketingWebhookGeheimnis,
  START_HINWEIS,
} from "./telegramBot";

/** Was der Inhaber liest, wenn er dem Marketing-Bot schreibt. */
export const ANTWORT_ADMIN = "Hier kommen neue Bewertungen und markierte Instagram-Beiträge zur Freigabe. Entscheiden kannst du mit den Knöpfen unter jeder Nachricht.";
/** Ein Tipp auf den Knopf einer alten Freigabe des Marketing-Teams (hoechstens 190 Zeichen, Telegram zeigt es als Einblendung). */
export const ALTE_FREIGABE = "Das Marketing-Team läuft nicht mehr in der App. Dieser Knopf bewirkt nichts mehr.";
/** Was alle anderen lesen — und nur auf /start. */
export const ANTWORT_FREMD = "Dieser Bot ist privat.";

const OHNE_SCHLUESSEL = "MARKETING_TELEGRAM_BOT_TOKEN ist nicht gesetzt — zuerst in Vercel eintragen (Production) und neu bereitstellen.";

/** Warum „verbinden“ und „Testnachricht“ nicht gehen — oder null, wenn der eigene Bot bereitsteht. */
function ohneEigenenBot(): string | null {
  // Zuerst: derselbe Schluessel wie der Coach. marketingBot() sagt dann
  // ebenfalls "coach", aber „nicht gesetzt“ waere die falsche Auskunft.
  if (marketingSchluesselIstCoach()) return GLEICHER_SCHLUESSEL;
  return marketingBot() === "marketing" ? null : OHNE_SCHLUESSEL;
}

/**
 * Zeile in engine_settings: womit zuletzt verbunden wurde. Nur der
 * FINGERABDRUCK des Geheimnisses (wie beim Coach-Bot, lib/telegramWebhook.ts),
 * nie das Geheimnis selbst.
 *
 * Warum ueberhaupt: getWebhookInfo verraet das Geheimnis nicht. Wechselt
 * SESSION_SECRET (oder der Schluessel), weist die Route jeden Tipp mit 401 ab,
 * waehrend Adresse und Knoepfe bei Telegram unveraendert „richtig“ aussehen —
 * und bis jemand tippt, meldet Telegram nicht einmal einen Fehler.
 */
export const MARKETING_BOT_SETTINGS_ID = "marketing-telegram-bot";

type VerbindenStand = { fingerabdruck?: string; url?: string; verbundenUm?: number };

async function leseVerbindenStand(): Promise<VerbindenStand> {
  try {
    const [r] = await db.select({ s: engineSettings.settings }).from(engineSettings).where(eq(engineSettings.id, MARKETING_BOT_SETTINGS_ID)).limit(1);
    return (r?.s as VerbindenStand | undefined) ?? {};
  } catch {
    // Datenbank kurz weg: dann gilt die Verbindung als unbestaetigt — die Karte zeigt nicht gruen.
    return {};
  }
}

async function merkeVerbindenStand(stand: VerbindenStand): Promise<void> {
  await db
    .insert(engineSettings)
    // `as never` wie bei den anderen Zeilen: die Spalte ist auf EngineSettings typisiert, haelt aber mehrere Zeilen.
    .values({ id: MARKETING_BOT_SETTINGS_ID, settings: stand as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: stand as never, updatedAt: new Date() } });
}

/** Ein Fehler als kurzer Satz fuer die Oberflaeche — ohne Schluessel. */
export function fehlerText(err: unknown): string {
  const roh = err instanceof TelegramApiError ? err.description || err.message : err instanceof Error ? err.message : String(err);
  return ohneTelegramSchluessel(roh).slice(0, 300);
}

/** Die Adresse, an die Telegram die Updates des Marketing-Bots schickt. */
export function marketingWebhookAdresse(): string {
  return `${publicAppUrl()}${MARKETING_WEBHOOK_PFAD}`;
}

/** Gehoert diese Telegram-ID der Telegram-Verbindung des Betreibers (kein Mitgruender, lib/rollen.ts)? Bei einem Datenbankfehler: nein. */
export async function istBetreiberTelegram(telegramId: number | undefined | null): Promise<boolean> {
  if (!telegramId) return false;
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  return ziele.some((z) => z.chatId === telegramId);
}

/**
 * Ein Update an den Marketing-Bot (app/api/marketing/telegram/route.ts,
 * nach der Echtheitspruefung). Nur private Chats; kein Gespraech mit dem
 * Coach, keine weiteren Befehle.
 */
export async function handleMarketingTelegramUpdate(update: TgUpdate): Promise<void> {
  const k = update.callback_query;
  if (k) {
    const quittiere = (text?: string) =>
      telegramAufruf("answerCallbackQuery", { callback_query_id: k.id, ...(text ? { text } : {}) }, "marketing").catch((err) =>
        console.warn("[Marketing] answerCallbackQuery fehlgeschlagen:", fehlerText(err)),
      );
    const daten = leseTastenDaten(k.data);
    const chat = k.message?.chat;
    if (daten?.art === "bewertung" && k.from?.id && (!chat?.type || chat.type === "private")) {
      // Freigabe einer Bewertung fuer die Website (lib/bewertungFreigabe.ts) —
      // nachgeladen, weil jenes Modul istBetreiberTelegram von hier nimmt.
      const { entscheideBewertung } = await import("../bewertungFreigabe");
      const r = await entscheideBewertung(k.from.id, daten.bewertungId, daten.entscheid);
      await quittiere(r.kurz.slice(0, 190));
      return;
    }
    if (daten?.art === "instagram" && k.from?.id && (!chat?.type || chat.type === "private")) {
      // Ein markierter Instagram-Beitrag (lib/instagramFreigabe.ts) — nachgeladen
      // aus demselben Grund: jenes Modul nimmt istBetreiberTelegram von hier.
      const { entscheideInstagram } = await import("../instagramFreigabe");
      const r = await entscheideInstagram(k.from.id, daten.beitragId, daten.entscheid);
      await quittiere(r.kurz.slice(0, 190));
      return;
    }
    await quittiere(daten?.art === "marketing" ? ALTE_FREIGABE : undefined);
    return;
  }
  const msg = update.message;
  // Gruppen: kein Wort — sonst redet der Bot in jedes Gespraech hinein.
  if (!msg || (msg.chat.type && msg.chat.type !== "private")) return;
  const text = msg.text?.trim();
  if (!text) return;
  // Im privaten Chat ist die Chat-ID die Telegram-Nutzer-ID — dieselbe wie in der Verbindung des Betreiber-Kontos.
  if (await istBetreiberTelegram(msg.chat.id)) {
    await telegramAufruf("sendMessage", { chat_id: msg.chat.id, text: ANTWORT_ADMIN }, "marketing");
    return;
  }
  if (text.startsWith("/start")) await telegramAufruf("sendMessage", { chat_id: msg.chat.id, text: ANTWORT_FREMD }, "marketing");
}

// ── /admin/einstellungen ───────────────────────────────────────────────────

type WebhookInfo = { url?: string; pending_update_count?: number; allowed_updates?: string[]; last_error_date?: number; last_error_message?: string };

export type MarketingBotLage = {
  gesetzt: boolean;
  /** MARKETING_TELEGRAM_BOT_TOKEN ist ein Schluessel des Coach-Bots — dann gibt es keinen eigenen Bot (GLEICHER_SCHLUESSEL). */
  gleichWieCoach: boolean;
  /** @-Name laut getMe — oder null mit `botFehler`. */
  name: string | null;
  botFehler: string | null;
  /** Was Telegram als Webhook hat; null, wenn nicht abfragbar (dann `webhookFehler`). */
  webhook: {
    url: string;
    richtig: boolean;
    mitKnoepfen: boolean;
    offen: number;
    /** Fehlertext von Telegram, wenn juenger als ein Tag (bereinigt). */
    letzterFehler: string | null;
    /** Kam dieser Fehler NACH dem letzten „verbinden“? Davor ist er Geschichte. */
    fehlerAktuell: boolean;
    /** Wurde ueber diese Seite mit dem Geheimnis von HEUTE verbunden? Nein nach einem Wechsel von SESSION_SECRET oder Schluessel — oder wenn nie. */
    geheimnisPasst: boolean;
    /** Die eine Entscheidung fuer Gruen: Adresse, Knoepfe, Geheimnis, kein Fehler seit dem Verbinden. */
    verbunden: boolean;
  } | null;
  webhookFehler: string | null;
  erwartet: string;
  /** Hat das Betreiber-Konto Telegram verknuepft? Ohne das weiss kein Bot, wohin. */
  empfaenger: boolean;
};

/** Die Lage fuer die Karte „Marketing-Bot (Telegram)“ — fragt Telegram (getMe, getWebhookInfo). Wirft nicht. */
export async function marketingBotLage(): Promise<MarketingBotLage> {
  const erwartet = marketingWebhookAdresse();
  const empfaenger = (await getBetreiberTelegramZiele().catch(() => [])).length > 0;
  const leer = { gleichWieCoach: false, name: null, botFehler: null, webhook: null, webhookFehler: null, erwartet, empfaenger };
  // Derselbe Bot wie der Coach: nichts abfragen — der Webhook, den Telegram
  // dann meldete, waere der des Coachs.
  if (marketingSchluesselIstCoach()) return { ...leer, gesetzt: true, gleichWieCoach: true };
  if (marketingBot() !== "marketing") return { gesetzt: false, ...leer };
  const [ich, info, stand] = await Promise.all([
    telegramAufruf("getMe", {}, "marketing").then(
      (r) => ({ ok: true as const, r: r as { username?: string } }),
      (err) => ({ ok: false as const, fehler: fehlerText(err) }),
    ),
    telegramAufruf("getWebhookInfo", {}, "marketing").then(
      (r) => ({ ok: true as const, r: r as WebhookInfo }),
      (err) => ({ ok: false as const, fehler: fehlerText(err) }),
    ),
    leseVerbindenStand(),
  ]);
  const w = info.ok ? info.r : null;
  return {
    ...leer,
    gesetzt: true,
    name: ich.ok ? (ich.r.username ?? null) : null,
    botFehler: ich.ok ? null : ich.fehler,
    webhook: w ? webhookUrteil(w, erwartet, stand, marketingWebhookGeheimnis()) : null,
    webhookFehler: info.ok ? null : info.fehler,
  };
}

/**
 * Was die Karte zum Webhook sagt. Gruen („verbunden“) nur, wenn ALLES passt —
 * eine stimmende Adresse allein beweist nicht, dass Tipps ankommen: die Route
 * prueft das Geheimnis, und das zeigt Telegram nicht.
 */
function webhookUrteil(w: WebhookInfo, erwartet: string, stand: VerbindenStand, geheimnis: string): NonNullable<MarketingBotLage["webhook"]> {
  const url = w.url ?? "";
  const richtig = url === erwartet;
  // Fehlt die Liste, gilt Telegrams Vorgabe — die schliesst callback_query ein.
  const mitKnoepfen = !w.allowed_updates?.length || MARKETING_UPDATES.every((u) => w.allowed_updates!.includes(u));
  // Ein Fehler von vor mehr als einem Tag ist Geschichte, kein Zustand.
  const frisch = !!w.last_error_date && Date.now() / 1000 - w.last_error_date < 86_400;
  const letzterFehler = frisch && w.last_error_message ? ohneTelegramSchluessel(w.last_error_message).slice(0, 200) : null;
  // Und einer von VOR dem letzten Verbinden auch: ob Telegram ihn nach
  // setWebhook loescht, sagt die Doku nicht — der eigene Zeitpunkt entscheidet.
  const fehlerAktuell = !!letzterFehler && w.last_error_date! * 1000 > (stand.verbundenUm ?? 0);
  const geheimnisPasst = !!geheimnis && !!stand.fingerabdruck && stand.fingerabdruck === geheimnisFingerabdruck(geheimnis);
  return {
    url,
    richtig,
    mitKnoepfen,
    offen: w.pending_update_count ?? 0,
    letzterFehler,
    fehlerAktuell,
    geheimnisPasst,
    verbunden: richtig && mitKnoepfen && geheimnisPasst && !fehlerAktuell,
  };
}

/** „Marketing-Bot verbinden“: Webhook mit Geheimnis setzen. Der Aufrufer prueft die Rolle (requireAdmin). */
export async function verbindeMarketingBot(): Promise<{ ok: boolean; text: string }> {
  // Derselbe Schluessel wie der Coach: setWebhook bog sonst den Webhook des
  // COACHS auf die Marketing-Route, und der Coach waere fuer alle stumm.
  const nicht = ohneEigenenBot();
  if (nicht) return { ok: false, text: nicht };
  const geheimnis = marketingWebhookGeheimnis();
  if (!geheimnis) return { ok: false, text: "Kein Geheimnis ableitbar — SESSION_SECRET fehlt." };
  const url = marketingWebhookAdresse();
  // Von einem Entwicklungsrechner aus wuerde der echte Bot auf localhost zeigen — und in Produktion verstummen.
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url)) return { ok: false, text: `Die App läuft unter ${url} — Telegram erreicht nur eine öffentliche Adresse.` };
  try {
    await telegramAufruf(
      "setWebhook",
      { url, secret_token: geheimnis, allowed_updates: [...MARKETING_UPDATES], drop_pending_updates: true },
      "marketing",
    );
  } catch (err) {
    return { ok: false, text: `Telegram hat abgelehnt: ${fehlerText(err)}` };
  }
  // Womit verbunden wurde — daran erkennt die Karte einen spaeteren Wechsel
  // des Geheimnisses und Fehler, die erst danach kamen.
  try {
    await merkeVerbindenStand({ fingerabdruck: geheimnisFingerabdruck(geheimnis), url, verbundenUm: Date.now() });
  } catch (err) {
    console.warn("[Marketing] Verbinden-Stand nicht gespeichert:", fehlerText(err));
    return { ok: true, text: `Marketing-Bot verbunden (${url}), aber der Stand liess sich nicht speichern — die Karte zeigt deshalb nicht „verbunden“.` };
  }
  return { ok: true, text: `Marketing-Bot verbunden: Telegram schickt Knöpfe und Nachrichten an ${url}.` };
}

/** „Testnachricht senden“: an den Chat des Betreibers, nur ueber den Marketing-Bot (kein Ersatzweg — getestet wird ja er). */
export async function sendeMarketingTestnachricht(): Promise<{ ok: boolean; text: string }> {
  const nicht = ohneEigenenBot();
  if (nicht) return { ok: false, text: nicht };
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  if (!ziele.length) return { ok: false, text: "Das Betreiber-Konto hat Telegram nicht verknüpft — zuerst dort im Coach-Chat „Telegram verknüpfen“." };
  try {
    await telegramAufruf(
      "sendMessage",
      { chat_id: ziele[0].chatId, text: `Test. ${ANTWORT_ADMIN}`, disable_web_page_preview: true },
      "marketing",
    );
    return { ok: true, text: "Testnachricht gesendet — schau im Marketing-Bot nach." };
  } catch (err) {
    if (ersatzGrund(err) === START_HINWEIS) {
      return { ok: false, text: "Der Marketing-Bot darf dir noch nicht schreiben: öffne ihn in Telegram, drück einmal „Start“ und teste dann nochmal." };
    }
    return { ok: false, text: `Nicht gesendet: ${fehlerText(err)}` };
  }
}
