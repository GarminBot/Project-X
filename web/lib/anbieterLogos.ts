// Die Logos der Anbieter auf /verbindungen — die Originale, an EINER Stelle.
//
// ── WARUM ES DIESE DATEI GIBT (06.12.2026) ──────────────────────────────────
//
// Fynn: „Auf der verbindung seite, füge logos zu den verschiedenen geräten
// hinzu, deren originalen logos“ Bis dahin stand jede Quelle nur als Name da.
//
// Der erste Stand zeigte nur, was die Markenbedingungen ohne Weiteres
// erlauben: 4 Logos, bei den anderen 12 den Anfangsbuchstaben. Fynn darauf:
// „Nicht alibi logos, die richtigen logos. Zeig sie mir hier zuerste bevor du
// sie einbaust“ — und nach der Vorschau aller 16: „Einbauen“ (06.12.2026).
//
// ── DIE REGEL ────────────────────────────────────────────────────────────────
//
// Das richtige Logo ist das Zeichen, das man vom eigenen Telefon kennt: das
// App-Symbol, wie der Anbieter es selbst veröffentlicht. Schriftzüge (GARMIN,
// POLAR …) wären in einer Kachel von 36 px nicht zu lesen.
//
// Jede Datei unter public/anbieter/ ist die Datei des Anbieters, byte-gleich
// aus SEINER Quelle: der App-Store-Eintrag, dessen Herausgeber der Anbieter
// selbst ist (die Fassung in 180 px, der Grösse, die iOS für App-Symbole
// nimmt), sein Markenpaket oder seine eigene Website. Nie nachgezeichnet, nie
// umgefärbt, nie aus einer Logo-Sammlung (Wikimedia, Simple Icons & Co.) —
// dasselbe wie bei Strava (lib/stravaMarke.ts) und den Zahlungsarten der
// Website. Der Fingerabdruck jeder Datei steht in tests/anbieterLogos.test.mjs.
//
// Die Markenbedingungen sind gelesen, und sie stehen je Anbieter als Kommentar
// am Eintrag: ohne Weiteres erlauben das Zeichen nur Google und Microsoft
// (dort das Microsoft-Logo, nicht Outlook). Für die übrigen hat Fynn die
// echten Logos trotzdem gewollt — sein Entscheid, festgehalten in REGELN.md.
// Verlangt ein Anbieter, dass sein Logo verschwindet: den Eintrag nach
// OHNE_LOGO verschieben, mit seinem Grund, ihn in ZURUECKGEZOGEN des Tests
// eintragen (Datum, Beleg) und die Datei löschen. Die Kachel zeigt dann den
// ersten Buchstaben des Namens in unserer Schrift (anfangsbuchstabe).
//
// Ein neues Logo zeigt man Fynn zuerst, bevor es eingebaut wird.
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
  /**
   * Nur bei "flaeche": das Symbol hat eine weisse Fläche. Im hellen Modus
   * bekommt die Kachel dann einen feinen Rand, sonst verschwimmt sie mit dem
   * hellen Grund der Seite.
   */
  weiss?: boolean;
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
  // ── App-Symbole aus dem App Store ─────────────────────────────────────────
  // Jedes aus dem Eintrag, dessen Herausgeber der Anbieter selbst ist (geprüft
  // über Apples Lookup-Schnittstelle, sellerName), in der Fassung 180×180, die
  // Apples Server aus derselben Vorlage ausliefert. Die Symbole bringen ihre
  // Fläche mit und füllen die Kachel ("flaeche").
  //
  // Die Zeile heisst „Outlook / Microsoft 365“, also das Outlook-Symbol. Der
  // erste Stand zeigte das Microsoft-Logo, weil Microsofts Branding-Seite für
  // Apps mit Microsoft-Anmeldung nur dieses freigibt; App-Symbole erlauben
  // Microsofts Markenrichtlinien nur mit Lizenz. Fynns Entscheid, siehe oben.
  microsoft_calendar: {
    datei: "outlook.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    weiss: true,
    inhaber: "Microsoft Corporation",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/fe/43/09/fe430946-d278-144b-6ab1-d1e5c42acfc2/AppIcon-outlook.prod-0-0-1x_U007epad-0-1-0-0-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/microsoft-outlook/id951937596",
    geholt: "06.12.2026",
  },
  // Bedingungen: Strava gibt Apps nur den Knopf „Connect with Strava“ und die
  // Zeichen „Powered by“ / „Compatible with Strava“ (Brand Guidelines 1.1/1.2,
  // API-Policy 4.1: Marken nur „as described in the Brand Guidelines“).
  // Knopf und „Powered by Strava“ stehen weiter auf der Seite (lib/stravaMarke.ts).
  strava: {
    datei: "strava.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Strava, Inc.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/2a/20/e4/2a20e460-3a85-e284-6894-74bbf8a22c12/AppIcon-Primary-0-0-1x_U007ephone-0-1-0-0-sRGB-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/strava-laufen-radfahren/id426826309",
    geholt: "06.12.2026",
  },
  // Bedingungen: Logo und Garmin-Connect-Kachel gibt Garmin Lizenznehmern des
  // Garmin Connect Developer Program (developer.garmin.com/brand-guidelines/
  // connect); wir verbinden über die Anmeldung des Athleten. Der Weg zur
  // Erlaubnis wäre das Programm (für Firmen „Starter Access“).
  garmin: {
    datei: "garmin.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Garmin Ltd.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/f3/0a/7c/f30a7c88-0601-b61b-49c4-ed49d7e3898e/AppIcon-0-0-1x_U007ephone-0-1-0-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/garmin-connect/id583446403",
    geholt: "06.12.2026",
  },
  // Bedingungen: WHOOP API Terms of Use (gültig ab 06.10.2026), Abschnitt 5 —
  // Logos nur „as expressly authorized by WHOOP in writing“.
  whoop: {
    datei: "whoop.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "WHOOP, Inc.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/18/23/b0/1823b079-06a3-57c0-20a6-744adbbadfcb/AppIcon-0-0-1x_U007emarketing-0-8-0-sRGB-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/whoop/id933944389",
    geholt: "06.12.2026",
  },
  // Bedingungen: Oura API and MCP Agreement 6(e) — Logos „only as described
  // in Oura's Branding Guidelines“; die regeln nur die Wortmarke, für alles
  // andere braucht es eine schriftliche Erlaubnis.
  oura: {
    datei: "oura.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Oura Health Oy",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/a9/61/d9/a961d95c-2f50-5a29-0d37-c3d7272030cf/AppIcon-0-0-1x_U007ephone-0-1-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/oura/id1043837948",
    geholt: "06.12.2026",
  },
  // Bedingungen: Polar API-Lizenz 7.3 erlaubt, auf Polar zu verweisen, nach
  // den Brand Guidelines for Partners — die geben dafür das Wortzeichen
  // „POLAR“ mit Schutzzone, das Symbol allein nicht.
  polar: {
    datei: "polar.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    weiss: true,
    inhaber: "Polar Electro Oy",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/45/97/30/4597306b-35f6-b75f-056e-3aebb2387ad0/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/polar-flow/id717172678",
    geholt: "06.12.2026",
  },
  // Bedingungen: Suunto gibt Marketing-Material mit der Aufnahme ins
  // Partnerprogramm (apizone.suunto.com), die noch aussteht; Terms of Service
  // 18.2: Marken nur „with the prior written consent of Suunto“.
  suunto: {
    datei: "suunto.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Suunto Oy",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/f6/08/c8/f608c8e2-8930-1960-630d-4c9ffcdb4c64/SuuntoAppIcon-0-0-1x_U007emarketing-0-8-0-0-sRGB-0-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/suunto/id1230327951",
    geholt: "06.12.2026",
  },
  // Bedingungen: Wahoo API Agreement („Attribution and Publicity“) — Logos
  // „in the format set out in Wahoo's Media Kit“, und das Media Kit nur gegen
  // eine Lizenz, die die Firma bindet.
  wahoo: {
    datei: "wahoo.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Wahoo Fitness L.L.C.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/55/4c/d3/554cd326-9793-684b-c1a9-29562821bda2/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/wahoo/id391599899",
    geholt: "06.12.2026",
  },
  // Bedingungen: COROS Terms of Service (23.04.2023), Abschnitt 6 — Marken nur
  // „with our prior written consent“; unser Partnerantrag ist offen.
  coros: {
    datei: "coros.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "COROS Wearables Inc.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/7e/78/6b/7e786be2-a9c3-4f5a-07ee-44f5f9655494/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/coros/id1277625343",
    geholt: "06.12.2026",
  },
  // Bedingungen: Zwift Terms of Service (03.12.2026), Abschnitt 10 — Logos nur
  // „with our prior written permission“.
  zwift: {
    datei: "zwift.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "Zwift, Inc.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/d0/85/57/d08557c6-aeaa-07ea-490d-9fc1d7fc6761/AppIcon-0-0-1x_U007emarketing-0-5-sRGB-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/zwift-indoor-cycling-zu-hause/id1134655040",
    geholt: "06.12.2026",
  },
  // Bedingungen: MyWhoosh Terms and Conditions (12.11.2026) — Logos und
  // Material nur „with written consent“.
  mywhoosh: {
    datei: "mywhoosh.png",
    breite: 180,
    hoehe: 180,
    art: "flaeche",
    inhaber: "MY WHOOSH TECHNOLOGY SERVICES L.L.C.",
    quelle: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/8a/ed/6c/8aed6c39-79c7-c9dc-ecfc-0c23946814c9/AppIcon-0-0-1x_U007emarketing-0-4-85-220.png/180x180bb.png",
    seite: "https://apps.apple.com/ch/app/mywhoosh-indoor-cycling-app/id1498889644",
    geholt: "06.12.2026",
  },
  // ── Aus dem Paket oder der Website des Anbieters ──────────────────────────
  // Apple Health: das Symbol aus Apples Design Resources (DMG, darin „Apple
  // Health Icon/Icon - Apple Health.png“, 1920×1920 mit eigenen Ecken).
  // Bedingungen: Apples „Developer Artwork License Agreement for HealthKit“
  // (liegt dem DMG bei) erlaubt das Symbol nur „in the user interface of your
  // software applications that run on Apple's iOS operating system software“
  // und schliesst „website content“ ausdrücklich aus. Fynns Entscheid.
  apple_health: {
    datei: "apple_health.png",
    breite: 1920,
    hoehe: 1920,
    art: "flaeche",
    weiss: true,
    inhaber: "Apple Inc.",
    quelle: "https://devimages-cdn.apple.com/design/resources/download/Icon-Apple-Health.dmg (Apple Health Icon/Icon - Apple Health.png)",
    seite: "https://developer.apple.com/design/resources/",
    geholt: "06.12.2026",
  },
  // Intervals.icu: das App-Symbol der Web-App, wie ihr Manifest es nennt
  // ("icons": logo-192.png). Bedingungen: API Terms (gültig ab 31.12.2026)
  // 11.1 — Name und Logo „to identify a genuine, authorised integration“, und
  // 3.1 verlangt dafür bei Apps für mehrere Nutzer OAuth statt persönlicher
  // API-Schlüssel; wir verbinden über den Schlüssel des Athleten.
  intervals: {
    datei: "intervals.png",
    breite: 192,
    hoehe: 192,
    art: "flaeche",
    inhaber: "Intervals.icu Ltd",
    quelle: "https://intervals.icu/logo-192.png",
    seite: "https://intervals.icu/manifest.webmanifest",
    geholt: "06.12.2026",
  },
};

/**
 * Anbieter auf /verbindungen OHNE Logo, mit dem Grund. Steht ein Anbieter
 * weder hier noch in ANBIETER_LOGOS, wird tests/anbieterLogos rot.
 *
 * Seit Fynns Entscheid vom 06.12.2026 leer: jeder Anbieter zeigt sein echtes
 * Logo. Hierher kommt ein Anbieter wieder, wenn er verlangt, dass sein Logo
 * verschwindet — mit seinem Grund, und nur dann (ZURUECKGEZOGEN im Test); die
 * Kachel zeigt dann den Anfangsbuchstaben. Was die Bedingungen der einzelnen
 * Marken sagen, steht an ihrem Eintrag oben.
 */
export const OHNE_LOGO: Readonly<Record<string, string>> = {};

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
