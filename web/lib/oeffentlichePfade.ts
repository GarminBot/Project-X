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
  "/api/telegram/webhook",
  "/api/whatsapp/webhook",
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
  // COROS: die zwei Adressen aus dem Partner-Antrag. Der Status-Check liest
  // und schreibt nichts (nur "wir sind da"); der Empfang antwortet mit 501,
  // bis die Anbindung gebaut ist — beide brauchen keine Absicherung, weil
  // beide nichts annehmen. Sobald der Empfang echt wird, gehoert hier die
  // Echtheitspruefung der Route in den Kommentar (wie bei WHOOP und Wahoo).
  "/api/webhooks/coros",
  "/api/webhooks/coros/status",
];

/** Dieser Pfad und alles darunter. Jeder Eintrag braucht eine Begruendung. */
export const OEFFENTLICH_PRAEFIX = [
  "/api/auth/",
  // Eine EIGENE, vom Session-Cookie unabhängige Auth (Bearer-Token) für
  // externe, nicht-eingeloggte Aufrufer — ohne diese Ausnahme leitet der
  // Proxy sie fälschlich auf /login um, bevor die Route ihre eigene Prüfung
  // überhaupt sieht. Als Praefix, weil neben dem Kurzbefehl-Ingest der
  // Sync-Endpunkt der iOS-App (…/sync) darunter liegt.
  "/api/connections/apple-health/",
  "/api/cron/",
  // Server-zu-Server-Aufrufe (Plan-Neuerstellung, Nachhol-Lauf für die
  // proaktiven Nachrichten) ohne Browser/Session dahinter. JEDE Route unter
  // diesem Präfix prüft selbst den INTERNAL_SECRET-Bearer
  // (lib/internalAuth.ts) — das ist kein offener Endpoint. Bewusst als
  // Präfix statt einzeln: eine neu angelegte interne Route wäre sonst still
  // unerreichbar, weil der Proxy sie auf /login umleitet, bevor ihre eigene
  // Prüfung überhaupt läuft (genau so waren die Cron-Routen und der
  // Apple-Health-Ingest monatelang tot).
  "/api/internal/",
];

export function istOeffentlich(pathname: string): boolean {
  // Der abschliessende Schraegstrich gehoert dazu: Next leitet "/login/" zwar
  // auf "/login" um, aber der Proxy laeuft VOR dieser Umleitung. Ohne die
  // zweite Bedingung wuerde "/api/webhooks/strava/" auf /login umgeleitet,
  // statt das Event zu verarbeiten.
  if (OEFFENTLICH_EXAKT.some((p) => pathname === p || pathname === p + "/")) return true;
  return OEFFENTLICH_PRAEFIX.some((p) => pathname.startsWith(p));
}
