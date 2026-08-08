// Zustellung ungefragt verschickter Nachrichten — an EINER Stelle.
//
// Vier Pfade schicken proaktiv (Morgengruss, Gesundheitsalarm, Post-Workout,
// Naehrstoff-Hinweis). Jeder hatte seine eigene Kopie derselben zwei Zeilen,
// und die zwei wichtigen Eigenschaften waren nur in einer davon umgesetzt:
//
//  1. VORAB PRUEFEN, OB UEBERHAUPT ZUGESTELLT WERDEN KANN. Ein verbundener
//     Messenger ist nicht dasselbe wie ein konfigurierter: der Athlet kann
//     Telegram verknuepft haben, waehrend TELEGRAM_BOT_TOKEN serverseitig
//     fehlt. Ohne diese Pruefung wird bei JEDEM Hintergrund-Tick ein
//     Modellaufruf bezahlt, dessen Ergebnis niemand je zu sehen bekommt.
//     Live aufgetreten: lokal ist der Token gesetzt, aber leer.
//
//  2. WIEDERHOLEN. Der Modellaufruf ist zum Zustellzeitpunkt bereits bezahlt
//     und der Tag/die Aktivitaet gilt danach als erledigt — ein einzelner
//     Netz-Aussetzer wuerde die Nachricht also endgueltig verlieren. Drei
//     Versuche mit wachsender Pause kosten nichts und fangen genau das ab.
//
// Diese Funktionen WERFEN NIE. Der Aufrufer entscheidet anhand des Ergebnisses,
// was er protokolliert — aber ein Zustellfehler darf nie einen bereits
// bezahlten Vorgang rueckgaengig machen.
import { getConnection } from "./repo";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { sendWhatsAppMessage } from "./whatsapp";

export type Zustellwege = {
  /** Kann mindestens ein Kanal die Nachricht wirklich ausliefern? */
  moeglich: boolean;
  /** Warum nicht — im Klartext für /admin und das Protokoll. */
  grund: string | null;
  telegramChatId: number | null;
  whatsappTo: string | null;
};

const KEIN_KANAL =
  "Kein Messenger verbunden — der Athlet hat weder Telegram noch WhatsApp verknüpft.";
const NICHT_KONFIGURIERT =
  "Messenger verbunden, aber serverseitig nicht konfiguriert (TELEGRAM_BOT_TOKEN bzw. WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID fehlen) — es wurde kein Modellaufruf gemacht.";

/**
 * Prüft VOR dem Modellaufruf, ob überhaupt jemand die Nachricht bekommen kann.
 */
export async function zustellwege(userId: string): Promise<Zustellwege> {
  const [telegramConn, whatsappConn] = await Promise.all([
    getConnection(userId, "telegram"),
    getConnection(userId, "whatsapp"),
  ]);

  const telegramOk = Boolean(telegramConn?.externalId && process.env.TELEGRAM_BOT_TOKEN);
  const whatsappOk = Boolean(
    whatsappConn?.externalId && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
  );

  const verbunden = Boolean(telegramConn?.externalId || whatsappConn?.externalId);
  return {
    moeglich: telegramOk || whatsappOk,
    grund: telegramOk || whatsappOk ? null : verbunden ? NICHT_KONFIGURIERT : KEIN_KANAL,
    telegramChatId: telegramOk ? Number(telegramConn!.externalId) : null,
    whatsappTo: whatsappOk ? whatsappConn!.externalId! : null,
  };
}

export const ZUSTELL_VERSUCHE = 3;

/**
 * Schickt an alle möglichen Kanäle, mit Wiederholung. Wirft nie.
 *
 * `ok: false` heisst: der Text existiert, ist bezahlt und sollte im Chatverlauf
 * stehen — nur der Messenger hat ihn nicht angenommen.
 */
export async function zustellen(
  wege: Zustellwege,
  text: string,
  etikett: string,
): Promise<{ ok: boolean; fehler: string | null }> {
  if (!wege.moeglich) return { ok: false, fehler: wege.grund };

  let fehler: string | null = null;
  for (let versuch = 1; versuch <= ZUSTELL_VERSUCHE; versuch++) {
    try {
      if (wege.telegramChatId != null) await sendTelegramMessage(wege.telegramChatId, text);
      if (wege.whatsappTo != null) await sendWhatsAppMessage(wege.whatsappTo, text);
      return { ok: true, fehler: null };
    } catch (err) {
      fehler = err instanceof Error ? err.message : String(err);
      console.error(`${etikett}: Zustellung ${versuch}/${ZUSTELL_VERSUCHE} fehlgeschlagen:`, err);
      if (versuch < ZUSTELL_VERSUCHE) await new Promise((r) => setTimeout(r, 400 * versuch));
    }
  }
  return { ok: false, fehler };
}
