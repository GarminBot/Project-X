import Link from "next/link";
import type { ReactNode } from "react";
import AppleHealthConnect, { type AlterEingang } from "@/components/AppleHealthConnect";
import HealthConnectConnect from "@/components/HealthConnectConnect";
import { hcLage } from "@/lib/healthConnect/stand";
import { STRAVA_VOLL_TEXT, stravaPlaetzeFrei } from "@/lib/stravaKapazitaet";
import CalendarAccessPanel, { type KalenderAnzeige } from "@/components/CalendarAccessPanel";
import { sportLabel, type Sport } from "@/lib/framework";
import { sportBeispiele } from "@/lib/sportBeispiele";
import { disziplinReihenfolge, hauptSportBucket, laufRadFolge } from "@/lib/sportreihe";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import BackgroundCheckStatus from "@/components/BackgroundCheckStatus";
import { QuellenPfeile, StandardReihenfolge } from "@/components/QuellenReihenfolge";
import Erklaerung from "@/components/Erklaerung";
import StravaPushSetup from "@/components/StravaPushSetup";
import AnbieterLogo from "@/components/AnbieterLogo";
import { logoFuer, markenVermerk } from "@/lib/anbieterLogos";
import {
  cancelGarminMfaAction,
  confirmGarminMfaAction,
  connectGarminAction,
  connectIntervalsAction,
  connectMyWhooshAction,
  connectZwiftAction,
  disconnectProviderAction,
  syncGarminAction,
  syncMyWhooshAction,
  syncOuraAction,
  syncPolarAction,
  syncSuuntoAction,
  syncCorosAction,
  syncGoogleHealthAction,
  syncStravaAction,
  syncZwiftAction,
  syncWhoopAction,
  updateGarminAutoPushAction,
  updateStravaBeschreibungAction,
} from "@/lib/actions";
import { requireExistingUser } from "@/lib/auth";
import { istBetreiber } from "@/lib/rollen";
import { todayIsoZurich } from "@/lib/time";
import { garminOffiziellBereit } from "@/lib/garmin";
import { getPendingGarminMfa } from "@/lib/garminConnect";
import { fehlendeRechte, rechteText } from "@/lib/garminOffiziell";
import { garminRechte, istOffiziell } from "@/lib/garminWeg";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getAllCalendars,
  countCalendarEvents,
  listCalendarEvents,
  getConnections,
  getGarminAutoPush,
  getHealthMetricSources,
  getStravaBeschreibungLage,
  leseLieferung,
  leseSyncSpur,
  SYNCABLE_PROVIDERS,
  type ConnectionProvider,
} from "@/lib/repo";
import { DEFAULT_SOURCE_PRIORITY } from "@/lib/sourcePriority";
import { SOURCE_BY_PROVIDER } from "@/lib/verbindungTrennen";
import ScrollZuAnbieter from "@/components/ScrollZuAnbieter";
import SubmitButton from "@/components/SubmitButton";
import { Abschnitt, Leer, tonKlasse } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { SichtHinweis } from "@/components/SichtHinweis";
import { ladeSicht } from "@/lib/sichtgrenze";
import { aufzaehlung, kalenderAufgeklappt, lieferweg, verbindungenSchlagzeile, verbundenListe } from "@/lib/verbindungenKlartext";
import { geraetZu, teileAnbieter } from "@/lib/geraeteStand";
import { verbindungsLage } from "@/lib/verbindungsLage";
import { istErlaubterRueckweg } from "@/lib/oauthReturn";
import { STRAVA_GRAFIK, STRAVA_ORANGE, VIEW_ON_STRAVA, stravaAthletUrl } from "@/lib/stravaMarke";
import { baueBlock, hatSchreibrecht } from "@/lib/stravaBeschreibung";
import { syncAppAblauf, syncAppLage, syncAppStand, zeitspanne } from "@/lib/syncAppStand";

// Welcher Quellenname zu welcher Verbindung gehört — UMGEDREHT aus
// SOURCE_BY_PROVIDER (lib/verbindungTrennen.ts) statt hier noch einmal von
// Hand geführt. Die handgeführte Tabelle hatte Suunto nicht, und die Folge war
// keine leere Zeile, sondern eine falsche Aussage ("nicht mehr verbunden" bei
// einem aktiv verbundenen Suunto). Telegram und WhatsApp fehlen weiterhin —
// strukturell: sie liefern keine Messdaten und stehen deshalb schon in
// SOURCE_BY_PROVIDER nicht.
const QUELLE_ZU_PROVIDER: Record<string, ConnectionProvider> = Object.fromEntries(
  Object.entries(SOURCE_BY_PROVIDER).map(([provider, quelle]) => [quelle, provider as ConnectionProvider]),
);

function garminMfaMethodLabel(method: string): string {
  if (method === "email") return "per E-Mail";
  if (method === "sms" || method === "phone") return "per SMS";
  return "an dein Garmin-Konto";
}

/**
 * Kalender samt Terminzahl, fertig fuer die Anzeige.
 *
 * Bewusst als Funktion ausserhalb der Komponente — wie syncSpur und
 * lieferung: `Date.now()` im Render-Rumpf ist unrein, und React beanstandet
 * das zu Recht. Diese Seite wird pro Aufruf neu gerendert, "jetzt" gehoert
 * also hierher.
 */
async function ladeKalenderAnzeige(userId: string): Promise<KalenderAnzeige[]> {
  const zeilen = await getAllCalendars(userId);
  const jetzt = Date.now();
  return Promise.all(
    zeilen.map(async (k) => {
      const min = k.lastSyncedAt ? Math.round((jetzt - k.lastSyncedAt.getTime()) / 60000) : null;
      return {
        id: k.id,
        provider: k.provider,
        name: k.name,
        writable: k.writable,
        readEnabled: k.readEnabled,
        includeTitles: k.includeTitles,
        raceSource: k.raceSource,
        racePriority: k.racePriority,
        raceSport: k.raceSport,
        writeTarget: k.writeTarget,
        // Nur zaehlen, was auch gelesen werden darf — sonst stuende bei einem
        // gesperrten Kalender eine Terminzahl, obwohl nichts gespeichert ist.
        termine: k.readEnabled ? await countCalendarEvents(k.id) : 0,
        // Was der Coach von diesem Kalender tatsaechlich zu sehen bekommt.
        // Ohne Lesefreigabe ist die Tabelle leer, die Liste also ebenfalls.
        eintraege: k.readEnabled ? await listCalendarEvents(k.id) : [],
        zuletzt:
          min == null ? null : min < 1 ? "gerade abgerufen" : min < 60 ? `vor ${min} Min` : `vor ${Math.round(min / 60)} Std`,
        fehler: k.lastError,
      };
    }),
  );
}

export const metadata = { title: "Verbindungen" };

/**
 * Der Satz, den Googles Verifizierung vor dem Verbinden sehen will: dass
 * Daten aus Google-Diensten an ein Sprachmodell gehen und dort nicht zum
 * Training dienen. Deckt sich mit „Daten aus Google-Diensten" in
 * content/datenschutz.md; steht bei Google Health und Google Kalender.
 */
const KI_HINWEIS =
  "Ausschnitte davon gehen, wie alle deine Daten, an ein Sprachmodell, damit der Coach antworten kann — zum Training von Modellen dürfen sie nicht verwendet werden.";

/**
 * Was Sniixx über Google liest und wofür, im Format, das Google vorgibt:
 * „{App} liest … um {Funktion}". Googles Verifizierung verlangt diese
 * Offenlegung IN der App, gut sichtbar und VOR dem Verbinden („In-product
 * privacy notifications must be prominently displayed in your app
 * interface"), nicht nur in der Datenschutzerklärung.
 *
 * Deshalb steht sie nicht hinter dem «i» wie die übrigen Angaben zu einem
 * Gerät, sondern IM WEG: «Anmelden ›» klappt sie auf, und erst darunter steht
 * der Knopf zu Google. Wer verbindet, hat sie gelesen. Bis zum 06.12.2026
 * stand sie als langer Absatz in der Liste (Fynn: „lasse den text bei den
 * geräten weg. Nur titel und 4-5 worte max“).
 *
 * STRAVA (10.12.2026): dieselbe Stelle im Weg, aus Stravas API-Policy 2.1 und
 * 7.2. Vor dem Zugriff muss der Athlet erfahren, welche Daten kommen, wie
 * sie kommen, wie er widerruft, wie er löschen lässt und dass das Löschen
 * bestätigt wird (lib/stravaLoeschung.ts). Darunter Stravas eigener Knopf.
 * Ist Strava voll, gibt es keinen Aufklapper, sondern STRAVA_VOLL_TEXT.
 */
const OFFENLEGUNG: Partial<Record<ConnectionProvider, string>> = {
  strava: "Sniixx holt über Strava deine Aktivitäten, auch private, und braucht sie für genau zwei Dinge: Du siehst deine Einheiten der letzten sieben Tage in der Analyse, und nach dem Training steht eine Zeile in der Beschreibung deiner Aktivität, jederzeit abschaltbar. Sonst sieht sie niemand. Auch der Coach und seine KI bekommen sie nie, ebenso wenig KI-Apps oder andere Dienste. Damit er deine Trainings kennt, verbinde deine Uhr. Neue Aktivitäten meldet Strava von selbst, nach sieben Tagen löscht Sniixx sie wieder. Widerrufen kannst du hier mit «Trennen» oder bei Strava unter Einstellungen › Meine Apps. Dann werden alle Strava-Daten gelöscht, und Sniixx bestätigt es dir. Was du bei Strava löschst, verschwindet auch hier.",
  google_health: `Sniixx liest über Google Health deine Trainings, Schlaf, Ruhepuls, HRV, SpO2, Gewicht, Schritte und die Liste deiner Geräte, um deinen Trainingsplan zu steuern, deine Erholung einzuschätzen und dir nach dem Training eine Rückmeldung zu geben. ${KI_HINWEIS} Beim Trennen werden diese Daten gelöscht.`,
  google_calendar: `Sniixx liest über Google Kalender deine Termine, ohne etwas zu ändern, um Trainings in freie Fenster zu legen. Titel und Ort nur, wenn du sie pro Kalender freigibst. ${KI_HINWEIS} Beim Trennen werden diese Daten gelöscht.`,
};

/**
 * Garmin, offizieller Weg (lib/garminOffiziell.ts). Eigener Text statt eines
 * Eintrags oben: er gilt nur, solange der Betreiber Garmins Schlüssel gesetzt
 * hat — ohne sie steht hier das Formular des alten Wegs mit seiner Warnung.
 */
const GARMIN_OFFENLEGUNG = `Sniixx liest über Garmin deine Trainings mit Strecke, Puls und Leistung, dazu Schlaf, HRV, Ruhepuls, Stress, Body Battery, Atmung, Sauerstoffsättigung, Hauttemperatur, Blutdruck, VO2max, Gewicht, Schritte und was du in Garmin Connect isst und trinkst, um deinen Trainingsplan zu steuern und dir nach dem Training eine Rückmeldung zu geben. Zyklusdaten nur, wenn du sie in deinem Profil erlaubst. Geplante Trainings gehen auf deine Uhr, eine Strecke, wenn du sie schickst. Neue Daten meldet Garmin von selbst, dein Passwort gibst du allein bei Garmin ein. ${KI_HINWEIS} Widerrufen kannst du hier mit «Trennen» oder in Garmin Connect bei den verbundenen Apps.`;
const GARMIN_ANMELDEN = "/api/connections/garmin/authorize";

type Provider = {
  id: ConnectionProvider;
  name: string;
  /**
   * Wofür sich das Verbinden lohnt, in höchstens fünf Wörtern: was ankommt
   * (Fynn, 06.12.2026: „Nur titel und 4-5 worte max für was es gut ist dieses
   * gerät zu verbinden. Umzb zwift fahrten, oder essen aus cronometer“).
   * Nie, was nicht geht oder weniger gut ist — weder hier noch im «i».
   * Wächter: tests/verbindungenKompakt.test.mjs.
   */
  description: string;
  /** Mehr dazu hinter dem «i» neben dem Namen: was ankommt und wie Sniixx es nutzt. */
  info?: string;
  // "link-code" (Telegram, WhatsApp) gibt es hier seit dem 15.09.2026 nicht
  // mehr: die Messenger liefern keine Daten, sie sind der Kanal des Coachs —
  // und stehen deshalb im Coach-Chat (components/coach/CoachEinstellungen.tsx).
  kind: "oauth" | "garmin-credentials" | "indoor-credentials" | "apple-health" | "health-connect" | "api-key";
  envReady: boolean;
  authorizeHref?: string;
  setupNote: string;
};

const PROVIDERS: Provider[] = [
  {
    id: "strava",
    name: "Strava",
    description: "Deine Strava-Einheiten in der Analyse",
    // Die Beschreibung nach dem Training steht schon VOR dem Verbinden im «i»:
    // Strava fragt beim Verbinden nach dem Schreibrecht, und der Athlet soll
    // wissen, wofuer (lib/stravaBeschreibung.ts).
    info: "Deine Einheiten der letzten sieben Tage stehen in der Analyse, neue kommen von selbst. Nach dem Training nennt Sniixx die Einheit in der Strava-Beschreibung, abschaltbar — dafür fragt Strava beim Verbinden nach dem Recht, Aktivitäten zu bearbeiten.",
    kind: "oauth",
    envReady: Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET),
    authorizeHref: "/api/connections/strava/authorize",
    setupNote: "App anlegen auf strava.com/settings/api → STRAVA_CLIENT_ID/SECRET in .env.local",
  },
  {
    id: "garmin",
    name: "Garmin Connect",
    description: "Trainings, Schlaf, HRV, Body Battery",
    // Zwei Wege, zwei Listen: Trainingsstatus und Bestleistungen gibt Garmin
    // offiziell nicht weiter (nichtOffiziell, lib/garminLesen.ts).
    info: garminOffiziellBereit()
      ? "Dazu Runden und Zonen, Stress, VO2max, Blutdruck und was du in Garmin Connect isst und trinkst. Und zurück: geplante Einheiten und Strecken auf deine Uhr."
      : "Dazu Runden und Zonen, Trainingsstatus, VO2max und Bestleistungen. Und zurück: geplante Einheiten als strukturiertes Training auf deine Uhr.",
    kind: "garmin-credentials",
    envReady: true, // braucht keine eigenen API-Keys — Login läuft über Benutzername/Passwort, kein offizielles Developer-Program-OAuth
    setupNote:
      "Login mit deinem normalen Garmin-Connect-Benutzernamen/Passwort (kein offizieller API-Zugang nötig). Falls dein Konto Zwei-Faktor-Authentisierung nutzt, fragen wir den Code direkt danach ab — genau wie beim normalen Garmin-Login.",
  },
  {
    id: "whoop",
    name: "WHOOP",
    description: "Recovery, Schlaf und HRV",
    kind: "oauth",
    envReady: Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET),
    authorizeHref: "/api/connections/whoop/authorize",
    setupNote:
      "App anlegen auf developer-dashboard.whoop.com → WHOOP_CLIENT_ID/SECRET in .env.local. Optional: Webhook-URL <APP_URL>/api/webhooks/whoop (Modellversion v2) eintragen, dann kommen neue Trainings und die Morgen-Nachricht sofort statt im 10-Minuten-Takt.",
  },
  {
    id: "oura",
    name: "Oura Ring",
    description: "Schlaf, HRV und Readiness",
    kind: "oauth",
    envReady: Boolean(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET),
    authorizeHref: "/api/connections/oura/authorize",
    setupNote: "App anlegen auf cloud.ouraring.com/oauth/applications → OURA_CLIENT_ID/SECRET in .env.local",
  },
  {
    id: "polar",
    name: "Polar Flow",
    description: "Trainings, Schlaf, Nightly Recharge",
    info: "Nightly Recharge bringt HRV und Nachtpuls, dazu kommt dein Gewicht. Vor dem Verbinden im Polar-Konto alle Zustimmungen erteilen.",
    kind: "oauth",
    envReady: Boolean(process.env.POLAR_CLIENT_ID && process.env.POLAR_CLIENT_SECRET),
    authorizeHref: "/api/connections/polar/authorize",
    setupNote:
      "Client anlegen auf admin.polaraccesslink.com → POLAR_CLIENT_ID/SECRET in .env.local. Als Redirect-URI dort <APP_URL>/api/connections/polar/callback eintragen.",
  },
  {
    id: "suunto",
    name: "Suunto",
    description: "Trainings, Schlaf und HRV",
    kind: "oauth",
    envReady: Boolean(
      process.env.SUUNTO_CLIENT_ID && process.env.SUUNTO_CLIENT_SECRET && process.env.SUUNTO_SUBSCRIPTION_KEY,
    ),
    authorizeHref: "/api/connections/suunto/authorize",
    setupNote:
      "Suunto verlangt eine Bewerbung: Partnerprogramm-Formular auf suunto.com ausfüllen (Antwort laut Suunto innert zwei Wochen, PRIVATNUTZUNG ausgeschlossen). Nach der Freigabe auf apizone.suunto.com die Development API abonnieren → SUUNTO_CLIENT_ID/SECRET plus SUUNTO_SUBSCRIPTION_KEY (Profil → Subscriptions) in .env.local. Redirect-URI dort <APP_URL>/api/connections/suunto/callback eintragen.",
  },
  {
    id: "wahoo",
    name: "Wahoo",
    description: "Trainings von ELEMNT und KICKR",
    info: "Radfahrten mit Normalized Power. Und zurück: geplante Einheiten auf ELEMNT und RIVAL.",
    kind: "oauth",
    envReady: Boolean(process.env.WAHOO_CLIENT_ID && process.env.WAHOO_CLIENT_SECRET),
    authorizeHref: "/api/connections/wahoo/authorize",
    setupNote:
      "Wahoo verlangt eine Freigabe: Konto auf developers.wahooligan.com anlegen und App eintragen; produktive Apps durchlaufen laut Wahoo einen Review-Prozess. Sandbox und Produktion sind GETRENNTE Apps — eine Sandbox-App lässt sich nicht in eine produktive umwandeln, also beide gleich beantragen. Danach WAHOO_CLIENT_ID/SECRET in .env.local, Redirect-URI dort <APP_URL>/api/connections/wahoo/callback eintragen. Im Portal ausserdem „Delete Upcoming Workouts\" und „Delete Owned Plans\" aktivieren, damit beim Widerruf durch den Athleten nichts stehenbleibt.",
  },
  {
    id: "coros",
    name: "COROS",
    description: "Trainings, Schlaf und HRV",
    kind: "oauth",
    envReady: Boolean(process.env.COROS_CLIENT_ID && process.env.COROS_CLIENT_SECRET),
    authorizeHref: "/api/connections/coros/authorize",
    setupNote:
      "COROS verlangt einen Partner-Antrag (Formular mit Firmenname, Logo, Callback-Domain, Push- und Status-Adresse — siehe DEPLOYMENT.md 10g). Nach der Freigabe COROS_CLIENT_ID/SECRET in .env.local; die redirect_url bei COROS ist <APP_URL>/api/connections/coros/callback. Den Push schaltet COROS mit eigenen client/secret-Werten frei → COROS_PUSH_CLIENT/SECRET. Bis zur Freigabe läuft alles gegen opentest.coros.com (COROS_TEST_UMGEBUNG=1).",
  },
  {
    id: "google_health",
    name: "Google Health",
    description: "Fitbit und Pixel Watch",
    info: "Trainings, Schlaf mit Phasen, Ruhepuls, HRV, SpO2, Gewicht und Schritte. Über die Google-Health-App auf dem Android-Telefon kommen auch Zepp/Amazfit, Samsung und Xiaomi dazu.",
    kind: "oauth",
    envReady: Boolean(process.env.GOOGLE_HEALTH_CLIENT_ID && process.env.GOOGLE_HEALTH_CLIENT_SECRET),
    authorizeHref: "/api/connections/google-health/authorize",
    setupNote:
      "Eigenes Projekt auf console.cloud.google.com, „Google Health API“ aktivieren, OAuth-Client (Webanwendung) mit Redirect-URI <APP_URL>/api/connections/google-health/callback → GOOGLE_HEALTH_CLIENT_ID/SECRET in .env.local (DEPLOYMENT.md 10h). Veröffentlichungsstatus auf „In Produktion“ — im Testmodus laufen die Zugänge nach 7 Tagen ab. Ohne Google-Verifizierung (CASA) gilt ein Deckel von 100 Nutzern und ein Warnbildschirm beim Verbinden.",
  },
  {
    id: "intervals",
    name: "Intervals.icu",
    // Bis zum 29.10.2026 standen hier die Geraete, an die Intervals
    // weiterreicht — vier davon stehen bei uns unter "Bald" und lasen sich hier
    // wie verbindbar. Deshalb auch im «i» kein Geraetename.
    description: "Geplante Einheiten an deine Geräte",
    info: "Sniixx legt deinen Plan in den Intervals-Kalender, und Intervals reicht die Einheiten an die Geräte weiter, die dein Konto beliefert.",
    kind: "api-key",
    // Nichts einzurichten: der Athlet erzeugt den Schluessel selbst. Der
    // einzige Anbieter im Projekt, der ohne Vorarbeit des Betreibers geht.
    envReady: true,
    setupNote: "",
  },
  // ── Indoor-Plattformen ──────────────────────────────────────────────────
  //
  // Beide sind ZUSATZ_QUELLEN (lib/sourcePriority.ts): sie kennen nur
  // Rollentrainer-Fahrten und werden deshalb nie die geltende Quelle, sondern
  // immer zusaetzlich mitgelesen. Beide sind inoffiziell angebunden; die
  // Abwaegung dazu steht im Kopf von lib/zwift.ts und lib/mywhoosh.ts, die
  // Aufklaerung fuer den Athleten im Formular unten.
  {
    id: "zwift",
    name: "Zwift",
    description: "Zwift-Fahrten mit Watt",
    kind: "indoor-credentials",
    envReady: true, // kein API-Schluessel noetig — Login ueber E-Mail/Passwort
    setupNote:
      "Login mit deinen normalen Zwift-Zugangsdaten. Zwift lädt jede Fahrt auch zu Garmin Connect hoch — diese Verbindung lohnt vor allem, wenn du Garmin nicht verbunden hast.",
  },
  {
    id: "mywhoosh",
    name: "MyWhoosh",
    description: "MyWhoosh-Fahrten mit Watt",
    kind: "indoor-credentials",
    envReady: true,
    setupNote:
      "Login mit deinen normalen MyWhoosh-Zugangsdaten. MyWhoosh bietet keine automatische Erneuerung an — läuft der Zugang ab, meldet sich die App hier und du verbindest einmal neu.",
  },
  {
    id: "apple_health",
    name: "Apple Health",
    // Die Apps kommen ueber Apple Health mit (lib/healthkit/typen.ts
    // herkunftsName, Ernaehrung: EXTERNE_TAGESBILANZ_QUELLEN). Sie stehen hier,
    // weil sie sonst niemand findet — bis zum 18.10.2026 hiessen Cronometer und
    // Withings weiter unten "Geplant.", obwohl beide liefen. Cronometer in der
    // Zeile (Fynns Beispiel), die uebrigen im «i».
    description: "Apple Watch, Essen aus Cronometer",
    info: "Dazu alles, was andere Apps in Apple Health ablegen, etwa MyFitnessPal, Yazio und Withings: Schlaf mit Phasen, Ruhepuls, HRV, Trainings, Gewicht, Körperfett und Ernährung. Über die Sync-App auf dem iPhone.",
    kind: "apple-health",
    envReady: true, // braucht keine eigenen API-Keys — die Sync-App koppelt sich per Token
    setupNote:
      "Apple bietet für Health keine Web-Schnittstelle — Daten verlassen das iPhone nur über eine App auf dem Gerät. Der Weg ist die eigene Sync-App (TestFlight), gekoppelt per QR-Code oder Ein-Tipp-Link. Erscheint nach Klick auf Verbinden.",
  },
  {
    id: "health_connect",
    // Derselbe Name wie in lib/geraeteStand.ts — die Website und die
    // Bald-Zeile lesen ihn dort.
    name: "Health Connect",
    description: "Android: Samsung, Zepp, Xiaomi",
    kind: "health-connect",
    // Keine Schluessel, die Sync-App koppelt sich per Token. Was der Betreiber
    // liefern muss, ist die App selbst: ohne Installationslink laesst sich
    // nichts koppeln, und Health Connect steht nach der Regel vom 03.11. unter
    // bald (lib/geraeteStand.ts, `fehlt`). Mit dem Link sieht der Betreiber
    // unter "Bald verfuegbar" den Weg zum Testen.
    envReady: Boolean(process.env.SYNC_APP_ANDROID_URL),
    setupNote:
      "Health Connect hat keine Web-Schnittstelle — die Daten verlassen das Telefon nur über eine App darauf. Der Weg ist die Sync-App für Android (ios-sync/, Health Connect), gekoppelt per Ein-Tipp-Link. Den Installations-Link setzt SYNC_APP_ANDROID_URL.",
  },
  {
    id: "google_calendar",
    name: "Google Kalender",
    description: "Freie Fenster für Trainings",
    kind: "oauth",
    envReady: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    authorizeHref: "/api/connections/google-calendar/authorize",
    setupNote:
      "Projekt auf console.cloud.google.com anlegen, Calendar API aktivieren, OAuth-Client mit Redirect-URI <APP_URL>/api/connections/google-calendar/callback → GOOGLE_CLIENT_ID/SECRET in .env.local. WICHTIG: den Veröffentlichungsstatus auf „In production\“ setzen — bleibt das Projekt im Testmodus, laufen die Zugänge nach 7 Tagen ab und jeder müsste wöchentlich neu verbinden. Ohne abgeschlossene Google-Prüfung erscheint zusätzlich ein Warnbildschirm („Erweitert“ → fortfahren) und es gilt ein Deckel von 100 Nutzern.",
  },
  {
    id: "microsoft_calendar",
    name: "Outlook / Microsoft 365",
    description: "Termine aus dem Geschäftskalender",
    info: "Der Coach kennt deine Reisen und Meetings und legt die Trainings drumherum.",
    kind: "oauth",
    envReady: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
    authorizeHref: "/api/connections/microsoft-calendar/authorize",
    setupNote:
      "App registrieren auf entra.microsoft.com (Azure) → Redirect-URI <APP_URL>/api/connections/microsoft-calendar/callback, Kontotyp „Beliebiges Organisations- UND persönliches Konto\“, Berechtigung Calendars.Read (delegiert) → MICROSOFT_CLIENT_ID/SECRET in .env.local. Bei einem Firmenkonto kann die IT-Abteilung eine Freigabe verlangen — dann erscheint beim Verbinden ein Hinweis statt des Zustimmungsbildschirms.",
  },
];

/**
 * Letzter Eingang am ALTEN Apple-Health-Endpunkt (Kurzbefehl, Export-App).
 * Angeboten wird der Weg nicht mehr; laeuft bei einem Bestandsathleten noch
 * eine Automation, sagt die Karte das, statt "nichts angekommen" zu melden.
 */
function alterEingang(meta: Record<string, unknown> | null): AlterEingang {
  const e = meta?.letzterErfolg as { at?: string; gespeichert?: number } | undefined;
  if (!e?.at) return null;
  const at = Date.parse(e.at);
  if (!Number.isFinite(at)) return null;
  return { wann: zeitspanne(Math.max(0, Math.round((Date.now() - at) / 60000))), gespeichert: e.gespeichert };
}

/**
 * Pausiert dieser Anbieter gerade nach einem Rate-Limit? Ohne diese Zeile ist
 * die Pause von aussen nicht von einem Defekt zu unterscheiden.
 */
function anbieterPause(meta: Record<string, unknown> | null) {
  const roh = (meta as { gesperrtBis?: string } | null)?.gesperrtBis;
  if (!roh) return null;
  const bis = Date.parse(roh);
  if (!Number.isFinite(bis) || bis <= Date.now()) return null;
  const min = Math.max(1, Math.round((bis - Date.now()) / 60000));
  return {
    uhrzeit: new Date(bis).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }),
    min,
  };
}

/** Ergebnis des letzten Abrufs je Teil — sonst ist "der Anbieter hat nichts" von "der Abruf ist gescheitert" nicht zu unterscheiden. */
function syncSpur(meta: Record<string, unknown> | null) {
  const s = leseSyncSpur(meta);
  if (!s) return null;
  const min = Math.round((Date.now() - Date.parse(s.at)) / 60000);
  return { wann: zeitspanne(min), teile: s.teile };
}

/**
 * Ab wann eine Quelle als auffaellig still gilt. Bewusst grosszuegig: eine
 * Woche ohne Training ist normal. Die Anzeige nennt die Tatsache und
 * ueberlaesst die Einordnung dem Athleten — er weiss, ob er trainiert hat.
 */
const STILL_AB_TAGEN = 10;

/**
 * Wann diese Quelle zuletzt wirklich etwas geliefert hat — getrennt von der
 * Spur: die zeigt den JUENGSTEN Lauf und sah beim Kalender-Ausfall vom
 * 13.-25.08. zwoelf Tage lang frisch aus.
 */
function lieferung(meta: Record<string, unknown> | null) {
  const l = leseLieferung(meta);
  if (!l) return null;
  const tage = Math.floor((Date.now() - Date.parse(l.at)) / 86_400_000);
  const min = Math.round((Date.now() - Date.parse(l.at)) / 60000);
  return {
    wann: min < 60 ? `vor ${Math.max(1, min)} Min` : tage < 1 ? `vor ${Math.round(min / 60)} Std` : tage === 1 ? "gestern" : `vor ${tage} Tagen`,
    anzahl: l.anzahl,
    still: tage >= STILL_AB_TAGEN,
    tage,
  };
}

/** Ab wann der Hintergrund-Takt als abgerissen gilt — dieselbe Grenze wie in BackgroundCheckStatus. */
/**
 * An welche Geraete Intervals.icu geplante Einheiten weiterreicht.
 *
 * Beim Verbinden aus dem Intervals-Konto gelesen. Steht hier nichts, ist bei
 * Intervals „Upload planned workouts“ nirgends angehakt — und dann kommt bei
 * uns alles gut an und auf der Uhr nichts. Genau die Sorte Fehler, die wie
 * Erfolg aussieht; deshalb steht sie in der Kopfzeile, nicht im Kleingedruckten.
 */
function intervalsWeitergabe(meta: Record<string, unknown> | null): string[] {
  const w = meta?.weitergabe;
  if (!w || typeof w !== "object") return [];
  const namen: Record<string, string> = {
    garmin: "Garmin",
    wahoo: "Wahoo",
    coros: "COROS",
    suunto: "Suunto",
    zwift: "Zwift",
  };
  return Object.entries(w as Record<string, unknown>)
    .filter(([, an]) => an === true)
    .map(([k]) => namen[k] ?? k);
}

const TAKT_STALE_MIN = 30;

/** Ausserhalb der Komponente, weil Date.now() im Render-Rumpf unrein ist (wie die Helfer darueber). */
function taktAbgerissen(lastBackgroundCheckAt: Date | string | null | undefined): boolean {
  if (!lastBackgroundCheckAt) return true;
  return Date.now() - new Date(lastBackgroundCheckAt).getTime() > TAKT_STALE_MIN * 60_000;
}

/**
 * Der Pfeil eines Aufklappers — dreht sich beim Oeffnen (group-open).
 * `mitte`: in einer Zeile mit Logo-Kachel steht er mittig statt auf der
 * ersten Textzeile.
 */
function Chevron({ mitte = false }: { mitte?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className={`${mitte ? "" : "mt-[6px] "}h-3 w-3 shrink-0 text-faint transition-transform duration-150 ease-out group-open:rotate-90`}
    >
      <path d="M4 2l4 4-4 4" />
    </svg>
  );
}

/** Hat Garmin den offiziellen Zugang beendet (lib/garminPush.ts)? */
const garminBeendet = (meta: Record<string, unknown> | null) => Boolean(meta?.garminBeendetAm);

/** Das Passwort-Formular: offen, oder zugeklappt unter dem offiziellen Weg. */
function PasswortWeg({ zu, link, children }: { zu: boolean; link: string; children: ReactNode }) {
  if (!zu) return <>{children}</>;
  return (
    <details className="pt-1">
      <summary className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${link}`}>Stattdessen mit Benutzername und Passwort</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

export default async function VerbindungenPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string; garminMfa?: string; zurueck?: string; fokus?: string; verbunden?: string }>;
}) {
  const user = await requireExistingUser();
  const { error, connected, zurueck, fokus, verbunden } = await searchParams;
  // Aus dem Chat oder der Einrichtung hierher gesprungen? Dann fuehrt ein
  // sichtbarer Weg zurueck, und die betroffene Zeile steht offen.
  const rueckweg = istErlaubterRueckweg(zurueck) ? zurueck : null;
  // Der Kalender-Abschnitt ist zugeklappt, ausser der Athlet kommt genau
  // dorthin (lib/verbindungenKlartext.ts) — dann steht er offen, und die
  // Seite springt hin.
  const kalenderOffen = kalenderAufgeklappt({ fokus, verbunden });
  const [connections, garminAutoPush, garminMfaPending, profile, activitySources, healthSources, stravaLage, stravaFrei] = await Promise.all([
    getConnections(user.sub),
    getGarminAutoPush(user.sub),
    getPendingGarminMfa(user.sub),
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getStravaBeschreibungLage(user.sub),
    // Ein Datenbankfehler sperrt nicht — dann entscheidet Strava, und der
    // Rueckweg fängt die Ablehnung (lib/stravaKapazitaet.ts).
    stravaPlaetzeFrei().catch(() => null),
  ]);
  const stravaVoll = stravaFrei === 0;
  const garminOffiziell = garminOffiziellBereit();
  const stravaBeschreibungAn = stravaLage?.an ?? true;
  // Beispiel und Hinweise in der eigenen Sportart (lib/sportBeispiele.ts,
  // lib/sportreihe.ts) — vorher fuer alle ein Longrun und die Schwellenpace.
  const beispiele = sportBeispiele(profile.sport);
  // Die Einheiten nur, wo die Stunden entscheiden (Fitness ohne Zweitsportart) —
  // dieselbe Regel wie /analytics, sonst sagte diese Seite etwas anderes.
  //
  // Ohne Coach zeigt die App den Stand bis zum Ende des Syncs (lib/sichtgrenze.ts).
  // Die Verbindungen bleiben bedienbar — fuer eine KI-App sind sie das Abo —, der
  // Satz oben sagt, wohin neue Daten gehen.
  const sicht = await ladeSicht(user.sub);
  const einheitenFuerFolge =
    hauptSportBucket(profile.sport, profile.secondarySports) === undefined
      ? mergeDuplicateActivities(await getActivities(user.sub, LAST_ZEILEN, undefined, { bis: sicht.bis }), profile.sourcePriority)
      : undefined;
  const radZuerst =
    laufRadFolge(disziplinReihenfolge(profile.sport, { zweitsportarten: profile.secondarySports, einheiten: einheitenFuerFolge, heute: todayIsoZurich() }))[0] === "ride";
  const byProvider = new Map(connections.map((c) => [c.provider, c]));
  // Zeile da UND Einrichtung durch (lib/verbindungsLage.ts). Eine reine
  // Existenzpruefung reicht nicht: Apple Health hat seine Zeile schon, sobald
  // der Kopplungs-Token ausgestellt ist — die App kann dann noch fehlen.
  const aktivFuer = (id: ConnectionProvider) => {
    const c = byProvider.get(id);
    return c != null && verbindungsLage(id, (c.meta as Record<string, unknown> | null) ?? null).aktiv;
  };
  const kalenderAnzeige = await ladeKalenderAnzeige(user.sub);

  // Waehlbare Sportarten fuer einen Wettkampfkalender — dieselbe Menge wie im
  // Wettkampf-Formular auf /plan (Haupt- plus Zweitsportarten).
  const waehlbareSportarten = [profile.sport, ...profile.secondarySports]
    .filter((s, i, arr): s is Sport => Boolean(s) && arr.indexOf(s) === i)
    .map((s) => ({ id: s, label: sportLabel(s) }));

  // Für die Reihenfolge in «Verbunden»: welche Quellen schon einmal Daten
  // geliefert haben. "Manuell" gehört nicht dazu — es gilt immer zuerst.
  const quellenMitDaten = new Set([...activitySources, ...healthSources].filter((q) => q !== "Manuell"));
  // Aus der exportierten Liste statt aus einem Literal — das Literal hier
  // hatte Suunto nicht.
  const hasSyncableConnection = connections.some((c) =>
    (SYNCABLE_PROVIDERS as readonly string[]).includes(c.provider),
  );

  // BETREIBER-HINWEISE NUR FÜR DEN ADMIN: was Umgebungsvariablen und
  // Entwicklerportale nennt, kann ein Athlet nicht ändern und liest nur
  // Rauschen. Was der ATHLET wissen muss (Garmin-Passwort, ein gescheiterter
  // Abruf, eine Pause), bleibt für alle sichtbar.
  const istAdmin = istBetreiber(profile.role);
  const taktStale = taktAbgerissen(profile.lastBackgroundCheckAt);

  // Telegram und WhatsApp stehen seit dem 15.09.2026 nicht mehr hier, sondern
  // im Coach-Chat — samt Trennen-Knopf fuer einen bestehenden Zugang
  // (components/coach/CoachEinstellungen.tsx). Diese Seite kennt nur noch
  // Quellen, die Daten liefern.
  const sichtbareProvider = PROVIDERS;

  // ── KLARTEXT, ZWEITE FASSUNG (08.09.2026) ───────────────────────────────
  //
  // Die erste Fassung (05.09.) hatte Haarlinien und Zeilen, aber jede Zeile
  // trug ihren ganzen Text offen: Beschreibung, Spur, Sonderhinweise,
  // Betreiber-Notizen, drei Apple-Wege. "Sehr unuebersichtlich mit viel zu
  // viel Text." Jetzt gilt: eine verbundene Quelle ist EINE Zeile — Name und
  // ein Kurzstand — und alles Weitere steht hinter dem Aufklapper. Was sich
  // nicht verbinden laesst (nicht freigeschaltet, geplant), steht in einem
  // einzigen zugeklappten Block statt als Zeilen mit Betreiber-Anleitung.
  //
  // Zeilen statt Karten heisst auf dem Handy: Text und Aktion stehen in
  // einer flex-wrap-Zeile, die Aktion bricht unter den Text, sobald es eng
  // wird. Keine Klasse ohne Breakpoint erzwingt hier ein Nebeneinander.
  // OBEN STEHT NUR, WAS WIRKLICH VERBUNDEN IST (11.09.2026).
  //
  // Vorher entschied das allein die Existenz einer Zeile. Bei Apple Health
  // entsteht die aber schon beim Ausstellen des Kopplungs-Tokens, also bevor
  // die App auch nur installiert ist — die Zeile sprang nach oben, und die
  // Schlagzeile behauptete "liefert deine Daten". Die Regel steht jetzt in
  // lib/verbindungsLage.ts und gilt fuer alle Anbieter gleich.
  const istAktiv = (p: Provider) => aktivFuer(p.id);
  /** Zugang ausgestellt, Einrichtung laeuft — steht weiterhin unten, mit offenem Aufklapper. */
  const inEinrichtung = (p: Provider) => byProvider.has(p.id) && !aktivFuer(p.id);

  const verbundene = sichtbareProvider.filter(istAktiv);
  // «VERBUNDEN» IST ZUGLEICH DIE REIHENFOLGE DER QUELLEN (06.12.2026). Bis
  // dahin standen dieselben Geraete darunter noch einmal, im Abschnitt «Welche
  // Quelle gilt» (Fynn: „fasse zusammen: verbunden und welche quelle zuerst“).
  // Die Zeilen folgen jetzt profile.sourcePriority, die Pfeile stehen in der
  // Zeile; was keine Quelle ist (Intervals.icu, Kalender), steht darunter.
  const verbundenZeilen = verbundenListe(
    profile.sourcePriority,
    verbundene.map((p) => ({ anbieter: p.id, quelle: SOURCE_BY_PROVIDER[p.id] ?? null })),
    quellenMitDaten,
  );
  const mitPfeilen = verbundenZeilen.some((z) => z.pfeile);
  const reihenfolgeAngepasst = profile.sourcePriority.join(",") !== DEFAULT_SOURCE_PRIORITY.join(",");
  // EINEN KNOPF BEKOMMT, WAS VERFUEGBAR IST (lib/geraeteStand.ts). Seit dem
  // 03.11.2026 heisst das: es laesst sich heute verbinden (Fynn: „bei bald
  // verfügbar sollen nur geräte hin, die wirklich noch gar nicht verbunden
  // werden können“). Vom 29.10. bis dahin galt nur, was ein echtes Konto
  // schon geliefert hatte — Wahoo, Google Health, Zwift und MyWhoosh standen
  // unter "Bald verfügbar", obwohl jeder sie haette verbinden koennen. Die
  // Aufteilung steht bei teileAnbieter.
  const { offene, bald, ohneSchluessel } = teileAnbieter(sichtbareProvider, { aktiv: istAktiv, inEinrichtung });
  // Ohne Messenger auf dieser Seite ist jede verbundene Zeile ein Geraet.
  const geraete = verbundene;
  // Der Markenvermerk nennt die Inhaber der Logos, die diese Seite zeigt —
  // Google verlangt ihn, wo seine Marken stehen (lib/anbieterLogos.ts).
  const vermerk = markenVermerk([...verbundene, ...offene, ...bald].map((p) => p.id).filter((id) => logoFuer(id) != null));

  // Das Urteil rechnet lib/verbindungenKlartext.ts — ohne Datenbank pruefbar.
  const quellenArt = (id: ConnectionProvider) => ({ nurAnzeige: id === "strava", schicktSelbst: id === "garmin" && istOffiziell(byProvider.get(id)) });
  const kopf = verbindungenSchlagzeile(
    geraete.map((p) => {
      const meta = (byProvider.get(p.id)?.meta as Record<string, unknown> | null) ?? null;
      const lief = lieferung(meta);
      const roh = leseLieferung(meta);
      return {
        name: p.name,
        ...quellenArt(p.id),
        pauseBis: anbieterPause(meta)?.uhrzeit ?? null,
        abrufFehler: Boolean(syncSpur(meta)?.teile.some((t) => t.fehler)),
        lieferung: lief && roh ? { wann: lief.wann, still: lief.still, tage: lief.tage, at: roh.at } : null,
      };
    }),
    // Messenger gehoeren nicht mehr auf diese Seite (Coach-Chat) — die
    // Schlagzeile kennt hier nur noch Datenquellen.
    [],
  );
  const eyebrow = `${verbundene.length} ${verbundene.length === 1 ? "Verbindung" : "Verbindungen"}`;

  const knopfPrimaer =
    "knopf";
  const knopfLeise = "knopf-zweit";
  const knopfAus = "knopf-zweit-klein cursor-not-allowed text-faint";
  const textlink = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
  const eingabe =
    "feld";
  const feldLabel = "mb-1 block text-[12px] text-muted";
  const aufklapperKopf = "flex cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden";
  // Die Zeile einer verbundenen Quelle traegt das Logo (components/
  // AnbieterLogo.tsx): Pfeil, Kachel und Name stehen auf einer Mittellinie.
  // Rechts halten alle Zeilen denselben Platz frei, sobald es Pfeile gibt: die
  // Pfeile liegen ueber diesem Rand, ausserhalb des Aufklappers (ein Formular
  // darf nicht in ein <summary>), und „seit …" steht in jeder Zeile gleich.
  const zeilenKopf = `flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden${mitPfeilen ? " pr-[4.5rem]" : ""}`;
  // Sync-Aktionen an einer Stelle statt achtmal dasselbe Formular.
  const SYNC_ACTION: Partial<Record<ConnectionProvider, typeof syncStravaAction>> = {
    strava: syncStravaAction,
    whoop: syncWhoopAction,
    oura: syncOuraAction,
    polar: syncPolarAction,
    suunto: syncSuuntoAction,
    coros: syncCorosAction,
    google_health: syncGoogleHealthAction,
    zwift: syncZwiftAction,
    mywhoosh: syncMyWhooshAction,
    garmin: syncGarminAction,
  };

  const zeilenKlasse = (id: ConnectionProvider) =>
    [
      "py-3",
      fokus === id ? "-mx-3 rounded-[10px] bg-[color:var(--brand-tint)] px-3 ring-1 ring-inset ring-[color:var(--brand-line)]" : "",
    ].join(" ");

  /**
   * Eine VERBUNDENE Quelle: eine Zeile mit Kurzstand, alles Weitere im
   * Aufklapper. `pfeile` sortieren sie in der Reihenfolge der Quellen.
   */
  const verbundeneZeile = (p: Provider, pfeile: ReactNode) => {
    const connection = byProvider.get(p.id)!;
    const meta = (connection.meta as Record<string, unknown> | null) ?? null;
    const pause = anbieterPause(meta);
    const spur = syncSpur(meta);
    const lief = lieferung(meta);
    const sync = SYNC_ACTION[p.id];
    const istApple = p.kind === "apple-health";
    const istHc = p.kind === "health-connect";
    const appStand = istApple || istHc ? syncAppStand(meta) : null;
    const abrufFehler = Boolean(spur?.teile.some((t) => t.fehler));

    // Der Kurzstand in der Kopfzeile — dieselbe Rangfolge wie die
    // Schlagzeile (lib/verbindungenKlartext.ts): Pause, Stille, Fehler ohne
    // frische Lieferung, sonst die Lieferung selbst.
    type Ton = "gut" | "warn" | "schlecht" | undefined;
    let stand: { ton: Ton; text: string };
    if (istApple || istHc) {
      const lage = istHc ? hcLage(appStand) : syncAppLage(appStand);
      stand = { ton: lage.ton === "leer" ? undefined : lage.ton, text: lage.kurz };
    } else if (p.id === "intervals") {
      // Ein SCHREIB-Ziel: hier kommen keine Daten an, hier gehen welche raus.
      // „Noch nie Daten geliefert" waere fuer Intervals schlicht falsch.
      const wohin = intervalsWeitergabe(meta);
      stand =
        wohin.length > 0
          ? { ton: "gut", text: `reicht weiter an ${aufzaehlung(wohin)}` }
          : { ton: "warn", text: "kein Gerät eingestellt" };
    } else if (pause) {
      stand = { ton: "warn", text: `pausiert bis ${pause.uhrzeit} Uhr` };
    } else if (lief?.still) {
      stand = { ton: "warn", text: `seit ${lief.tage} Tagen nichts` };
    } else if (abrufFehler && !lief) {
      stand = { ton: "warn", text: "letzter Abruf fehlgeschlagen" };
    } else if (lief) {
      stand = { ton: "gut", text: `Daten ${lief.wann}` };
    } else if (spur) {
      stand = { ton: "warn", text: "noch nie Daten geliefert" };
    } else {
      stand = { ton: undefined, text: quellenArt(p.id).schicktSelbst ? "die ersten Daten kommen, sobald deine Uhr synchronisiert" : "die ersten Daten kommen mit dem nächsten Abruf" };
    }

    return (
      <li key={p.id} id={`anbieter-${p.id}`} className={zeilenKlasse(p.id)}>
        <div className="relative">
        <details open={fokus === p.id || undefined} className="group">
          <summary className={zeilenKopf}>
            <Chevron mitte />
            <AnbieterLogo anbieter={p.id} name={p.name} />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[15px] font-medium text-ink">{p.name}</span>
              <span className={`text-[12.5px] ${stand.ton ? tonKlasse(stand.ton) : "text-faint"}`}>{stand.text}</span>
              {/*
                "Powered by Strava" — auch zugeklappt sichtbar, und zwar auf
                JEDER Breite: bis zum 24.09.2026 blendete "hidden sm:block" es
                unter 640 px aus, also auf jedem Handy. Seit dem 24.09. als
                Stravas Logo, schwarz im hellen und weiss im dunklen Modus
                (dark: folgt auch der Wahl im Theme-Schalter). Seit dem
                06.12.2026 beim Namen statt am rechten Rand: dort stehen die
                Pfeile der Reihenfolge, und auf dem Handy bricht das Logo jetzt
                unter den Namen statt den Kurzstand in Silben zu zerlegen.
              */}
              {p.id === "strava" && (
                <span className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Stravas SVG unveraendert aus public/strava, ohne Bildoptimierung */}
                  <img src={STRAVA_GRAFIK.poweredHell.src} alt={STRAVA_GRAFIK.poweredHell.alt} width={138} height={14} className="block h-3.5 w-auto dark:hidden" />
                  {/* eslint-disable-next-line @next/next/no-img-element -- dito, weisse Fassung */}
                  <img src={STRAVA_GRAFIK.poweredDunkel.src} alt={STRAVA_GRAFIK.poweredDunkel.alt} width={138} height={14} className="hidden h-3.5 w-auto dark:block" />
                </span>
              )}
            </span>
            {p.id !== "strava" && (
              <span className="hidden shrink-0 text-[11.5px] text-faint sm:block">
                seit {new Date(connection.connectedAt).toLocaleDateString("de-CH")}
              </span>
            )}
          </summary>

          {/* Keine Beschreibung mehr und keine Eigenheiten (was ein Gerät
              nicht liefert): wer verbunden hat, weiss, wofür (Fynn,
              06.12.2026: „Es soll nie stehen, was nicht geht“). Hier steht,
              was er tun kann. */}
          <div className="mt-3 space-y-3 pl-6 sm:pl-[72px]">
            {p.id === "strava" && stravaAthletUrl(connection.externalId) && (
              // Stravas API Policy 2.4: ein klarer Weg zurueck zum eigenen
              // Strava-Konto, mit dem Text aus den Markenrichtlinien.
              <p className="text-[13px]">
                <a
                  href={stravaAthletUrl(connection.externalId) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                  style={{ color: STRAVA_ORANGE }}
                >
                  {VIEW_ON_STRAVA}
                </a>
              </p>
            )}
            {p.id === "strava" && (
              // Was Strava hier ist und was nicht (lib/stravaGrenze.ts): wer nur
              // Strava verbunden hat, wartet sonst vergeblich auf den Coach.
              <p className="max-w-[80ch] text-[13px] leading-snug text-muted">
                Deine Einheiten der letzten sieben Tage siehst nur du,{" "}
                <a href="/analytics#strava-titel" className="font-medium text-ink underline underline-offset-2">
                  in der Analyse
                </a>
                . Deinen Coach versorgt deine Uhr: Verbinde sie direkt, dann kennt er deine Trainings.
              </p>
            )}

            {!istApple && !istHc && (pause || lief?.still || spur) && (
              <div className="space-y-0.5 text-[12px]">
                {pause && (
                  <p className={tonKlasse("warn")}>
                    Pausiert bis {pause.uhrzeit} Uhr (noch {pause.min} Min) — {p.name} hat zu viele Abrufe blockiert. Läuft
                    danach von selbst weiter, du musst nichts tun.
                  </p>
                )}
                {lief?.still && (
                  <p className={tonKlasse("warn")}>
                    Seit {lief.tage} Tagen nichts geliefert — falls du in der Zeit trainiert hast, stimmt hier etwas nicht.
                  </p>
                )}
                {spur && (
                  <p className="text-faint">
                    Letzter Abruf {spur.wann}:{" "}
                    {spur.teile.map((t, i) => (
                      <span key={t.name} className={t.fehler ? tonKlasse("warn") : ""}>
                        {i > 0 ? " · " : ""}
                        {t.name} {t.ergebnis}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}

            {p.id === "intervals" && (
              <div className="max-w-[80ch] space-y-1 text-[12px] leading-snug">
                {intervalsWeitergabe(meta).length === 0 ? (
                  <p className={tonKlasse("warn")}>
                    In Intervals ist für kein Gerät „Upload planned workouts“ angehakt. Deine Einheiten landen dann im
                    Intervals-Kalender, aber auf keiner Uhr. Der Haken sitzt in den Intervals-Einstellungen beim jeweiligen
                    Gerät; danach hier einmal neu verbinden, damit die Anzeige stimmt.
                  </p>
                ) : (
                  <p className="text-faint">
                    Geräte bekommen von Intervals immer nur die nächsten sieben Tage — was danach kommt, rutscht
                    automatisch nach. Wir legen zwei Wochen an, damit im Intervals-Kalender der ganze Plan steht.
                  </p>
                )}
              </div>
            )}

            {istApple && (
              <AppleHealthConnect zustand="verbunden" syncApp={appStand} alterEingang={alterEingang(meta)} ablauf={syncAppAblauf(meta)} />
            )}
            {istHc && <HealthConnectConnect zustand="verbunden" syncApp={appStand} />}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {sync && (
                <form action={sync}>
                  <SubmitButton pendingText="Rufe ab…" className={knopfLeise}>
                    Jetzt abrufen
                  </SubmitButton>
                </form>
              )}
              <form action={disconnectProviderAction.bind(null, p.id)}>
                <button type="submit" className={textlink}>
                  Trennen
                </button>
              </form>
            </div>

            {/* Garmin: was der Athlet selbst tun muss. Eine ausgeschaltete
                Freigabe und ein beendeter Zugang lassen sich nur bei Garmin
                beheben; der alte Weg bekommt den Umstieg angeboten. */}
            {p.id === "garmin" && istOffiziell(connection) && (garminBeendet(meta) || fehlendeRechte(connection).length > 0) && (
              <p className={`max-w-[80ch] text-[12.5px] leading-snug ${tonKlasse("warn")}`}>
                {garminBeendet(meta) ? (
                  <>
                    Garmin hat die Verbindung beendet.{" "}
                    <a href={GARMIN_ANMELDEN} className="font-medium underline underline-offset-2">
                      Neu mit Garmin verbinden
                    </a>
                  </>
                ) : (
                  <>
                    Bei Garmin ausgeschaltet: {rechteText(fehlendeRechte(connection))}. Schalte es in Garmin Connect bei den
                    verbundenen Apps unter Sniixx Coach ein.
                  </>
                )}
              </p>
            )}
            {p.id === "garmin" && garminOffiziell && !istOffiziell(connection) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-3">
                <p className="max-w-[60ch] text-[13px] leading-snug text-muted">
                  Garmin verbindet Sniixx jetzt offiziell: Anmeldung direkt bei Garmin, und neue Trainings kommen von selbst.
                  Deine bisherigen Daten bleiben.
                </p>
                <a href={GARMIN_ANMELDEN} className={knopfLeise}>
                  Offiziell verbinden
                  <span aria-hidden="true" className="ml-2 text-[11px]">
                    ↗
                  </span>
                </a>
                {/* Offiziell kommt mehr an als ueber das Passwort: wer umsteigt,
                    liest dasselbe wie jemand, der neu verbindet. */}
                <p className="max-w-[80ch] text-[12px] leading-snug text-faint">{GARMIN_OFFENLEGUNG} Bei Garmin alle Freigaben eingeschaltet lassen.</p>
              </div>
            )}

            {p.id === "garmin" && (
              <form action={updateGarminAutoPushAction} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-3">
                <label className="flex items-center gap-2 text-[13px] text-ink">
                  <input type="checkbox" name="garminAutoPush" defaultChecked={garminAutoPush} className="accent-brand-fill" />
                  Trainings automatisch auf die Uhr
                </label>
                <span className="text-[12px] text-faint">
                  {garminAutoPush ? "Aktiv: neue Einheiten landen direkt auf der Uhr." : "Aus: neue Einheiten warten auf /plan auf deine Freigabe."}
                </span>
                <SubmitButton pendingText="Speichere…" className={`${knopfLeise} ml-auto`}>
                  Speichern
                </SubmitButton>
              </form>
            )}

            {p.id === "strava" && (
              // Die Zeile in der Strava-Beschreibung nach dem Training
              // (lib/stravaBeschreibung.ts). Vorgabe an; ohne Schreibrecht
              // passiert trotzdem nichts — dann steht darunter, was fehlt.
              <form action={updateStravaBeschreibungAction} className="space-y-2 border-t border-hairline pt-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label className="flex items-center gap-2 text-[13px] text-ink">
                    <input type="checkbox" name="stravaBeschreibungAn" defaultChecked={stravaBeschreibungAn} className="accent-brand-fill" />
                    Nach dem Training in die Strava-Beschreibung
                  </label>
                  <SubmitButton pendingText="Speichere…" className={`${knopfLeise} ml-auto`}>
                    Speichern
                  </SubmitButton>
                </div>
                <div className="max-w-[80ch] space-y-1 text-[12px] leading-snug text-faint">
                  <p>So steht es danach unter deiner Aktivität, auf Strava bearbeitbar wie jede Beschreibung:</p>
                  <p className="whitespace-pre-line border-l-2 border-hairline pl-2 text-muted">{baueBlock(beispiele.einheit)}</p>
                  <p>
                    Nur der Name der Einheit, nie Puls oder andere Messwerte. Was du selbst dazuschreibst, bleibt stehen;
                    ändern oder entfernen kannst du es bei der Einheit in der Analyse.
                  </p>
                </div>
                {!hatSchreibrecht(meta) && (
                  <p className={`max-w-[80ch] text-[12px] leading-snug ${tonKlasse("warn")}`}>
                    Dafür braucht Sniixx bei Strava das Recht, deine Aktivitäten zu bearbeiten — das fehlt noch.{" "}
                    <a href={p.authorizeHref} className="font-medium underline underline-offset-2">
                      Strava neu verbinden
                    </a>{" "}
                    und dabei alle Haken setzen. Nicht vorher trennen: Trennen löscht deine Strava-Trainings bei Sniixx.
                  </p>
                )}
              </form>
            )}

            {/* Betrieb, nicht Einstellung: die Strava-Anmeldung gilt für die
                GANZE Anwendung. Nur der Betreiber sieht sie; die Server
                Actions prüfen die Rolle zusätzlich selbst (lib/actions.ts). */}
            {p.id === "strava" && istAdmin && <StravaPushSetup />}
          </div>
        </details>
        {/* Die Pfeile liegen über dem freien Rand des Kopfs (zeilenKopf),
            auf der Höhe der Kachel — ausserhalb des Aufklappers, damit ein
            Tipp darauf ihn nicht öffnet. */}
        {pfeile && <div className="absolute right-0 top-0 flex h-9 items-center">{pfeile}</div>}
        </div>
      </li>
    );
  };

  /**
   * Eine Quelle ohne Verbindung, deren Daten noch zählen: sie bleibt in der
   * Reihenfolge, sonst entschiede ihr Platz, ohne dass man ihn sieht.
   */
  const nurDatenZeile = (quelle: string, pfeile: ReactNode) => {
    const anbieter = QUELLE_ZU_PROVIDER[quelle];
    const name = PROVIDERS.find((p) => p.id === anbieter)?.name ?? quelle;
    return (
      <li key={`quelle-${quelle}`} className="py-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="w-3 shrink-0" />
          <AnbieterLogo anbieter={anbieter ?? quelle} name={name} />
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[15px] font-medium text-ink">{name}</span>
            <span className="text-[12.5px] text-faint">nicht mehr verbunden, Daten zählen weiter</span>
          </span>
          {pfeile}
        </div>
      </li>
    );
  };

  /**
   * Eine NOCH NICHT verbundene, freigeschaltete Quelle: Name, wofür sie gut
   * ist (höchstens fünf Wörter), mehr hinter dem «i», der Verbinden-Weg.
   */
  const offeneZeile = (p: Provider) => {
    const mfa = p.id === "garmin" && garminMfaPending;
    const offenlegung = p.id === "strava" && stravaVoll ? undefined : OFFENLEGUNG[p.id];
    // Garmin und die Indoor-Plattformen: Aufklaerung und Passwortfeld hinter
    // einem Aufklapper. Der Aufklapper IST die Zeile — Kopf links, der
    // Verbinden-Knopf rechts wie bei allen anderen, das Formular darunter.
    // Google ebenso: dort steht im Aufklapper die Offenlegung, und erst
    // darunter der Weg zu Google (OFFENLEGUNG), bei Strava Stravas Knopf.
    const mitAufklapper =
      (p.kind === "garmin-credentials" && !mfa) || p.kind === "indoor-credentials" || p.kind === "api-key" || offenlegung != null;
    // Zugang ausgestellt, aber noch nichts angekommen — der Athlet muss sehen,
    // dass er mitten in der Einrichtung steht und nicht bei null anfaengt.
    const einrichtung = inEinrichtung(p) ? verbindungsLage(p.id, null).hinweis : null;
    // NUR NAME UND WOFÜR (06.12.2026, Fynn: „lasse den text bei den geräten
    // weg. Nur titel und 4-5 worte max … du kannst etwas mehr schreiben wenn
    // du i infopunkte dazu machst“). Was vorher hier stand — die Liste der
    // Werte, der Polar-Hinweis, die Google-Offenlegung — steht im «i» oder,
    // bei Google, im Schritt vor dem Verbinden.
    const kopfZeile = (
      <span className="flex min-w-0 flex-1 basis-[9rem] items-center gap-3">
        <AnbieterLogo anbieter={p.id} name={p.name} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-ink">
            {p.name}
            {p.info && <Erklaerung zu={p.name} titel={p.name} text={p.info} />}
            {einrichtung && <span className={`ml-2 text-[13px] font-normal ${tonKlasse("warn")}`}>{einrichtung}</span>}
          </span>
          <span className="block text-[13px] leading-snug text-muted">{p.description}</span>
        </span>
      </span>
    );
    const aktion =
      p.kind === "apple-health" ? (
        <AppleHealthConnect zustand={inEinrichtung(p) ? "einrichtung" : "neu"} />
      ) : p.kind === "health-connect" ? (
        <HealthConnectConnect zustand={inEinrichtung(p) ? "einrichtung" : "neu"} />
      ) : p.id === "strava" && stravaVoll ? (
        // Kein Platz mehr bei Strava: der Knopf fuehrte nur zur Ablehnung.
        <p className="max-w-[46ch] text-[12.5px] leading-snug text-muted">{STRAVA_VOLL_TEXT}</p>
      ) : p.kind === "oauth" ? (
        // DER KNOPF SAGT, WAS PASSIERT (11.09.2026). Vorher stand auf allen
        // vieren "Verbinden", dahinter lagen aber vier verschiedene Ablaeufe:
        // wegspringen, aufklappen, Anleitung zeigen, Code erzeugen. Der Pfeil
        // ist das uebliche Zeichen dafuer, dass man die Seite verlaesst — und
        // genau das unterscheidet diesen Weg vom Aufklapper daneben.
        // In der Liste steht bei jedem Anbieter ein Knopf. Als Umriss, nicht
        // als Signalrot-Flaeche: fuenf rote Flaechen untereinander waren eine
        // Wand, und Rot bleibt der EINEN Hauptaktion (im Formular darunter).
        <a href={p.authorizeHref} className={knopfLeise}>
          Anmelden
          <span aria-hidden="true" className="ml-2 text-[11px]">
            ↗
          </span>
        </a>
      ) : null;

    return (
      <li key={p.id} id={`anbieter-${p.id}`} className={zeilenKlasse(p.id)}>
        {mitAufklapper ? (
          <details open={fokus === p.id || undefined} className="group">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 [&::-webkit-details-marker]:hidden">
              {kopfZeile}
              <span className={knopfLeise}>
                {/* "Einrichten" statt "Verbinden": hier oeffnet sich ein
                    Formular auf DIESER Seite, es springt nichts weg. Das
                    Chevron dreht sich beim Aufklappen. Bei Google
                    "Anmelden": es oeffnet sich die Offenlegung, darunter der
                    Weg zu Google. */}
                {offenlegung || (p.id === "garmin" && garminOffiziell) ? "Anmelden" : "Einrichten"}
                <span aria-hidden="true" className="ml-2 text-[11px] transition-transform group-open:rotate-90">
                  ›
                </span>
              </span>
            </summary>
            <div className="mt-3 space-y-3 border-t border-hairline pt-3">
              {offenlegung ? (
                <>
                  {/* Die Offenlegung, die Googles Verifizierung vor dem
                      Verbinden verlangt — im Weg, nicht hinter dem «i». */}
                  <p className="max-w-[80ch] text-[13px] leading-snug text-muted">{offenlegung}</p>
                  {p.id === "google_health" && (
                    <p className="max-w-[80ch] text-[12px] leading-snug text-faint">
                      Beim Verbinden alle Haken setzen; für Zepp, Samsung oder Xiaomi vorher die Google-Health-App auf dem
                      Telefon mit Health Connect verbinden.
                    </p>
                  )}
                  {p.id === "strava" ? (
                    // Stravas eigener Knopf, unveraendert (lib/stravaMarke.ts):
                    // 48 px hoch wie in den Richtlinien. Er fuehrt ueber unsere
                    // Route zu Stravas oauth/authorize. Bis zum 24.09.2026 stand
                    // hier ein Nachbau aus Text in Stravas altem Orange, bis zum
                    // 10.12.2026 direkt in der Zeile, ohne Offenlegung davor.
                    <a href={p.authorizeHref} className="inline-flex shrink-0 rounded-[10px] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                      {/* eslint-disable-next-line @next/next/no-img-element -- Stravas SVG unveraendert aus public/strava, ohne Bildoptimierung */}
                      <img
                        src={STRAVA_GRAFIK.verbinden.src}
                        alt={STRAVA_GRAFIK.verbinden.alt}
                        width={STRAVA_GRAFIK.verbinden.breite}
                        height={STRAVA_GRAFIK.verbinden.hoehe}
                        className="block h-12 w-auto"
                      />
                    </a>
                  ) : (
                    <a href={p.authorizeHref} className={knopfPrimaer}>
                      Weiter zu Google
                      <span aria-hidden="true" className="ml-2 text-[11px]">
                        ↗
                      </span>
                    </a>
                  )}
                </>
              ) : p.kind === "api-key" ? (
                <>
                  {/* KEINE Warnung: hier wird kein Passwort abgefragt, sondern
                      ein Schluessel, den der Athlet selbst erzeugt und jederzeit
                      widerrufen kann. Was er stattdessen wissen muss, ist der
                      Weg dorthin — und die zwei Einstellungen in Intervals,
                      ohne die alles gut ankommt und auf der Uhr nichts. */}
                  <ol className="max-w-[80ch] list-decimal space-y-1 pl-5 text-[13px] leading-snug text-muted">
                    <li>
                      In Intervals.icu unter{" "}
                      <a href="https://intervals.icu/settings" target="_blank" rel="noopener noreferrer" className="underline">
                        Settings
                      </a>{" "}
                      ganz unten bei „Developer Settings“ einen API-Schlüssel erzeugen und hier einfügen.
                    </li>
                    <li>
                      Auf derselben Seite bei deinem Gerät „Upload planned workouts“ anhaken — <strong>ohne das kommt auf der
                      Uhr nichts an</strong>, obwohl bei uns alles grün aussieht.
                    </li>
                    <li>
                      Deine Schwellenwerte müssen auch in Intervals stehen. Fehlt dort {radZuerst ? "die FTP" : "die Schwellenpace"}, lässt Intervals die
                      {radZuerst ? " Leistungs-Vorgaben" : " Tempo-Vorgaben"} beim Export weg und die Schritte landen ohne Ziel auf der Uhr.
                    </li>
                  </ol>
                  <form action={connectIntervalsAction} className="flex flex-wrap items-end gap-2">
                    {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
                    <div className="min-w-[16rem] flex-1">
                      <label className={feldLabel} htmlFor="intervalsKey">
                        API-Schlüssel
                      </label>
                      <input id="intervalsKey" name="apiKey" type="password" required autoComplete="off" className={eingabe} />
                    </div>
                    <SubmitButton pendingText="Prüfe Schlüssel…" className={knopfPrimaer}>
                      Verbinden
                    </SubmitButton>
                  </form>
                  <p className="text-[12px] text-faint">
                    Geräte bekommen von Intervals immer nur die nächsten sieben Tage — der Rest rutscht automatisch nach.
                  </p>
                </>
              ) : (
                <>
              {/* GARMIN OFFIZIELL ZUERST, das Passwort-Formular zugeklappt
                  darunter. Es bleibt, bis Fynn es abschaltet (22.12.2026:
                  „Noch nicht“). */}
              {p.id === "garmin" && garminOffiziell && (
                <>
                  <p className="max-w-[80ch] text-[13px] leading-snug text-muted">{GARMIN_OFFENLEGUNG}</p>
                  <p className="max-w-[80ch] text-[12px] leading-snug text-faint">Bei Garmin alle Freigaben eingeschaltet lassen.</p>
                  <a href={GARMIN_ANMELDEN} className={knopfPrimaer}>
                    Weiter zu Garmin
                    <span aria-hidden="true" className="ml-2 text-[11px]">
                      ↗
                    </span>
                  </a>
                </>
              )}
              <PasswortWeg zu={p.id === "garmin" && garminOffiziell} link={textlink}>
              {/* AUFKLAERUNG VOR DEM PASSWORTFELD: hier wird ein ECHTES Passwort
                  fuer eine inoffizielle Anbindung abgefragt. Zwei Saetze, der
                  wichtigste zuerst — die Warnung bleibt, nur kuerzer. */}
              <Hinweis art="warnung">
                {p.kind === "indoor-credentials" ? (
                  <>
                    Dein Passwort wird nicht gespeichert, nur das Token, das zurückkommt (verschlüsselt). {p.name} hat dafür
                    keine offizielle Schnittstelle — eine Sperre träfe dein Konto. Kommen deine Fahrten schon über
                    Garmin, brauchst du sie nicht.
                  </>
                ) : (
                  <>
                    Dein Passwort wird nicht gespeichert, nur das Sitzungs-Token (verschlüsselt). {garminOffiziell
                      ? "Dieser Weg ist nicht der offizielle"
                      : "Garmin hat dafür keine offizielle Schnittstelle"}{" "}
                    — bei mehreren Fehlversuchen kann Garmin dein Konto zeitweise sperren, also lieber
                    einmal richtig tippen. Hat dein Konto Zwei-Faktor, fragen wir den Code direkt danach ab.
                  </>
                )}
              </Hinweis>
              <form
                action={p.id === "garmin" ? connectGarminAction : p.id === "zwift" ? connectZwiftAction : connectMyWhooshAction}
                className="flex flex-wrap items-end gap-2"
              >
                {/* Der Rueckweg muss den zweistufigen Garmin-Login (Passwort,
                    dann ggf. 2FA-Code) ueberleben — deshalb als verstecktes Feld. */}
                {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
                <div className="min-w-[11rem] flex-1">
                  <label className={feldLabel} htmlFor={`${p.id}Email`}>
                    {p.id === "garmin" ? "Garmin-Benutzername / E-Mail" : `${p.name}-E-Mail`}
                  </label>
                  <input
                    id={`${p.id}Email`}
                    name={p.id === "garmin" ? "garminEmail" : "email"}
                    type={p.id === "garmin" ? "text" : "email"}
                    required
                    autoComplete="username"
                    className={eingabe}
                  />
                </div>
                <div className="min-w-[11rem] flex-1">
                  <label className={feldLabel} htmlFor={`${p.id}Password`}>
                    Passwort
                  </label>
                  <input
                    id={`${p.id}Password`}
                    name={p.id === "garmin" ? "garminPassword" : "password"}
                    type="password"
                    required
                    autoComplete="current-password"
                    className={eingabe}
                  />
                </div>
                <SubmitButton pendingText="Verbinde…" className={p.id === "garmin" && garminOffiziell ? knopfLeise : knopfPrimaer}>
                  Verbinden
                </SubmitButton>
              </form>
              </PasswortWeg>
                </>
              )}
            </div>
          </details>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            {kopfZeile}
            {aktion}
          </div>
        )}

        {/* Garmin, zweiter Schritt: der Bestaetigungscode. */}
        {mfa && (
          <div className="mt-3 border-t border-hairline pt-3">
            <p className="max-w-[80ch] text-[13px] leading-snug text-muted">
              Garmin verlangt einen Bestätigungscode ({garminMfaMethodLabel(garminMfaPending!.mfaMethod)} für{" "}
              {garminMfaPending!.email}) — hier eingeben, gültig ca. 10 Minuten.
            </p>
            <form action={confirmGarminMfaAction} className="mt-2 flex flex-wrap items-end gap-2">
              {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
              <div className="min-w-[10rem] flex-1">
                <label className={feldLabel} htmlFor="garminMfaCode">
                  Code
                </label>
                <input
                  id="garminMfaCode"
                  name="garminMfaCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  className={eingabe}
                />
              </div>
              <SubmitButton pendingText="Prüfe…" className={knopfPrimaer}>
                Bestätigen
              </SubmitButton>
            </form>
            <form action={cancelGarminMfaAction} className="mt-2">
              <button type="submit" className={textlink}>
                Abbrechen und von vorne beginnen
              </button>
            </form>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      {kalenderOffen ? <ScrollZuAnbieter id="kalender" /> : fokus && <ScrollZuAnbieter id={`anbieter-${fokus}`} />}

      {/* ── KOPF ─────────────────────────────────────────────────────────── */}
      <header className="rise rise-1">
        <p className="mb-2 text-[12.5px] text-muted">{eyebrow}</p>
        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          <span className="text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]">
            {kopf.kopf}
          </span>{" "}
          {kopf.rest}
        </h1>
        {/* Der umgekehrte Weg: Sniixx in Claude oder ChatGPT (MCP, /ki) — wer
            hier nach "Claude verbinden" sucht, soll die Seite finden. */}
        <p className="mt-3 text-[13.5px] text-muted">
          Sniixx in Claude oder ChatGPT nutzen?{" "}
          <Link href="/ki" className="text-ink underline decoration-dotted underline-offset-4 hover:text-brand">
            Unter KI-Apps
          </Link>
          .
        </p>
        {sicht.bis && (
          <div className="mt-3">
            <SichtHinweis sicht={sicht} />
          </div>
        )}
      </header>

      {/* Aus dem Chat, der Einrichtung oder dem Start fuer KI-Apps hierher gesprungen: ein sichtbarer Weg zurueck. */}
      {rueckweg && (
        <div className="rise rise-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-brand/60 py-0.5 pl-3">
          <p className="text-[13.5px] text-muted">
            {rueckweg.startsWith("/einrichten")
              ? "Verbinde, was du brauchst — danach geht es in der Einrichtung weiter."
              : rueckweg.startsWith("/ki")
                ? "Verbinde, was du brauchst — danach geht es bei den KI-Apps weiter."
                : "Verbinde, was du brauchst — danach geht es im Gespräch weiter."}
          </p>
          <Link href={rueckweg} className={knopfLeise}>
            {rueckweg.startsWith("/einrichten") ? "Zurück zur Einrichtung" : rueckweg.startsWith("/ki") ? "Zurück zu den KI-Apps" : "Zurück zum Coach"}
          </Link>
        </div>
      )}

      {error && (
        <div className="rise rise-1">
          {/* KEIN decodeURIComponent: Next hat die searchParams bereits
              dekodiert. Ein zweiter Durchgang wirft bei einem einzelnen
              Prozentzeichen einen URIError und liefert eine 500-Seite. */}
          <Hinweis art="gefahr">{error}</Hinweis>
        </div>
      )}
      {connected === "garmin" && (
        <div className="rise rise-1">
          {/* connectGarminAction speichert NUR die Verbindung — es ruft keine
              Sync-Funktion. Der alte Text ("erster Sync ist gelaufen") liess
              den Athleten die leere Anzeige fuer einen Defekt halten. */}
          {istOffiziell(byProvider.get("garmin")) ? (
            // Den Verlauf nur versprechen, wenn Garmin ihn herausgibt (darfVerlauf).
            garminRechte(byProvider.get("garmin"))?.includes("HISTORICAL_DATA_EXPORT") ? (
              <Hinweis>Garmin verbunden. Sniixx hat deine letzten 60 Tage bei Garmin angefragt, sie treffen nach und nach ein.</Hinweis>
            ) : (
              <Hinweis>
                Garmin verbunden. Neue Trainings und Werte kommen von selbst, sobald deine Uhr synchronisiert. Was davor war, schickt
                Garmin nicht nach.
              </Hinweis>
            )
          ) : (
            <Hinweis>Garmin verbunden — die ersten Daten kommen mit dem nächsten Abruf, spätestens in ein paar Minuten.</Hinweis>
          )}
        </div>
      )}

      {/* ── VERBUNDEN, ZUGLEICH DIE REIHENFOLGE ───────────────────────────── */}
      {/* Seit dem 06.12.2026 EINE Liste: die Zeilen stehen in der Reihenfolge
          der Quellen, die Pfeile sortieren sie (verbundenListe). Der Satz
          darunter erscheint erst, wenn es etwas abzuwaegen gibt. */}
      <div className="rise rise-2">
        <Abschnitt
          id="verbunden"
          titel="Verbunden"
          meta={verbundene.length > 0 ? `${verbundene.length} ${verbundene.length === 1 ? "Quelle" : "Quellen"} · ${lieferweg(verbundene.map((p) => quellenArt(p.id)))}` : undefined}
          satz={mitPfeilen ? "Liefern zwei Geräte dasselbe, gilt das obere. Fehlt dort ein Wert, ergänzt ihn das nächste." : undefined}
        >
          {verbundene.length === 0 && <Leer text="Noch keine Verbindung. Deine Uhr ist der beste Anfang." />}
          {verbundenZeilen.length > 0 && (
            <ul className="divide-y divide-hairline">
              {verbundenZeilen.map((z) => {
                const p = z.anbieter ? PROVIDERS.find((x) => x.id === z.anbieter) : undefined;
                const pfeile =
                  z.pfeile && z.quelle ? (
                    <QuellenPfeile quelle={z.quelle} name={p?.name ?? z.quelle} oben={z.oben} unten={z.unten} />
                  ) : null;
                return p ? verbundeneZeile(p, pfeile) : z.quelle ? nurDatenZeile(z.quelle, pfeile) : null;
              })}
            </ul>
          )}
          {mitPfeilen && reihenfolgeAngepasst && <StandardReihenfolge />}
        </Abschnitt>
      </div>

      {/* ── WEITERE GERAETE UND APPS ─────────────────────────────────────── */}
      {offene.length > 0 && (
        <div className="rise rise-3">
          <Abschnitt id="weitere" titel="Weitere Geräte und Apps" meta={`${offene.length} verfügbar`}>
            <ul className="divide-y divide-hairline">{offene.map(offeneZeile)}</ul>
          </Abschnitt>
        </div>
      )}

      {/* ── KALENDER ─────────────────────────────────────────────────────── */}
      <div className="rise rise-3">
        <CalendarAccessPanel kalender={kalenderAnzeige} sportarten={waehlbareSportarten} offen={kalenderOffen} />
      </div>

      {/* ── BALD VERFUEGBAR ──────────────────────────────────────────────── */}
      {/* Was sich noch gar nicht verbinden laesst (lib/geraeteStand.ts), in
          EINEM zugeklappten Block: Namen, die heute nichts tun, verdienen
          keine Zeilen mit Verbinden-Knopf. Der Athlet liest nur "bald" — kein
          "nicht freigeschaltet", kein "vorbereitet": wie weit es intern ist,
          sagt ihm nichts (Fynn, 29.10.2026). Der Betreiber sieht, was fehlt,
          und kann, wenn die Schluessel da sind, zum Testen verbinden — sonst
          kaeme nie ein Anbieter von "bald" nach "verfuegbar".

          Die gelben Betreiber-Zeilen sieht NUR der Betreiber, auch wenn
          weitere Konten den Admin-Bereich sehen (Fynn, 03.11.2026: „diese
          bemerkungen in gelb sollen nur in meinem konto erscheinen sonst in
          keinem“); tests/geraeteStand haelt istAdmin an seiner Rolle.

          Bis zum 18.10.2026 standen hier vier "geplante" Anbieter aus der
          ersten Session, und alle vier stimmten nicht mehr; bis zum 29.10.
          entschied allein envReady. Beides war eine Aussage ohne Beleg. */}
      {bald.length > 0 && (
        <div className="rise rise-4">
          <details className="group border-t border-hairline pt-4">
            <summary className={aufklapperKopf}>
              <Chevron />
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">
                Bald verfügbar · {bald.length}
              </span>
            </summary>
            <ul className="mt-2 divide-y divide-hairline pl-6">
              {bald.map((p) => (
                <li key={p.id} className="py-2">
                  <div className="flex items-start gap-2.5">
                    <AnbieterLogo anbieter={p.id} name={p.name} klein />
                    <p className="min-w-0 flex-1 pt-px text-[13.5px] text-ink">
                      {p.name} <span className="text-muted">— {p.description}</span>
                    </p>
                  </div>
                  {istAdmin && (
                    <p className="mt-0.5 max-w-[80ch] text-[12px] leading-snug text-amber-700 dark:text-amber-400">
                      Betreiber: {geraetZu(p.id)?.fehlt ?? "kein Eintrag in lib/geraeteStand.ts."}{" "}
                      {p.envReady
                        ? `${p.kind === "oauth" ? "Hier sind Schlüssel gesetzt — zum" : "Zum"} Testen hier verbinden. Geht die Anmeldung durch und sind die Schlüssel auch in der Produktion, in lib/geraeteStand.ts auf verfügbar stellen.`
                        : p.setupNote}
                    </p>
                  )}
                  {istAdmin && p.envReady && <ul className="mt-1">{offeneZeile(p)}</ul>}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}

      {/* Verfuegbar, aber in dieser Umgebung ohne Schluessel: in Produktion
          ein Ausfall (der Athlet sieht den Anbieter gar nicht), lokal der
          Normalfall. Offen statt zugeklappt, und nur fuer den Betreiber. */}
      {istAdmin && ohneSchluessel.length > 0 && (
        <div className="rise rise-4 border-t border-hairline pt-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Ohne Schlüssel · Betreiber</p>
          <ul className="mt-2 space-y-1.5">
            {ohneSchluessel.map((p) => (
              <li key={p.id} className="max-w-[80ch] text-[12px] leading-snug text-rose-600 dark:text-rose-400">
                {p.name}: verfügbar, hier aber ohne Schlüssel — Athleten sehen es nicht. {p.setupNote}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Betriebsdiagnose: nennt CRON_SECRET und einen Endpunkt zum
          Selbstaufrufen — nichts davon kann ein Athlet beeinflussen. Nur fuer
          den Betreiber, und zugeklappt, solange der Takt haelt. */}
      {hasSyncableConnection && istAdmin && (
        <div className="rise rise-4">
          <details open={taktStale || undefined} className="group border-t border-hairline pt-4">
            <summary className={aufklapperKopf}>
              <Chevron />
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Hintergrund-Takt · Betreiber</span>
            </summary>
            <div className="mt-3 pl-6">
              <BackgroundCheckStatus
                lastCheckAtIso={profile.lastBackgroundCheckAt ? new Date(profile.lastBackgroundCheckAt).toISOString() : null}
              />
            </div>
          </details>
        </div>
      )}

      {/* Wem die Logos gehoeren. Klein und ganz unten: er ist Pflicht, nicht Inhalt. */}
      {vermerk && <p className="rise rise-4 max-w-[80ch] text-[11.5px] leading-snug text-faint">{vermerk}</p>}
    </div>
  );
}
