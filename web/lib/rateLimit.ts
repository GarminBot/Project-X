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
