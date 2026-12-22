/**
 * Welche Pfade OHNE Anmeldung erreichbar sind.
 *
 * Eigenes Modul und bewusst OHNE Importe: proxy.ts zieht next/server mit, das
 * der Test-Runner nicht aufloesen kann — die Entscheidung, was oeffentlich
 * ist, waere damit die einzige sicherheitsrelevante Stelle des Projekts ohne
 * Test. Dasselbe Muster wie lib/markdownLeicht.ts neben seiner Komponente:
 * die Regel liegt dort, wo man sie pruefen kann.
 *
 * ── ZWEI LISTEN, WEIL EINE GEFAEHRLICH WAR ────────────────────────────────
 *
 * Vorher gab es eine einzige Liste, geprueft mit
 * "pathname === p || pathname.startsWith(p)". Das machte JEDEN Eintrag
 * stillschweigend zu einem Praefix: "/start" haette auch "/startseite"
 * geoeffnet, und ein "/" haette die GESAMTE App oeffentlich gemacht — ein
 * Sicherheitsvorfall, der im Diff wie eine Zeile Konfiguration aussieht.
 *
 * Deshalb muss ein Eintrag jetzt sagen, was er ist.
 */

/** Genau dieser Pfad, mit oder ohne abschliessenden Schraegstrich. */
export const OEFFENTLICH_EXAKT = [
  "/login",
  // Wer einen Passwort-Link oeffnet, ist per Definition NICHT angemeldet —
  // ohne diese Ausnahme leitet der Proxy ihn auf /login um, und der Link ist
  // wertlos. Der Zugang ist das Token in der Adresse (eine Stunde, einmalig).
  "/passwort-neu",
  // Der Rueckweg aus einer Google-Anmeldung: dort besteht eine Sitzung, aber
  // noch kein Konto bei uns. Ohne diese Ausnahme fuehrte der Weg auf /login,
  // und die Einladungsschranke waere nie erreichbar.
  "/willkommen",
  // Die oeffentliche Startseite. Sie liest keine Athletendaten, sondern eine
  // Textdatei aus dem Repo (content/landing.md), und ruft weder
  // requireExistingUser() noch getCurrentUser().
  "/start",
  // Die Datenschutzerklaerung (content/datenschutz.md). Apple (TestFlight,
  // App Store) und jeder Interessent muessen sie OHNE Konto lesen koennen;
  // sie liest wie /start keine Athletendaten.
  "/datenschutz",
  // Impressum und AGB (content/impressum.md, content/agb.md): Stripe prueft
  // fuer die TWINT-Freischaltung, dass Anbieter, Rechtsform, Adresse und
  // Vertragsbedingungen OHNE Konto lesbar sind; beide lesen wie /datenschutz
  // nur eine Textdatei aus dem Repo.
  "/impressum",
  "/agb",
  // Der Cookie-Merker fuer eine Trainingspartner-Einladung: wer den Link ohne
  // Sitzung oeffnet, klickt hier auf "Anmelden" oder "Konto erstellen"; die
  // Route merkt sich den Code (Cookie) und leitet auf /login. Sie liest keine
  // Athletendaten und schreibt nur ein Cookie.
  "/api/freunde/einladung/merken",
  "/api/telegram/webhook",
  "/api/whatsapp/webhook",
  // Die Bilder der Marketing-Zentrale: Instagram und Meta holen sie ohne
  // Anmeldung ab. Die Route rendert nur mit gueltiger Signatur
  // (lib/marketing/bilder.ts) und liest keine Athletendaten — nur feste
  // Vorlagen, Screenshots aus dem Demo-Konto und Fotos der Website.
  "/api/marketing/bild",
  // Der eigene Telegram-Bot der Marketing-Zentrale: Telegram ruft ohne
  // Sitzung. Die Route weist jeden Aufruf ohne das abgeleitete Geheimnis im
  // Kopf X-Telegram-Bot-Api-Secret-Token mit 401 ab (lib/marketing/telegramBot.ts,
  // konstante Zeit, kein offener Anfangszustand); ein Knopf entscheidet nur,
  // wenn er vom Telegram-Konto eines Admins kommt.
  "/api/marketing/telegram",
  // Strava schickt Push-Events ohne Session-Cookie; der Handshake prüft
  // stattdessen das verify_token (siehe lib/stravaWebhook.ts).
  "/api/webhooks/strava",
  // WHOOP-Events sind mit HMAC über den Client-Secret signiert — die Route
  // prüft jede Signatur selbst (lib/whoopWebhook.ts), kein offener Endpoint.
  "/api/webhooks/whoop",
  // Wahoo: keine Signatur, nur ein Token im Rumpf — die Route prueft ihn
  // selbst und weist ohne ihn ab (siehe Kopf der Route).
  "/api/webhooks/wahoo",
  // Stripe-Ereignisse tragen eine HMAC-Signatur ueber den rohen Rumpf mit dem
  // Endpunkt-Geheimnis (Stripe-Signature, t=…,v1=…, 5 Minuten Toleranz) — die
  // Route prueft jede selbst (lib/stripe.ts leseStripeEvent) und antwortet
  // ohne gueltige Signatur mit 400, ohne eingerichtetes Geheimnis mit 503.
  "/api/webhooks/stripe",
  // COROS: die Adressen aus dem Partner-Antrag. Der Status-Check liest und
  // schreibt nichts (nur "wir sind da"). Die zwei Empfangsadressen (Workout-
  // Push 5.3, Tagesdaten-Push 5.5) pruefen jeden Aufruf selbst ueber die von
  // COROS vergebenen client/secret-Werte in konstanter Zeit
  // (lib/corosWebhook.ts) und weisen ohne sie mit 401 ab. Die Nutzlast ist
  // dort nur der AUSLOESER (welche openId) — die Daten holt der eigene Sync
  // mit dem Athleten-Token, wie bei Strava und Wahoo.
  "/api/webhooks/coros",
  "/api/webhooks/coros/daily",
  "/api/webhooks/coros/status",
  // Google Health: Benachrichtigungen "bei Nutzer X gibt es neue Daten". Die
  // Route prueft das beim Anlegen des Subscribers selbst gewaehlte Geheimnis
  // im Authorization-Header in konstanter Zeit und weist ohne es mit 401 ab.
  // Die Nutzlast ist nur der AUSLOESER (welche healthUserId) — die Daten holt
  // der eigene Sync mit dem Athleten-Token, wie bei Strava, WHOOP und COROS.
  "/api/webhooks/google-health",
  // Abbestellen aus einer Mail (RFC 8058): wer auf den Link tippt, ist oft
  // nicht angemeldet, und der Knopf des Postfachs schickt keinen Cookie mit.
  // Die Route prueft das HMAC-Token in der Adresse selbst (lib/abmelden.ts),
  // ein GET fragt nur, erst ein POST stellt ab.
  "/api/abmelden",
  // Uptime-Monitoring: ein externer Dienst ruft die Adresse im Minutentakt
  // ohne Cookie. Sie liest keine Athletendaten — nur einen Datenbank-Ping und
  // das Alter des letzten Cron-Ticks (lib/health.ts nennt, was NICHT drinsteht).
  "/api/health",
  // Der MCP-Endpunkt (lib/mcp/endpunkt.ts): Claude, ChatGPT und Co. rufen ihn
  // ohne Cookie, mit einem Bearer-Token aus unserem OAuth-Server. Jede Anfrage
  // ohne gueltiges Token bekommt 401 samt WWW-Authenticate — so verlangt es
  // die Spezifikation, und genau das loest bei Claude die Anmeldung aus. Mit
  // Umleitung auf /login fande Claude die Anmeldung nie.
  "/mcp",
  // Die Zustimmungsseite des MCP. Der authorization_endpoint
  // (/api/mcp/oauth/autorisieren) schickt nur mit Sitzung hierher; wer die
  // Adresse ohne Sitzung oeffnet, soll die Anfrage nicht verlieren — die Seite
  // schickt dann zurueck zum Endpunkt, der sie sich merkt
  // (lib/mcp/auftragCookie.ts). Athletendaten liest sie erst nach
  // requireExistingUser().
  "/ki/verbinden",
  // Der Einstieg von sniixx.com/mcp (lib/mcp/einstieg.ts): wer hier ankommt,
  // hat meist noch kein Konto. Ohne Sitzung setzt die Route nur das Cookie des
  // Auftrags und schickt zur Registrierung, mit Sitzung auf /ki. Liest keine
  // Athletendaten.
  "/api/mcp/einstieg",
];

/** Dieser Pfad und alles darunter. Jeder Eintrag braucht eine Begruendung. */
export const OEFFENTLICH_PRAEFIX = [
  // Die Einladungsseite eines Trainingspartners (/freunde/einladung/<code>):
  // der Link kommt per WhatsApp und wird von jemandem geoeffnet, der meist
  // noch KEIN Konto hat. Die Seite zeigt nur den Vornamen des Einladenden und
  // den Einwilligungstext; angenommen wird erst mit Sitzung (die Seite prueft
  // das selbst ueber getCurrentUser). Der Code ist einmalig und widerrufbar.
  "/freunde/einladung/",
  "/api/auth/",
  // Eine EIGENE, vom Session-Cookie unabhängige Auth (Bearer-Token) für
  // externe, nicht-eingeloggte Aufrufer — ohne diese Ausnahme leitet der
  // Proxy sie fälschlich auf /login um, bevor die Route ihre eigene Prüfung
  // überhaupt sieht. Als Praefix, weil neben dem Kurzbefehl-Ingest der
  // Sync-Endpunkt der iOS-App (…/sync) darunter liegt.
  "/api/connections/apple-health/",
  // Dasselbe fuer die Sync-App auf Android (Health Connect, Format hc1): die
  // Route prueft ihr eigenes Bearer-Token (SHA-256 unter health_connect)
  // VOR dem Rumpf. Bis zum 04.11.2026 fehlte der Eintrag, und der Proxy
  // leitete jeden Upload mit 307 auf /login um — nach dem Deploy gemessen.
  "/api/connections/health-connect/",
  "/api/cron/",
  // Claude-Code-Routinen der Marketing-Zentrale (lib/marketing/arbeiter.ts):
  // eine Cloud-Session ohne Browser und ohne Sitzung. JEDE Route darunter
  // prueft selbst den Schluessel (Bearer, nur dessen SHA-256 liegt in der
  // Datenbank) ueber lib/marketing/arbeiterAnfrage.ts, mit Drossel je IP —
  // kein offener Endpoint. Als Praefix aus demselben Grund wie /api/internal/:
  // eine neue Route darunter waere sonst still auf /login umgeleitet.
  "/api/marketing/arbeiter/",
  // Server-zu-Server-Aufrufe (Plan-Neuerstellung, Nachhol-Lauf für die
  // proaktiven Nachrichten) ohne Browser/Session dahinter. JEDE Route unter
  // diesem Präfix prüft selbst den INTERNAL_SECRET-Bearer
  // (lib/internalAuth.ts) — das ist kein offener Endpoint. Bewusst als
  // Präfix statt einzeln: eine neu angelegte interne Route wäre sonst still
  // unerreichbar, weil der Proxy sie auf /login umleitet, bevor ihre eigene
  // Prüfung überhaupt läuft (genau so waren die Cron-Routen und der
  // Apple-Health-Ingest monatelang tot).
  "/api/internal/",
  // Garmins Pushes (offizielle Anbindung). Garmin zeichnet sie nicht, deshalb
  // steht das Geheimnis als letzter Teil in der Adresse — darum ein Praefix.
  // Die Route vergleicht es in konstanter Zeit, bevor sie den Rumpf liest, und
  // antwortet ohne gesetztes Geheimnis mit 503.
  "/api/webhooks/garmin/",
  // OAuth des MCP (lib/mcp/oauthEndpunkte.ts): Registrierung, Token,
  // Widerruf — von KI-Apps ohne Sitzung gerufen, jede Route prueft selbst
  // (client_id, Geheimnis, PKCE). Dazu /autorisieren, das die Anfrage in ein
  // Cookie legt und zur Anmeldung, Einwilligung oder Zustimmung leitet; es
  // liest keine Athletendaten (lib/mcp/autorisieren.ts).
  "/api/mcp/oauth/",
  // RFC 9728 und RFC 8414: wo der MCP seinen Autorisierungs-Server nennt und
  // was dieser kann. Oeffentliche Metadaten, ohne Cookie abgerufen; die
  // Standards legen die Adressen fest.
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-authorization-server",
];

/**
 * Eine oeffentliche SEITE — im Unterschied zu einer oeffentlichen API-Route.
 *
 * ── WOFUER DIE UNTERSCHEIDUNG DA IST ───────────────────────────────────────
 * app/layout.tsx ruft getCurrentUser() fuer JEDE Seite, auch die oeffentlichen
 * (es gibt genau EIN Layout im Projekt, gemessen). Kehrt der Proxy vorher
 * zurueck, ohne die Sitzung aufzufrischen, laeuft der Refresh stattdessen in
 * einer Server Component — und dort kann das Ergebnis nicht ins Cookie
 * geschrieben werden (lib/supabase/server.ts faengt den Wurf ab, Next verbietet
 * Cookie-Aenderungen beim Rendern). Das Refresh-Token ist bei Supabase dann
 * rotiert, der Browser haelt das alte, und beim naechsten Gebrauch gilt es als
 * wiederverwendet: Supabase beendet daraufhin die GANZE Sitzung ("the whole
 * session is regarded as terminated and all refresh tokens belonging to it are
 * marked as revoked").
 *
 * Route Handler haben KEIN Layout — dort kann das per Konstruktion nicht
 * passieren, und ein Supabase-Aufruf waere dort reine Last: unter den
 * oeffentlichen Pfaden liegen Cron-Laeufe, Webhooks und der Sync-Endpunkt der
 * iOS-App, die im Minutentakt kommen und gar keine Cookies mitschicken.
 * Deshalb wird der Refresh genau auf die Seiten begrenzt.
 */
export function istOeffentlicheSeite(pathname: string): boolean {
  return istOeffentlich(pathname) && !pathname.startsWith("/api/") && !istSchnittstelleAusserhalbApi(pathname);
}

/**
 * Route Handler AUSSERHALB von /api/, die der Proxy wie eine API-Route
 * behandelt: ohne Auffrischung der Sitzung (siehe oben).
 *
 * Der MCP-Endpunkt liegt unter /mcp, weil Athleten genau diese Adresse in
 * Claude eintippen; die OAuth-Metadaten muessen nach RFC 8414 und RFC 9728
 * unter /.well-known/ liegen. Beide werden von KI-Apps im Sekundentakt und
 * ohne Cookies gerufen — eine Supabase-Anfrage je Aufruf waere reine Last.
 * /ki/verbinden ist dagegen eine Seite und bleibt draussen.
 */
export function istSchnittstelleAusserhalbApi(pathname: string): boolean {
  return pathname === "/mcp" || pathname === "/mcp/" || pathname.startsWith("/.well-known/");
}

export function istOeffentlich(pathname: string): boolean {
  // Der abschliessende Schraegstrich gehoert dazu: Next leitet "/login/" zwar
  // auf "/login" um, aber der Proxy laeuft VOR dieser Umleitung. Ohne die
  // zweite Bedingung wuerde "/api/webhooks/strava/" auf /login umgeleitet,
  // statt das Event zu verarbeiten.
  if (OEFFENTLICH_EXAKT.some((p) => pathname === p || pathname === p + "/")) return true;
  return OEFFENTLICH_PRAEFIX.some((p) => pathname.startsWith(p));
}
