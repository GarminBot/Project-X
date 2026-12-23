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
 * Registrierung: sechzig Versuche pro Stunde und IP — dazu fuenf je Adresse
 * (SIGNUP_ADRESSE_REGEL).
 *
 * Gezaehlt werden VERSUCHE, nicht angelegte Konten — auch ein falscher
 * Einladungscode zaehlt, sonst liesse sich damit beliebig lange probieren.
 *
 * Bis zum 31.10.2026 waren es fuenf je IP. Das war fuer die Zeit gebaut, als
 * eine Einladung noch die Schranke war. Vor dem Flyer am Chlauslauf (5.12.)
 * gemessen: eine oeffentliche IPv4 teilen sich das WLAN am Anlass, ein
 * Familien-Router, Mobilfunk-CGNAT und iCloud Private Relay — die sechste
 * Person hinter derselben Adresse las "Zu viele Registrierungen von hier",
 * eine Stunde lang, auch ueber Google. Zwanzig decken einen Anlass; die
 * Adress-Regel haelt ein Skript an derselben Adresse trotzdem kurz, und das
 * Mailkontingent schuetzt der Tarif bei Resend, nicht eine enge IP-Grenze.
 *
 * Seit dem 01.12.2026 sechzig (Entscheid nach dem Audit vor dem Chlauslauf):
 * am Anlass teilen sich weit mehr als zwanzig Neue dieselbe Adresse im
 * Mobilfunk-NAT, und dieselbe Grenze gilt fuer "Mit Google" (/willkommen).
 * Die Grenze je E-Mail-Adresse bleibt bei fuenf.
 */
export const SIGNUP_REGEL: LimitRegel = { maxVersuche: 60, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Was ein Neuer liest, wenn die Registrierung gedrosselt ist: wie lange noch
 * und — wenn es an der geteilten Adresse liegt — der Ausweg ueber ein anderes
 * Netz. Vorher stand nur "Bitte später nochmal", ohne Zeit und ohne Ausweg.
 */
export function registrierungGedrosseltText(sperreSekunden: number, artDerSperre: "ip" | "adresse"): string {
  const minuten = Math.max(1, Math.ceil(sperreSekunden / 60));
  const wann = minuten === 1 ? "in einer Minute" : `in ${minuten} Minuten`;
  return artDerSperre === "ip"
    ? `Gerade registrieren sich sehr viele über dasselbe Netz. Versuch es ${wann} nochmal — oder sofort mit mobilen Daten bzw. einem anderen Netz.`
    : `Zu viele Versuche mit dieser E-Mail-Adresse. Versuch es ${wann} nochmal.`;
}

/**
 * Garmin verbinden (Passwort-Login, lib/garminConnect.ts) — je Konto drei
 * Anlaeufe in 30 Minuten.
 *
 * Nicht zum Schutz von Sniixx, sondern des Garmin-Kontos: Garmins Anti-Bot
 * hat in diesem Projekt nach zwei Fehlversuchen ein Konto gesperrt
 * (CLAUDE.md, GarminRateLimitError), und alle Logins laufen ueber Vercels
 * gemeinsame Adressen. Wer sein Passwort mehrmals vertippt, soll lieber
 * eine halbe Stunde warten als bei Garmin gesperrt werden.
 */
export const GARMIN_LOGIN_REGEL: LimitRegel = { maxVersuche: 3, fensterMinuten: 30, sperreMinuten: 30 };

/** Registrierung je E-Mail-Adresse: mehr als fuenf Anlaeufe in der Stunde braucht kein Mensch. */
export const SIGNUP_ADRESSE_REGEL: LimitRegel = { maxVersuche: 5, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Anmeldung je IP — viele Konten von derselben Stelle. Sechzig in 15 Minuten:
 * hinter einer geteilten Adresse (WLAN am Anlass, CGNAT) melden sich nach
 * einem Lauf viele gleichzeitig an, und gezaehlt wird jeder Versuch, auch der
 * erfolgreiche. Je Konto bleibt es bei fuenf (LOGIN_REGEL).
 */
export const LOGIN_IP_REGEL: LimitRegel = { ...LOGIN_REGEL, maxVersuche: 60 };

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
 * Wochen-Ernaehrungsplan neu erstellen (Seite und Chat-Werkzeug). Ein Plan ist
 * der groesste Einzelaufruf nach dem Trainingsplan (sieben Tage Ausgabe, bis
 * zu zwei Entwuerfe) — vier pro Stunde reichen fuer jedes Hin und Her.
 */
export const ESSPLAN_REGEL: LimitRegel = { maxVersuche: 4, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * Einkaufsliste und Essensplan als PDF (Seite, Chat, Telegram-Knopf). Kostet
 * kein Modell, aber jede Datei in Telegram ist eine Nachricht — und ein Knopf
 * laesst sich beliebig oft tippen. Zwanzig in zehn Minuten reichen fuer jedes
 * Hin und Her zwischen Handy und Drucker.
 */
export const PDF_REGEL: LimitRegel = { maxVersuche: 20, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Strava-Beschreibung von Hand schreiben oder entfernen (Aktivitaets-Karte).
 * Jeder Klick kostet zwei Strava-Aufrufe gegen das Kontingent der GANZEN
 * Anwendung — zwanzig in zehn Minuten reichen fuer jedes Hin und Her.
 */
export const STRAVA_TEXT_REGEL: LimitRegel = { maxVersuche: 20, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Strecken auf die Garmin-Uhr (lib/garminStrecke.ts), vom Knopf und vom Coach.
 * Gebremst wird je Athlet, damit einer, der haemmert, nicht alle blockiert.
 */
export const GARMIN_STRECKE_REGEL: LimitRegel = { maxVersuche: 10, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Die YouTube-Suche des Coachs im Chat (find_exercise_video, 23.11.2026). Das
 * Kontingent gilt fuer die GANZE App: rund 100 Suchen am Tag, geteilt mit der
 * Suche auf /plan (DEPLOYMENT.md 10i). Zwanzig je Athlet und Tag reichen, um
 * ein ganzes Krafttraining durchzufragen, ohne dass einer allein das
 * Kontingent leert. Das Video aus dem Plan zaehlt nicht mit, es kostet nichts.
 */
export const VIDEO_SUCHE_REGEL: LimitRegel = { maxVersuche: 20, fensterMinuten: 24 * 60, sperreMinuten: 60 };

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

// ── NACHGEZOGEN AM 15.09.2026 (Verkaufs-Audit) ─────────────────────────────

/**
 * Manuelle Syncs ("Jetzt synchronisieren", "Alle aktualisieren"). Die einzige
 * Bremse davor waren die Anbieter selbst — und Garmins Anti-Bot hat in diesem
 * Projekt nach zwei Versuchen das KONTO gesperrt, Stravas Kontingent gehoert
 * der ganzen Anwendung. Sechs Klicks in zehn Minuten reichen jedem Menschen.
 */
export const SYNC_REGEL: LimitRegel = { maxVersuche: 6, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Strava-Webhook je owner_id. Der Aufruf ist unsigniert (Strava bietet keine
 * Signatur), und eine Strava-Athleten-ID ist oeffentlich: jeder POST mit einer
 * bekannten ID stoesst einen Sync gegen das anwendungsweite Kontingent an.
 * Echte Ereignisse kommen je Training einmal, plus ein paar Updates.
 */
export const STRAVA_WEBHOOK_REGEL: LimitRegel = { maxVersuche: 8, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Uhr-Struktur erzeugen (lib/watchStepGen.ts ueber /fit und den Push): ein
 * Modellaufruf je Einheit ohne gespeicherte Struktur, und ein Fehlschlag wird
 * nicht gemerkt — ohne Zaehler liesse sich derselbe Aufruf beliebig oft
 * wiederholen.
 */
export const WATCHSTEP_REGEL: LimitRegel = { maxVersuche: 10, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Apple-Health-Eingang je Konto (Token-Auth ohne Sitzung). Die Sync-App
 * schickt im Hintergrund ein paar Mal am Tag, der Kurzbefehl morgens und
 * abends — 120 in zehn Minuten trifft nur ein Skript.
 */
export const INGEST_REGEL: LimitRegel = { maxVersuche: 120, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Einrichtungs-Freitext (Schritt "Gesundheit und Sonstiges") — ein
 * Modellaufruf je Speichern, vorher ohne jede Grenze.
 */
export const EINRICHTUNG_REGEL: LimitRegel = { maxVersuche: 10, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Kartenbilder. Der teuerste Endpunkt der App war bis zum 19.09.2026 der
 * einzige ohne Grenze: je Abruf Auth, eine Datenbankzeile mit Polyline, ein
 * WMS-Abruf (gemessen 217 KB / 401 ms, bei leerer Antwort ein zweiter beim
 * Rueckfall-Anbieter) und drei sharp-Durchgaenge — rund eine Sekunde
 * Funktionslaufzeit, und das Kontingent beim Kartendienst gehoert der ganzen
 * Anwendung.
 *
 * Der Hauptbelaster war dabei der eigene Client: bis zur Umstellung auf einen
 * Abruf je Geste erzeugte EIN Ziehvorgang bis zu 50 davon. 40 in zehn Minuten
 * decken eine ausgiebige Sitzung (zoomen, ziehen, Stil wechseln, mehrere
 * Einheiten ansehen) und treffen kein menschliches Bedienen.
 */
export const KARTE_REGEL: LimitRegel = { maxVersuche: 40, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * Das Bild nach einer Einheit als Vorschau (app/api/einheit-bild/[id]).
 * Jeder Aufruf holt den Verlauf bei Garmin oder Strava, eine Karte bei
 * swisstopo und rechnet rund drei Sekunden — und Garmins inoffizielle
 * Schnittstelle sperrt Konten, die zu oft fragen. Zehn in zehn Minuten
 * reichen, um ein paar Einheiten anzusehen.
 */
export const EINHEIT_BILD_REGEL: LimitRegel = { maxVersuche: 10, fensterMinuten: 10, sperreMinuten: 10 };

/** Datenexport: eine komplette Kontokopie ist die teuerste Lese-Abfrage der App. */
export const EXPORT_REGEL: LimitRegel = { maxVersuche: 3, fensterMinuten: 60, sperreMinuten: 60 };

/**
 * MCP: Registrierung neuer KI-Apps je IP (lib/mcp/oauthEndpunkte.ts).
 *
 * Grosszuegig, weil Claude sich bei JEDER neuen Verbindung neu registriert und
 * alle Registrierungen aus Anthropics Adressbereich kommen — eine enge Grenze
 * je IP traefe alle Athleten zusammen. Sie haelt nur ein Skript davon ab, die
 * Tabelle zu fluten; das taegliche Aufraeumen nimmt unbenutzte Apps wieder weg.
 */
export const MCP_REGISTRIERUNG_REGEL: LimitRegel = { maxVersuche: 200, fensterMinuten: 60, sperreMinuten: 60 };

/** MCP: Token-Anfragen je App (client_id), nicht je IP — dieselbe Begruendung wie oben. */
export const MCP_TOKEN_REGEL: LimitRegel = { maxVersuche: 120, fensterMinuten: 10, sperreMinuten: 10 };

/**
 * MCP: Werkzeug-Aufrufe je Konto (app/mcp/route.ts). Eine KI ruft fuer eine
 * Antwort oft zehn und mehr Werkzeuge; 300 in 10 Minuten trifft keinen
 * Menschen, der fragt, aber eine Schleife, die nicht mehr aufhoert.
 */
export const MCP_REGEL: LimitRegel = { maxVersuche: 300, fensterMinuten: 10, sperreMinuten: 10 };

/** Der Header, den ein Client bei 429 lesen kann — die Sekunden bis zur Freigabe. */
export function retryAfter(sekunden: number): Record<string, string> {
  return { "retry-after": String(Math.max(1, Math.ceil(sekunden))) };
}

/**
 * Was bei einem Datenbankfehler gilt.
 *
 * "durchlassen" ist die Vorgabe (siehe pruefeUndZaehle): ein Datenbankproblem
 * darf den Coach nicht abschalten. Fuer die AUTH-Zaehler (Login, MFA,
 * Registrierung, Passwort-Reset) ist die Abwaegung umgekehrt — dort ist ein
 * falsches Nein eine Minute Wartezeit, ein falsches Ja ein offenes Raten
 * genau dann, wenn die Verteidigung ausfaellt.
 */
export type ImZweifel = "durchlassen" | "sperren";

/**
 * Aufraeumen: ein Eintrag je (Vorgang, Schluessel) — jede E-Mail, IP und Konto-
 * Kennung, die je gezaehlt wurde, blieb bisher fuer immer stehen. Gelöscht
 * wird, was seit zwei Tagen nicht mehr gezaehlt hat und nicht gesperrt ist;
 * ein erneuter Versuch legt die Zeile einfach neu an. Laeuft stuendlich im
 * Waechter (app/api/cron/watchdog).
 */
export async function raeumeRateLimits(): Promise<number> {
  try {
    const r = await db.execute(sql`
      delete from rate_limits
      where fenster_start < now() - interval '2 days'
        and (gesperrt_bis is null or gesperrt_bis < now())
    `);
    return Number(r.rowCount ?? 0);
  } catch (err) {
    console.warn("raeumeRateLimits fehlgeschlagen:", err);
    return 0;
  }
}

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
  imZweifel: ImZweifel = "durchlassen",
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
    // ── IM ZWEIFEL DURCHLASSEN — AUSSER DER AUFRUFER SAGT SPERREN ──────────
    // Ein Datenbankproblem darf nicht dazu fuehren, dass der Coach fuer alle
    // stillsteht. Die Auth-Zaehler waehlen "sperren": dort ist ein falsches
    // Nein eine Minute Wartezeit, ein falsches Ja ein offenes Raten genau in
    // dem Moment, in dem die Verteidigung ausfaellt (15.09.2026).
    if (imZweifel === "sperren") {
      console.error(`rateLimit(${bucket}) fehlgeschlagen — Versuch wird ABGEWIESEN (Auth-Zaehler):`, err);
      return { erlaubt: false, sperreSekunden: 60 };
    }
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
