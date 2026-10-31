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
import { getConnectionOhneToken, istKontoKuerzlichAktiv } from "./repo";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { whatsappSendebereit } from "./messengerKanaele";
import { neueWarteId, sendeWhatsAppVonSichAus } from "./whatsappVersand";

/**
 * Wie lange nach der letzten Chat-Aktivitaet ein Konto ohne Messenger noch
 * proaktive Nachrichten bekommt. Sie landen im Web-Chat; nach zwei Wochen ohne
 * jedes Lebenszeichen wird dafuer kein Modellaufruf mehr bezahlt.
 */
export const WEB_AKTIV_TAGE = 14;

export type Zustellwege = {
  /** Wessen Nachricht — WhatsApp braucht den Athleten fuer das 24-Stunden-Fenster. */
  userId: string;
  /** Kann mindestens ein Kanal die Nachricht wirklich ausliefern? */
  moeglich: boolean;
  /** true = kein Messenger, aber das Konto ist in Benutzung -> nur Web-Chat. */
  nurWebChat: boolean;
  /** Warum nicht — im Klartext für /admin und das Protokoll. */
  grund: string | null;
  telegramChatId: number | null;
  whatsappTo: string | null;
};

export const KEIN_KANAL =
  "Kein Messenger verbunden — der Athlet hat weder Telegram noch WhatsApp verknüpft.";
const NICHT_KONFIGURIERT =
  "Messenger verbunden, aber serverseitig nicht konfiguriert (TELEGRAM_BOT_TOKEN bzw. WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID fehlen) — es wurde kein Modellaufruf gemacht.";

/**
 * Prüft VOR dem Modellaufruf, ob überhaupt jemand die Nachricht bekommen kann.
 */
export async function zustellwege(userId: string): Promise<Zustellwege> {
  const [telegramConn, whatsappConn, athletAktiv] = await Promise.all([
    getConnectionOhneToken(userId, "telegram"),
    getConnectionOhneToken(userId, "whatsapp"),
    // "Wird dieses Konto ueberhaupt benutzt?" — jede proaktive Nachricht wird
    // ZUSAETZLICH im Chatverlauf gespeichert und ist damit im Web sichtbar,
    // auch ohne Messenger. Der Athlet muss dafuer aber irgendwann hinschauen.
    // Geschrieben ODER die Einrichtung abgeschlossen (repo.ts istKontoKuerzlichAktiv).
    istKontoKuerzlichAktiv(userId, WEB_AKTIV_TAGE),
  ]);

  const telegramOk = Boolean(telegramConn?.externalId && process.env.TELEGRAM_BOT_TOKEN);
  const whatsappOk = Boolean(whatsappConn?.externalId && whatsappSendebereit());

  const verbunden = Boolean(telegramConn?.externalId || whatsappConn?.externalId);
  const messengerOk = telegramOk || whatsappOk;
  // Ohne Messenger trotzdem erzeugen, WENN das Konto in Benutzung ist: die
  // Nachricht landet im Web-Chat und wird dort gelesen. Vorher war das ein
  // hartes Nein — ein Tester, der sich nur registriert und die Uhr verbindet,
  // hoerte nie etwas von sich aus, obwohl das das Kernversprechen ist.
  // Die Aktivitaets-Bedingung haelt die Kosten im Rahmen: fuer ein totes Konto
  // wird weiterhin kein Modellaufruf bezahlt.
  const webAktiv = !messengerOk && athletAktiv;
  return {
    userId,
    moeglich: messengerOk || webAktiv,
    nurWebChat: webAktiv,
    grund: messengerOk
      ? null
      : webAktiv
        ? null
        : verbunden
          ? NICHT_KONFIGURIERT
          : `${KEIN_KANAL} Und im Web hat er seit ${WEB_AKTIV_TAGE} Tagen nichts geschrieben — deshalb kein Modellaufruf.`,
    telegramChatId: telegramOk ? Number(telegramConn!.externalId) : null,
    whatsappTo: whatsappOk ? whatsappConn!.externalId! : null,
  };
}

export const ZUSTELL_VERSUCHE = 3;

export type Zustellergebnis = {
  ok: boolean;
  fehler: string | null;
  /**
   * "web" heisst: es lief KEIN Messenger-Versand — der Text steht nur im
   * Chatverlauf. Der Aufrufer soll das so protokollieren, statt pauschal
   * "gesendet" zu melden.
   */
  kanal: "messenger" | "web";
};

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
): Promise<Zustellergebnis> {
  if (!wege.moeglich) return { ok: false, fehler: wege.grund, kanal: "messenger" };

  // Steuermarker des Coachs werden hier NICHT entfernt, sondern in
  // sendMessage() bzw. sendWhatsAppMessage() — also unmittelbar am Transport.
  // Dort laufen auch die Antworten der eingehenden Webhooks durch, die gar
  // nicht ueber diese Funktion gehen. Zweimal strippen waere harmlos, aber
  // zwei Stellen mit derselben Regel laufen irgendwann auseinander.

  // Kein Messenger, aber das Konto ist aktiv: nichts zu verschicken, und das
  // ist kein Fehler — der Aufrufer hat den Text bereits im Verlauf abgelegt.
  if (wege.telegramChatId == null && wege.whatsappTo == null) {
    return { ok: true, fehler: null, kanal: "web" };
  }

  // JEDER KANAL FUER SICH (26.09.2026). Vorher lagen beide Sendungen in EINER
  // Wiederholungsschleife: scheiterte WhatsApp, schickte der naechste Versuch
  // die Telegram-Nachricht noch einmal — wer beides verknuepft hatte, bekam
  // sie bis zu dreimal. Unsichtbar, solange WhatsApp abgeschaltet war.
  const ergebnisse: { kanal: string; fehler: string | null }[] = [];
  if (wege.telegramChatId != null) {
    const chatId = wege.telegramChatId;
    ergebnisse.push({ kanal: "Telegram", fehler: await mitWiederholung(() => sendTelegramMessage(chatId, text), `${etikett} (Telegram)`) });
  }
  if (wege.whatsappTo != null) {
    const to = wege.whatsappTo;
    // Dieselbe Kennung ueber alle Versuche: faellt der erste nach dem Ablegen
    // der wartenden Nachricht aus, legt der zweite sie nicht noch einmal ab.
    const warteId = neueWarteId();
    ergebnisse.push({
      kanal: "WhatsApp",
      fehler: await mitWiederholung(() => sendeWhatsAppVonSichAus(wege.userId, to, text, { warteId }), `${etikett} (WhatsApp)`),
    });
  }
  const gescheitert = ergebnisse.filter((e) => e.fehler != null);
  const fehler = gescheitert.length > 0 ? gescheitert.map((e) => `${e.kanal}: ${e.fehler}`).join(" · ") : null;
  // Angekommen ist die Nachricht, sobald EIN Kanal sie angenommen hat. Der
  // andere Fehlschlag steht trotzdem in `fehler` und im Log.
  return { ok: gescheitert.length < ergebnisse.length, fehler, kanal: "messenger" };
}

/** Bis zu ZUSTELL_VERSUCHE Versuche mit wachsender Pause. Gibt den letzten Fehler zurueck, null = angekommen. */
async function mitWiederholung(senden: () => Promise<unknown>, etikett: string): Promise<string | null> {
  let fehler: string | null = null;
  for (let versuch = 1; versuch <= ZUSTELL_VERSUCHE; versuch++) {
    try {
      await senden();
      return null;
    } catch (err) {
      fehler = err instanceof Error ? err.message : String(err);
      console.error(`${etikett}: Zustellung ${versuch}/${ZUSTELL_VERSUCHE} fehlgeschlagen:`, err);
      if (versuch < ZUSTELL_VERSUCHE) await new Promise((r) => setTimeout(r, 400 * versuch));
    }
  }
  return fehler;
}
