// Freigaben per Telegram — damit dein Ja oder Nein ein Tipp auf dem Handy ist.
//
// Jede wartende Aktion bekommt EINE Nachricht an das Admin-Konto mit
// Telegram (dieselbe Verknuepfung wie die Betriebsalarme): Titel, Rolle,
// Begruendung, Pruefung, und zwei Knoepfe. „ändern: …“ geht auf der Seite
// (/admin/marketing/freigaben), weil es einen Text braucht.
//
// Hoechstens FREIGABEN_JE_TAKT einzelne Nachrichten pro Takt, der Rest als
// eine Sammelzeile — eine Warteschlange, die das Handy flutet, wird zum
// Reflex-Klick (AUFTRAG Abschnitt 3).
//
// Die Knoepfe tragen "mk:j:<id>" bzw. "mk:n:<id>" (lib/telegramTasten.ts);
// beim Tipp prueft lib/telegram.ts, dass der Chat einem Admin gehoert.

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";
import { publicAppUrl } from "../appUrl";
import { getAdminTelegramZiele } from "../repo";
import { telegramAufruf } from "../telegram";
import { ROLLE_VON, type RolleId } from "./rollen";

export const FREIGABEN_JE_TAKT = 5;

const kurz = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function freigabeText(a: {
  titel: string;
  rolle: string;
  begruendung: string;
  erwartung: string | null;
  stufe: number;
  pruefung: unknown;
  faelligBis: Date | null;
}): string {
  const p = a.pruefung as { urteil?: string; zweiteMeinung?: { urteil?: string; gruende?: string[] } | null } | null;
  const rolle = ROLLE_VON[a.rolle as RolleId]?.name ?? a.rolle;
  const zeilen = [
    `Freigabe · ${rolle}`,
    "",
    a.titel,
    "",
    `Warum: ${kurz(a.begruendung, 600)}`,
    ...(a.erwartung ? [`Erwartung: ${kurz(a.erwartung, 300)}`] : []),
  ];
  if (p) {
    const zm = p.zweiteMeinung;
    zeilen.push(`Marke & Recht: Code ${p.urteil === "freigeben" ? "ok" : p.urteil ?? "–"}${zm ? `, zweite Meinung ${zm.urteil}${zm.gruende?.length ? ` (${kurz(zm.gruende.join("; "), 200)})` : ""}` : ""}`);
  }
  zeilen.push(`Stufe ${a.stufe}${a.stufe === 4 ? " (immer dein Ja)" : ""}${a.faelligBis ? ` · verfällt ${a.faelligBis.toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}`);
  return zeilen.join("\n");
}

function knoepfe(id: string) {
  return {
    inline_keyboard: [
      [
        { text: "✓ Ja", callback_data: `mk:j:${id}` },
        { text: "✗ Nein", callback_data: `mk:n:${id}` },
      ],
      [{ text: "Ansehen oder ändern", url: `${publicAppUrl()}/admin/marketing/freigaben#${id}` }],
    ],
  };
}

/** Schickt die noch nicht gemeldeten wartenden Aktionen. Gibt die Zahl gesendeter Nachrichten zurueck. */
export async function meldeWartende(): Promise<{ gesendet: number; offen: number }> {
  const ziele = await getAdminTelegramZiele().catch(() => []);
  const neu = await db
    .select()
    .from(marketingAktionen)
    .where(and(eq(marketingAktionen.status, "wartet"), isNull(marketingAktionen.telegram)))
    .orderBy(marketingAktionen.createdAt);
  if (!ziele.length || !neu.length) return { gesendet: 0, offen: neu.length };
  const ziel = ziele[0];
  let gesendet = 0;
  for (const a of neu.slice(0, FREIGABEN_JE_TAKT)) {
    try {
      const r = (await telegramAufruf("sendMessage", { chat_id: ziel.chatId, text: freigabeText(a), reply_markup: knoepfe(a.id), disable_web_page_preview: true })) as { message_id?: number };
      await db.update(marketingAktionen).set({ telegram: { chatId: ziel.chatId, messageId: r?.message_id ?? null } }).where(eq(marketingAktionen.id, a.id));
      gesendet++;
    } catch (err) {
      console.error(`[Marketing] Freigabe ${a.id} nicht per Telegram gesendet:`, err);
    }
  }
  const rest = neu.length - FREIGABEN_JE_TAKT;
  if (rest > 0) {
    await telegramAufruf("sendMessage", {
      chat_id: ziel.chatId,
      text: `Und ${rest} weitere Vorschläge warten auf dich: ${publicAppUrl()}/admin/marketing/freigaben`,
      disable_web_page_preview: true,
    }).catch(() => {});
    // Als gemeldet markieren, damit die Sammelzeile nicht jede Stunde wiederkommt.
    for (const a of neu.slice(FREIGABEN_JE_TAKT)) {
      await db.update(marketingAktionen).set({ telegram: { chatId: ziel.chatId, messageId: null, sammel: true } }).where(eq(marketingAktionen.id, a.id));
    }
  }
  return { gesendet, offen: neu.length };
}

/** Nach einer Entscheidung: Nachricht umschreiben, Knoepfe weg. */
export async function schliesseNachricht(aktionId: string, zusatz: string): Promise<void> {
  const [a] = await db.select().from(marketingAktionen).where(eq(marketingAktionen.id, aktionId)).limit(1);
  const t = a?.telegram as { chatId?: number; messageId?: number | null } | null;
  if (!a || !t?.chatId || !t.messageId) return;
  await telegramAufruf("editMessageText", {
    chat_id: t.chatId,
    message_id: t.messageId,
    text: `${freigabeText(a)}\n\n${zusatz}`,
    reply_markup: { inline_keyboard: [] },
    disable_web_page_preview: true,
  }).catch((err) => console.warn("[Marketing] Freigabe-Nachricht liess sich nicht umschreiben:", err instanceof Error ? err.message : err));
}

/** Der Wochenbericht des CMO, und Alarme der Notbremse. */
export async function sendeBerichtAnBetreiber(titel: string, text: string): Promise<boolean> {
  const ziele = await getAdminTelegramZiele().catch(() => []);
  if (!ziele.length) return false;
  await telegramAufruf("sendMessage", {
    chat_id: ziele[0].chatId,
    text: kurz(`${titel}\n\n${text}\n\n${publicAppUrl()}/admin/marketing`, 4000),
    disable_web_page_preview: true,
  });
  return true;
}
