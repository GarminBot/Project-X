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
import { eigeneBilder } from "./aktionen";
import { RECHT_AUSFALL_TEXT } from "./aktionenRepo";
import { bildUrl, type Folie } from "./bilder";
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
      // Selbst gestaltete Folien: erst die Bilder, dann die Nachricht. Nur
      // wenn sie wirklich angekommen sind, gibt es den Ja-Knopf — den Text im
      // Bild liest der Code nicht, also muss ihn dein Blick lesen.
      const bilder = bilderZumZeigen(a);
      let gezeigt = false;
      if (bilder.length) {
        try {
          if (bilder.length === 1) await telegramAufruf("sendPhoto", { chat_id: ziel.chatId, photo: bilder[0] });
          else await telegramAufruf("sendMediaGroup", { chat_id: ziel.chatId, media: bilder.map((u) => ({ type: "photo", media: u })) });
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
      const r = (await telegramAufruf("sendMessage", {
        chat_id: ziel.chatId,
        text: freigabeText(a) + zusatz,
        reply_markup: knoepfe(a.id, !bilder.length || gezeigt),
        disable_web_page_preview: true,
      })) as { message_id?: number };
      await db
        .update(marketingAktionen)
        .set({ telegram: { chatId: ziel.chatId, messageId: r?.message_id ?? null, ...(bilder.length ? { bilderGezeigt: gezeigt } : {}) } })
        .where(eq(marketingAktionen.id, a.id));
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
