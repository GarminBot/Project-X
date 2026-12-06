// Die Logos der Anbieter auf /verbindungen — die Originale, an EINER Stelle.
//
// ── WARUM ES DIESE DATEI GIBT (06.12.2026) ──────────────────────────────────
//
// Fynn: „Auf der verbindung seite, füge logos zu den verschiedenen geräten
// hinzu, deren originalen logos“ Bis dahin stand jede Quelle nur als Name da.
//
// ── DIE REGEL ────────────────────────────────────────────────────────────────
//
// Jede Datei unter public/anbieter/ ist die Datei des Anbieters, byte-gleich
// aus SEINER Quelle: Markenpaket für Entwickler, Presse-Seite oder die eigene
// Website. Nie nachgezeichnet, nie umgefärbt, nie aus einer Logo-Sammlung
// (Wikimedia, Simple Icons & Co.) — dasselbe wie bei Strava
// (lib/stravaMarke.ts) und den Zahlungsarten der Website. Der Fingerabdruck
// jeder Datei steht in tests/anbieterLogos.test.mjs.
//
// Wo die Bedingungen eines Anbieters sein Logo für uns NICHT erlauben, steht
// keines — der Grund steht in OHNE_LOGO, und die Kachel zeigt den ersten
// Buchstaben des Namens in unserer Schrift (anfangsbuchstabe). Lieber kein
// Logo als eines, das wir nicht zeigen dürfen. Am 06.12.2026 waren das 12 von
// 16: wer ein Logo will, braucht meist eine Lizenz oder eine schriftliche
// Erlaubnis des Anbieters (die Gründe nennen, welche).
//
// Wer ein Logo ersetzt (der Anbieter erneuert es), lädt die neue Datei aus
// derselben Quelle und trägt Adresse, Datum und Fingerabdruck nach.
//
// Keine Importe: die Datei wird von der Seite, der Komponente und dem Test
// gelesen, und nichts davon soll eine Datenbank mitziehen.

export type AnbieterLogo = {
  /** Die Datei unter public/anbieter/. */
  datei: string;
  /** Eigengrösse der Datei: Pixel bei PNG, width/height bzw. viewBox bei SVG. */
  breite: number;
  hoehe: number;
  /**
   * "kachel": das Logo steht auf der weissen Kachel, mit Innenabstand.
   * "flaeche": ein App-Symbol, das seine eigene Fläche mitbringt — es füllt
   * die Kachel und bekommt nur deren Ecken.
   */
  art: "kachel" | "flaeche";
  /** Innenabstand in Pixeln bei der grossen Kachel (36 px) — gleicht den Rand aus, den die Datei selbst mitbringt. */
  innen?: number;
  /** Wem die Marke gehört — für den Vermerk unter der Liste. */
  inhaber: string;
  /** Woher die Datei stammt: die Adresse der Datei selbst. */
  quelle: string;
  /** Die Seite des Anbieters, die die Datei anbietet, und was sie dazu sagt. */
  seite: string;
  /** Wann geholt (TT.MM.JJJJ). */
  geholt: string;
};

export const ANBIETER_LOGOS: Readonly<Record<string, AnbieterLogo>> = {
  // Googles eigene Vorgabe für Partner (developers.google.com/health/promote):
  // „Use only the approved Google Health wordmark, logos, and color styles
  // provided here. Don't alter the Google Health logo“ — und ausdrücklich
  // KEIN altes Fitbit-Logo mehr für Google-Health-Verbindungen. Die Datei ist
  // Icon_Square.png aus „Download Google Health logos“ (Google_Health_logos.zip).
  google_health: {
    datei: "google_health.png",
    breite: 256,
    hoehe: 256,
    art: "kachel",
    innen: 2,
    inhaber: "Google LLC",
    quelle: "https://developers.google.com/static/health/resources/Google_Health_logos.zip (Google_Health_logos/Icon_Square.png)",
    seite: "https://developers.google.com/health/promote",
    geholt: "06.12.2026",
  },
  // Health Connect UI guidelines, Abschnitt „Assets“: „Product icons should be
  // used on a white or a very light gray background“ — deshalb steht jede
  // Kachel auch im dunklen Modus weiss.
  health_connect: {
    datei: "health_connect.png",
    breite: 192,
    hoehe: 192,
    art: "kachel",
    innen: 3,
    inhaber: "Google LLC",
    quelle: "https://developer.android.com/static/downloads/assets/health_connect_logo.png",
    seite: "https://developer.android.com/health-and-fitness/health-connect/ui/guidelines",
    geholt: "06.12.2026",
  },
  // Das Kalender-Symbol von 2026, wie Google es auf workspace.google.com/
  // products/calendar ausliefert (Googles Produkt-CDN). Googles Leitfaden für
  // Partner (about.google/brand-resource-center/guidance/apis): Produkt-
  // symbole „only when necessary“, etwa in einer Liste kompatibler Produkte,
  // und mit Markenvermerk — der steht unter der Liste (markenVermerk).
  google_calendar: {
    datei: "google_calendar.svg",
    breite: 192,
    hoehe: 192,
    art: "kachel",
    innen: 4,
    inhaber: "Google LLC",
    quelle: "https://www.gstatic.com/images/branding/productlogos/calendar_2026/v2/web/192px.svg",
    seite: "https://workspace.google.com/products/calendar/",
    geholt: "06.12.2026",
  },
  // NICHT das Outlook-Symbol: Microsofts Markenrichtlinien erlauben App-
  // Symbole nur mit ausdrücklicher Lizenz. Erlaubt ist das Microsoft-Logo in
  // Apps, die sich über die Microsoft-Anmeldung verbinden — genau unser Weg
  // (Entra-App, Calendars.Read). Die Datei ist „Microsoft logo“ von der Seite
  // zum Branding der Microsoft identity platform („To download the official
  // Microsoft logo for use in your app …“, „DON'T alter the Microsoft logo“).
  microsoft_calendar: {
    datei: "microsoft.svg",
    breite: 21,
    hoehe: 21,
    art: "kachel",
    innen: 8,
    inhaber: "Microsoft Corporation",
    quelle: "https://learn.microsoft.com/en-us/entra/identity-platform/media/howto-add-branding-in-apps/ms-symbollockup_mssymbol_19.svg",
    seite: "https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-branding-in-apps",
    geholt: "06.12.2026",
  },
};

/**
 * Anbieter auf /verbindungen OHNE Logo, mit dem Grund. Steht ein Anbieter
 * weder hier noch in ANBIETER_LOGOS, wird tests/anbieterLogos rot.
 */
export const OHNE_LOGO: Readonly<Record<string, string>> = {
  // Apples „Developer Artwork License Agreement for HealthKit“ (liegt der
  // Datei in Apples Design Resources bei, gelesen am 06.12.2026) erlaubt das
  // Apple-Health-Symbol nur „in the user interface of your software
  // applications that run on Apple's iOS operating system software“ und
  // verbietet es ausdrücklich in „website content“. /verbindungen ist eine
  // Website. In der Sync-App (ios-sync/) wäre es erlaubt.
  apple_health:
    "Apples Lizenz erlaubt das Apple-Health-Symbol nur in iOS-Apps, ausdrücklich nicht auf Websites (Developer Artwork License Agreement for HealthKit, 2A/2B).",
  // Strava, Brand Guidelines (developers.strava.com/guidelines, „Last revised
  // on September 29, 2025“): für Apps gibt es nur den Knopf „Connect with
  // Strava“ (1.1) und die Zeichen „Powered by“ / „Compatible with Strava“
  // (1.2); die API-Policy (4.1) erlaubt Stravas Marken nur „as described in
  // the Brand Guidelines“. Ein Symbol für eine Kachel ist nicht darunter. Den
  // Knopf und „Powered by Strava“ zeigt die Seite schon (lib/stravaMarke.ts).
  strava:
    "Strava gibt Apps nur den Knopf „Connect with Strava“ und die Zeichen „Powered by“ und „Compatible with Strava“ (Brand Guidelines); ein Symbol für eine Kachel ist nicht darunter. Knopf und „Powered by Strava“ stehen schon auf der Seite.",
  // WHOOP, API Terms of Use (developer.whoop.com/api-terms-of-use, gültig ab
  // 06.10.2026), Abschnitt 5: „Except as expressly authorized by WHOOP in
  // writing, Company will not use any … logos … of WHOOP“. Die Logos auf der
  // Design-Seite für Entwickler sind keine schriftliche Ermächtigung.
  whoop:
    "WHOOP erlaubt seine Logos nur mit schriftlicher Ermächtigung (API Terms of Use, Abschnitt 5); die Dateien auf der Seite für Entwickler ersetzen sie nicht.",
  // Oura, API and MCP Agreement (gültig ab 08.06.2026) 6(e): Logos „only as
  // described in Oura's Branding Guidelines“ — und die (API Brand Guidelines
  // v1) regeln nur die Wortmarke, mit Mindestgrösse und Schutzzone; das
  // Zeichen Ō allein kommt darin nicht vor. Für alles andere verlangt Oura
  // eine schriftliche Erlaubnis (ouraring.com/guidelines-for-commercial-use).
  oura:
    "Oura erlaubt seine Logos nur, wie die API-Markenrichtlinien es beschreiben (API Agreement 6(e)); die regeln nur die Wortmarke, mit Mindestgrösse und Schutzzone zu gross für die Kachel, das Zeichen Ō allein nicht.",
  // Wahoo, API Agreement („Attribution and Publicity“): Logos nur, wie Wahoo
  // sie gibt, „in the format set out in Wahoo's Media Kit“. Das Media Kit
  // (wahoo.widencollective.com) gibt sie nur gegen eine Lizenz heraus, die
  // „on behalf of yourself and your company“ bindet, die Nutzung auf Werbung
  // für Wahoo beschränkt und auf Anfrage Rechte an Wahoo abtreten lässt.
  // Ob die Firma das annimmt, entscheidet der Betreiber. Ein Symbol gibt es
  // ohnehin nicht, nur den Schriftzug.
  wahoo:
    "Wahoo gibt seine Logos nur über das Media Kit heraus, gegen eine Lizenz, die die Firma bindet und die Nutzung auf Werbung für Wahoo beschränkt; ein Symbol für eine Kachel gibt es nicht, nur den Schriftzug.",
  // Garmin, developer.garmin.com/brand-guidelines/connect (gelesen am
  // 06.12.2026): „For licensees with a commercially available integration of
  // the Garmin Connect portfolio of APIs, you can use the guidelines and
  // images provided here“ — und wer dort etwas lädt, stimmt den Bedingungen der
  // Mediengalerie zu, die jede Verwendung ausser für Händler und Presse
  // verbieten. Wir sind kein Lizenznehmer: die Verbindung läuft über die
  // Anmeldung des Athleten (lib/garminConnect.ts). Der Weg zum Logo wäre das
  // Garmin Connect Developer Program (für Firmen gibt es „Starter Access“).
  garmin:
    "Garmin gibt Logo und Garmin-Connect-Kachel nur Lizenznehmern des Garmin Connect Developer Program; wir verbinden über die Anmeldung des Athleten, nicht über dieses Programm.",
  // Polar, API-Lizenz (polar.com/en/legal/polar-api-agreement) 7.3: auf Polar
  // verweisen, um die Verbindung zu zeigen, ist erlaubt, „you agree to follow
  // Polar's applicable Brand Guidelines“. Die Richtlinien für Partner (2022,
  // Polars Medienbibliothek) geben dafür das Wortzeichen „POLAR“, unverändert,
  // mit einer Schutzzone in der Grösse des „O“ auf allen Seiten — die Datei
  // ist 300×112, das Zeichen darin 237×40. In der Kachel (36 px) bliebe es
  // knapp 5 px hoch. Das Symbol allein (das rote „O“) geben die Richtlinien
  // Partnern nicht, und „Powered by Polar“ muss Polar vorher freigeben.
  polar:
    "Polar gibt Partnern nur das Wortzeichen mit Schutzzone in der Grösse des „O“ (Brand Guidelines for Partners); in einer Kachel von 36 px bliebe es knapp 5 px hoch, und das Symbol allein ist für Partner nicht vorgesehen.",
  // Suunto, API Zone (apizone.suunto.com): Marketing-Material kommt per Mail
  // mit der Aufnahme ins Partnerprogramm — wir sind noch nicht aufgenommen
  // (lib/geraeteStand.ts, „bald“). Terms of Service (us.suunto.com, gültig ab
  // 23.07.2025) 18.2: kein Recht „to use any marks … without the prior written
  // consent of Suunto“.
  suunto:
    "Suunto gibt Logos erst mit der Aufnahme ins Partnerprogramm weiter, und die steht noch aus; sonst nur mit schriftlicher Zustimmung (Terms of Service 18.2).",
  // COROS, Terms of Service vom 23.04.2023, Abschnitt 6: „You may not use,
  // copy, reproduce … or modify Marks in any way without our prior written
  // consent.“ Richtlinien oder ein Paket für Partner sind nicht öffentlich;
  // unser Partnerantrag ist offen (lib/geraeteStand.ts).
  coros:
    "COROS erlaubt seine Marken nur mit vorheriger schriftlicher Zustimmung (Terms of Service, Abschnitt 6); ein Markenpaket für Partner gibt es nicht öffentlich, und unser Partnerantrag ist offen.",
  // Intervals.icu, API Terms (www.intervals.icu/api-terms, gültig ab
  // 31.12.2026, gelesen am 06.12.2026): 11.1 „You may display our published Intervals.icu
  // name and logo to identify a genuine, authorised integration“ — und 3.1
  // „Third-party Applications designed for multiple users must use OAuth …
  // rather than collecting or sharing personal API keys.“ Wir verbinden über
  // den persönlichen Schlüssel des Athleten (lib/intervals.ts). Den Namen
  // nennen dürfen wir (11.2: „interoperates with a named service“).
  intervals:
    "Intervals.icu erlaubt sein Logo nur für eine autorisierte Integration (API Terms 11.1), und die verlangt bei Apps für mehrere Nutzer OAuth statt persönlicher API-Schlüssel (3.1) — wir verbinden über den Schlüssel des Athleten.",
  // Zwift, Terms of Service vom 03.12.2026, Abschnitt 10: „‚Zwift' and our
  // logos … may not be copied, imitated or used, in whole or in part, without
  // our prior written permission.“ Das Logo-Paket im Newsroom ist für die
  // Presse; eine Lizenz für Entwickler gibt es nicht (FAQ: kein Logo, das nach
  // offizieller Unterstützung aussieht).
  zwift:
    "Zwift erlaubt sein Logo nur mit vorheriger schriftlicher Erlaubnis (Terms of Service, Abschnitt 10); eine Lizenz für Entwickler oder verbundene Apps gibt es nicht.",
  // MyWhoosh, Terms and Conditions vom 12.11.2026: „The use of all such
  // material without written consent will be considered illegal. Additionally,
  // the logos … are also under the protection of the said laws.“ Ein
  // Markenpaket gibt es nicht (mywhoosh.com/media: nur eine Adresse für Medien).
  mywhoosh:
    "MyWhoosh erlaubt Logos und Marken nur mit schriftlicher Zustimmung (Terms and Conditions vom 12.11.2026); ein Markenpaket für Dritte gibt es nicht.",
};

/** Das Logo zu einer Kennung aus connections.provider — null, wenn es keines gibt. */
export function logoFuer(anbieter: string): AnbieterLogo | null {
  return ANBIETER_LOGOS[anbieter] ?? null;
}

/**
 * Der Platzhalter ohne Logo: der erste Buchstabe (oder die erste Ziffer) des
 * Namens, wie er auf der Seite steht, gross geschrieben. Kein Zeichen des
 * Anbieters — die Kachel setzt ihn in unserer Schrift und unseren Farben.
 */
export function anfangsbuchstabe(name: string): string {
  return name.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase("de-CH") ?? "·";
}

/**
 * Der Markenvermerk unter der Liste, für die Anbieter, deren Logo die Seite
 * gerade zeigt. Google verlangt ihn, wo seine Marken stehen („include a legal
 * line in the footer or other appropriate area of your product“); für die
 * anderen sagt der erste Satz dasselbe allgemein.
 */
export function markenVermerk(anbieter: readonly string[]): string | null {
  const inhaber = [...new Set(anbieter.map((a) => logoFuer(a)?.inhaber).filter((x): x is string => Boolean(x)))];
  if (inhaber.length === 0) return null;
  const google = anbieter
    .filter((a) => logoFuer(a)?.inhaber === "Google LLC")
    .map((a) => GOOGLE_MARKE[a])
    .filter((x): x is string => Boolean(x));
  const satzGoogle =
    google.length === 0
      ? ""
      : ` ${google.length === 1 ? google[0] : `${google.slice(0, -1).join(", ")} und ${google[google.length - 1]}`} ${google.length === 1 ? "ist eine Marke" : "sind Marken"} von Google LLC.`;
  return `Namen und Logos der Anbieter sind Marken ihrer Inhaber.${satzGoogle}`;
}

/** Wie Googles Marken heissen (Googles Markenliste; „Google Calendar“ auf Deutsch „Google Kalender“). */
const GOOGLE_MARKE: Readonly<Record<string, string>> = {
  google_health: "Google Health",
  health_connect: "Health Connect",
  google_calendar: "Google Kalender",
};
