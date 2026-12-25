// Eine FESTE Nachricht an den Athleten — Telegram, sonst WhatsApp, sonst Mail,
// immer im Chat.
//
// ── WOFUER ──────────────────────────────────────────────────────────────────
// Meldungen, die kein Modellaufruf sind und die den Athleten auch dann
// erreichen muessen, wenn er das Dashboard wochenlang nicht oeffnet: eine tote
// Datenquelle (lib/quellenAusfall.ts) und ein Uhr-Push, der nach allen
// Versuchen aufgegeben wurde (lib/uhr/pushAufgegeben.ts). Entscheid des
// Betreibers vom 21.09.2026: "eine Telegramnachricht an den Bot, ansonsten
// eine E-Mail."
//
// ── WARUM NICHT lib/deliver.ts ─────────────────────────────────────────────
// deliver.ts ist fuer MODELL-Nachrichten gebaut: es prueft vorab, ob ein
// Modellaufruf ueberhaupt jemanden erreicht, und faellt ohne Messenger auf
// den Web-Chat zurueck — bei einem Konto ohne Aktivitaet gar nicht. Genau das
// darf hier nicht gelten: wer seine Uhr verbunden und dann nie mehr in den
// Chat geschaut hat, ist der, den "deine Garmin-Verbindung ist tot" erreichen
// muss. Mail kennt deliver.ts nicht.
//
// ── WARUM NICHT lib/opsAlarm.ts ────────────────────────────────────────────
// Das ist die Stimme des Betriebs an den Betreiber. Hier spricht der Coach
// zum Athleten, in der ersten Person wie ueberall sonst — deshalb steht der
// Text auch im Chatverlauf.
//
// ── REIHENFOLGE ────────────────────────────────────────────────────────────
// Reservieren (claimNotification, atomar ueber Invocations hinweg) →
// Telegram, sonst WhatsApp, sonst Mail → in den Chat schreiben → bestaetigen.
// WhatsApp kam am 26.09.2026 dazu: wer nur WhatsApp verknuepft hat, bekam
// eine tote Datenquelle vorher nur per Mail gemeldet. Scheitert der
// Versand auf dem gewaehlten Weg, wird die Reservierung zurueckgegeben, damit
// der naechste Lauf es erneut versucht — und der Chat-Eintrag entsteht erst
// mit dem gelungenen Versand, sonst stuende er nach jedem Fehlversuch ein
// weiteres Mal im Verlauf.
import { addCoachMessage, claimNotification, confirmNotification, getConnectionOhneToken, getUserMailKontakt, releaseNotification } from "./repo";
import { mailVersandKonfiguriert, sendeMail } from "./mail";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { whatsappSendebereit } from "./messengerKanaele";
import { sendeWhatsAppVonSichAus } from "./whatsappVersand";
import { antwortZuerst } from "./antwortZuerst";
import { durchsVorliebenTor } from "./gespraechsStand";

export type AthletenMeldung = {
  /** Art der Meldung — der `kind` in sent_notifications. */
  kind: string;
  /** Wodurch sie einmalig wird (je Anlass genau eine). */
  dedupKey: string;
  /** Der Text fuer Telegram und den Chatverlauf. **fett** ist erlaubt. */
  text: string;
  /**
   * Die Mail, falls kein Telegram da ist. Bekommt den vollen Namen aus dem Konto.
   *
   * Fehlt sie, geht die Meldung ohne Telegram nur in den Chat. Fuer Meldungen,
   * die nicht dringend genug fuer eine Mail sind — etwa "fuer dein Rennen habe
   * ich keine passende Streckendatei gefunden" (Vorschlag 2 im Strecken-
   * Auftrag, bestaetigt am 23.09.2026).
   */
  mail?: (name: string | null) => { betreff: string; text: string; html?: string; kopfzeilen?: Record<string, string> };
};

export type MeldungStatus = "gesendet" | "schon-gesendet" | "nur-chat" | "fehler";

export type MeldungErgebnis = {
  status: MeldungStatus;
  kanal: "telegram" | "whatsapp" | "mail" | "chat" | null;
  grund: string;
};

/**
 * Welcher Weg steht offen? Telegram vor WhatsApp vor Mail — reine
 * Entscheidung ueber Verbindung und Konfiguration, ohne etwas zu senden.
 */
export async function meldungsweg(
  userId: string,
): Promise<{ telegramChatId: number | null; whatsappTo: string | null; email: string | null; name: string | null }> {
  const [telegram, whatsapp, kontakt] = await Promise.all([
    getConnectionOhneToken(userId, "telegram"),
    getConnectionOhneToken(userId, "whatsapp"),
    getUserMailKontakt(userId).catch(() => null),
  ]);
  const telegramOk = Boolean(telegram?.externalId && process.env.TELEGRAM_BOT_TOKEN?.trim());
  return {
    telegramChatId: telegramOk ? Number(telegram!.externalId) : null,
    whatsappTo: whatsapp?.externalId && whatsappSendebereit() ? whatsapp.externalId : null,
    email: kontakt?.email && mailVersandKonfiguriert() ? kontakt.email : null,
    name: kontakt?.name ?? null,
  };
}

/** Schickt die Meldung. Wirft nie. */
export async function meldeAthleten(userId: string, m: AthletenMeldung): Promise<MeldungErgebnis> {
  const etikett = `[Meldung ${m.kind}]`;
  let reserviert = false;
  try {
    reserviert = await claimNotification(userId, m.kind, m.dedupKey);
  } catch (err) {
    console.error(`${etikett} Reservierung fehlgeschlagen:`, err);
    return { status: "fehler", kanal: null, grund: "Reservierung nicht moeglich." };
  }
  if (!reserviert) return { status: "schon-gesendet", kanal: null, grund: `${m.kind} fuer ${m.dedupKey} lief bereits.` };

  const text = await durchsVorliebenTor(userId, m.text);
  // Im Chat steht die Meldung in jedem Fall — das ist der Ort, an dem der
  // Athlet nachlesen kann, was der Coach ihm gesagt hat.
  const inDenChat = () => addCoachMessage(userId, "assistant", text).catch((err) => console.error(`${etikett} Chat-Eintrag fehlgeschlagen:`, err));

  let weg: Awaited<ReturnType<typeof meldungsweg>>;
  try {
    weg = await meldungsweg(userId);
  } catch (err) {
    await releaseNotification(userId, m.kind, m.dedupKey).catch(() => {});
    console.error(`${etikett} Weg nicht bestimmbar:`, err);
    return { status: "fehler", kanal: null, grund: "Zustellweg nicht lesbar." };
  }

  // Hat er eben selbst geschrieben, kommt zuerst seine Antwort (R-140).
  await antwortZuerst(userId);

  if (weg.telegramChatId != null) {
    try {
      await sendTelegramMessage(weg.telegramChatId, text);
      await inDenChat();
      await confirmNotification(userId, m.kind, m.dedupKey);
      return { status: "gesendet", kanal: "telegram", grund: "" };
    } catch (err) {
      await releaseNotification(userId, m.kind, m.dedupKey).catch(() => {});
      const fehler = err instanceof Error ? err.message : String(err);
      console.error(`${etikett} Telegram fehlgeschlagen:`, err);
      return { status: "fehler", kanal: "telegram", grund: fehler };
    }
  }

  if (weg.whatsappTo != null) {
    try {
      // Nach 24 h Stille geht eine Vorlage mit dem Anfang raus; der Rest
      // kommt mit einem Tipp (lib/whatsappVersand.ts).
      await sendeWhatsAppVonSichAus(userId, weg.whatsappTo, text);
      await inDenChat();
      await confirmNotification(userId, m.kind, m.dedupKey);
      return { status: "gesendet", kanal: "whatsapp", grund: "" };
    } catch (err) {
      await releaseNotification(userId, m.kind, m.dedupKey).catch(() => {});
      const fehler = err instanceof Error ? err.message : String(err);
      console.error(`${etikett} WhatsApp fehlgeschlagen:`, err);
      return { status: "fehler", kanal: "whatsapp", grund: fehler };
    }
  }

  if (weg.email && m.mail) {
    const inhalt = m.mail(weg.name);
    const versand = await sendeMail({ an: weg.email, ...inhalt, idempotenzSchluessel: `${m.kind}:${userId}:${m.dedupKey}` });
    if (!versand.ok) {
      await releaseNotification(userId, m.kind, m.dedupKey).catch(() => {});
      console.error(`${etikett} Mail an ${weg.email} nicht zugestellt:`, versand.fehler);
      return { status: "fehler", kanal: "mail", grund: versand.fehler };
    }
    await inDenChat();
    await confirmNotification(userId, m.kind, m.dedupKey);
    return { status: "gesendet", kanal: "mail", grund: "" };
  }

  // Weder Telegram noch Mail: der Chat-Eintrag ist alles, was geht. Die
  // Reservierung bleibt bestaetigt — ein Konto ohne Mailadresse und ohne
  // Messenger bekommt beim naechsten Lauf nicht dieselbe Zeile noch einmal.
  await inDenChat();
  await confirmNotification(userId, m.kind, m.dedupKey);
  return { status: "nur-chat", kanal: "chat", grund: "Kein Messenger verbunden und kein Mailversand moeglich — die Meldung steht nur im Chat." };
}
