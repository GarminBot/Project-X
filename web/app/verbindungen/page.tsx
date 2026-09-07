import Link from "next/link";
import AppleHealthConnect from "@/components/AppleHealthConnect";
import { appleHealthAdresseOhneToken } from "@/lib/appleHealthAdresse";
import { publicAppUrl } from "@/lib/appUrl";
import CalendarAccessPanel, { type KalenderAnzeige } from "@/components/CalendarAccessPanel";
import { sportLabel, type Sport } from "@/lib/framework";
import BackgroundCheckStatus from "@/components/BackgroundCheckStatus";
import SourcePriorityPanel from "@/components/SourcePriorityPanel";
import StravaPushSetup from "@/components/StravaPushSetup";
import {
  cancelGarminMfaAction,
  confirmGarminMfaAction,
  connectGarminAction,
  connectMyWhooshAction,
  connectZwiftAction,
  disconnectProviderAction,
  generateLinkCode,
  syncGarminAction,
  syncMyWhooshAction,
  syncOuraAction,
  syncPolarAction,
  syncSuuntoAction,
  syncStravaAction,
  syncZwiftAction,
  syncWhoopAction,
  updateGarminAutoPushAction,
} from "@/lib/actions";
import { requireExistingUser } from "@/lib/auth";
import { getPendingGarminMfa } from "@/lib/garminConnect";
import {
  getActivitySources,
  getAthleteProfile,
  getAllCalendars,
  countCalendarEvents,
  listCalendarEvents,
  getConnections,
  getGarminAutoPush,
  getHealthMetricSources,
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
import { aufzaehlung, verbindungenSchlagzeile } from "@/lib/verbindungenKlartext";
import { istErlaubterRueckweg } from "@/lib/oauthReturn";
import { kanalVerbindbar } from "@/lib/messengerKanaele";

// Welcher Quellenname zu welcher Verbindung gehört — UMGEDREHT aus
// SOURCE_BY_PROVIDER (lib/verbindungTrennen.ts) statt hier noch einmal von
// Hand geführt.
//
// Vorher stand die Zuordnung hier als eigene Tabelle, mit dem Kommentar
// "dieselbe Zuordnung wie SOURCE_BY_PROVIDER". Sie war es nicht: SUUNTO
// FEHLTE. Die Folge war keine leere Zeile, sondern eine falsche Aussage —
// SourcePriorityPanel zeigt "nicht mehr verbunden" bei
// `!verbunden.has(q) && mitDaten.has(q)`, und genau diese Kombination entstand
// für ein aktiv verbundenes Suunto, das schon Daten geliefert hatte. Hatte es
// noch keine, verschwand die Zeile ganz; war es die zweite Quelle, verschwand
// die ganze Karte (`sichtbar.length < 2`).
//
// Umdrehen statt ergänzen, weil "Suunto nachtragen" den nächsten Anbieter
// wieder derselben Falle überlässt. Telegram und WhatsApp fehlen weiterhin —
// jetzt aber strukturell statt aus Disziplin: sie liefern keine Messdaten und
// stehen deshalb schon in SOURCE_BY_PROVIDER nicht.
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
 * Bewusst als Funktion ausserhalb der Komponente — wie appleHealthEingang und
 * syncSpur: `Date.now()` im Render-Rumpf ist unrein, und React beanstandet das
 * zu Recht. Diese Seite wird pro Aufruf neu gerendert, "jetzt" gehoert also
 * hierher.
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
        // Was der Coach von diesem Kalender tatsaechlich zu sehen bekommt —
        // inklusive der Frage, ob ein Termin nur als belegte Zeit ankommt.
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

type Provider = {
  id: ConnectionProvider;
  name: string;
  description: string;
  kind: "oauth" | "garmin-credentials" | "indoor-credentials" | "link-code" | "apple-health";
  envReady: boolean;
  authorizeHref?: string;
  setupNote: string;
};

const PROVIDERS: Provider[] = [
  {
    id: "strava",
    name: "Strava",
    description: "Aktivitäten automatisch importieren",
    kind: "oauth",
    envReady: Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET),
    authorizeHref: "/api/connections/strava/authorize",
    setupNote: "App anlegen auf strava.com/settings/api → STRAVA_CLIENT_ID/SECRET in .env.local",
  },
  {
    id: "garmin",
    name: "Garmin Connect",
    description: "Trainings, Puls, Schlaf, HRV, Body Battery",
    kind: "garmin-credentials",
    envReady: true, // braucht keine eigenen API-Keys — Login läuft über Benutzername/Passwort, kein offizielles Developer-Program-OAuth
    setupNote:
      "Login mit deinem normalen Garmin-Connect-Benutzernamen/Passwort (kein offizieller API-Zugang nötig). Falls dein Konto Zwei-Faktor-Authentisierung nutzt, fragen wir den Code direkt danach ab — genau wie beim normalen Garmin-Login.",
  },
  {
    id: "whoop",
    name: "Whoop",
    description: "Workouts, Recovery, HRV, Ruhepuls, Schlaf, Gewicht",
    kind: "oauth",
    envReady: Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET),
    authorizeHref: "/api/connections/whoop/authorize",
    setupNote:
      "App anlegen auf developer-dashboard.whoop.com → WHOOP_CLIENT_ID/SECRET in .env.local. Optional: Webhook-URL <APP_URL>/api/webhooks/whoop (Modellversion v2) eintragen, dann kommen neue Trainings und die Morgen-Nachricht sofort statt im 10-Minuten-Takt.",
  },
  {
    id: "oura",
    name: "Oura Ring",
    description: "Schlaf, HRV, Readiness-Score",
    kind: "oauth",
    envReady: Boolean(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET),
    authorizeHref: "/api/connections/oura/authorize",
    setupNote: "App anlegen auf cloud.ouraring.com/oauth/applications → OURA_CLIENT_ID/SECRET in .env.local",
  },
  {
    id: "polar",
    name: "Polar Flow",
    description: "Trainings, Schlaf, Nightly Recharge (HRV, Nachtpuls), Gewicht",
    kind: "oauth",
    envReady: Boolean(process.env.POLAR_CLIENT_ID && process.env.POLAR_CLIENT_SECRET),
    authorizeHref: "/api/connections/polar/authorize",
    setupNote:
      "Client anlegen auf admin.polaraccesslink.com → POLAR_CLIENT_ID/SECRET in .env.local. Als Redirect-URI dort <APP_URL>/api/connections/polar/callback eintragen.",
  },
  {
    id: "suunto",
    name: "Suunto",
    description: "Trainings, Schlaf inkl. Phasen, HRV, Nacht-Ruhepuls",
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
    description: "Trainings von ELEMNT und KICKR, inkl. Normalized Power",
    kind: "oauth",
    envReady: Boolean(process.env.WAHOO_CLIENT_ID && process.env.WAHOO_CLIENT_SECRET),
    authorizeHref: "/api/connections/wahoo/authorize",
    setupNote:
      "Wahoo verlangt eine Freigabe: Konto auf developers.wahooligan.com anlegen und App eintragen; produktive Apps durchlaufen laut Wahoo einen Review-Prozess. Danach WAHOO_CLIENT_ID/SECRET in .env.local, Redirect-URI dort <APP_URL>/api/connections/wahoo/callback eintragen.",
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
    description: "Indoor-Fahrten mit Watt direkt vom Rollentrainer",
    kind: "indoor-credentials",
    envReady: true, // kein API-Schluessel noetig — Login ueber E-Mail/Passwort
    setupNote:
      "Login mit deinen normalen Zwift-Zugangsdaten. Zwift lädt jede Fahrt ohnehin zu Strava und Garmin Connect hoch — diese Verbindung lohnt vor allem, wenn du keines von beiden nutzt.",
  },
  {
    id: "mywhoosh",
    name: "MyWhoosh",
    description: "Indoor-Fahrten mit Watt direkt vom Rollentrainer",
    kind: "indoor-credentials",
    envReady: true,
    setupNote:
      "Login mit deinen normalen MyWhoosh-Zugangsdaten. MyWhoosh bietet keine automatische Erneuerung an — läuft der Zugang ab, meldet sich die App hier und du verbindest einmal neu.",
  },
  {
    id: "apple_health",
    name: "Apple Health",
    description: "Schlaf, Ruhepuls, Trainings & Cronometer-Ernährung",
    kind: "apple-health",
    envReady: true, // braucht keine eigenen API-Keys — nur APP_URL für den Ingest-Link
    setupNote:
      "Apple bietet für Health keine Web-Schnittstelle — Daten verlassen das iPhone nur über eine App auf dem Gerät. Deshalb: Health Auto Export aus dem App Store laden, dann diese Seite AUF DEM IPHONE öffnen und die zwei Knöpfe antippen — die legen die Automatisierung fertig eingerichtet an. Erscheint nach Klick auf Verbinden.",
  },
  {
    id: "google_calendar",
    name: "Google Kalender",
    description: "Termine lesen, damit der Coach in freie Fenster plant",
    kind: "oauth",
    envReady: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    authorizeHref: "/api/connections/google-calendar/authorize",
    setupNote:
      "Projekt auf console.cloud.google.com anlegen, Calendar API aktivieren, OAuth-Client mit Redirect-URI <APP_URL>/api/connections/google-calendar/callback → GOOGLE_CLIENT_ID/SECRET in .env.local. WICHTIG: den Veröffentlichungsstatus auf „In production\“ setzen — bleibt das Projekt im Testmodus, laufen die Zugänge nach 7 Tagen ab und jeder müsste wöchentlich neu verbinden. Ohne abgeschlossene Google-Prüfung erscheint zusätzlich ein Warnbildschirm („Erweitert“ → fortfahren) und es gilt ein Deckel von 100 Nutzern.",
  },
  {
    id: "microsoft_calendar",
    name: "Outlook / Microsoft 365",
    description: "Geschäftskalender lesen, damit der Coach Reisen und Meetings kennt",
    kind: "oauth",
    envReady: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
    authorizeHref: "/api/connections/microsoft-calendar/authorize",
    setupNote:
      "App registrieren auf entra.microsoft.com (Azure) → Redirect-URI <APP_URL>/api/connections/microsoft-calendar/callback, Kontotyp „Beliebiges Organisations- UND persönliches Konto\“, Berechtigung Calendars.Read (delegiert) → MICROSOFT_CLIENT_ID/SECRET in .env.local. Bei einem Firmenkonto kann die IT-Abteilung eine Freigabe verlangen — dann erscheint beim Verbinden ein Hinweis statt des Zustimmungsbildschirms.",
  },
  {
    id: "telegram",
    name: "Telegram",
    description: "Mit deinem Coach per Telegram schreiben",
    kind: "link-code",
    envReady: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    setupNote: "Bot via @BotFather anlegen → TELEGRAM_BOT_TOKEN (+ TELEGRAM_BOT_USERNAME für den Ein-Klick-Link) in .env.local",
  },
  // WHATSAPP IST VORERST NICHT VERBINDBAR — bewusst, aus Kostengründen.
  //
  // Der Eintrag bleibt hier stehen, damit ein BESTEHENDER Zugang weiterhin
  // sichtbar ist und getrennt werden kann (siehe sichtbareProvider unten): ihn
  // ganz zu entfernen hiesse, eine verknüpfte Nummer wäre nicht mehr lösbar.
  // Der gesamte Code dahinter (Webhook, Versand, lib/deliver.ts) bleibt
  // unangetastet — wieder anschaltbar ist das mit einer Zeile.
  {
    id: "whatsapp",
    name: "WhatsApp",
    description: "Mit deinem Coach per WhatsApp schreiben",
    kind: "link-code",
    // Fest auf false, nicht aus der Umgebung: auch mit gesetzten Zugangsdaten
    // soll sich niemand neu verbinden können.
    envReady: false,
    setupNote:
      "Vorerst abgeschaltet (Meta stellt WhatsApp-Konversationen pro Stück in Rechnung). Der Code bleibt vollständig erhalten — zum Wiederanschalten WHATSAPP_VERBINDEN_AUS in lib/messengerKanaele.ts auf false setzen und envReady hier auf die WHATSAPP_*-Variablen zurückstellen.",
  },
];

// Weitere Anbieter aus athletedata.health's Stack, ehrlich als "geplant"
// markiert — kein vorgetäuschter Verbinden-Button ohne Funktion dahinter.
const PLANNED_PROVIDERS: { name: string; description: string; requires: string }[] = [
  { name: "COROS", description: "Trainings & Schlafdaten", requires: "COROS Open API — Partner-Zugang nötig" },
  { name: "TrainingPeaks", description: "Strukturierte Workouts, TSS/CTL", requires: "TrainingPeaks API — Partner-Zugang nötig" },
  { name: "Intervals.icu", description: "Trainingslast, Leistungsdaten", requires: "Intervals.icu API-Key (unkompliziert, kein Partner-Zugang)" },
  { name: "MyFitnessPal / Cronometer", description: "Ernährungs-Tracking als Ergänzung zur Foto-Analyse", requires: "Beide ohne offene Partner-API — nur Export/Import möglich" },
  { name: "Withings", description: "Gewicht, Körperzusammensetzung", requires: "Withings Health API (OAuth2), kostenlose Entwickler-Registrierung" },
];

/**
 * Letzter Lauf der iOS-Sync-App (connections.meta.syncApp), fertig fuer die
 * Anzeige — Zeitspanne serverseitig gerechnet, aus demselben Grund wie beim
 * Eingang darunter.
 */
function syncAppStand(meta: Record<string, unknown> | null) {
  type Lauf = { at?: string; trigger?: string; samples?: number; app?: string };
  const l = (meta?.syncApp as { letzterLauf?: Lauf } | undefined)?.letzterLauf;
  if (!l?.at) return null;
  const min = Math.round((Date.now() - Date.parse(l.at)) / 60000);
  const text = min < 1 ? "gerade eben" : min < 60 ? `vor ${min} Min` : min < 1440 ? `vor ${Math.round(min / 60)} Std` : `vor ${Math.round(min / 1440)} Tagen`;
  return { wann: text, trigger: l.trigger ?? "unbekannt", samples: l.samples ?? 0, app: l.app ?? "?", veraltetMin: min };
}

/**
 * Letzter Eingang am Apple-Health-Endpunkt, fertig fuer die Anzeige.
 *
 * Die Zeitspanne wird HIER gerechnet und nicht in der Client-Komponente:
 * Date.now() waehrend des Renderns ist unrein (React beanstandet das zu
 * Recht). Diese Seite ist eine Server-Komponente und wird pro Aufruf neu
 * gerendert — der richtige Ort fuer "jetzt".
 */
function appleHealthEingang(meta: Record<string, unknown> | null) {
  type Roh = { at?: string; ergebnis?: string; gespeichert?: number; erkannt?: string[]; ignoriert?: string[] };
  const e = meta?.letzterEingang as Roh | undefined;
  if (!e?.at || !e.ergebnis) return null;
  const alter = (iso: string) => Math.round((Date.now() - Date.parse(iso)) / 60000);
  const text = (min: number) =>
    min < 1 ? "gerade eben" : min < 60 ? `vor ${min} Min` : min < 1440 ? `vor ${Math.round(min / 60)} Std` : `vor ${Math.round(min / 1440)} Tagen`;

  // Der letzte ERFOLG ist die eigentliche Aussage. Der letzte Eingang zeigt
  // nur, dass der Kanal lebt — bei mehreren Automatisierungen ist das
  // regelmaessig die haeufigste, nicht die nuetzlichste.
  const erfolg = meta?.letzterErfolg as Roh | undefined;
  const jeErkannt = Array.isArray(meta?.jeErkannt) ? (meta.jeErkannt as string[]) : (e.erkannt ?? []);

  return {
    wann: text(alter(e.at)),
    ergebnis: e.ergebnis,
    gespeichert: e.gespeichert,
    erkannt: e.erkannt,
    // Genau die Information, die den Fall erklaert: was kam an, das wir nicht
    // verwerten koennen. Wurde bisher gespeichert, aber nie angezeigt.
    ignoriert: e.ignoriert,
    jeErkannt,
    erfolgWann: erfolg?.at ? text(alter(erfolg.at)) : null,
    erfolgAnzahl: erfolg?.gespeichert,
    // Altersgrenze: ohne sie bleibt eine seit Wochen tote Verbindung gruen,
    // solange der letzte Eingang irgendwann einmal etwas gespeichert hat.
    veraltetMin: alter(e.at),
  };
}

/**
 * Ergebnis des letzten Syncs, fertig fuer die Anzeige.
 *
 * Zeitspanne wie oben serverseitig gerechnet (Date.now() beim Rendern ist
 * unrein). Zeigt pro Teilabruf, was ankam — sonst ist "der Anbieter hat
 * nichts" von "der Abruf ist gescheitert" nicht zu unterscheiden.
 */
/**
 * Pausiert dieser Anbieter gerade nach einem Rate-Limit?
 *
 * Ohne diese Zeile ist die Pause von aussen nicht von einem Defekt zu
 * unterscheiden: der Sync meldet einen Fehler, die Daten veralten, und
 * niemand weiss, dass das Absicht ist und von selbst endet.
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

function syncSpur(meta: Record<string, unknown> | null) {
  const s = leseSyncSpur(meta);
  if (!s) return null;
  const min = Math.round((Date.now() - Date.parse(s.at)) / 60000);
  return {
    wann: min < 1 ? "gerade eben" : min < 60 ? `vor ${min} Min` : `vor ${Math.round(min / 60)} Std`,
    teile: s.teile,
  };
}

/**
 * Ab wann eine Quelle als auffaellig still gilt.
 *
 * Bewusst grosszuegig: eine Woche ohne Training ist normal, und ein Kalender
 * ohne Termine ebenso. Die Anzeige faellt deshalb kein Urteil ("kaputt"),
 * sondern nennt die Tatsache und ueberlaesst die Einordnung dem Athleten —
 * er weiss, ob er in der Zeit trainiert hat.
 */
const STILL_AB_TAGEN = 10;

/**
 * Wann diese Quelle zuletzt wirklich etwas geliefert hat.
 *
 * Getrennt von `syncSpur`, weil beide verschiedene Fragen beantworten: die
 * Spur zeigt den JUENGSTEN Lauf (und sah beim Kalender-Ausfall vom 13.-25.08.
 * zwoelf Tage lang frisch aus), dieser Wert zeigt die letzte tatsaechliche
 * Lieferung.
 */
function lieferung(meta: Record<string, unknown> | null) {
  const l = leseLieferung(meta);
  if (!l) return null;
  const tage = Math.floor((Date.now() - Date.parse(l.at)) / 86_400_000);
  const min = Math.round((Date.now() - Date.parse(l.at)) / 60000);
  return {
    wann:
      min < 60
        ? `vor ${Math.max(1, min)} Min`
        : tage < 1
          ? `vor ${Math.round(min / 60)} Std`
          : tage === 1
            ? "gestern"
            : `vor ${tage} Tagen`,
    anzahl: l.anzahl,
    still: tage >= STILL_AB_TAGEN,
    tage,
  };
}

export default async function VerbindungenPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; code?: string; error?: string; connected?: string; garminMfa?: string; zurueck?: string; fokus?: string }>;
}) {
  const user = await requireExistingUser();
  const { linked, code, error, connected, zurueck, fokus } = await searchParams;
  // Aus dem Chat hierher gesprungen? Dann fuehrt ein sichtbarer Weg zurueck,
  // und die betroffene Karte wird hervorgehoben. Ohne das landet ein Tester
  // mitten im Kennenlernen auf einer langen Einstellungsseite und findet
  // nicht zurueck ins Gespraech.
  const rueckweg = istErlaubterRueckweg(zurueck) ? zurueck : null;
  const [connections, garminAutoPush, garminMfaPending, profile, activitySources, healthSources] = await Promise.all([
    getConnections(user.sub),
    getGarminAutoPush(user.sub),
    getPendingGarminMfa(user.sub),
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
  ]);
  const byProvider = new Map(connections.map((c) => [c.provider, c]));

  // Kalender samt Terminzahl. Die Zeitspanne wird HIER gerechnet, nicht in der
  // Client-Komponente — Date.now() beim Rendern ist unrein.
  const kalenderAnzeige = await ladeKalenderAnzeige(user.sub);

  // Waehlbare Sportarten fuer einen Wettkampfkalender — dieselbe Menge wie im
  // Wettkampf-Formular auf /plan (Haupt- plus Zweitsportarten). Die erste ist
  // die Vorgabe, wenn am Kalender nichts gesetzt ist.
  const waehlbareSportarten = [profile.sport, ...profile.secondarySports]
    .filter((s, i, arr): s is Sport => Boolean(s) && arr.indexOf(s) === i)
    .map((s) => ({ id: s, label: sportLabel(s) }));

  // Für die Reihenfolge-Karte: welche Quellen sind verbunden, welche haben
  // schon einmal Daten geliefert. "Manuell" gehört in keine der beiden Mengen
  // — von Hand Eingetragenes gewinnt ohnehin immer und ist nichts, was der
  // Athlet gegen seine Geräte abwägen müsste.
  const verbundeneQuellen = new Set(
    DEFAULT_SOURCE_PRIORITY.filter((q) => {
      const provider = QUELLE_ZU_PROVIDER[q];
      return provider != null && byProvider.has(provider);
    }),
  );
  const quellenMitDaten = new Set([...activitySources, ...healthSources].filter((q) => q !== "Manuell"));
  // Aus der exportierten Liste statt aus einem Literal. Das Literal hier hatte
  // Suunto nicht — ein Suunto-Athlet sah damit die Hintergrund-Takt-Diagnose
  // nie, also genau die Anzeige, die einen stillen Cron-Ausfall aufdeckt.
  const hasSyncableConnection = connections.some((c) =>
    (SYNCABLE_PROVIDERS as readonly string[]).includes(c.provider),
  );

  const botUsername = linked === "telegram" ? process.env.TELEGRAM_BOT_USERNAME : undefined;
  const whatsappNumber = linked === "whatsapp" ? process.env.WHATSAPP_DISPLAY_NUMBER : undefined;

  // BETREIBER-HINWEISE NUR FÜR DEN ADMIN.
  //
  // Die orangen Kästen auf dieser Seite sind zu zwei verschiedenen Zwecken
  // entstanden, sahen aber gleich aus: die einen sagen dem BETREIBER, welche
  // Umgebungsvariable fehlt oder warum der Hintergrund-Takt nicht läuft — der
  // Athlet kann daran nichts ändern und liest nur Rauschen über Dinge, die er
  // nicht kennt. Die anderen sagen dem ATHLETEN etwas, das er wissen muss
  // (Garmin-Passwort, ein fehlgeschlagener Abruf, eine laufende Pause) — die
  // bleiben für alle sichtbar.
  const istAdmin = profile.role === "admin";
  // Die Apple-Health-Ingest-Adresse OHNE Token, fuer die schreibgeschuetzte
  // Ansicht in der Karte — vom Server gerechnet, damit die Client-Komponente
  // keine Umgebung lesen muss. Rotiert nichts (lib/appleHealthAdresse.ts).
  const appleHealthAdresse = appleHealthAdresseOhneToken(publicAppUrl());

  // Ein abgeschalteter Messenger verschwindet für alle, die ihn nicht bereits
  // verbunden haben — wer verbunden ist, behält die Karte samt "Trennen".
  // Derselbe Schalter wie in der Chat-Karte und in generateLinkCode.
  const sichtbareProvider = PROVIDERS.filter(
    (p) =>
      (p.id !== "telegram" && p.id !== "whatsapp") ||
      kanalVerbindbar(p.id) ||
      byProvider.has(p.id),
  );

  // ── KLARTEXT (05.09.2026) ───────────────────────────────────────────────
  //
  // Dieselbe Sprache wie Dashboard, /plan und /profil: eine Schlagzeile, die
  // sagt, woran der Athlet ist; Haarlinien statt Karten; eine Zeile je
  // Anbieter mit dem Wesentlichen (Name, Stand, eine Aktion); alles, was
  // lang ist (Aufklaerung vor dem Passwortfeld, Login-Formulare, Geplantes),
  // hinter einem Aufklapper. Verbundenes zuerst, dann der Rest.
  //
  // Zeilen statt Karten heisst auf dem Handy: Text und Aktion stehen in
  // einer flex-wrap-Zeile, die Aktion bricht unter den Text, sobald es eng
  // wird. Keine Klasse ohne Breakpoint erzwingt hier ein Nebeneinander.
  const MESSENGER = new Set<ConnectionProvider>(["telegram", "whatsapp"]);
  const verbundene = sichtbareProvider.filter((p) => byProvider.has(p.id));
  const offene = sichtbareProvider.filter((p) => !byProvider.has(p.id));
  const geraete = verbundene.filter((p) => !MESSENGER.has(p.id));
  const kanaele = verbundene.filter((p) => MESSENGER.has(p.id));

  // Das Urteil rechnet lib/verbindungenKlartext.ts — ohne Datenbank pruefbar.
  const kopf = verbindungenSchlagzeile(
    geraete.map((p) => {
      const meta = (byProvider.get(p.id)?.meta as Record<string, unknown> | null) ?? null;
      const lief = lieferung(meta);
      const roh = leseLieferung(meta);
      return {
        name: p.name,
        pauseBis: anbieterPause(meta)?.uhrzeit ?? null,
        abrufFehler: Boolean(syncSpur(meta)?.teile.some((t) => t.fehler)),
        lieferung: lief && roh ? { wann: lief.wann, still: lief.still, tage: lief.tage, at: roh.at } : null,
      };
    }),
    kanaele.map((p) => p.name),
  );
  const eyebrow = `${verbundene.length} ${verbundene.length === 1 ? "Verbindung" : "Verbindungen"} · ${
    kanaele.length > 0 ? `Coach per ${aufzaehlung(kanaele.map((p) => p.name))}` : "noch kein Messenger"
  }`;

  const knopfPrimaer =
    "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
  const knopfLeise = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60";
  const knopfAus = "inline-flex cursor-not-allowed items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-faint";
  const textlink = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
  const eingabe =
    "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
  const feldLabel = "mb-1 block text-[12px] text-muted";
  // Sync-Aktionen an einer Stelle statt achtmal dasselbe Formular.
  const SYNC_ACTION: Partial<Record<ConnectionProvider, typeof syncStravaAction>> = {
    strava: syncStravaAction,
    whoop: syncWhoopAction,
    oura: syncOuraAction,
    polar: syncPolarAction,
    suunto: syncSuuntoAction,
    zwift: syncZwiftAction,
    mywhoosh: syncMyWhooshAction,
    garmin: syncGarminAction,
  };

  const zeilenKlasse = (id: ConnectionProvider) =>
    [
      "py-4",
      fokus === id ? "-mx-3 rounded-[6px] bg-[color:var(--brand-tint)] px-3 ring-1 ring-inset ring-[color:var(--brand-line)]" : "",
    ].join(" ");

  /** Kopf einer Anbieter-Zeile: Name, Datum, Beschreibung. */
  const zeilenKopf = (p: Provider) => {
    const connection = byProvider.get(p.id);
    const meta = (connection?.meta as Record<string, unknown> | null) ?? null;
    const metaLabel = meta && typeof meta.name === "string" ? meta.name : undefined;
    return (
      <>
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[15px] font-medium text-ink">{p.name}</span>
          {connection && (
            <span className="text-[11.5px] text-faint">
              {metaLabel ? `${metaLabel} · ` : ""}seit {new Date(connection.connectedAt).toLocaleDateString("de-CH")}
            </span>
          )}
        </span>
        <span className="block text-[13px] leading-snug text-muted">{p.description}</span>
        {p.id === "strava" && (
          // Pflicht-Attribution laut Strava Brand Guidelines — bewusst
          // getrennt von unserem eigenen Logo/Branding gehalten.
          <span className="mt-0.5 block text-[11px] text-faint">Powered by Strava</span>
        )}
      </>
    );
  };

  /** Eine VERBUNDENE Quelle: Stand, Spur, Aktionen. */
  const verbundeneZeile = (p: Provider) => {
    const connection = byProvider.get(p.id)!;
    const meta = (connection.meta as Record<string, unknown> | null) ?? null;
    const pause = anbieterPause(meta);
    const spur = syncSpur(meta);
    const lief = lieferung(meta);
    const sync = SYNC_ACTION[p.id];
    const istKanal = MESSENGER.has(p.id);
    return (
      <li key={p.id} id={`anbieter-${p.id}`} className={zeilenKlasse(p.id)}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-[14rem]">
            {zeilenKopf(p)}

            {p.kind === "apple-health" ? null : istKanal ? (
              <p className={`mt-1 text-[12px] ${tonKlasse("gut")}`}>Verbunden — der Coach erreicht dich hier.</p>
            ) : (
              <div className="mt-1.5 space-y-0.5 text-[12px]">
                {/* Zuerst die Lieferung, dann der Abruf: "seit wann kommt
                    nichts mehr" ist die Frage, die einen stillen Ausfall
                    aufdeckt — "wie lief der letzte Versuch" sah beim
                    Kalender-Ausfall zwoelf Tage lang gut aus. */}
                {pause ? (
                  <p className={tonKlasse("warn")}>
                    Pausiert bis {pause.uhrzeit} Uhr (noch {pause.min} Min) — {p.name} hat zu viele Abrufe blockiert. Danach
                    läuft es von selbst weiter, du musst nichts tun.
                  </p>
                ) : null}
                {lief ? (
                  <p className={lief.still ? tonKlasse("warn") : tonKlasse("gut")}>
                    {lief.still
                      ? `Seit ${lief.tage} Tagen nichts geliefert — falls du in der Zeit trainiert hast, stimmt hier etwas nicht.`
                      : `Zuletzt Daten ${lief.wann} (${lief.anzahl})`}
                  </p>
                ) : spur ? (
                  <p className={tonKlasse("warn")}>Noch nie Daten geliefert, obwohl abgerufen wurde.</p>
                ) : (
                  <p className="text-faint">Die ersten Daten kommen mit dem nächsten Abruf.</p>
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

            {/* Zwei Eigenheiten, die sonst wie Defekte aussehen. */}
            {p.id === "suunto" && (
              <p className="mt-1.5 max-w-[80ch] text-[12px] leading-snug text-faint">
                Suunto misst den Ruhepuls als Minimum während der Nacht — etwas anderes als Garmins Tageswert oder
                Polars Nachtdurchschnitt. Er wird deshalb mit eigener Methodenkennung gespeichert und nie gegen
                Garmin-Tage verglichen. Eine Entsprechung zu Body Battery hat Suunto nicht; das Feld bleibt leer.
              </p>
            )}
            {p.id === "polar" && (
              <p className="mt-1.5 max-w-[80ch] text-[12px] leading-snug text-faint">
                Polar liefert nur, was nach dem Verbinden hochgeladen wurde — die Historie davor bleibt leer, die
                Trainingslast baut sich erst auf. Der Ruhepuls ist Polars Nachtpuls (vier Stunden nach dem
                Einschlafen) und wird getrennt von Garmin-Werten verglichen. Body Battery gibt es bei Polar nicht.
              </p>
            )}
          </div>

          {p.kind === "apple-health" ? (
            <AppleHealthConnect
              connected
              eingang={appleHealthEingang(meta)}
              syncApp={syncAppStand(meta)}
              istAdmin={istAdmin}
              adresse={appleHealthAdresse}
            />
          ) : (
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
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
          )}
        </div>

        {p.id === "garmin" && (
          <form action={updateGarminAutoPushAction} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-3">
            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input type="checkbox" name="garminAutoPush" defaultChecked={garminAutoPush} className="accent-brand" />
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

        {/* Betrieb, nicht Einstellung: die Strava-Anmeldung gilt für die
            GANZE Anwendung und ersetzt beim Aktivieren eine bestehende. Nur
            der Betreiber sieht sie; die Server Actions prüfen die Rolle
            zusätzlich selbst (lib/actions.ts). */}
        {p.id === "strava" && istAdmin && <StravaPushSetup />}
      </li>
    );
  };

  /** Eine NOCH NICHT verbundene Quelle: Verbinden-Weg je Art. */
  const offeneZeile = (p: Provider) => {
    const mfa = p.id === "garmin" && garminMfaPending;
    // Garmin und die Indoor-Plattformen: Aufklaerung und Passwortfeld hinter
    // einem Aufklapper. Der Aufklapper IST die Zeile — Kopf links, der
    // Verbinden-Knopf rechts wie bei allen anderen, der Inhalt darunter ueber
    // die volle Breite. Deshalb block-spans statt <p> im Kopf: sie stehen in
    // einem <summary>. Aus dem Chat hierher gesprungen (fokus), steht er offen.
    const mitAufklapper = (p.kind === "garmin-credentials" && !mfa) || p.kind === "indoor-credentials";
    const Zeile = mitAufklapper ? "summary" : "div";
    const zeileKlasse = [
      "flex flex-wrap items-start justify-between gap-x-6 gap-y-3",
      mitAufklapper ? "cursor-pointer list-none [&::-webkit-details-marker]:hidden" : "",
    ].join(" ");
    const inhalt = (
      <>
        <Zeile className={zeileKlasse}>
          <span className="min-w-0 flex-1 basis-[14rem]">
            {zeilenKopf(p)}
            {/* Zwei Sorten Hinweis: Garmin erklaert dem ATHLETEN den Login,
                das bleibt fuer alle. Alle anderen setupNotes nennen
                Umgebungsvariablen und Entwicklerportale — daran kann nur der
                Betreiber etwas aendern; der Athlet sieht einen Satz, der
                sagt, woran er ist. */}
            {p.kind === "garmin-credentials" && !mfa && (
              <span className="mt-1 block max-w-[80ch] text-[12px] leading-snug text-faint">{p.setupNote}</span>
            )}
            {!p.envReady &&
              (istAdmin ? (
                <span className="mt-1 block max-w-[80ch] text-[12px] leading-snug text-amber-600 dark:text-amber-400">
                  Betreiber: {p.setupNote}
                </span>
              ) : (
                <span className="mt-1 block text-[12px] text-faint">
                  {p.id === "whatsapp"
                    ? "Vorerst nicht verfügbar."
                    : "Noch nicht freigeschaltet — sobald es so weit ist, kannst du hier verbinden."}
                </span>
              ))}
            {p.id === "polar" && p.envReady && (
              <span className="mt-1 block text-[12px] text-faint">
                Polar verlangt, dass du im Polar-Konto alle Zustimmungen erteilt hast — sonst erscheint nach dem
                Verbinden hier eine Fehlermeldung.
              </span>
            )}
            {p.id === "polar" && p.envReady && istAdmin && (
              <span className="mt-1 block text-[12px] text-amber-600 dark:text-amber-400">
                Betreiber: noch nicht mit einem echten Polar-Konto getestet — gebaut gegen Polars Schnittstellen-Beschreibung.
              </span>
            )}
          </span>

          {mitAufklapper ? (
            <span className={knopfPrimaer}>
              Verbinden
              <span aria-hidden="true" className="ml-2 text-[11px] transition-transform group-open:rotate-90">
                ›
              </span>
            </span>
          ) : p.kind === "apple-health" ? (
            <AppleHealthConnect connected={false} eingang={null} syncApp={null} istAdmin={istAdmin} />
          ) : p.id === "strava" ? (
            // Offizieller "Connect with Strava"-Button laut Brand Guidelines
            // (developers.strava.com/guidelines): Markenfarbe #FC4C02, ca.
            // 48 px hoch, verlinkt auf den Authorize-Flow.
            p.envReady ? (
              <a
                href={p.authorizeHref}
                style={{ backgroundColor: "#FC4C02" }}
                className="inline-flex shrink-0 items-center rounded px-5 py-3 text-[13px] font-semibold tracking-wide text-white hover:opacity-90"
              >
                Connect with Strava
              </a>
            ) : (
              <span className={knopfAus}>Connect with Strava</span>
            )
          ) : p.kind === "oauth" ? (
            p.envReady ? (
              <a href={p.authorizeHref} className={knopfPrimaer}>
                Verbinden
              </a>
            ) : (
              <span className={knopfAus}>Verbinden</span>
            )
          ) : p.kind === "link-code" ? (
            <form action={generateLinkCode.bind(null, p.id as "telegram" | "whatsapp", "/verbindungen")}>
              <SubmitButton pendingText="Erzeuge Code…" disabled={!p.envReady} className={p.envReady ? knopfPrimaer : knopfAus}>
                Verbinden
              </SubmitButton>
            </form>
          ) : null}
        </Zeile>
      </>
    );

    return (
      <li key={p.id} id={`anbieter-${p.id}`} className={zeilenKlasse(p.id)}>
        {mitAufklapper ? (
          <details open={fokus === p.id || undefined} className="group">
            {inhalt}
            <div className="mt-3 space-y-3 border-t border-hairline pt-3">
              {/* AUFKLAERUNG VOR DEM PASSWORTFELD: hier wird ein ECHTES
                  Passwort fuer eine inoffizielle Anbindung abgefragt. Der
                  wichtigste Satz steht zuerst. */}
              <Hinweis art="warnung">
                <strong className="text-ink">Bevor du dein Passwort einträgst:</strong>{" "}
                {p.kind === "indoor-credentials" ? (
                  <>
                    Du brauchst das vermutlich nicht — {p.name} lädt jede Fahrt automatisch zu Strava hoch, mit Watt und
                    Puls; ist Strava oder Garmin verbunden, sind deine Fahrten längst hier. Dein Passwort wird nicht
                    gespeichert, nur das Token, das zurückkommt (verschlüsselt). {p.name} hat dafür keine offizielle
                    Schnittstelle freigegeben — eine Sperre träfe dein Konto, nicht diese App. Widerrufen kannst du den
                    Zugang nur hier über „Trennen“ oder mit einem neuen {p.name}-Passwort.
                  </>
                ) : (
                  <>
                    Dein Passwort wird nicht gespeichert — es geht einmalig an Garmin, gespeichert wird nur das
                    Sitzungs-Token, verschlüsselt wie bei Strava und Whoop. Garmin hat dafür keine offizielle
                    Schnittstelle freigegeben; die Anbindung spricht dieselben Adressen wie die Garmin-App, funktioniert,
                    ist aber nicht abgesegnet. Garmins Missbrauchsschutz kann bei mehreren Fehlversuchen zeitweise
                    sperren — tipp das Passwort lieber einmal richtig als dreimal schnell. Widerrufen kannst du den
                    Zugang nur hier über „Trennen“ oder mit einem neuen Garmin-Passwort.
                  </>
                )}
              </Hinweis>
              <form
                action={p.id === "garmin" ? connectGarminAction : p.id === "zwift" ? connectZwiftAction : connectMyWhooshAction}
                className="flex flex-wrap items-end gap-2"
              >
                {/* Der Rueckweg muss den zweistufigen Garmin-Login (Passwort,
                    dann ggf. 2FA-Code) ueberleben — deshalb als verstecktes
                    Feld statt nur im Seiten-Parameter. */}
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
                <SubmitButton pendingText="Verbinde…" className={knopfPrimaer}>
                  Verbinden
                </SubmitButton>
              </form>
            </div>
          </details>
        ) : (
          inhalt
        )}

        {/* Garmin, zweiter Schritt: der Bestaetigungscode. */}
        {mfa && (
          <div className="mt-3 border-t border-hairline pt-3">
            <p className="max-w-[80ch] text-[13px] leading-snug text-muted">
              Garmin verlangt einen Bestätigungscode ({garminMfaMethodLabel(garminMfaPending!.mfaMethod)} für{" "}
              {garminMfaPending!.email}) — auf garmin.com nachsehen und hier eingeben. Gültig für ca. 10 Minuten.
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
      {fokus && <ScrollZuAnbieter id={`anbieter-${fokus}`} />}

      {/* ── KOPF ─────────────────────────────────────────────────────────── */}
      <header className="rise rise-1">
        <p className="mb-2 text-[12.5px] text-muted">{eyebrow}</p>
        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.06] tracking-[-0.025em] text-ink sm:text-[40px]">
          <span className="text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]">
            {kopf.kopf}
          </span>{" "}
          {kopf.rest}
        </h1>
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted">
          Je mehr Quellen verbunden sind, desto besser kennt dich dein Coach. Zugangs-Tokens liegen verschlüsselt in
          deinem persönlichen Vault und werden nur für dein Coaching verwendet.
        </p>
      </header>

      {/* Aus dem Chat oder der Einrichtung hierher gesprungen: ein sichtbarer Weg zurueck. */}
      {rueckweg && (
        <div className="rise rise-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-brand/60 py-0.5 pl-3">
          <p className="text-[13.5px] text-muted">
            {rueckweg.startsWith("/einrichten")
              ? "Du kamst aus der Einrichtung. Verbinde hier, was du brauchst — danach geht es dort weiter."
              : "Du kamst aus dem Gespräch mit deinem Coach. Richte hier ein, was du brauchst — danach geht es dort weiter."}
          </p>
          <Link href={rueckweg} className={knopfLeise}>
            {rueckweg.startsWith("/einrichten") ? "Zurück zur Einrichtung" : "Zurück zum Coach"}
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
          <Hinweis>
            Garmin verbunden — die ersten Daten kommen mit dem nächsten Abruf, spätestens in ein paar Minuten. Du kannst ihn
            unten auch von Hand auslösen.
          </Hinweis>
        </div>
      )}

      {/* ── MESSENGER VERKNUEPFEN (nur direkt nach "Verbinden") ───────────── */}
      {linked && code && (
        <div className="rise rise-2">
          <Abschnitt
            id="verknuepfen"
            titel={linked === "telegram" ? "Telegram verknüpfen" : "WhatsApp verknüpfen"}
            meta="Der Code ist 15 Minuten gültig"
          >
            {linked === "telegram" ? (
              botUsername ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <a
                    href={`https://t.me/${botUsername}?start=${code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ backgroundColor: "#26A5E4" }}
                    className="inline-flex items-center rounded-full px-4 py-2 text-[13px] font-medium text-white hover:opacity-90"
                  >
                    In Telegram öffnen →
                  </a>
                  <p className="text-[13px] text-muted">Dann im Chat unten auf „Start“ tippen — fertig, ohne etwas einzutippen.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[13px] text-muted">Öffne den Bot in Telegram und schick ihm:</p>
                  <code className="inline-block rounded-[6px] border border-hairline px-2.5 py-1.5 font-mono text-[13px] text-ink">/link {code}</code>
                  {istAdmin && (
                    <p className="text-[12px] text-amber-600 dark:text-amber-400">
                      Betreiber: mit TELEGRAM_BOT_USERNAME in .env.local erscheint hier ein Ein-Klick-Link statt des Codes.
                    </p>
                  )}
                </div>
              )
            ) : whatsappNumber ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <a
                  href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`LINK ${code}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ backgroundColor: "#25D366" }}
                  className="inline-flex items-center rounded-full px-4 py-2 text-[13px] font-medium text-white hover:opacity-90"
                >
                  In WhatsApp öffnen →
                </a>
                <p className="text-[13px] text-muted">Nur noch Senden tippen — fertig.</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[13px] text-muted">Schick deiner Sniixx-WhatsApp-Nummer folgende Nachricht:</p>
                <code className="inline-block rounded-[6px] border border-hairline px-2.5 py-1.5 font-mono text-[13px] text-ink">LINK {code}</code>
                {istAdmin && (
                  <p className="text-[12px] text-amber-600 dark:text-amber-400">
                    Betreiber: mit WHATSAPP_DISPLAY_NUMBER (öffentliche Nummer, z.B. 41791234567) in .env.local erscheint hier
                    ein Ein-Klick-Link.
                  </p>
                )}
              </div>
            )}
          </Abschnitt>
        </div>
      )}

      {/* ── VERBUNDEN ────────────────────────────────────────────────────── */}
      <div className="rise rise-2">
        <Abschnitt
          id="verbunden"
          titel="Verbunden"
          meta={verbundene.length > 0 ? `${verbundene.length} ${verbundene.length === 1 ? "Quelle" : "Quellen"}` : undefined}
          satz={
            verbundene.length > 0
              ? "Was deine Daten liefert und wann zuletzt. Ein Abruf läuft automatisch alle paar Minuten — „Jetzt abrufen“ holt ihn sofort."
              : "Hier steht, was verbunden ist und wann es zuletzt Daten geliefert hat."
          }
        >
          {verbundene.length > 0 ? (
            <ul className="divide-y divide-hairline">{verbundene.map(verbundeneZeile)}</ul>
          ) : (
            <Leer text="Noch keine Verbindung. Deine Uhr ist der beste Anfang — darunter steht, was es dafür braucht." />
          )}
        </Abschnitt>
      </div>

      {/* Betriebsdiagnose: nennt CRON_SECRET, GitHub Actions und einen
          Endpunkt zum Selbstaufrufen — nichts davon kann ein Athlet
          beeinflussen. Deshalb nur fuer den Betreiber. */}
      {hasSyncableConnection && istAdmin && (
        <div className="rise rise-2">
          <Abschnitt id="hintergrund" titel="Hintergrund-Takt" meta="Betreiber">
            <BackgroundCheckStatus
              lastCheckAtIso={profile.lastBackgroundCheckAt ? new Date(profile.lastBackgroundCheckAt).toISOString() : null}
            />
          </Abschnitt>
        </div>
      )}

      {/* Erscheint erst, wenn es ueberhaupt etwas abzuwaegen gibt (zwei
          Quellen — verbunden oder mit Daten). Rendert sich sonst selbst weg. */}
      <div className="rise rise-3">
        <SourcePriorityPanel
          reihenfolge={profile.sourcePriority}
          verbunden={verbundeneQuellen}
          mitDaten={quellenMitDaten}
          angepasst={profile.sourcePriority.join(",") !== DEFAULT_SOURCE_PRIORITY.join(",")}
        />
      </div>

      {/* ── WEITERE GERAETE UND APPS ─────────────────────────────────────── */}
      {offene.length > 0 && (
        <div className="rise rise-3">
          <Abschnitt
            id="weitere"
            titel="Weitere Geräte und Apps"
            meta={`${offene.length} verfügbar`}
            satz="Uhren und Ringe liefern Trainings und Nächte, Strava und die Indoor-Plattformen ergänzen, Telegram bringt den Coach aufs Handy."
          >
            <ul className="divide-y divide-hairline">{offene.map(offeneZeile)}</ul>
          </Abschnitt>
        </div>
      )}

      {/* ── KALENDER ─────────────────────────────────────────────────────── */}
      <div className="rise rise-3">
        <CalendarAccessPanel kalender={kalenderAnzeige} sportarten={waehlbareSportarten} />
      </div>

      {/* ── GEPLANT ──────────────────────────────────────────────────────── */}
      {/* Ehrlich als "geplant" — kein vorgetaeuschter Knopf ohne Funktion.
          Und aufklappbar: fuenf Namen, die heute nichts tun, verdienen keine
          fuenf Zeilen auf dem Handy. */}
      <div className="rise rise-4">
        <Abschnitt id="geplant" titel="Geplant" meta={`${PLANNED_PROVIDERS.length} Anbieter`}>
          <details className="group">
            <summary className="cursor-pointer list-none text-[13px] text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="mr-1.5 inline-block text-[11px] text-faint transition-transform group-open:rotate-90">
                ›
              </span>
              {aufzaehlung(PLANNED_PROVIDERS.map((p) => p.name))} — noch nicht angebunden
            </summary>
            <ul className="mt-2 divide-y divide-hairline">
              {PLANNED_PROVIDERS.map((p) => (
                <li key={p.name} className="py-2">
                  <p className="text-[13.5px] text-ink">
                    {p.name} <span className="text-muted">— {p.description}</span>
                  </p>
                  <p className="text-[12px] text-faint">Braucht: {p.requires}</p>
                </li>
              ))}
            </ul>
          </details>
        </Abschnitt>
      </div>
    </div>
  );
}
