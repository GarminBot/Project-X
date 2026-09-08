// Fehlversuchs-Zaehler fuer Anmeldung und Registrierung.
//
// ── WARUM IN DER DATENBANK ─────────────────────────────────────────────────
// Auf Vercel hat JEDE Invocation ihren eigenen Prozessspeicher. Ein Zaehler in
// einer Map waere also praktisch wirkungslos: zehn parallele Anfragen landen
// auf zehn Instanzen und zaehlen jede bei eins an. Genau diese Lektion hat
// dieses Projekt schon einmal gelernt (die Entdopplung der ungefragten
// Nachrichten lag anfangs in einem Set und liess sechs Nachrichten in neun
// Sekunden durch).
//
// ── WARUM EIN EINZIGES UPSERT ──────────────────────────────────────────────
// Lesen, pruefen, schreiben waere ein Wettlauf: zwischen Lesen und Schreiben
// koennen beliebig viele weitere Versuche durchlaufen. Das `on conflict do
// update` unten ist EINE atomare Anweisung — der Zaehler kann nicht daneben
// liegen, egal wie viele Anfragen gleichzeitig kommen.
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type LimitRegel = {
  /** Wie viele Versuche im Fenster erlaubt sind, bevor gesperrt wird. */
  maxVersuche: number;
  /** Laenge des Zaehlfensters in Minuten. */
  fensterMinuten: number;
  /** Wie lange nach dem Ueberschreiten gesperrt wird. */
  sperreMinuten: number;
};

/**
 * Anmeldung: fuenf Fehlversuche in 15 Minuten, dann 15 Minuten Sperre.
 *
 * Bewusst nicht schaerfer. Wer sein eigenes Passwort dreimal vertippt, soll
 * nicht ausgesperrt werden — und wer raet, kommt mit fuenf Versuchen pro
 * Viertelstunde nirgendwo hin: das sind 480 pro Tag gegen einen Raum, den
 * selbst ein achtstelliges Passwort nicht in Jahren hergibt.
 */
export const LOGIN_REGEL: LimitRegel = { maxVersuche: 5, fensterMinuten: 15, sperreMinuten: 15 };

/**
 * Registrierung: fuenf Versuche pro Stunde und IP.
 *
 * Gezaehlt werden VERSUCHE, nicht angelegte Konten — auch ein falscher
 * Einladungscode zaehlt, sonst liesse sich damit beliebig lange probieren.
 * Drei waren zu knapp: wer den Code einmal vertippt, haette danach nur noch
 * einen Versuch. Die eigentliche Schranke ist ohnehin der Code selbst.
 */
export const SIGNUP_REGEL: LimitRegel = { maxVersuche: 5, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Nachrichten an den Coach — Web-Chat UND Messenger, EIN Zaehler je Athlet.
 *
 * Der Befund (05.09.2026): auf den vier Pfaden, die einen Modellaufruf
 * ausloesen, gab es keinerlei Frequenzgrenze. Die einzige Bremse war die
 * Notbremse bei 50 $ im Monat (lib/budget.ts) — bis dahin konnte ein Konto so
 * viele Anfragen pro Minute schicken, wie es wollte, jede mit einem Text
 * beliebiger Laenge. Ein Konto braucht zwar eine Einladung, aber ein Tester
 * mit einem Skript oder ein gestohlenes Cookie reicht.
 *
 * 30 in 10 Minuten trifft niemanden, der tippt: gemessen sind 8.4 Nachrichten
 * je Athlet und TAG. Es trifft ein Skript nach einer halben Minute. Sperre 10
 * Minuten — lang genug, dass ein Flood nichts mehr kostet, kurz genug, dass ein
 * echter Athlet nach einem Tippfehler nicht ausgesperrt bleibt.
 *
 * Gilt fuer JEDES Konto, auch die vom Abo-Modell freigeschalteten
 * (lib/probezeit.ts): das hier ist Missbrauchsschutz, keine Sparstufe — ein
 * gestohlenes Cookie des Betreiberkontos waere sonst der teuerste Zugang
 * ueberhaupt. Erste von drei Stufen, die anderen zwei sind die Notbremsen in
 * lib/budget.ts.
 */
export const CHAT_REGEL: LimitRegel = { maxVersuche: 30, fensterMinuten: 10, sperreMinuten: 10 };

/** Essensfoto — Bildverstehen ist der teuerste Einzelaufruf, deshalb enger. */
export const MEAL_REGEL: LimitRegel = { maxVersuche: 20, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * PDF-Auswertung — EIN Bucket fuer alle drei Wege (Web-Anhang, Telegram,
 * /profil). Die Skeptiker-Runde vom 05.09.2026 fand, dass die Chat-Drossel
 * Nachrichten zaehlt, eine Nachricht aber bis zu drei PDFs traegt, und dass
 * Telegram-PDF und /profil-Upload VOR jeder Drossel liefen — bei einem Aufruf
 * mit 20'000 Tokens plus OCR, dem teuersten des Projekts. Fuenf pro Stunde
 * reichen fuer jedes Kennenlernen; Sperre eine Stunde.
 */
export const DOKUMENT_REGEL: LimitRegel = { maxVersuche: 5, fensterMinuten: 60, sperreMinuten: 60 };

/** Naehrwert-Ziele ableiten — ein Klick, ein Modellaufruf, kein Frische-Kurzschluss. */
export const ERNAEHRUNG_REGEL: LimitRegel = { maxVersuche: 5, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Mailversand aus einem OEFFENTLICHEN Formular (Passwort vergessen).
 *
 * Eigener Bucket, gezaehlt nach IP — NICHT nach E-Mail und NICHT im
 * Login-Bucket: sonst sperrt ein Fremder mit sechs POSTs ein beliebiges Konto
 * 15 Minuten aus, ohne dessen Passwort zu kennen. Und nicht zu eng, weil
 * hinter einer geteilten Adresse (Firma, Mobilfunk) mehrere Athleten sitzen
 * koennen.
 *
 * Der Grund fuer die Grenze ist nicht Missbrauch durch Athleten, sondern das
 * Mailkontingent: Resend erlaubt im Gratis-Tarif 100 Mails am Tag, und ein
 * offenes Formular ohne Decke waere in Minuten damit fertig — danach kaeme
 * WEDER eine Bestaetigung NOCH ein Reset mehr durch, fuer niemanden.
 */
export const RESET_MAIL_REGEL: LimitRegel = { maxVersuche: 6, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Checkout- und Portal-Sitzungen bei Stripe (lib/aboActions.ts). Sie kosten
 * kein Geld, aber jede legt bei Stripe ein Objekt an — ein Skript, das den
 * Knopf tausendmal drueckt, wuerde das Dashboard mit Sitzungen fluten. Zehn
 * in der Stunde reichen jedem, der wirklich ein Abo abschliessen will.
 */
export const ABO_REGEL: LimitRegel = { maxVersuche: 10, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Schnellantworten im Messenger ("ok", "danke", eine RPE-Zahl) kosten kein
 * Modell, schreiben aber zwei Zeilen und laden den Zustand — ein Flood aus
 * "ok" fuellt die Datenbank. Sehr weit, damit kein echter Athlet je hineinlaeuft.
 */
export const SCHNELL_REGEL: LimitRegel = { maxVersuche: 120, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Obergrenze fuer den Text EINER Nachricht. Anhaenge waren laengst gedeckelt
 * (3 x 4 MB), der Text nicht: 500'000 Zeichen sind rund 140'000 Tokens — auf
 * dem Not-Schalter Claude etwa 30 Rappen je Nachricht, und ohne Frequenzgrenze
 * beliebig oft. 8'000 Zeichen sind das Doppelte von Telegrams eigenem Limit
 * und mehr, als jemand in ein Chatfeld tippt.
 */
export const MAX_NACHRICHT_ZEICHEN = 8_000;

/** Einheitlicher Text fuer eine greifende Drossel — auf allen Pfaden derselbe. */
export function sperrText(sekunden: number): string {
  const min = Math.max(1, Math.ceil(sekunden / 60));
  return `Kurze Pause: du hast in den letzten Minuten sehr viele Nachrichten geschickt. In ${min} Min geht es weiter — dein Plan und deine Daten sind unverändert da.`;
}

export type LimitStand = { erlaubt: boolean; sperreSekunden: number };

/**
 * Zaehlt einen Versuch und sagt, ob er noch erlaubt ist.
 *
 * Wird VOR dem eigentlichen Vorgang aufgerufen, nicht danach — sonst zaehlt
 * ein Angreifer, der die Verbindung abbricht, gar nicht mit. Ein erfolgreicher
 * Login setzt den Zaehler anschliessend ueber `limitZuruecksetzen` zurueck.
 */
export async function pruefeUndZaehle(
  bucket: string,
  schluessel: string,
  regel: LimitRegel,
): Promise<LimitStand> {
  try {
    const rows = await db.execute(sql`
      insert into rate_limits (bucket, schluessel, fenster_start, treffer)
      values (${bucket}, ${schluessel}, now(), 1)
      on conflict (bucket, schluessel) do update set
        -- Ist das Fenster abgelaufen, faengt der Zaehler wieder bei eins an.
        treffer = case
          when rate_limits.fenster_start < now() - make_interval(mins => ${regel.fensterMinuten}) then 1
          else rate_limits.treffer + 1
        end,
        fenster_start = case
          when rate_limits.fenster_start < now() - make_interval(mins => ${regel.fensterMinuten}) then now()
          else rate_limits.fenster_start
        end,
        -- Gesperrt wird erst beim Ueberschreiten. Eine laufende Sperre bleibt
        -- bestehen, auch wenn das Zaehlfenster inzwischen umgeschlagen ist.
        gesperrt_bis = case
          when rate_limits.gesperrt_bis > now() then rate_limits.gesperrt_bis
          when rate_limits.fenster_start >= now() - make_interval(mins => ${regel.fensterMinuten})
               and rate_limits.treffer + 1 > ${regel.maxVersuche}
            then now() + make_interval(mins => ${regel.sperreMinuten})
          else null
        end
      returning greatest(0, extract(epoch from (gesperrt_bis - now()))) as rest
    `);
    const rest = Number((rows.rows?.[0] as { rest?: string | number } | undefined)?.rest ?? 0);
    return rest > 0 ? { erlaubt: false, sperreSekunden: Math.ceil(rest) } : { erlaubt: true, sperreSekunden: 0 };
  } catch (err) {
    // ── IM ZWEIFEL DURCHLASSEN ────────────────────────────────────────────
    // Ein Datenbankproblem darf nicht dazu fuehren, dass sich NIEMAND mehr
    // anmelden kann. Der Schutz ist wichtig, aber er ist nicht die Anwendung.
    console.error(`rateLimit(${bucket}) fehlgeschlagen — Versuch wird durchgelassen:`, err);
    return { erlaubt: true, sperreSekunden: 0 };
  }
}

/** Nach einem erfolgreichen Vorgang: der Zaehler faengt wieder bei null an. */
export async function limitZuruecksetzen(bucket: string, schluessel: string): Promise<void> {
  try {
    await db.execute(sql`delete from rate_limits where bucket = ${bucket} and schluessel = ${schluessel}`);
  } catch (err) {
    console.warn(`limitZuruecksetzen(${bucket}) fehlgeschlagen:`, err);
  }
}

/**
 * Die aufrufende IP, so gut sie auf Vercel bestimmbar ist.
 *
 * `x-forwarded-for` kann eine Kette sein; der ERSTE Eintrag ist der Client.
 * Faelschbar ist der Wert grundsaetzlich — deshalb haengt die Anmeldung
 * zusaetzlich an der E-Mail-Adresse, die sich nicht frei waehlen laesst, wenn
 * man ein bestimmtes Konto angreifen will.
 */
export function ipAus(req: Request): string {
  const kette = req.headers.get("x-forwarded-for");
  const erste = kette?.split(",")[0]?.trim();
  return erste || req.headers.get("x-real-ip") || "unbekannt";
}
