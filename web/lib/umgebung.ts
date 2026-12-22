/**
 * Was ist gesetzt, und ergibt es Sinn?
 *
 * ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
 *
 * Umgebungsvariablen sind in diesem Projekt die haeufigste Ausfallursache, und
 * fast immer die leiseste. Belegt aus der eigenen Geschichte:
 *
 *   - Der Telegram-Kanal war tot, weil die registrierte Adresse nach dem
 *     Domainwechsel auf die alte Domain zeigte. Sichtbar war: nichts.
 *   - Vorschau-Bereitstellungen brachen ab, weil zwei NEXT_PUBLIC_SUPABASE_*
 *     dort fehlten. Sichtbar war: eine Fehlermeldung ueber /admin, die mit der
 *     Ursache nichts zu tun hatte.
 *   - Ein APP_URL ohne Schema haette jede Seite gerissen.
 *   - Der Hintergrund-Takt lief monatelang nicht, weil CRON_SECRET fehlte.
 *
 * Diese Pruefung liest die Variablen dort, wo sie tatsaechlich existieren: im
 * laufenden Prozess. Von aussen sind sie nicht einsehbar, und im
 * Vercel-Dashboard sieht man zwar Namen, aber nicht, ob der Wert zu dem passt,
 * was der Code erwartet.
 *
 * ── WAS SIE NIE TUT ────────────────────────────────────────────────────────
 *
 * Werte ausgeben. Nicht gekuerzt, nicht maskiert, nicht "nur die letzten vier
 * Zeichen". Ein Geheimnis, das einmal auf einer Seite stand, steht danach im
 * Browserverlauf, im Bildschirmfoto und im Fehlerbericht. Zurueck kommt hier
 * ausschliesslich: gesetzt ja/nein, und ob die FORM stimmt.
 */

// Die Preise fuer die Beschreibung der zwei Preis-IDs: ohne Datenbank, nur
// lib/time.ts dahinter.
import { PREISE } from "./abo";
// Rein (vergleicht nur zwei Werte) — dieselbe Regel, nach der die
// Marketing-Zentrale einen eigenen Bot annimmt oder nicht.
import { gleicherTelegramBot } from "./marketing/telegramBot";

/** Wie schlimm ist es, wenn der Wert fehlt? */
export type Stufe =
  /** Ohne das laeuft die Anwendung nicht oder verliert Daten. */
  | "pflicht"
  /** Ohne das ist ein Kanal oder ein Anbieter schlicht aus. */
  | "kanal"
  /** Hat eine Vorgabe im Code — fehlt sie, ist das der Normalfall. */
  | "feinjustierung";

export type Urteil = "ok" | "fehlt" | "form";

export type Befund = {
  name: string;
  gruppe: string;
  stufe: Stufe;
  gesetzt: boolean;
  urteil: Urteil;
  /** Was schiefgeht, wenn es fehlt oder die Form nicht passt. */
  folge: string;
  /** Nur bei "form": was genau nicht passt. Enthaelt NIE den Wert. */
  formfehler?: string;
};

/** Eine Formpruefung. Gibt den Fehlertext zurueck — oder null, wenn alles passt. */
type Form = (wert: string) => string | null;

const hex64: Form = (w) =>
  /^[0-9a-fA-F]{64}$/.test(w) ? null : `muss 64 Hex-Zeichen haben (hat ${w.length})`;

const absoluteUrl: Form = (w) => {
  if (!/^https?:\/\//i.test(w)) return "ohne https:// davor — das riss früher den ganzen Build";
  try {
    new URL(w);
  } catch {
    return "liess sich nicht als Adresse lesen";
  }
  return w.endsWith("/") ? "endet auf einen Schrägstrich — den bitte weglassen" : null;
};

const beginntMit = (praefix: string): Form => (w) =>
  w.startsWith(praefix) ? null : `sollte mit "${praefix}" beginnen`;

const endetMit = (suffix: string): Form => (w) =>
  w.endsWith(suffix) ? null : `sollte auf "${suffix}" enden`;

const postgres: Form = (w) => {
  if (!/^postgres(ql)?:\/\//.test(w)) return 'sollte mit "postgresql://" beginnen';
  try {
    const u = new URL(w);
    // Der Transaction-Pooler (6543) ist der Weg, der viele gleichzeitige
    // Invocations traegt; der Session-Pooler (5432) hat deutlich weniger
    // Plaetze und bremst den Fan-out auf eine Bahn (siehe lib/fanout.ts).
    if (u.port === "5432" && u.hostname.includes("pooler")) {
      return "zeigt auf den Session-Pooler (Port 5432) — für den Fan-out wäre 6543 richtig";
    }
  } catch {
    return "liess sich nicht als Adresse lesen";
  }
  return null;
};

const telegramToken: Form = (w) =>
  /^\d+:[A-Za-z0-9_-]{30,}$/.test(w) ? null : 'sieht nicht aus wie "12345:AA..." von BotFather';

const eintrag = (
  name: string,
  gruppe: string,
  stufe: Stufe,
  folge: string,
  form?: Form,
): { name: string; gruppe: string; stufe: Stufe; folge: string; form?: Form } => ({
  name,
  gruppe,
  stufe,
  folge,
  form,
});

/**
 * Die Liste ist AUSDRUECKLICH, nicht aus process.env abgeleitet.
 *
 * Andersherum saehe man nur, was gesetzt IST — und die interessante Frage ist
 * genau umgekehrt: was fehlt. Eine neue Variable gehoert hier eingetragen;
 * tests/umgebung.test.mjs haelt die Liste gegen den Code.
 */
export const VARIABLEN = [
  // ── Grundlage ────────────────────────────────────────────────────────────
  eintrag("DATABASE_URL", "Grundlage", "pflicht", "Ohne sie läuft keine einzige Seite.", postgres),
  eintrag(
    "APP_URL",
    "Grundlage",
    "pflicht",
    "Baut jede Adresse, die nach aussen geht: OAuth-Rückwege, den Telegram-Webhook, den internen Anstoss, die Vorschaukarte. Zeigt sie auf die falsche Domain, brechen genau diese Wege — leise.",
    absoluteUrl,
  ),
  eintrag(
    "SESSION_SECRET",
    "Grundlage",
    "pflicht",
    "Daraus wird das Telegram-Webhook-Geheimnis abgeleitet. Wird sie gewechselt, muss der Webhook neu registriert werden.",
    hex64,
  ),
  eintrag(
    "ENCRYPTION_KEY",
    "Grundlage",
    "pflicht",
    "Verschlüsselt alle Geräte-Tokens im Tresor. Ein anderer Wert macht JEDE bestehende Verbindung unlesbar — dann müssen sich alle Athleten neu verbinden.",
    hex64,
  ),

  // ── Anmeldung ────────────────────────────────────────────────────────────
  eintrag(
    "NEXT_PUBLIC_SUPABASE_URL",
    "Anmeldung",
    "pflicht",
    "Fehlt sie, gilt niemand als angemeldet — und der Build bricht beim Vorab-Rendern ab.",
    absoluteUrl,
  ),
  eintrag(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "Anmeldung",
    "pflicht",
    "Gleiche Folge wie oben. Beide müssen auch für die Vorschau-Umgebung freigegeben sein, nicht nur für Produktion.",
    beginntMit("sb_publishable_"),
  ),
  eintrag(
    "SUPABASE_SECRET_KEY",
    "Anmeldung",
    "pflicht",
    "Ohne sie lassen sich keine Konten anlegen oder löschen.",
    beginntMit("sb_secret_"),
  ),
  eintrag(
    "SUPABASE_ZUGANG_GESPALTEN_OK",
    "Anmeldung",
    "feinjustierung",
    "Notausgang: erlaubt schreibende Konto-Aufrufe, obwohl die Datenbank lokal und Supabase gehostet ist. Gehört NUR in eine Entwickler-Umgebung — in Produktion niemals gesetzt.",
  ),

  // ── Sprachmodell ─────────────────────────────────────────────────────────
  eintrag(
    "OPENROUTER_API_KEY",
    "Sprachmodell",
    "pflicht",
    "Der Coach antwortet nicht mehr — Chat, Morgengruss, Plan, alles.",
    beginntMit("sk-or-"),
  ),
  eintrag(
    "ENABLE_OPENROUTER",
    "Sprachmodell",
    "pflicht",
    'Muss "1" sein, sonst läuft nichts über OpenRouter und alles fällt auf Anthropic zurück (teurer, und ohne Schlüssel gar nicht).',
    (w) => (w === "1" ? null : 'sollte genau "1" sein'),
  ),
  eintrag(
    "ANTHROPIC_API_KEY",
    "Sprachmodell",
    "kanal",
    "Nur noch der Not-Schalter: ohne ihn lässt sich nicht von Hand auf ein Claude-Modell umstellen.",
    beginntMit("sk-ant-"),
  ),

  // ── Hintergrund ──────────────────────────────────────────────────────────
  eintrag(
    "CRON_SECRET",
    "Hintergrund",
    "pflicht",
    "Ohne sie läuft der Hintergrund-Takt nicht: keine Morgennachricht, keine Rückmeldung nach dem Training, kein Sync ohne Seitenaufruf.",
  ),
  eintrag(
    "INTERNAL_SECRET",
    "Hintergrund",
    "pflicht",
    "Schuetzt die internen Routen mit Schreibzugriff (Plan-Neuaufbau, Uhr-Push). Fehlt sie, gilt ersatzweise CRON_SECRET — das steht per Bauart in URLs und gehört deshalb getrennt. Muss auch für die Vorschau gesetzt sein.",
  ),

  // ── Kanaele ──────────────────────────────────────────────────────────────
  eintrag(
    "TELEGRAM_BOT_TOKEN",
    "Kanaele",
    "kanal",
    "Ohne ihn kommt und geht über Telegram nichts.",
    telegramToken,
  ),
  eintrag("TELEGRAM_BOT_USERNAME", "Kanaele", "kanal", "Ohne ihn muss der Verknüpfungs-Code von Hand abgetippt werden."),

  // ── Anbieter ─────────────────────────────────────────────────────────────
  eintrag("STRAVA_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Strava nicht verbinden."),
  eintrag("STRAVA_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Strava-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl."),
  eintrag("GARMIN_CLIENT_ID", "Anbieter", "kanal", "Offizielle Garmin-Anbindung (Developer Program) — ohne sie bleibt nur der Weg über die Garmin-Zugangsdaten."),
  eintrag("GARMIN_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des offiziellen Garmin-Zugangs — ohne sie bricht der Rückweg ab."),
  eintrag("GARMIN_PUSH_SECRET", "Anbieter", "kanal", "Letzter Teil der Adresse, an die Garmin neue Daten schickt (/api/webhooks/garmin/…) — ohne sie kommt über die offizielle Anbindung keine Aktivität und kein Schlaf an."),
  eintrag("GOOGLE_CLIENT_ID", "Anbieter", "kanal", "Ohne sie kein Google-Kalender."),
  eintrag("GOOGLE_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Google-Zugangs — ohne sie bricht der Kalender-Anschluss beim Rückweg ab."),
  eintrag("MICROSOFT_CLIENT_ID", "Anbieter", "kanal", "Ohne sie kein Outlook-Kalender."),
  eintrag("MICROSOFT_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Microsoft-Zugangs — ohne sie bricht der Outlook-Anschluss beim Rückweg ab."),
  eintrag("WHOOP_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich WHOOP nicht verbinden."),
  eintrag("WHOOP_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des WHOOP-Zugangs — und zugleich der Schlüssel, mit dem WHOOPs Webhooks gezeichnet sind. Ohne sie wird jeder eingehende Aufruf abgewiesen."),
  eintrag("OURA_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Oura nicht verbinden."),
  eintrag("OURA_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Oura-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl."),
  eintrag("POLAR_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Polar nicht verbinden."),
  eintrag("POLAR_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Polar-Zugangs — ohne sie schlägt schon die Pflicht-Registrierung des Nutzers fehl."),
  eintrag("USDA_API_KEY", "Anbieter", "kanal", "Ohne ihn bleiben Nährwerte geschätzt statt aus der Datenbank gerechnet."),
  eintrag("SUUNTO_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Suunto nicht verbinden."),
  eintrag("SUUNTO_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Suunto-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl."),
  eintrag("SUUNTO_SUBSCRIPTION_KEY", "Anbieter", "kanal", "Der Schlüssel des Suunto-API-Abos — ohne ihn weist Suunto jeden Datenabruf ab, auch bei gültigem Token."),
  eintrag("WAHOO_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Wahoo nicht verbinden."),
  eintrag("WAHOO_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Wahoo-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl."),
  eintrag("WAHOO_WEBHOOK_TOKEN", "Anbieter", "kanal", "Der einzige Schutz des Wahoo-Webhooks — ohne ihn wird jeder eingehende Aufruf abgewiesen, Wahoo-Trainings kommen nur noch per Abruf."),
  eintrag("COROS_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich COROS nicht verbinden (Partnerprogramm, siehe DEPLOYMENT.md 10g)."),
  eintrag("COROS_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des COROS-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl, und die Verlängerung des Tokens ebenso."),
  eintrag("COROS_PUSH_CLIENT", "Anbieter", "kanal", "Der von COROS für den Push vergebene client-Wert. Fehlt er, gilt COROS_CLIENT_ID — stimmt keiner von beiden, wird jeder eingehende Push abgewiesen und COROS-Trainings kommen nur noch per Abruf."),
  eintrag("COROS_PUSH_SECRET", "Anbieter", "kanal", "Der von COROS für den Push vergebene secret-Wert. Fehlt er, gilt COROS_CLIENT_SECRET."),
  eintrag("GOOGLE_HEALTH_CLIENT_ID", "Anbieter", "kanal", "Ohne sie lässt sich Google Health (Fitbit, Pixel Watch, Android-Fremdgeräte) nicht verbinden — eigenes Cloud-Projekt, nicht das des Kalenders (DEPLOYMENT.md 10h)."),
  eintrag("GOOGLE_HEALTH_CLIENT_SECRET", "Anbieter", "kanal", "Zweite Hälfte des Google-Health-Zugangs — ohne sie schlägt der Tausch des Codes gegen ein Token fehl, und die Erneuerung ebenso."),
  eintrag("GOOGLE_HEALTH_WEBHOOK_SECRET", "Anbieter", "kanal", "Das beim Anlegen des Google-Health-Subscribers gewählte Geheimnis — ohne ihn antwortet der Webhook mit 503 und neue Daten kommen nur im Cron-Takt."),
  eintrag("YOUTUBE_API_KEY", "Anbieter", "kanal", "Ohne ihn gibt es keine Videosuche, weder in der Karte auf /plan noch beim Coach im Chat — ein unpassendes Übungsvideo ersetzt man dann nur über einen eingefügten YouTube-Link, und der Coach schickt nur das Video aus dem Plan oder einen Suchlink (DEPLOYMENT.md 10i)."),
  eintrag("COROS_TEST_UMGEBUNG", "Anbieter", "feinjustierung", "Auf 1 gesetzt laufen alle COROS-Aufrufe gegen das Testsystem opentest.coros.com — für die Partner-Prüfung vor der Freigabe. In Produktion leer lassen."),

  // ── Mail ─────────────────────────────────────────────────────────────────
  eintrag(
    "RESEND_API_KEY",
    "Mail",
    "kanal",
    "Ohne ihn gibt es keinen Mailversand: Bestätigung, Passwort-Reset und Einladung nur als Link von Hand.",
    beginntMit("re_"),
  ),
  eintrag(
    "MAIL_ABSENDER",
    "Mail",
    "feinjustierung",
    "Die Absenderadresse; Vorgabe im Code ist „Sniixx <coach@sniixx.com>“. Muss zur bei Resend verifizierten Domain passen, sonst lehnt Resend den Versand ab.",
    (w) => (w.includes("@") ? null : "sollte eine E-Mail-Adresse sein, gern mit Anzeigename davor"),
  ),
  eintrag(
    "MAIL_ANTWORT_AN",
    "Mail",
    "feinjustierung",
    "Wohin eine Antwort auf eine Sniixx-Mail geht (Reply-To); Vorgabe im Code ist „info@sniixx.com“. Verschickt wird über den Absender oben — geantwortet wird hierhin, also in ein Postfach, das jemand liest.",
    (w) => (w.includes("@") ? null : "sollte eine E-Mail-Adresse sein"),
  ),

  // ── WhatsApp ─────────────────────────────────────────────────────────────
  // Einrichtung: ANLEITUNG-WHATSAPP.md. Pruefen: /admin/whatsapp.
  eintrag("WHATSAPP_TOKEN", "WhatsApp", "kanal", "Ohne ihn geht über WhatsApp nichts hinaus.", beginntMit("EAA")),
  eintrag("WHATSAPP_PHONE_NUMBER_ID", "WhatsApp", "kanal", "Die Nummer, von der aus gesendet wird — ohne sie kein Versand.", (w) =>
    /^\d+$/.test(w) ? null : "sollte nur Ziffern enthalten (die ID, nicht die Telefonnummer)",
  ),
  eintrag("WHATSAPP_VERIFY_TOKEN", "WhatsApp", "kanal", "Ohne ihn lässt sich der Webhook bei Meta nicht bestätigen.", (w) =>
    /^[A-Za-z0-9]+$/.test(w) ? null : "nur Buchstaben und Ziffern, sonst verstümmelt die Adresse der Bestätigung ihn",
  ),
  eintrag(
    "WHATSAPP_APP_SECRET",
    "WhatsApp",
    "kanal",
    "Prüft Metas Signatur an jedem eingehenden Aufruf — ohne ihn weist der Webhook alles ab. Pflicht, sobald WhatsApp verbunden ist.",
    (w) => (/^[0-9a-f]{32}$/i.test(w) ? null : "sieht nicht aus wie ein App-Geheimcode (32 Hex-Zeichen)"),
  ),
  eintrag("WHATSAPP_WABA_ID", "WhatsApp", "feinjustierung", "Ohne sie kann /admin/whatsapp keine Vorlagen einreichen und das Webhook-Abo nicht prüfen.", (w) =>
    /^\d+$/.test(w) ? null : "sollte nur Ziffern enthalten (die WhatsApp-Business-Konto-ID)",
  ),
  eintrag("WHATSAPP_DISPLAY_NUMBER", "WhatsApp", "feinjustierung", "Ohne sie fehlt der Ein-Klick-Link zum Verknüpfen; der Athlet tippt den Code dann selbst ab.", (w) =>
    /^[1-9]\d{7,14}$/.test(w) ? null : 'nur Ziffern mit Ländervorwahl, ohne "+" und ohne Leerzeichen (z.B. 41791234567)',
  ),
  eintrag("WHATSAPP_FREIGEGEBEN", "WhatsApp", "feinjustierung", "Ohne sie können nur Admins WhatsApp verknüpfen (zum Testen).", (w) =>
    w === "1" ? null : 'nur "1" schaltet frei',
  ),

  // ── Feinjustierung ───────────────────────────────────────────────────────
  eintrag(
    "TELEGRAM_WEBHOOK_SECRET",
    "Feinjustierung",
    "feinjustierung",
    "Ausdrückliches Webhook-Geheimnis; fehlt es, wird es aus SESSION_SECRET abgeleitet. Wird es nachträglich gesetzt, registriert sich der Webhook selbst nach.",
  ),
  eintrag(
    "STRAVA_WEBHOOK_VERIFY_TOKEN",
    "Feinjustierung",
    "feinjustierung",
    "Eigenes Prüfwort für die Strava-Anmeldung; fehlt es, gilt CRON_SECRET.",
  ),
  eintrag(
    "NEXT_PUBLIC_GOOGLE_LOGIN",
    "Feinjustierung",
    "feinjustierung",
    "Mit dem Wert „1“ erscheint der Google-Login auf der Anmeldeseite; ohne sie bleibt der Knopf weg (der Anbieter muss bei Supabase eingeschaltet sein).",
  ),
  eintrag(
    "SYNC_APP_TESTFLIGHT_URL",
    "Feinjustierung",
    "feinjustierung",
    "Der TestFlight-Link der iOS-Sync-App auf /verbindungen; ohne ihn steht dort „folgt“.",
    absoluteUrl,
  ),
  eintrag(
    "SYNC_APP_ANDROID_URL",
    "Feinjustierung",
    "feinjustierung",
    "Wo es die Android-Sync-App gibt (APK-Link von EAS oder der Opt-in-Link des geschlossenen Tests bei Google Play); ohne ihn zeigt die Health-Connect-Karte auf /verbindungen keinen Installationslink.",
    absoluteUrl,
  ),
  eintrag(
    "MICROSOFT_TENANT",
    "Feinjustierung",
    "feinjustierung",
    "Mandant für den Outlook-Anschluss; ohne sie gilt „common“.",
  ),
  // ── Zahlung (Stripe, DEPLOYMENT 12f) ──────────────────────────────────────
  //
  // Alle vier oder keine: lib/stripe.ts stripeKonfiguriert() verlangt sie
  // gemeinsam. Fehlt eine, zeigt /abo "Zahlung noch nicht eingerichtet", der
  // Webhook antwortet 503, und die Probezeit bleibt, wie sie ist.
  eintrag(
    "STRIPE_SECRET_KEY",
    "Zahlung",
    "kanal",
    "Ohne ihn gibt es keinen Checkout und kein Kundenportal — /abo sagt das ehrlich; nichts sonst ändert sich.",
    beginntMit("sk_"),
  ),
  eintrag(
    "STRIPE_WEBHOOK_SECRET",
    "Zahlung",
    "kanal",
    "Ohne ihn nimmt /api/webhooks/stripe kein Ereignis an (503): ein bezahltes Abo käme nie in der Datenbank an.",
    beginntMit("whsec_"),
  ),
  eintrag(
    "STRIPE_PRICE_MONAT",
    "Zahlung",
    "kanal",
    `Preis-ID des Monatsabos (${PREISE.monat.chf} CHF, wie in lib/abo.ts) aus dem Stripe-Dashboard; ohne sie kann kein Monatsabo abgeschlossen werden.`,
    beginntMit("price_"),
  ),
  eintrag(
    "STRIPE_PRICE_JAHR",
    "Zahlung",
    "kanal",
    `Preis-ID des Jahresabos (${PREISE.jahr.chf} CHF, wie in lib/abo.ts) aus dem Stripe-Dashboard; ohne sie kann kein Jahresabo abgeschlossen werden.`,
    beginntMit("price_"),
  ),
  eintrag(
    "STRIPE_PRICE_MCP_MONAT",
    "Zahlung",
    "feinjustierung",
    "Preis-ID des MCP-Abos im Monat (9 CHF, eigenes Produkt in Stripe). Ohne sie gibt es auf /ki keinen Checkout; der MCP selbst und die Probezeit laufen trotzdem.",
    beginntMit("price_"),
  ),
  eintrag(
    "STRIPE_PRICE_MCP_JAHR",
    "Zahlung",
    "feinjustierung",
    "Preis-ID des MCP-Abos im Jahr (69 CHF). Ohne sie bietet /ki nur das Monatsabo an.",
    beginntMit("price_"),
  ),
  eintrag(
    "COACH_PROBEZEIT_AKTIV",
    "Zahlung",
    "feinjustierung",
    "Nicht gesetzt = Probezeit ohne Wirkung. Erst mit 1 ruhen Coach und Nachrichten nach der Probezeit (14 Tage, Konten von vor dem 05.11.2026: 30) ohne Abo — nur zusammen mit den Stripe-Schlüsseln setzen.",
  ),
  // ── Marketing-Zentrale (AUFTRAG-MARKETING-AGENTUR.md) ───────────────────
  eintrag(
    "MARKETING_GOOGLE_CLIENT_ID",
    "Marketing",
    "kanal",
    "OAuth-Client des eigenen Cloud-Projekts „Sniixx Marketing“. Ohne ihn lässt sich Google (Ads, Search Console) auf /admin/marketing nicht verbinden — die Rollen arbeiten dann ohne Suchdaten.",
    endetMit(".apps.googleusercontent.com"),
  ),
  eintrag(
    "MARKETING_GOOGLE_CLIENT_SECRET",
    "Marketing",
    "kanal",
    "Gehört zu MARKETING_GOOGLE_CLIENT_ID; ohne ihn scheitert das Verbinden und jede Erneuerung des Zugangs.",
  ),
  eintrag(
    "GOOGLE_ADS_DEVELOPER_TOKEN",
    "Marketing",
    "feinjustierung",
    "Seit 09.09.2026 von Google ignoriert (der Zugang hängt am Cloud-Projekt) — wird mitgeschickt, falls Google es wieder verlangt.",
  ),
  eintrag(
    "GOOGLE_ADS_API_VERSION",
    "Marketing",
    "feinjustierung",
    "Vorgabe v25 (Sunset August 2027). Nur setzen, um auf eine neue Version zu wechseln — vorher die Release Notes lesen.",
  ),
  eintrag(
    "META_GRAPH_VERSION",
    "Marketing",
    "feinjustierung",
    "Vorgabe v26.0. Nur setzen, um zu wechseln — Meta entfernt mit jeder Version Felder.",
  ),
  eintrag(
    "MARKETING_TELEGRAM_BOT_TOKEN",
    "Marketing",
    "feinjustierung",
    "Eigener Telegram-Bot für Freigaben, Bilder und Rückmeldungen der Marketing-Zentrale. Ohne ihn kommt das alles wie bisher über den Bot des Coachs. Nach dem Setzen auf /admin/marketing/einstellungen „Marketing-Bot verbinden“.",
    telegramToken,
  ),
  eintrag(
    "MARKETING_BILD_SCHLUESSEL",
    "Marketing",
    "feinjustierung",
    "Signiert die Bild-Adressen für Instagram und Meta. Ohne ihn wird aus ENCRYPTION_KEY abgeleitet — ein Wechsel macht alle alten Bild-Adressen ungültig.",
  ),
  eintrag(
    "STRAVA_KAPAZITAET",
    "Marketing",
    "feinjustierung",
    "Wie viele Athleten Strava ohne Review zulässt (Vorgabe 10, die Zahl „Athlete Capacity“ unter strava.com/settings/api). Ist kein Platz mehr frei, bieten /verbindungen und die Chat-Karte Strava neuen Athleten nicht mehr an. 0 = unbegrenzt, sobald die Review durch ist. Die Marketing-Zentrale bremst Wachstum, wenn weniger als 3 Plätze frei sind.",
  ),
  eintrag(
    "SENTRY_DSN",
    "Feinjustierung",
    "feinjustierung",
    "Schaltet Fehlerberichte an Sentry ein (nur Server, gefiltert — lib/sentryFilter.ts). Ohne sie ist der Dienst aus, nichts wird gesammelt.",
    beginntMit("https://"),
  ),
  eintrag(
    "NEXT_PUBLIC_SENTRY_DSN",
    "Feinjustierung",
    "feinjustierung",
    "Dasselbe für den Browser (instrumentation-client.ts, derselbe Filter): Fehler in Chat, Formularen und Fehlerseiten. Ohne sie ist der Client-Teil aus; SENTRY_DSN deckt nur den Server.",
    beginntMit("https://"),
  ),
] as const;

/** Zusaetzliche Pruefungen, die mehr als eine Variable betreffen. */
export type Querbezug = { titel: string; ok: boolean; text: string };

/**
 * Die eigentliche Pruefung. Rein — sie bekommt die Umgebung uebergeben.
 */
export function pruefeUmgebung(env: Record<string, string | undefined>): Befund[] {
  return VARIABLEN.map((v) => {
    const roh = env[v.name];
    const wert = roh?.trim() ?? "";
    if (!wert) {
      return { name: v.name, gruppe: v.gruppe, stufe: v.stufe, gesetzt: false, urteil: "fehlt" as const, folge: v.folge };
    }
    const fehler = v.form ? v.form(wert) : null;
    return {
      name: v.name,
      gruppe: v.gruppe,
      stufe: v.stufe,
      gesetzt: true,
      urteil: fehler ? ("form" as const) : ("ok" as const),
      folge: v.folge,
      ...(fehler ? { formfehler: fehler } : {}),
    };
  });
}

/**
 * Querbezuege — hier steckt der Nutzen, den eine reine Liste nicht hat.
 *
 * `hostAusAnfrage` ist der Rechnername, unter dem diese Seite gerade
 * aufgerufen wurde. Der Vergleich mit APP_URL ist die Pruefung, die den
 * Telegram-Ausfall in Sekunden sichtbar gemacht haette: die Seite laeuft unter
 * sniixx.com, aber alles, was nach aussen geht, traegt noch die alte Adresse.
 */
export function querbezuege(
  env: Record<string, string | undefined>,
  hostAusAnfrage: string | null,
): Querbezug[] {
  const aus: Querbezug[] = [];

  const appUrl = env.APP_URL?.trim();
  if (hostAusAnfrage) {
    if (!appUrl) {
      aus.push({
        titel: "APP_URL gegen die Adresse dieser Seite",
        ok: true,
        text: `APP_URL ist nicht gesetzt — dann greift Vercels eigene Produktionsdomain. Diese Seite läuft unter ${hostAusAnfrage}.`,
      });
    } else {
      let host = "";
      try {
        host = new URL(appUrl).host;
      } catch {
        host = "";
      }
      const passt = host !== "" && host.toLowerCase() === hostAusAnfrage.toLowerCase();
      aus.push({
        titel: "APP_URL gegen die Adresse dieser Seite",
        ok: passt,
        text: passt
          ? `Beide zeigen auf ${hostAusAnfrage}.`
          : `Diese Seite läuft unter ${hostAusAnfrage}, APP_URL zeigt auf ${host || "etwas Unlesbares"}. Alles, was nach aussen geht, trägt dann die falsche Adresse: OAuth-Rückwege, der Telegram-Webhook, der interne Anstoss. Genau daran ist Telegram nach dem Domainwechsel gestorben.`,
      });
    }
  }

  const cron = env.CRON_SECRET?.trim();
  const intern = env.INTERNAL_SECRET?.trim();
  if (cron && intern) {
    const getrennt = cron !== intern;
    aus.push({
      titel: "CRON_SECRET und INTERNAL_SECRET getrennt",
      ok: getrennt,
      text: getrennt
        ? "Zwei verschiedene Geheimnisse — richtig so."
        : "Beide sind gleich. CRON_SECRET steht per Bauart in URLs (der externe Cron-Dienst ruft mit ?secret=… auf) und landet damit in fremden Protokollen; INTERNAL_SECRET schützt Routen mit Schreibzugriff. Sie gehören getrennt.",
    });
  }

  const tgCoach = env.TELEGRAM_BOT_TOKEN?.trim();
  const tgMarketing = env.MARKETING_TELEGRAM_BOT_TOKEN?.trim();
  if (tgCoach && tgMarketing) {
    const getrennt = !gleicherTelegramBot(tgMarketing, tgCoach);
    aus.push({
      titel: "MARKETING_TELEGRAM_BOT_TOKEN und TELEGRAM_BOT_TOKEN getrennt",
      ok: getrennt,
      text: getrennt
        ? "Zwei verschiedene Bots — richtig so."
        : "Beide gehören zum selben Bot, dem des Coachs. Dann gibt es keinen eigenen Marketing-Bot: alles läuft weiter über den Coach, und „Marketing-Bot verbinden“ ist gesperrt — sonst zeigte der Webhook des Coachs auf die Marketing-Route, und der Coach wäre für alle Athleten stumm. In MARKETING_TELEGRAM_BOT_TOKEN gehört der Schlüssel des neuen Bots von BotFather.",
    });
  }

  return aus;
}

/** Kurzfassung fuer die Ueberschrift. */
export function bilanz(befunde: Befund[]): { pflichtLuecken: number; formfehler: number; kanaeleAus: number } {
  return {
    pflichtLuecken: befunde.filter((b) => b.stufe === "pflicht" && b.urteil === "fehlt").length,
    formfehler: befunde.filter((b) => b.urteil === "form").length,
    kanaeleAus: befunde.filter((b) => b.stufe === "kanal" && b.urteil === "fehlt").length,
  };
}
