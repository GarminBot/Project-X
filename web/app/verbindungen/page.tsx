import Link from "next/link";
import AppleHealthConnect from "@/components/AppleHealthConnect";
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

export const metadata = { title: "Verbindungen — AI-Coach" };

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
      "Projekt auf console.cloud.google.com anlegen, Calendar API aktivieren, OAuth-Client mit Redirect-URI <APP_URL>/api/connections/google-calendar/callback → GOOGLE_CLIENT_ID/SECRET in .env.local. WICHTIG: den Veröffentlichungsstatus auf „In production\" setzen — bleibt das Projekt im Testmodus, laufen die Zugänge nach 7 Tagen ab und jeder müsste wöchentlich neu verbinden. Ohne abgeschlossene Google-Prüfung erscheint zusätzlich ein Warnbildschirm („Erweitert“ → fortfahren) und es gilt ein Deckel von 100 Nutzern.",
  },
  {
    id: "microsoft_calendar",
    name: "Outlook / Microsoft 365",
    description: "Geschäftskalender lesen, damit der Coach Reisen und Meetings kennt",
    kind: "oauth",
    envReady: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
    authorizeHref: "/api/connections/microsoft-calendar/authorize",
    setupNote:
      "App registrieren auf entra.microsoft.com (Azure) → Redirect-URI <APP_URL>/api/connections/microsoft-calendar/callback, Kontotyp „Beliebiges Organisations- UND persönliches Konto\", Berechtigung Calendars.Read (delegiert) → MICROSOFT_CLIENT_ID/SECRET in .env.local. Bei einem Firmenkonto kann die IT-Abteilung eine Freigabe verlangen — dann erscheint beim Verbinden ein Hinweis statt des Zustimmungsbildschirms.",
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

  // Ein abgeschalteter Messenger verschwindet für alle, die ihn nicht bereits
  // verbunden haben — wer verbunden ist, behält die Karte samt "Trennen".
  // Derselbe Schalter wie in der Chat-Karte und in generateLinkCode.
  const sichtbareProvider = PROVIDERS.filter(
    (p) =>
      (p.id !== "telegram" && p.id !== "whatsapp") ||
      kanalVerbindbar(p.id) ||
      byProvider.has(p.id),
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Aus dem Chat hierher gesprungen: ein sichtbarer Weg zurück. Ohne den
          landet ein Tester mitten im Kennenlernen auf einer langen
          Einstellungsseite und findet nicht ins Gespräch zurück — genau das
          Auseinanderreissen, das der Rückweg bei den OAuth-Anbietern
          verhindert. */}
      {rueckweg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand/5 px-4 py-3">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Du kamst aus dem Gespräch mit deinem Coach. Richte hier ein, was du brauchst — danach geht es dort weiter.
          </p>
          <Link
            href={rueckweg}
            className="shrink-0 rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            Zurück zum Coach
          </Link>
        </div>
      )}
      {fokus && <ScrollZuAnbieter id={`anbieter-${fokus}`} />}
      <header>
        <h1 className="font-[family-name:var(--font-display)] text-xl font-medium">Deine Verbindungen</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Je mehr Datenquellen verbunden sind, desto besser kennt dich dein Coach. Tokens liegen
          verschlüsselt in deinem persönlichen Vault und werden ausschliesslich für dein Coaching
          verwendet.
        </p>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
          {/* KEIN decodeURIComponent: Next hat die searchParams bereits dekodiert.
              Ein zweiter Durchgang wirft bei einem einzelnen Prozentzeichen im Text
              einen URIError und liefert statt der Fehlermeldung eine 500-Seite. */}
          {error}
        </div>
      )}
      {connected === "garmin" && (
        <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4 text-sm text-brand">
          {/* connectGarminAction speichert NUR die Verbindung — es ruft keine
              Sync-Funktion. Der alte Text ("erster Sync ist gelaufen") liess den
              Athleten die leere Anzeige fuer einen Defekt halten und genau die
              Fehlersuche starten, die die Sync-Spur vermeiden soll. */}
          Garmin verbunden — die ersten Daten kommen mit dem nächsten Abruf, spätestens in
          ein paar Minuten. Du kannst ihn unten auch von Hand auslösen.
        </div>
      )}

      {/* Betriebsdiagnose: nennt CRON_SECRET, GitHub Actions und einen
          Endpunkt zum Selbstaufrufen — nichts davon kann ein Athlet
          beeinflussen, und "läuft seit 40 Minuten nicht" liest sich für ihn
          wie ein Defekt seiner Verbindung. Deshalb nur für den Betreiber. */}
      {hasSyncableConnection && istAdmin && (
        <BackgroundCheckStatus
          lastCheckAtIso={profile.lastBackgroundCheckAt ? new Date(profile.lastBackgroundCheckAt).toISOString() : null}
        />
      )}

      {/* Erscheint erst, wenn es überhaupt etwas abzuwägen gibt (zwei Quellen
          — verbunden oder mit Daten). Bei einem einzelnen Gerät wäre eine
          Reihenfolge eine Einstellung ohne Wirkung. */}
      <SourcePriorityPanel
        reihenfolge={profile.sourcePriority}
        verbunden={verbundeneQuellen}
        mitDaten={quellenMitDaten}
        angepasst={profile.sourcePriority.join(",") !== DEFAULT_SOURCE_PRIORITY.join(",")}
      />


      {linked && code && (
        <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4 text-sm">
          {linked === "telegram" ? (
            <>
              <p className="font-medium text-brand">Telegram verknüpfen:</p>
              {botUsername ? (
                <>
                  <p className="mt-1">Ein Klick öffnet den Bot und verbindet dich automatisch:</p>
                  <a
                    href={`https://t.me/${botUsername}?start=${code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#26A5E4] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
                  >
                    In Telegram öffnen →
                  </a>
                  <p className="mt-2 text-xs text-zinc-500">
                    Tippe im Chat unten auf &quot;Start&quot; — fertig, ohne etwas einzutippen.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1">Öffne den Bot in Telegram und schick ihm:</p>
                  <code className="mt-1 block rounded-lg bg-surface px-3 py-2 font-mono text-sm">/link {code}</code>
                  {istAdmin && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                      Tipp fürs nächste Mal: Trage TELEGRAM_BOT_USERNAME in .env.local ein, dann
                      erscheint hier ein Ein-Klick-Link statt des manuellen Codes.
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <p className="font-medium text-brand">WhatsApp verknüpfen:</p>
              {whatsappNumber ? (
                <>
                  <p className="mt-1">Ein Klick öffnet WhatsApp mit der vorausgefüllten Nachricht:</p>
                  <a
                    href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`LINK ${code}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
                  >
                    In WhatsApp öffnen →
                  </a>
                  <p className="mt-2 text-xs text-zinc-500">Nur noch Senden tippen — fertig.</p>
                </>
              ) : (
                <>
                  <p className="mt-1">Schick deiner AI-Coach-WhatsApp-Nummer folgende Nachricht:</p>
                  <code className="mt-1 block rounded-lg bg-surface px-3 py-2 font-mono text-sm">LINK {code}</code>
                  {istAdmin && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                      Tipp fürs nächste Mal: Trage WHATSAPP_DISPLAY_NUMBER (öffentliche Nummer, z.B.
                      41791234567) in .env.local ein, dann erscheint hier ein Ein-Klick-Link.
                    </p>
                  )}
                </>
              )}
            </>
          )}
          <p className="mt-2 text-xs text-zinc-500">Der Code ist 15 Minuten gültig.</p>
        </div>
      )}

      <ul className="space-y-3">
        {sichtbareProvider.map((p) => {
          const connection = byProvider.get(p.id);
          const meta = (connection?.meta as Record<string, unknown> | null) ?? null;
          const metaLabel = meta && typeof meta.name === "string" ? meta.name : undefined;

          return (
            <li
              key={p.id}
              id={`anbieter-${p.id}`}
              className={`flex flex-col gap-3 rounded-2xl border bg-surface p-4 ${
                fokus === p.id ? "border-brand ring-2 ring-brand/40" : "border-surface-border"
              }`}
            >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  {connection && (
                    <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand">
                      verbunden
                    </span>
                  )}
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{p.description}</p>
                {connection && (
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {metaLabel ? `${metaLabel} · ` : ""}
                    seit {new Date(connection.connectedAt).toLocaleDateString("de-CH")}
                  </p>
                )}
                {/* Zwei Sorten Hinweis, die bisher gleich aussahen.

                    Garmin: `setupNote` erklaert dem ATHLETEN den Login und die
                    Zwei-Faktor-Abfrage — bleibt fuer alle, aber in neutralem
                    Grau statt Orange. Es ist eine Erklaerung, keine Warnung.

                    Alle anderen: `setupNote` nennt Umgebungsvariablen und
                    Entwicklerportale. Daran kann nur der Betreiber etwas
                    aendern; der Athlet sieht stattdessen einen Satz, der sagt,
                    woran er ist. */}
                {p.kind === "garmin-credentials" && !connection && !(p.id === "garmin" && garminMfaPending) && (
                  <p className="mt-1 text-xs text-zinc-500">{p.setupNote}</p>
                )}
                {!p.envReady &&
                  !connection &&
                  (istAdmin ? (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{p.setupNote}</p>
                  ) : (
                    <p className="mt-1 text-xs text-zinc-500">
                      {p.id === "whatsapp"
                        ? "Vorerst nicht verfügbar."
                        : "Noch nicht freigeschaltet — sobald es so weit ist, kannst du hier verbinden."}
                    </p>
                  ))}
                {p.id === "strava" && (
                  // Pflicht-Attribution laut Strava Brand Guidelines — bewusst
                  // getrennt von unserem eigenen Logo/Branding gehalten.
                  <p className="mt-1 text-[11px] text-zinc-400">Powered by Strava</p>
                )}
              </div>

              {p.kind === "apple-health" ? (
                <AppleHealthConnect
                  connected={Boolean(connection)}
                  eingang={appleHealthEingang(connection?.meta as Record<string, unknown> | null)}
                  syncApp={syncAppStand(connection?.meta as Record<string, unknown> | null)}
                  istAdmin={istAdmin}
                />
              ) : connection ? (
                <div className="flex shrink-0 items-center gap-2">
                  {p.id === "strava" && (
                    <form action={syncStravaAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "whoop" && (
                    <form action={syncWhoopAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "oura" && (
                    <form action={syncOuraAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "polar" && (
                    <form action={syncPolarAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "suunto" && (
                    <form action={syncSuuntoAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "zwift" && (
                    <form action={syncZwiftAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "mywhoosh" && (
                    <form action={syncMyWhooshAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  {p.id === "garmin" && (
                    <form action={syncGarminAction}>
                      <button type="submit" className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90">
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  <form action={disconnectProviderAction.bind(null, p.id)}>
                    <button
                      type="submit"
                      className="rounded-full border border-surface-border px-4 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/5"
                    >
                      Trennen
                    </button>
                  </form>
                </div>
              ) : p.id === "strava" ? (
                // Offizieller "Connect with Strava"-Button laut Brand
                // Guidelines (developers.strava.com/guidelines): Markenfarbe
                // #FC4C02, ca. 48px Höhe, verlinkt auf den Autorize-Flow.
                <a
                  href={p.envReady ? p.authorizeHref : undefined}
                  aria-disabled={!p.envReady}
                  style={{ backgroundColor: p.envReady ? "#FC4C02" : undefined }}
                  className={`shrink-0 rounded px-5 py-3 text-sm font-semibold tracking-wide text-white ${
                    p.envReady ? "hover:opacity-90" : "cursor-not-allowed bg-zinc-300 dark:bg-zinc-700"
                  }`}
                >
                  Connect with Strava
                </a>
              ) : p.kind === "garmin-credentials" ? null : p.kind === "oauth" ? (
                <a
                  href={p.envReady ? p.authorizeHref : undefined}
                  aria-disabled={!p.envReady}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium text-white ${
                    p.envReady ? "bg-brand hover:opacity-90" : "cursor-not-allowed bg-zinc-300 dark:bg-zinc-700"
                  }`}
                >
                  Verbinden
                </a>
              ) : (
                <form action={generateLinkCode.bind(null, p.id as "telegram" | "whatsapp", "/verbindungen")}>
                  <button
                    type="submit"
                    disabled={!p.envReady}
                    className="shrink-0 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-brand-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:bg-zinc-300 dark:disabled:bg-zinc-700"
                  >
                    Verbinden
                  </button>
                </form>
              )}
            </div>

            {/* Betrieb, nicht Einstellung: die Strava-Anmeldung gilt für die
                GANZE Anwendung und ersetzt beim Aktivieren eine bestehende.
                Sie stand hier für jeden Athleten mit Strava-Verbindung — die
                Server Actions prüfen die Rolle seit heute zusätzlich selbst
                (lib/actions.ts), das hier ist die Anzeige dazu. */}
            {p.id === "strava" && connection && istAdmin && <StravaPushSetup />}

            {/* Ehrlicher Hinweis statt einer Überraschung: Polar liefert
                grundsätzlich NUR Daten, die nach dem Verbinden hochgeladen
                wurden (steht so in Polars eigener Dokumentation) — die
                Trainingslast startet also bei null und baut sich erst auf.
                Ohne diesen Satz sieht eine leere Analyse wie ein Fehler aus.
                Dazu die zwei Kennzahlen, die Polar anders misst als Garmin. */}
            {/* Ergebnis des letzten Syncs. Gilt fuer jede Verbindung, die eine
                Spur hinterlegt hat — bisher schreibt sie nur der Polar-Sync,
                die Anzeige ist aber bewusst anbieter-unabhaengig. */}
            {connection &&
              (() => {
                const pause = anbieterPause(connection.meta as Record<string, unknown> | null);
                if (!pause) return null;
                return (
                  <p className="border-t border-surface-border pt-3 text-xs text-amber-600 dark:text-amber-400">
                    ⏸️ Pausiert bis {pause.uhrzeit} Uhr (noch {pause.min} Min). {p.name} hat zu viele Abrufe
                    blockiert — ich warte ab, damit dein Konto nicht gesperrt wird. Danach läuft es von selbst
                    weiter, du musst nichts tun.
                  </p>
                );
              })()}

            {connection &&
              (() => {
                const spur = syncSpur(connection.meta as Record<string, unknown> | null);
                const lief = lieferung(connection.meta as Record<string, unknown> | null);
                if (!spur && !lief) return null;
                return (
                  <div className="border-t border-surface-border pt-3 text-xs">
                    {/* Zuerst die Lieferung, dann der Abruf: "seit wann kommt
                        nichts mehr" ist die Frage, die einen stillen Ausfall
                        aufdeckt — "wie lief der letzte Versuch" sah beim
                        Kalender-Ausfall zwoelf Tage lang gut aus. */}
                    {lief && (
                      <p
                        className={
                          lief.still
                            ? "mb-2 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                            : "mb-2 font-medium text-emerald-700 dark:text-emerald-400"
                        }
                      >
                        {lief.still ? "⚠️ " : "✓ "}
                        Zuletzt Daten {lief.wann} ({lief.anzahl})
                        {lief.still && " — falls du in der Zeit trainiert hast, stimmt hier etwas nicht."}
                      </p>
                    )}
                    {!lief && (
                      <p className="mb-2 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                        ⚠️ Diese Quelle hat noch nie Daten geliefert.
                      </p>
                    )}
                    {spur && (
                    <p className="font-medium text-zinc-600 dark:text-zinc-400">
                      Letzter Abruf {spur.wann}:
                    </p>
                    )}
                    {spur && (
                      <ul className="mt-1 space-y-0.5">
                        {spur.teile.map((t) => (
                          <li
                            key={t.name}
                            className={t.fehler ? "text-amber-600 dark:text-amber-400" : "text-zinc-500"}
                          >
                            {t.fehler ? "⚠️ " : "· "}
                            {t.name}: {t.ergebnis}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}

            {/* Zwei Eigenheiten, die sonst wie Defekte aussehen: der Ruhepuls
                ist anders definiert als bei Garmin, und Body Battery fehlt. */}
            {p.id === "suunto" && connection && (
              <p className="border-t border-surface-border pt-3 text-xs text-zinc-500">
                Suunto misst den Ruhepuls als <strong>Minimum während der Nacht</strong> — das ist etwas
                anderes als Garmins Tageswert oder Polars Nacht-Durchschnitt. Der Wert wird deshalb mit
                eigener Methodenkennung gespeichert und <strong>nie</strong> gegen Garmin-Tage verglichen
                (sonst entstünde derselbe Messreihen-Bruch, der schon einmal eine Tagesform von 8/100 erzeugt
                hat). Eine Entsprechung zu Body Battery hat Suunto nicht — das Feld bleibt leer, statt eine
                erfundene Umrechnung anzuzeigen.
              </p>
            )}

            {p.id === "polar" && connection && (
              <p className="border-t border-surface-border pt-3 text-xs text-zinc-500">
                Polar liefert nur Trainings und Nächte, die <strong>nach</strong> dem Verbinden zu Polar Flow
                hochgeladen wurden — die Historie davor bleibt leer, und die Trainingslast baut sich erst über die
                nächsten Wochen auf. Ausserdem: Polar meldet keinen Ruhepuls im Sinn deiner Uhr, sondern den
                Nachtpuls über vier Stunden nach dem Einschlafen — er wird deshalb getrennt von Garmin-Werten
                verglichen. Eine Entsprechung zu Body Battery gibt es bei Polar nicht.
              </p>
            )}

            {/* Geteilt: die Zustimmungen im Polar-Konto muss der ATHLET
                erteilen — das gehört ihm gesagt, in neutralem Grau. Dass die
                Anbindung noch nie gegen ein echtes Konto lief, ist eine
                Betriebs-Einschätzung und bleibt beim Admin. */}
            {p.id === "polar" && !connection && p.envReady && (
              <p className="border-t border-surface-border pt-3 text-xs text-zinc-500">
                Polar verlangt, dass du im Polar-Konto alle Zustimmungen erteilt hast — sonst erscheint
                nach dem Verbinden hier eine entsprechende Fehlermeldung.
              </p>
            )}
            {p.id === "polar" && !connection && p.envReady && istAdmin && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Noch nicht mit einem echten Polar-Konto getestet: gebaut gegen Polars offizielle
                Schnittstellen-Beschreibung. Falls nach dem Verbinden Werte fehlen oder komisch aussehen,
                nachmessen.
              </p>
            )}

            {p.id === "garmin" && !connection && garminMfaPending && (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-zinc-500">
                  Garmin verlangt einen Bestätigungscode ({garminMfaMethodLabel(garminMfaPending.mfaMethod)} für {garminMfaPending.email}) —
                  auf garmin.com nachsehen und hier eingeben. Gültig für ca. 10 Minuten.
                </p>
                <form action={confirmGarminMfaAction} className="flex flex-wrap items-end gap-2">
                  {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
                  <div className="flex-1 min-w-[140px]">
                    <label className="mb-1 block text-xs text-zinc-500" htmlFor="garminMfaCode">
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
                      className="w-full rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="shrink-0 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90"
                  >
                    Bestätigen
                  </button>
                </form>
                <form action={cancelGarminMfaAction}>
                  <button type="submit" className="text-left text-xs text-zinc-400 underline hover:text-zinc-600 dark:hover:text-zinc-300">
                    Abbrechen und von vorne beginnen
                  </button>
                </form>
              </div>
            )}

            {p.kind === "garmin-credentials" && !connection && !garminMfaPending && (
              <>
                {/* ── AUFKLAERUNG VOR DEM PASSWORTFELD ────────────────────────
                    Hier wird das ECHTE Garmin-Passwort abgefragt, und zwar für
                    eine inoffizielle, reverse-engineerte Anbindung — es stand
                    aber kein Wort darüber da. Beim CalDAV-Formular gibt es
                    genau diese Zusicherung längst; hier fehlte sie
                    ausgerechnet an der heikelsten Stelle. */}
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-medium">Bevor du dein Passwort einträgst:</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    <li>
                      <strong>Dein Passwort wird nicht gespeichert.</strong> Es geht einmalig an Garmin; gespeichert
                      wird nur das Sitzungs-Token, das Garmin zurückgibt — verschlüsselt, wie bei Strava und Whoop.
                    </li>
                    <li>
                      Garmin hat <strong>keine offizielle Schnittstelle</strong> dafür freigegeben. Diese Anbindung
                      spricht dieselben Adressen wie die Garmin-App. Das funktioniert, ist aber nicht abgesegnet und
                      kann jederzeit aufhören.
                    </li>
                    <li>
                      Garmins Missbrauchsschutz kann bei mehreren Fehlversuchen <strong>zeitweise sperren</strong>.
                      Tipp das Passwort lieber einmal richtig als dreimal schnell.
                    </li>
                    <li>
                      Widerrufen kannst du den Zugang nicht bei Garmin, sondern nur hier über „Trennen“ — oder indem
                      du dein Garmin-Passwort änderst.
                    </li>
                  </ul>
                </div>
                <form action={connectGarminAction} className="flex flex-wrap items-end gap-2">
                {/* Der Rückweg muss den zweistufigen Garmin-Login (Passwort,
                    dann ggf. 2FA-Code) überleben — deshalb als verstecktes
                    Feld statt nur im Seiten-Parameter. */}
                {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
                <div className="flex-1 min-w-[180px]">
                  <label className="mb-1 block text-xs text-zinc-500" htmlFor="garminEmail">
                    Garmin-Benutzername/E-Mail
                  </label>
                  <input
                    id="garminEmail"
                    name="garminEmail"
                    type="text"
                    required
                    autoComplete="username"
                    className="w-full rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </div>
                <div className="flex-1 min-w-[180px]">
                  <label className="mb-1 block text-xs text-zinc-500" htmlFor="garminPassword">
                    Passwort
                  </label>
                  <input
                    id="garminPassword"
                    name="garminPassword"
                    type="password"
                    required
                    autoComplete="current-password"
                    className="w-full rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </div>
                <button
                  type="submit"
                  className="shrink-0 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90"
                >
                  Verbinden
                </button>
                </form>
              </>
            )}

            {p.kind === "indoor-credentials" && !connection && (
              <>
                {/* Dieselbe Aufklaerung wie bei Garmin, und aus demselben
                    Grund: hier wird ein ECHTES Passwort fuer eine inoffizielle
                    Anbindung abgefragt. Der wichtigste Satz steht zuerst — bei
                    beiden Plattformen kommen die Fahrten ohnehin ueber Strava
                    an, die Verbindung ist also eine Ergaenzung und keine
                    Voraussetzung. */}
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-medium">Bevor du dein Passwort einträgst:</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    <li>
                      <strong>Du brauchst das vermutlich nicht.</strong> {p.name} lädt jede Fahrt automatisch zu
                      Strava hoch — mit Watt, normalisierter Leistung und Puls. Wenn Strava oder Garmin verbunden
                      ist, sind deine Fahrten längst hier.
                    </li>
                    <li>
                      <strong>Dein Passwort wird nicht gespeichert.</strong> Es geht einmalig an {p.name};
                      gespeichert wird nur das Token, das zurückkommt — verschlüsselt, wie bei Strava und Whoop.
                    </li>
                    <li>
                      {p.name} hat <strong>keine offizielle Schnittstelle</strong> dafür freigegeben. Zwifts
                      Nutzungsbedingungen verbieten Anwendungen, die ohne schriftliche Genehmigung mit der Plattform
                      sprechen. Eine Sperre träfe <strong>dein</strong> Konto, nicht diese App.
                    </li>
                    <li>
                      Widerrufen kannst du den Zugang nur hier über „Trennen“ — oder indem du dein {p.name}-Passwort
                      änderst.
                    </li>
                  </ul>
                </div>
                <form
                  action={p.id === "zwift" ? connectZwiftAction : connectMyWhooshAction}
                  className="flex flex-wrap items-end gap-2"
                >
                  {rueckweg && <input type="hidden" name="zurueck" value={rueckweg} />}
                  <div className="flex-1 min-w-[180px]">
                    <label className="mb-1 block text-xs text-zinc-500" htmlFor={`${p.id}Email`}>
                      {p.name}-E-Mail
                    </label>
                    <input
                      id={`${p.id}Email`}
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      className="w-full rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <label className="mb-1 block text-xs text-zinc-500" htmlFor={`${p.id}Password`}>
                      Passwort
                    </label>
                    <input
                      id={`${p.id}Password`}
                      name="password"
                      type="password"
                      required
                      autoComplete="current-password"
                      className="w-full rounded-full border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="shrink-0 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90"
                  >
                    Verbinden
                  </button>
                </form>
              </>
            )}

            {p.id === "garmin" && connection && (
              <form action={updateGarminAutoPushAction} className="flex flex-wrap items-center gap-2 border-t border-surface-border pt-3 text-xs text-zinc-500">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="garminAutoPush" defaultChecked={garminAutoPush} className="accent-brand" />
                  Trainings automatisch auf die Uhr pushen
                </label>
                <span className="text-zinc-400">
                  {garminAutoPush
                    ? "Aktiv: neue Einheiten landen direkt auf der Uhr."
                    : "Aus: neue Einheiten warten auf /plan auf deine Freigabe."}
                </span>
                <button
                  type="submit"
                  className="ml-auto rounded-full border border-surface-border px-3 py-1 font-medium text-zinc-600 hover:border-brand hover:text-brand dark:text-zinc-400"
                >
                  Speichern
                </button>
              </form>
            )}
            </li>
          );
        })}
      </ul>

      <CalendarAccessPanel kalender={kalenderAnzeige} sportarten={waehlbareSportarten} />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Weitere Anbindungen (geplant)
        </h2>
        <ul className="space-y-2">
          {PLANNED_PROVIDERS.map((p) => (
            <li
              key={p.name}
              className="flex items-center justify-between gap-4 rounded-2xl border border-dashed border-surface-border p-3 text-sm"
            >
              <div>
                <div className="font-medium text-zinc-700 dark:text-zinc-300">{p.name}</div>
                <p className="text-xs text-zinc-500">{p.description}</p>
                <p className="mt-0.5 text-[11px] text-zinc-400">Braucht: {p.requires}</p>
              </div>
              <span className="shrink-0 rounded-full bg-zinc-500/10 px-2.5 py-1 text-[11px] font-medium text-zinc-500">
                geplant
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
