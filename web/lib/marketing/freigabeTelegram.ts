// Freigaben per Telegram — damit dein Ja oder Nein ein Tipp auf dem Handy ist.
//
// Jede wartende Aktion bekommt EINE Nachricht an das Betreiber-Konto mit
// Telegram (dieselbe Verknuepfung wie die Betriebsalarme; ein Mitgruender
// bekommt keine, lib/rollen.ts): Titel, Rolle,
// Begruendung, Pruefung, und zwei Knoepfe. „Ändern“ braucht einen Text: auf
// der Seite (/admin/marketing/freigaben) oder als Antwort auf die Nachricht
// oder eines ihrer Bilder (seit dem 01.11.2026, telegramBotAblauf.ts
// marketingAntwort; welche Freigabe gemeint ist, sagt freigabeZuNachricht).
//
// Hoechstens FREIGABEN_JE_TAKT einzelne Nachrichten pro Takt, der Rest als
// eine Sammelzeile — eine Warteschlange, die das Handy flutet, wird zum
// Reflex-Klick (AUFTRAG Abschnitt 3).
//
// Die Knoepfe tragen "mk:j:<id>" bzw. "mk:n:<id>" (lib/telegramTasten.ts);
// beim Tipp prueft marketingKnopf (lib/marketing/telegramBotAblauf.ts), dass
// er von einem Admin kommt — im eigenen Marketing-Bot wie im Coach-Bot.
//
// WELCHER BOT: neue Nachrichten nimmt marketingBot() (lib/marketing/telegramBot.ts),
// umgeschrieben wird mit dem Bot, der gesendet hat (telegram.bot an der Aktion,
// alte Zeilen ohne Feld = Coach). Darf der Marketing-Bot noch nicht schreiben
// (403, der Inhaber hat nie „Start“ gedrueckt), geht dieselbe Nachricht ueber
// den Coach-Bot hinaus, mit der Zeile START_HINWEIS — nichts geht verloren.
// Alles Marketing-Telegram laeuft durch diese Datei; wer anderswo
// telegramAufruf fuer das Marketing nimmt, umgeht beides.

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";
import { publicAppUrl } from "../appUrl";
import type { Knopf } from "../instagram";
import { getBetreiberTelegramZiele } from "../repo";
import { TelegramApiError, telegramAufruf, type TelegramBot } from "../telegram";
import { eigeneBilder } from "./aktionen";
import { RECHT_AUSFALL_TEXT } from "./aktionenRepo";
import { bildUrl, type Folie } from "./bilder";
import { ROLLE_VON, type RolleId } from "./rollen";
import { marketingBot, SCHLUESSEL_HINWEIS, START_HINWEIS } from "./telegramBot";

export const FREIGABEN_JE_TAKT = 5;
/** Telegram nimmt unter einem Bild hoechstens 1024 Zeichen (lib/instagram.ts haelt die Meldung darunter). */
const BILDTEXT_MAX = 1024;
/** Unter jeder neuen Freigabe — nach dem Entscheid schreibt schliesseNachricht den Text ohne ihn neu. */
export const ANTWORT_HINWEIS = "✎ Ändern: Antworte auf diese Nachricht und schreib, was anders sein soll.";

const kurz = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Die Nummern gesendeter Nachrichten — sendMediaGroup liefert eine Liste, sendPhoto eine einzelne. */
function nachrichtenIds(antwort: unknown): number[] {
  return (Array.isArray(antwort) ? antwort : [antwort])
    .map((m) => (m as { message_id?: unknown } | null)?.message_id)
    .filter((n): n is number => typeof n === "number");
}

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
 * DIESER und jeder weitere Aufruf desselben Versands ueber den Coach-Bot —
 * Bilder und Freigabe landen so im selben Chat (das Ja fuer eigene Folien
 * setzt voraus, dass die Bilder ueber der Nachricht stehen).
 */
async function anInhaber(v: Versand, method: "sendMessage" | "sendPhoto" | "sendMediaGroup", params: Record<string, unknown>) {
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

export function freigabeText(a: {
  titel: string;
  rolle: string;
  begruendung: string;
  erwartung: string | null;
  stufe: number;
  pruefung: unknown;
  faelligBis: Date | null;
}): string {
  const p = a.pruefung as {
    urteil?: string;
    zweiteMeinung?: { urteil?: string; gruende?: string[]; aenderung?: string; ueber?: string } | null;
    rechtAusgefallen?: boolean;
  } | null;
  const rolle = ROLLE_VON[a.rolle as RolleId]?.name ?? a.rolle;
  const zeilen = [
    `Freigabe · ${rolle}`,
    "",
    a.titel,
    "",
    `Warum: ${kurz(a.begruendung, 600)}`,
    ...(a.erwartung ? [`Erwartung: ${kurz(a.erwartung, 300)}`] : []),
  ];
  if (p?.rechtAusgefallen) {
    // Die Routine von Marke & Recht kam nicht (aktionenRepo.ts rechtAusfall) — das muss oben stehen, nicht im Kleingedruckten.
    zeilen.push(`⚠️ ${RECHT_AUSFALL_TEXT} — nur der Code hat geprüft (${p.urteil === "freigeben" ? "ok" : p.urteil ?? "–"}). Bitte selbst lesen.`);
  } else if (p) {
    const zm = p.zweiteMeinung;
    const wer = zm?.ueber === "abo" ? "Urteil (Routine)" : "zweite Meinung";
    zeilen.push(
      `Marke & Recht: Code ${p.urteil === "freigeben" ? "ok" : p.urteil ?? "–"}${zm ? `, ${wer} ${zm.urteil}${zm.gruende?.length ? ` (${kurz(zm.gruende.join("; "), 200)})` : ""}${zm.aenderung ? ` — Vorschlag: ${kurz(zm.aenderung, 300)}` : ""}` : ""}`,
    );
  }
  zeilen.push(`Stufe ${a.stufe}${a.stufe === 4 ? " (immer dein Ja)" : ""}${a.faelligBis ? ` · verfällt ${a.faelligBis.toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}`);
  return zeilen.join("\n");
}

function knoepfe(id: string, mitJa = true) {
  return {
    inline_keyboard: [
      mitJa ? [{ text: "✓ Ja", callback_data: `mk:j:${id}` }, { text: "✗ Nein", callback_data: `mk:n:${id}` }] : [{ text: "✗ Nein", callback_data: `mk:n:${id}` }],
      [{ text: mitJa ? "Ansehen oder ändern" : "Ansehen und freigeben", url: `${publicAppUrl()}/admin/marketing/freigaben#${id}` }],
    ],
  };
}

/**
 * Die Bilder einer Aktion mit selbst gestalteten Folien, als JPEG-Adressen
 * (dieselben, die Instagram bekaeme). Leer, wenn keine Folie eigen ist —
 * Vorlagen-Folien rendert der Code aus dem geprueften Text, dort reicht er.
 */
export function bilderZumZeigen(a: { typ: string; nutzlast: unknown }): string[] {
  return folienMitBild(a).map((f) => f.url);
}

/**
 * Die Folien einer Aktion mit eigenen Bildern — je Folie ihr titel/text und
 * die Bild-Adresse (JPEG, wie sie hinausginge). Dieselbe Liste fuer Telegram
 * (bilderZumZeigen) und fuer Marke & Recht (werkzeuge.ts pruefungen_lesen),
 * damit die Routine jedes Bild mit dem Text DERSELBEN Folie vergleicht.
 */
export function folienMitBild(a: { typ: string; nutzlast: unknown }): { nr: number; folie: Folie; url: string }[] {
  const n = (a.nutzlast ?? {}) as Record<string, unknown>;
  if (!eigeneBilder(a.typ, n).length) return [];
  const app = publicAppUrl();
  if (a.typ === "instagram.beitrag") return ((n.folien as Folie[]) ?? []).slice(0, 10).map((f, i) => ({ nr: i + 1, folie: f, url: bildUrl(app, f, "hoch", { jpeg: true }) }));
  if (a.typ === "meta.anzeige") return [{ nr: 1, folie: n.bild as Folie, url: bildUrl(app, n.bild as Folie, "quadrat", { jpeg: true }) }];
  return [];
}

/** Schickt die noch nicht gemeldeten wartenden Aktionen. Gibt die Zahl gesendeter Nachrichten zurueck. */
export async function meldeWartende(): Promise<{ gesendet: number; offen: number }> {
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  const neu = await db
    .select()
    .from(marketingAktionen)
    .where(and(eq(marketingAktionen.status, "wartet"), isNull(marketingAktionen.telegram)))
    .orderBy(marketingAktionen.createdAt);
  if (!ziele.length || !neu.length) return { gesendet: 0, offen: neu.length };
  const ziel = ziele[0];
  // EIN Versand fuer den ganzen Takt: hat der Marketing-Bot einmal 403
  // bekommen, gehen die weiteren Freigaben gleich ueber den Coach-Bot.
  const v = neuerVersand();
  let gesendet = 0;
  for (const a of neu.slice(0, FREIGABEN_JE_TAKT)) {
    try {
      // Selbst gestaltete Folien: erst die Bilder, dann die Nachricht. Nur
      // wenn sie wirklich angekommen sind, gibt es den Ja-Knopf — den Text im
      // Bild liest der Code nicht, also muss ihn dein Blick lesen.
      const bilder = bilderZumZeigen(a);
      let gezeigt = false;
      // Die Nummern der Bild-Nachrichten: wer auf ein Bild antwortet, meint die Freigabe darunter (freigabeZuNachricht).
      let bilderIds: number[] = [];
      if (bilder.length) {
        try {
          const antwort =
            bilder.length === 1
              ? await anInhaber(v, "sendPhoto", { chat_id: ziel.chatId, photo: bilder[0] })
              : await anInhaber(v, "sendMediaGroup", { chat_id: ziel.chatId, media: bilder.map((u) => ({ type: "photo", media: u })) });
          bilderIds = nachrichtenIds(antwort);
          gezeigt = true;
        } catch (err) {
          console.warn(`[Marketing] Bilder der Freigabe ${a.id} nicht gesendet:`, err instanceof Error ? err.message : err);
        }
      }
      const zusatz = bilder.length
        ? gezeigt
          ? "\n\nDie Bilder oben sind selbst gestaltet (Claude Code). Den Text darin liest der Code nicht — erst ansehen, dann Ja."
          : "\n\nSelbst gestaltete Bilder liessen sich hier nicht zeigen — freigeben nur auf der Seite, dort stehen sie."
        : "";
      const r = (await anInhaber(v, "sendMessage", {
        chat_id: ziel.chatId,
        text: `${freigabeText(a)}${zusatz}\n\n${ANTWORT_HINWEIS}`,
        reply_markup: knoepfe(a.id, !bilder.length || gezeigt),
        disable_web_page_preview: true,
      })) as { message_id?: number };
      // `bot`: wer gesendet hat — nur der kann die Nachricht spaeter umschreiben,
      // und nur in seinem Chat zaehlt eine Antwort darauf (freigabeZuNachricht).
      await db
        .update(marketingAktionen)
        .set({
          telegram: {
            chatId: ziel.chatId,
            messageId: r?.message_id ?? null,
            bot: v.bot,
            ...(bilder.length ? { bilderGezeigt: gezeigt, ...(bilderIds.length ? { bilderIds } : {}) } : {}),
          },
        })
        .where(eq(marketingAktionen.id, a.id));
      gesendet++;
    } catch (err) {
      console.error(`[Marketing] Freigabe ${a.id} nicht per Telegram gesendet:`, err);
    }
  }
  const rest = neu.length - FREIGABEN_JE_TAKT;
  if (rest > 0) {
    await anInhaber(v, "sendMessage", {
      chat_id: ziel.chatId,
      text: `Und ${rest} weitere Vorschläge warten auf dich: ${publicAppUrl()}/admin/marketing/freigaben`,
      disable_web_page_preview: true,
    }).catch(() => {});
    // Als gemeldet markieren, damit die Sammelzeile nicht jede Stunde wiederkommt.
    for (const a of neu.slice(FREIGABEN_JE_TAKT)) {
      await db.update(marketingAktionen).set({ telegram: { chatId: ziel.chatId, messageId: null, sammel: true, bot: v.bot } }).where(eq(marketingAktionen.id, a.id));
    }
  }
  return { gesendet, offen: neu.length };
}

/**
 * Zu welcher Freigabe gehoert die Nachricht, auf die der Inhaber antwortet?
 * Die Freigabe selbst oder eines ihrer Bilder (`bilderIds`) — und nur, wenn
 * DIESER Bot sie geschickt hat: jeder Bot fuehrt seinen eigenen Chat mit dem
 * Inhaber, die Nachrichtennummern zaehlen je Bot, und im privaten Chat ist
 * die Chat-ID bei beiden dieselbe (seine Telegram-ID). null: keine Freigabe.
 */
export async function freigabeZuNachricht(chatId: number, messageId: number, bot: TelegramBot): Promise<string | null> {
  if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(messageId)) return null;
  const t = marketingAktionen.telegram;
  const zeilen = await db
    .select({ id: marketingAktionen.id, telegram: t })
    .from(marketingAktionen)
    .where(
      sql`${t}->>'chatId' = ${String(chatId)} and (${t}->>'messageId' = ${String(messageId)} or coalesce(${t}->'bilderIds', '[]'::jsonb) @> ${JSON.stringify([messageId])}::jsonb)`,
    )
    .orderBy(desc(marketingAktionen.createdAt))
    .limit(5);
  return zeilen.find((z) => senderBot(z.telegram as { bot?: unknown } | null) === bot)?.id ?? null;
}

/** Nach einer Entscheidung: Nachricht umschreiben, Knoepfe weg — mit dem Bot, der sie geschickt hat. */
export async function schliesseNachricht(aktionId: string, zusatz: string): Promise<void> {
  const [a] = await db.select().from(marketingAktionen).where(eq(marketingAktionen.id, aktionId)).limit(1);
  const t = a?.telegram as { chatId?: number; messageId?: number | null; bot?: string } | null;
  if (!a || !t?.chatId || !t.messageId) return;
  await telegramAufruf(
    "editMessageText",
    {
      chat_id: t.chatId,
      message_id: t.messageId,
      text: `${freigabeText(a)}\n\n${zusatz}`,
      reply_markup: { inline_keyboard: [] },
      disable_web_page_preview: true,
    },
    senderBot(t),
  ).catch((err) => console.warn("[Marketing] Freigabe-Nachricht liess sich nicht umschreiben:", err instanceof Error ? err.message : err));
}

/** Der Wochenbericht des CMO, und Alarme der Notbremse. */
export async function sendeBerichtAnBetreiber(titel: string, text: string): Promise<boolean> {
  const ziele = await getBetreiberTelegramZiele().catch(() => []);
  if (!ziele.length) return false;
  await anInhaber(neuerVersand(), "sendMessage", {
    chat_id: ziele[0].chatId,
    text: kurz(`${titel}\n\n${text}\n\n${publicAppUrl()}/admin/marketing`, 4000),
    disable_web_page_preview: true,
  });
  return true;
}

// ── BEWERTUNGEN (lib/bewertungFreigabe.ts, seit dem 18.10.2026) ──────────────
//
// Dieselbe Regel wie fuer jede Freigabe: neue Nachrichten ueber den Bot, den
// marketingBot() waehlt, bei 403 ueber den Coach-Bot mit Hinweis — und
// umgeschrieben wird mit dem Bot, der gesendet hat. Die Knoepfe tragen
// "bf:j:<id>" bzw. "bf:n:<id>" (lib/telegramTasten.ts).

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
// Dieselbe Bot-Regel wie fuer jede Freigabe. Der Beitrag kommt als BILD mit
// Text und Knoepfen in EINER Nachricht (sendPhoto mit caption): Telegram holt
// das Bild selbst von Instagrams Adresse. Klappt das nicht (die Adresse ist
// abgelaufen, Telegram kommt nicht hin), dieselbe Meldung ohne Bild — der Knopf
// „Beitrag öffnen“ zeigt es dann. Umgeschrieben wird ein Bild mit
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
