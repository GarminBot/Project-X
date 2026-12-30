// Zentrale Sync-Logik für alle verbundenen Aktivitäts-/Gesundheitsquellen —
// von lib/actions.ts (manuelle "Jetzt synchronisieren"-Buttons auf
// /verbindungen, "Alle aktualisieren"-Button im Dashboard) UND von
// app/page.tsx (automatischer Sync beim Öffnen des Dashboards) gemeinsam
// genutzt, damit die Logik nicht doppelt gepflegt werden muss.
//
// Garmin läuft über die unoffizielle Login-Anbindung in
// lib/garminConnect.ts (Benutzername/Passwort statt offiziellem OAuth,
// siehe dort für Details/Einschränkungen) — das ursprünglich vorbereitete
// offizielle OAuth2/PKCE-Verfahren (lib/garmin.ts) bleibt ungenutzt liegen,
// da Garmins Developer-Program-Freigabe weiterhin aussteht.

import { zustellen, zustellwege } from "./deliver";
import { hatSpur, type Route } from "./route";
import { sendPhoto } from "./telegram";
import { sendeWhatsAppBild } from "./whatsappVersand";
import type AnthropicTypes from "@anthropic-ai/sdk";
import type { InferSelectModel } from "drizzle-orm";
import type { GarminActivityDetail, healthMetrics, WorkoutVerlauf } from "@/db/schema";
import { ergaenzeLeistung, groupLikelyDuplicateActivities, mergeDuplicateActivities, ordneEinheit, tempoMitLabel, wegFehlt } from "./analyticsShaping";
import { reicheresDetail } from "./einheitDetail";
import { brauchtOhneSoll, OHNE_SOLL, vergleichText, verlaufText, werteZeilen, type VergleichsEinheit, type WerteEinheit } from "./einheitWerte";
import { einheitenAmTag, einheitenText, type PlanDay } from "./planner";
import { getPlanAdherence } from "./plan";
import { syncGarminForUser } from "./garminConnect";
import { istOffiziell } from "./garminWeg";
import { fetchOuraDailyMetrics } from "./oura";
import { bestimmeSchwellen, ergaenzeSchwellen } from "./thresholds";
import { loadAthleteState, type AthleteState } from "./engines/state";
import { entscheideNachTraining } from "./engines/decision";
import {
  aendereLeistungsschwellen,
  getActivities,
  getAthleteProfile,
  getConnection,
  getConnections,
  getMealsForDay,
  getUncoachedRecentActivities,
  markActivityCoached,
  markConnectionSynced,
  merkeSyncSpur,
  type SyncSpur,
  upsertActivities,
  upsertConnection,
  upsertHealthMetrics,
  type ConnectionProvider,
  hasActivitiesFromSource,
  getSourceOrder,
  beanspruecheSync,
  gibSyncFrei,
  getConnectionOhneToken,
} from "./repo";
import { frischesToken } from "./anbieterZugang";
import { DEFAULT_SOURCE_PRIORITY, MANUAL_SOURCE, mitManuell } from "./sourcePriority";
import { ortszeitAusStempel, todayIsoZurich, todayRangeZurich, zeitzoneOderZurich } from "./time";
import { zeitpunktNachEinheit, type ZeitpunktNachEinheit } from "./nachEinheitZeitpunkt";
import { hoehenText } from "./hoehenmeter";
import { GOLF_FAKT, istGolf } from "./lastfrei";
import { istPistentag, pistentagFakt } from "./pistentag";
import { nachfrageErsetzbar, nachfrageErsetztHinweis, nachfrageGehoertZu } from "./einheitNachfrage";
import { fetchStravaActivities, StravaLimitError } from "./strava";
import { schreibeStravaBeschreibungen } from "./stravaBeschreibungAblauf";
import { gleicheStravaLoeschungenAb } from "./stravaLoeschung";
import { syncGoogleHealthForUser } from "./googleHealth";
import { merkePuls } from "./heartbeat";
import { fehlerText } from "./fehlerText";
import { STRAVA_TAGE, stravaAb } from "./stravaGrenze";
import { syncRuhtFuer } from "./probezeit";
import { renderEinheitUrteil, renderRunden } from "./garminActivityDetail";
import { autonomBefundNachEinheit, berechneExecution } from "./execution";
import { massstabDerEinheit } from "./auswertung";
import { pruefeTadel } from "./engines/tadel";
import { bedingungFuerSession, renderRehydration } from "./hydration";
import { istDrinnen } from "./wetterPlausibel";
import { istTraining } from "./auswertungReif";
import { merkeAusgewertet, wartetEineEinheit, zurueckgestellteEinheiten } from "./auswertungReifAblauf";
import { ordneTagZu, zuordnungsFakt } from "./doppeltagZuordnung";
import { renntagAthlet } from "./renntag";
import { drumherumVermerk, rennenFehlt, renntagFakten, renntagStand, schonBesprochen } from "./renntagAufzeichnung";
import { essenImText, ernaehrungNachEinheit, ohneEssen } from "./essensvorschlag";
import { belastungDerEinheit, LAST_ZEILEN } from "./trainingLoad";
import { syncCalendarForUser } from "./calendar/sync";
import { fetchWhoopDailyMetrics, fetchWhoopProfile, fetchWhoopWeightKg, fetchWhoopWorkouts } from "./whoop";
import { COACH_PROACTIVE_MAX_TOKENS, kappeAmSatzende, merkeTokens } from "./coach";
import { stilFuer, stilSuffix, satzzahlFuer } from "./coachStil";
import { coachQuelle, mitQuelle } from "./coachQuelle";
import { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUG_HINWEIS } from "./proaktivRunde";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_HINWEIS } from "./proaktivVerlauf";
import { mitSpur, spurAbschluss } from "./llm/kontext";
import { FORMAT_KURZ } from "./textFormat";
import { MX_GUARDRAILS, erkenneMuster, pulsDrift, rundenKennzahlen, werteGripAus } from "./mxMessung";
import { istMxAufzeichnung } from "./mx";
import type { MxMessung, PerformanceSettings } from "@/db/schema";
import { mitSkala } from "./engines/fragen";
import { schlussFrage } from "./nachEinheitFrage";
import { essenBesprochen, ohneSchonGenanntes, vonHeute } from "./engines/besprochen";
import { beschwerdeGesperrt, empfindenGesperrt, genannteAnstrengung, type FrageStand } from "./engines/frageTor";
import { fadenFuerSchreiber } from "./gespraechFuerSchreiber";
import { ladeFrageStand } from "./gespraechsStand";
import { bewerteEinheit } from "./rpeAblauf";
import { rpeOffen, rpeRueckfrage, rpeUnpassendText, vonIhmGenannt } from "./rpePruefung";
import { antwortStehtAusMs, antwortZuerst } from "./antwortZuerst";

type HealthMetric = InferSelectModel<typeof healthMetrics>;

const HEALTH_SYNC_LOOKBACK_DAYS = 25;
/** Wie weit der erste Abruf einer Quelle zurueckreicht (die Trainingslast rechnet ueber 42 Tage). Nicht fuer Strava, siehe syncStravaForUser. */
const ERST_SYNC_TAGE = 90;
// Erst nach dieser Zeit wird ERNEUT automatisch synchronisiert — sonst würde
// jeder Seitenaufruf einen neuen API-Call an Strava/Whoop/Oura/Garmin
// auslösen (unnötig teuer, riskiert Rate-Limits).
//
// Auf 4 Minuten gesenkt (vorher 5), damit der alle 10 Minuten laufende
// Hintergrund-Cron (.github/workflows/activity-check.yml) NIE an dieser
// Drossel hängenbleibt: bei exakt 5 Minuten Drossel und 10-Minuten-Takt
// hätte schon eine kleine Verzögerung des Cron-Laufs dazu geführt, dass ein
// Tick wirkungslos verpufft. Wichtig für zwei Dinge, die der Nutzer explizit
// wollte: schnelles Erkennen des Aufwachens (Schlafdaten -> Morgen-Briefing)
// und zeitnahe Rückmeldung nach einem Training.
const MIN_AUTO_SYNC_INTERVAL_MS = 4 * 60 * 1000;

// ── STRAVA FRAGT MAN NICHT ALLE ZEHN MINUTEN (10.12.2026) ──────────────────
//
// Jede neue Strava-Einheit meldet der Webhook sofort (app/api/webhooks/strava,
// in Produktion aktiv: 55 Ereignisse in 72 Stunden bis zum 10.12.2026), und
// er synchronisiert ohne diese Drossel. Der Hintergrund-Takt ist fuer Strava
// nur das Netz darunter. Bis zum 10.12. lief er trotzdem alle zehn Minuten
// je Athlet — rund 144 Listenabrufe am Tag fuer jeden, fast alle leer. Strava
// lehnte am selben Tag den Antrag auf mehr Plaetze ab und nennt als
// haeufigen Grund "API usage is not optimized"; die Seite zu den Limits rät
// bei Polling ausdruecklich zu Webhooks.
//
// Sechs Stunden: ein verlorenes Ereignis (Strava stellt hoechstens dreimal
// zu) holt das Netz noch am selben Tag nach, und der Abgleich darin
// (lib/stravaLoeschung.ts) haelt die 48 Stunden fuer Loeschungen ein. Die
// Knoepfe ("Jetzt synchronisieren", "Alle aktualisieren") und der Webhook
// selbst gehen an dieser Drossel vorbei.
export const STRAVA_NETZ_ABSTAND_MS = 6 * 60 * 60 * 1000;

/** Wie lange der Hintergrund nach dem letzten Abruf mindestens wartet. */
export function autoSyncAbstandMs(provider: ConnectionProvider): number {
  return provider === "strava" ? STRAVA_NETZ_ABSTAND_MS : MIN_AUTO_SYNC_INTERVAL_MS;
}

// isStale ist entfallen: die Faelligkeit ist jetzt Teil der atomaren
// Reservierung (repo.ts beanspruecheSync). Eine getrennte Pruefung davor waere
// genau das Lese-dann-Handeln, das die Doppel-Syncs erzeugt hat.

// ── NUR EIN LAUF DARF EIN EINWEG-TOKEN EINLOESEN ────────────────────────────
//
// Strava, WHOOP, Oura und Suunto geben beim Erneuern ein NEUES Refresh-Token
// zurueck und entwerten das alte. Es gibt aber drei unabhaengige Wege, die
// gleichzeitig synchronisieren koennen: der 10-Minuten-Cron, die Webhooks (die
// bei jeder neuen Einheit bzw. jeder gewerteten Nacht feuern) und die Knoepfe
// auf /verbindungen. Treffen zwei aufeinander, lesen beide dasselbe Token und
// loesen es beide ein — einer gewinnt, der andere bekommt einen Fehler und
// schreibt im schlechtesten Fall seinen veralteten Stand darueber. Die
// Verbindung ist dann DAUERHAFT tot, und der Athlet muss neu verbinden.
// Access-Tokens leben rund eine Stunde, der Fall ist also ein Alltagsfall.
//
// Wer die Reservierung nicht bekommt, wartet kurz und liest den Stand neu —
// abzubrechen waere unnoetig, denn der andere Lauf beschafft ja gerade genau
// das Token, das hier gebraucht wird.
// ── POLLEN STATT EINMAL WARTEN ──────────────────────────────────────────────
// Die Token-Beschaffung steht seit dem Zusammenlegen in lib/live/zugang.ts —
// samt der Wartelogik, die hier stand, und samt der Sperre gegen zwei
// gleichzeitige Erneuerungen. Sie war fuenfmal fast wortgleich in dieser
// Datei, einmal je Anbieter, und ein sechstes Mal fuer die Live-Werkzeuge.

/**
 * Strava-Einheiten holen — fuer die Anzeige beim Athleten und die Zeile in der Beschreibung,
 * sonst fuer nichts (lib/stravaGrenze.ts).
 *
 * GESPEICHERT werden nur die letzten sieben Tage (Policy 6.2, stravaAb), auch beim ersten Mal.
 * ABGERUFEN werden zwei Tage mehr: der Abgleich der Loeschungen laesst am Rand des Fensters
 * zwei Tage aus (abgleichAb), und ohne den Zuschlag pruefte er die aeltesten Einheiten nie.
 * Segmente, Strecken und Verlaeufe holt Sniixx seit dem 23.12.2026 nicht mehr.
 */
export async function syncStravaForUser(userId: string): Promise<number> {
  const accessToken = await frischesToken(userId, "strava");
  const afterUnix = Math.floor(Date.now() / 1000) - (STRAVA_TAGE + 2) * 86_400;
  const geholt = await fetchStravaActivities(accessToken, afterUnix);
  const ab = stravaAb(todayIsoZurich());
  const items = geholt.filter((i) => i.date >= ab);
  await upsertActivities(userId, items);
  // Was im Fenster bei uns steht, aber nicht mehr kam, hat der Athlet bei
  // Strava geloescht — Policy 6.3 verlangt, dass es hier innert 48 Stunden
  // verschwindet. Das Netz unter dem Loesch-Ereignis des Webhooks, ohne
  // zusaetzlichen Aufruf (lib/stravaLoeschung.ts). Wirft nie.
  await gleicheStravaLoeschungenAb(userId, geholt.map((i) => i.externalId), afterUnix);
  await markConnectionSynced(userId, "strava");
  return items.length;
}

export async function syncWhoopForUser(userId: string): Promise<number> {
  // WHOOP-Refresh-Tokens sind Einweg — die Sperre gegen zwei gleichzeitige
  // Erneuerungen steckt in frischesToken.
  const accessToken = await frischesToken(userId, "whoop");
  // Die Verbindung selbst wird gleich noch gebraucht (externalId unten).
  const connection = await getConnection(userId, "whoop");

  // WHOOP-User-ID nachtragen, falls die Verbindung vor diesem Feature
  // entstand — ohne sie kann der Webhook (app/api/webhooks/whoop) das Event
  // keinem Athleten zuordnen.
  if (!connection.externalId) {
    try {
      const profile = await fetchWhoopProfile(accessToken);
      await upsertConnection(userId, "whoop", { externalId: profile.userId });
    } catch (err) {
      console.warn("WHOOP: Profil-Abruf für die Webhook-Zuordnung fehlgeschlagen:", err);
    }
  }

  const since = new Date();
  since.setDate(since.getDate() - HEALTH_SYNC_LOOKBACK_DAYS);
  const sinceIso = since.toISOString().slice(0, 10);

  // Workouts ZUERST: sie sind der Grund für die zeitnahe Rückmeldung nach dem
  // Training. Erst-Sync schaut wie bei Strava 90 Tage zurück (Trainingslast
  // braucht Historie), danach reicht ein schmales Fenster — Webhook und
  // 10-Minuten-Cron halten es aktuell, und WHOOP deckelt die Seitengrösse
  // auf 25, ein tiefes Fenster wäre also bei jedem Tick mehrere Abrufe.
  const erstSync = !(await hasActivitiesFromSource(userId, "Whoop"));
  const workoutSince = new Date();
  workoutSince.setDate(workoutSince.getDate() - (erstSync ? ERST_SYNC_TAGE : 14));
  const workouts = await fetchWhoopWorkouts(accessToken, workoutSince.toISOString().slice(0, 10));
  await upsertActivities(userId, workouts);

  const items = await fetchWhoopDailyMetrics(accessToken, sinceIso);
  // Aktuelles Körpergewicht auf den heutigen Tag legen (WHOOP führt es als
  // Momentaufnahme). Best-effort — ein Fehler hier darf Schlaf/Recovery nicht
  // mitreissen.
  try {
    const weightKg = await fetchWhoopWeightKg(accessToken);
    if (weightKg != null) {
      const heute = todayIsoZurich();
      const zeile = items.find((i) => i.date === heute);
      if (zeile) Object.assign(zeile, { weightKg });
      else items.push({ date: heute, sleepHours: null, sleepStatus: null, sleepEndAt: null, restingHr: null, hrv: null, bodyBattery: null, sleepDetail: null, ...{ weightKg } });
    }
  } catch (err) {
    console.warn("WHOOP: Gewichts-Abruf fehlgeschlagen:", err);
  }
  await upsertHealthMetrics(userId, "Whoop", items);
  await markConnectionSynced(userId, "whoop");
  return workouts.length + items.length;
}

export async function syncOuraForUser(userId: string): Promise<number> {
  const accessToken = await frischesToken(userId, "oura");

  const since = new Date();
  since.setDate(since.getDate() - HEALTH_SYNC_LOOKBACK_DAYS);
  const items = await fetchOuraDailyMetrics(accessToken, since.toISOString().slice(0, 10));
  await upsertHealthMetrics(userId, "Oura", items);
  await markConnectionSynced(userId, "oura");
  return items.length;
}

/**
 * Polar AccessLink v3 — Trainings, Schlaf, Nightly Recharge, Gewicht.
 *
 * Drei Unterschiede zu den anderen Anbietern, die den Aufbau erklären:
 *
 *  1. KEIN Token-Refresh. Polar stellt kein Refresh-Token aus, das
 *     Access-Token gilt bis zum Widerruf (siehe lib/polar.ts). Ein 401 heisst
 *     deshalb "widerrufen" und wird als solcher gemeldet, statt einen
 *     Refresh-Versuch auszulösen, den es nicht gibt.
 *  2. KEIN Transaktions-Commit. Die genutzten Endpunkte sind idempotent —
 *     ein abgebrochener Sync ist folgenlos wiederholbar, es kann nichts
 *     "quittiert und dabei verloren" gehen.
 *  3. Trainings zuerst, Gesundheitsdaten danach mit gesammelten Fehlern:
 *     scheitert der Schlafabruf, sind die Trainings trotzdem gespeichert.
 *     Erst am Ende wird geworfen — dieselbe Aufteilung wie bei Garmin, und
 *     genau deshalb laufen afterSync/revalidatePath in den Aufrufern
 *     ausserhalb des try.
 *
 * Ein Fehler hier kann keinen anderen Anbieter mitreissen: syncAllProviders
 * fängt pro Verbindung einzeln ab (siehe Schleife unten).
 */
export async function syncPolarForUser(userId: string): Promise<number> {
  const { fetchPolarActivities, fetchPolarDailyMetrics, fetchPolarExercises, fetchPolarPhysical, registerPolarUser, POLAR_SOURCE } =
    await import("./polar");

  // Polar kennt keine Erneuerung (die AccessLink-Tokens laufen nicht ab) —
  // frischesToken reicht das Token deshalb unveraendert durch.
  const accessToken = await frischesToken(userId, "polar");
  // Die Verbindung selbst wird unten fuer die Registrierung gebraucht.
  const connection = await getConnection(userId, "polar");

  // Fehler sammeln statt sofort werfen: die drei Abrufe sind voneinander
  // unabhängig, und ein Ausfall bei einem darf die anderen nicht mitreissen.
  // Vorher galt das nur für die Gesundheitsdaten — der Trainings-Abruf stand
  // ungeschützt davor, ein 429 oder 500 dort kostete also zusätzlich Schlaf,
  // HRV und Gewicht UND verhinderte markConnectionSynced.
  const fehler: string[] = [];

  // Polar-Nutzer-ID nachtragen, falls sie beim Verbinden nicht mitkam. Ohne
  // sie lässt sich der Athlet beim Trennen nicht abmelden — und genau das
  // sperrt ihn später aus (409 bei erneuter Registrierung mit derselben
  // member-id). Das gelingt nur, wenn Polar ihn noch gar nicht kennt; bei
  // "bereits registriert" trägt die Antwort keine ID (siehe registerPolarUser).
  if (!connection.externalId) {
    try {
      const registrierung = await registerPolarUser(accessToken, userId);
      if (registrierung.status === "registriert" && registrierung.polarUserId) {
        await upsertConnection(userId, "polar", { externalId: registrierung.polarUserId });
      } else {
        console.warn(
          `Polar: Nutzer-ID für ${userId} nicht ermittelbar (schon registriert) — ` +
            "zum Nachtragen muss die Verbindung einmal getrennt und neu aufgebaut werden.",
        );
      }
    } catch (err) {
      console.warn("Polar: Registrierung/ID-Nachtrag fehlgeschlagen:", err);
    }
  }

  // Trainings zuerst: sie sind der Grund für die zeitnahe Rückmeldung nach dem
  // Training. Kein Zeitraum-Parameter — Polar liefert von sich aus, was in den
  // letzten 30 Tagen hochgeladen wurde (und nur, was NACH der Registrierung
  // hochgeladen wurde; ein Erst-Sync bringt deshalb keine Historie mit).
  // Was jeder Teilabruf ergeben hat — sichtbar auf /verbindungen. Ohne das
  // ist "Polar hat nichts" von "der Abruf ist gescheitert" nicht zu
  // unterscheiden: markConnectionSynced() unten läuft in BEIDEN Fällen, und
  // ein im Hintergrund geworfener Fehler landet nur in Server-Logs.
  const spur: SyncSpur["teile"] = [];
  // Wieviel dieser Lauf tatsaechlich gespeichert hat — Grundlage fuer
  // meta.letzteLieferung (siehe lib/repo.ts SyncLieferung).
  let gespeichert = 0;

  try {
    const exercises = await fetchPolarExercises(accessToken);
    if (exercises.length > 0) await upsertActivities(userId, exercises);
    gespeichert += exercises.length;
    spur.push({
      name: "Trainings",
      ergebnis:
        exercises.length > 0
          ? `${exercises.length} übernommen`
          : "keine — Polar liefert nur Einheiten, die NACH dem Verbinden hochgeladen wurden",
    });
  } catch (err) {
    const text = fehlerText(err);
    fehler.push(`Trainings: ${text}`);
    spur.push({ name: "Trainings", ergebnis: text, fehler: true });
  }

  let items: Awaited<ReturnType<typeof fetchPolarDailyMetrics>> = [];
  try {
    items = await fetchPolarDailyMetrics(accessToken);
    spur.push({
      name: "Schlaf & Nightly Recharge",
      ergebnis: items.length > 0 ? `${items.length} Tage` : "keine Nächte im 28-Tage-Fenster",
    });
  } catch (err) {
    const text = fehlerText(err);
    fehler.push(`Gesundheitsdaten: ${text}`);
    spur.push({ name: "Schlaf & Nightly Recharge", ergebnis: text, fehler: true });
  }

  // Eine Zeile ohne Nacht — fuer Tage, die nur Schritte oder Koerperdaten tragen.
  const leereZeile = (date: string) => ({
    date,
    sleepHours: null,
    sleepStatus: null,
    sleepDetail: null,
    sleepEndAt: null,
    restingHr: null,
    restingHrMethod: null,
    hrv: null,
    bodyBattery: null,
  });

  // Schritte je Tag (GET /v3/users/activities, nicht-transaktional): die
  // Zahlenreihe auf dem Dashboard soll bei jedem Geraet dasselbe zeigen —
  // vorher gab es Schritte nur von Garmin und Apple Health.
  try {
    const schritte = await fetchPolarActivities(accessToken);
    spur.push({ name: "Schritte", ergebnis: schritte.length > 0 ? `${schritte.length} Tage` : "keine Tagesaktivität im Fenster" });
    for (const s of schritte) {
      const zeile = items.find((i) => i.date === s.date);
      if (zeile) zeile.steps = s.steps;
      else items.push({ ...leereZeile(s.date), steps: s.steps });
    }
  } catch (err) {
    const text = fehlerText(err);
    console.warn("Polar: Schritte-Abruf fehlgeschlagen:", err);
    spur.push({ name: "Schritte", ergebnis: text, fehler: true });
  }

  try {
    const { weightKg, vo2max } = await fetchPolarPhysical(accessToken);
    spur.push({ name: "Gewicht", ergebnis: weightKg != null ? `${weightKg} kg` : "nicht hinterlegt" });
    spur.push({ name: "VO2max", ergebnis: vo2max != null ? `${vo2max} ml/kg/min` : "nicht hinterlegt" });
    if (weightKg != null || vo2max != null) {
      // Polar führt beides als Momentaufnahme ohne Datum — es gehört deshalb
      // auf den heutigen Tag, wie beim WHOOP-Sync.
      const heute = todayIsoZurich();
      const werte = { ...(weightKg != null ? { weightKg } : {}), ...(vo2max != null ? { vo2max } : {}) };
      const zeile = items.find((i) => i.date === heute);
      if (zeile) Object.assign(zeile, werte);
      else items.push({ ...leereZeile(heute), ...werte });
    }
  } catch (err) {
    const text = fehlerText(err);
    console.warn("Polar: Abruf der Körperdaten fehlgeschlagen:", err);
    spur.push({ name: "Gewicht & VO2max", ergebnis: text, fehler: true });
  }

  if (items.length > 0) await upsertHealthMetrics(userId, POLAR_SOURCE, items);
  gespeichert += items.length;
  await markConnectionSynced(userId, "polar");
  // VOR dem Werfen: sonst fehlt die Spur ausgerechnet dann, wenn sie gebraucht
  // wird. merkeSyncSpur schluckt eigene Fehler.
  await merkeSyncSpur(userId, "polar", spur, gespeichert);

  if (fehler.length > 0) throw new Error(`Polar — ${fehler.join(" | ")}`);
  return gespeichert;
}

/**
 * Suunto — Trainingseinheiten und Schlaf.
 *
 * Beide Teile sind gegeneinander isoliert: ein Fehler beim Schlaf darf die
 * bereits gespeicherten Trainings nicht mitreissen (dieselbe Lektion wie bei
 * Garmin, wo ein Gesundheitsdaten-Teilfehler die Rueckmeldung nach dem
 * Training verschluckt hat).
 */
export async function syncSuuntoForUser(userId: string): Promise<number> {
  const { fetchSuuntoWorkouts, fetchSuuntoSleep, SUUNTO_SOURCE } = await import("./suunto");

  // Suunto-Tokens leben 24 Stunden — ohne Erneuerung waere die Verbindung
  // taeglich tot. Anders als bei Polar (laeuft nie ab) ist sie hier Pflicht,
  // und ohne Erneuerungs-Token sagt frischesToken das im Klartext.
  const accessToken = await frischesToken(userId, "suunto");

  const spur: SyncSpur["teile"] = [];
  // Wieviel dieser Lauf tatsaechlich gespeichert hat — Grundlage fuer
  // meta.letzteLieferung (siehe lib/repo.ts SyncLieferung).
  let gespeichert = 0;

  // Erst-Sync tief (die Trainingslast braucht Historie), danach schmal — der
  // 10-Minuten-Cron haelt es aktuell, und Suuntos Entwickler-Kontingent ist
  // ausdruecklich kleiner als das der Produktions-API.
  const erstSync = !(await hasActivitiesFromSource(userId, SUUNTO_SOURCE));
  const seit = new Date();
  seit.setDate(seit.getDate() - (erstSync ? ERST_SYNC_TAGE : 14));

  const fehler: string[] = [];

  try {
    const workouts = await fetchSuuntoWorkouts(accessToken, seit.getTime());
    if (workouts.length > 0) await upsertActivities(userId, workouts);
    gespeichert += workouts.length;
    spur.push({
      name: "Trainings",
      ergebnis:
        workouts.length > 0
          ? `${workouts.length} übernommen`
          : `keine im Zeitraum (${erstSync ? ERST_SYNC_TAGE : 14} Tage)`,
    });
  } catch (err) {
    const text = fehlerText(err);
    fehler.push(`Trainings: ${text}`);
    spur.push({ name: "Trainings", ergebnis: text, fehler: true });
  }

  // Schlaf ueber die 24/7-Proben. Eigenes, kuerzeres Fenster: Schlaf braucht
  // keine 90-Tage-Historie, und `from`/`to` sind hier Pflichtparameter.
  try {
    const von = new Date();
    von.setDate(von.getDate() - HEALTH_SYNC_LOOKBACK_DAYS);
    // Suunto deckelt das Abrufintervall der 24/7-Proben laut eigener
    // Operationsbeschreibung auf 28 Tage — HEALTH_SYNC_LOOKBACK_DAYS liegt
    // darunter, der Deckel ist hier also nur eine Absicherung gegen eine
    // spaetere Erhoehung dieser Konstante.
    const maxSpanneMs = 28 * 24 * 60 * 60 * 1000;
    const vonMs = Math.max(von.getTime(), Date.now() - maxSpanneMs);
    const naechte = await fetchSuuntoSleep(accessToken, vonMs, Date.now());
    if (naechte.length > 0) await upsertHealthMetrics(userId, SUUNTO_SOURCE, naechte);
    gespeichert += naechte.length;
    spur.push({
      name: "Schlaf",
      ergebnis: naechte.length > 0 ? `${naechte.length} Nächte` : "keine Nächte im Zeitraum",
    });
  } catch (err) {
    const text = fehlerText(err);
    fehler.push(`Schlaf: ${text}`);
    spur.push({ name: "Schlaf", ergebnis: text, fehler: true });
  }

  // Auch bei einem Teilfehler als synchronisiert markieren: die Trainings
  // koennen bereits gespeichert sein, und daran haengt die Rueckmeldung nach
  // dem Training.
  await markConnectionSynced(userId, "suunto");
  // EINMAL schreiben und VOR dem Werfen — sonst fehlt die Spur ausgerechnet
  // dann, wenn sie gebraucht wird (ein Hintergrund-Sync wirft den Fehler nur
  // ins Server-Log, das der Athlet nicht sieht).
  await merkeSyncSpur(userId, "suunto", spur, gespeichert);

  if (fehler.length > 0) throw new Error(`Suunto — ${fehler.join(" | ")}`);
  return gespeichert;
}

// Google Health wird hier durchgereicht, damit Knoepfe, Webhook und der
// Zugangs-Test (tests/syncZugang.test.mjs) einen Ort haben — wie bei Polar.
export { syncGoogleHealthForUser };

/**
 * Garmin, ueber den Weg, auf dem das Konto verbunden ist (lib/garminWeg.ts).
 *
 * Offiziell heisst: es wird nichts abgerufen, Garmin schickt. Der Lauf haelt
 * nur den Zugang am Leben und verarbeitet, was liegenblieb. Der alte Weg
 * bleibt, wie er war.
 */
export async function syncGarminJeWeg(userId: string): Promise<number> {
  if (istOffiziell(await getConnectionOhneToken(userId, "garmin"))) {
    return (await import("./garminOffiziell")).syncGarminOffiziell(userId);
  }
  return syncGarminForUser(userId);
}

// Ein Syncer meldet zurueck, WIEVIEL er gespeichert hat — nicht nur, dass er
// nicht geworfen hat. Daran haengt meta.letzteLieferung und damit die einzige
// Anzeige, die einen stillen Ausfall von einem ruhigen Tag unterscheidet.
const SYNCERS: Partial<Record<ConnectionProvider, (userId: string) => Promise<number>>> = {
  strava: syncStravaForUser,
  whoop: syncWhoopForUser,
  oura: syncOuraForUser,
  garmin: syncGarminJeWeg,
  polar: syncPolarForUser,
  suunto: syncSuuntoForUser,
  // Wahoo. Dynamisch importiert wie die Indoor-Plattformen: das Modul zieht
  // seinen Anbieter-Zugang mit, und der wird nur gebraucht, wenn wirklich
  // jemand verbunden ist.
  wahoo: async (u) => (await import("./wahoo")).syncWahooForUser(u),
  // COROS: dynamisch wie Wahoo. Holt Trainings, FIT-Detail und Tagesdaten in
  // einem Lauf und schreibt seine Spur je Teilabruf selbst (EIGENE_SYNC_SPUR).
  coros: async (u) => (await import("./coros")).syncCorosForUser(u),
  // Google Health: Trainings, Schlaf, Tageswerte, Gewicht und Schritte in
  // einem Lauf, Spur je Teilabruf (EIGENE_SYNC_SPUR). Statisch importiert wie
  // Polar/Suunto — das Modul selbst laedt die Datenbank erst beim Aufruf.
  google_health: syncGoogleHealthForUser,
  // Indoor-Plattformen. Beide sind ZUSATZ_QUELLEN: sie liefern nur
  // Rollentrainer-Fahrten und werden nie Primaerquelle (lib/sourcePriority.ts).
  // Dynamisch importiert wie die Kalender — die Module ziehen ihren
  // Anbieter-Zugang mit, und der wird nur gebraucht, wenn wirklich jemand
  // verbunden ist.
  zwift: async (u) => (await import("./zwift")).syncZwiftForUser(u),
  mywhoosh: async (u) => (await import("./mywhoosh")).syncMyWhooshForUser(u),
  // Kalender: derselbe Ablauf fuer alle Anbieter, unterschieden nur durch den
  // Provider-Namen. Hier eingehaengt statt als eigener Cron — damit erben sie
  // die Drossel und ALLE Ausloeser (Dashboard, /coach, Telegram-Nachricht,
  // GitHub-Actions-Tick, Vercel-Tagesjobs) ohne eine Zeile Zusatzcode.
  google_calendar: (u) => syncCalendarForUser(u, "google_calendar"),
  microsoft_calendar: (u) => syncCalendarForUser(u, "microsoft_calendar"),
  apple_calendar: (u) => syncCalendarForUser(u, "apple_calendar"),
  caldav: (u) => syncCalendarForUser(u, "caldav"),
  ics_feed: (u) => syncCalendarForUser(u, "ics_feed"),
};

// Anbieter, die ihre Spur pro Teilabruf selbst schreiben (Trainings, Schlaf,
// Gewicht je einzeln) — dort waere eine pauschale "erfolgreich"-Zeile ein
// Rueckschritt.
const EIGENE_SYNC_SPUR = new Set<ConnectionProvider>([
  "polar",
  "suunto",
  "coros",
  "google_health",
  // Kalender schreiben ihre Spur je Kalender selbst — eine pauschale Zeile
  // "Abruf: erfolgreich" waere falsch, wenn wegen der Drossel gar nichts lief.
  "google_calendar",
  "microsoft_calendar",
  "apple_calendar",
  "caldav",
  "ics_feed",
]);

export type SyncAllResult = { synced: string[]; errors: string[] };

/**
 * Wie lange ein wartender Aufrufer einer fremden Reservierung Zeit gibt.
 *
 * Knoepfe und Webhooks wollen ausdruecklich JETZT synchronisieren — fuer sie
 * waere Ueberspringen ein Rueckschritt gegenueber heute: der Knopf taete
 * sichtbar nichts, und der Webhook verloere die Nachricht, dass es ueberhaupt
 * neue Daten gibt. Sie warten also kurz und laufen danach.
 *
 * 20 Sekunden ist lang genug fuer einen normalen fremden Durchgang. Fuer den
 * Webhook ist es unkritisch: er antwortet Strava zuerst und verarbeitet danach
 * im Hintergrund.
 */
const SYNC_WARTE_MS = 20_000;
const SYNC_POLL_MS = 500;

/**
 * Einen Syncer unter Reservierung ausfuehren.
 *
 * Ohne das war jeder der VIER Einstiegspunkte ein Lese-dann-Handeln:
 * syncAllProviders (Cron und App-Beruehrung), die sechs Knoepfe auf
 * /verbindungen, der Strava-Webhook und der WHOOP-Webhook. Zwei davon
 * gleichzeitig ist ein Alltagsfall — der Webhook feuert gerade dann, wenn auch
 * der Takt laeuft — und hiess: derselbe Anbieter wurde zweimal parallel
 * abgerufen.
 *
 * Die Folgen sind anbieterabhaengig und teils dauerhaft: WHOOP hat ein
 * EINWEG-Refresh-Token, Garmin laeuft ueber eine inoffizielle Schnittstelle mit
 * Anti-Bot-Systemen, und Strava zaehlt sein Limit pro ANWENDUNG.
 *
 * @param minAbstandMs  > 0 macht den Mindestabstand zum Teil derselben atomaren
 *                      Bedingung (ersetzt die isStale-Pruefung).
 * @param warten        true = auf eine fremde Reservierung warten statt
 *                      ueberspringen. Fuer Knoepfe und Webhooks.
 * @returns true, wenn tatsaechlich synchronisiert wurde.
 */
export async function mitSyncSperre(
  userId: string,
  provider: ConnectionProvider,
  // Promise<unknown> statt Promise<void>: die Syncer melden jetzt zurueck,
  // wieviel sie gespeichert haben. Die Sperre selbst interessiert das nicht —
  // sie soll den Wert nur nicht verbieten.
  lauf: () => Promise<unknown>,
  opts: { minAbstandMs?: number; warten?: boolean } = {},
): Promise<boolean> {
  let selbst = await beanspruecheSync(userId, provider, opts.minAbstandMs ?? 0);
  if (!selbst && opts.warten) {
    const bis = Date.now() + SYNC_WARTE_MS;
    while (!selbst && Date.now() < bis) {
      await new Promise((r) => setTimeout(r, SYNC_POLL_MS));
      selbst = await beanspruecheSync(userId, provider, opts.minAbstandMs ?? 0);
    }
  }
  if (!selbst) return false;
  try {
    await lauf();
    return true;
  } finally {
    await gibSyncFrei(userId, provider);
  }
}

export async function syncAllProviders(
  userId: string,
  opts: { force?: boolean; ueberspringe?: readonly ConnectionProvider[] } = {},
): Promise<SyncAllResult> {
  // D3a (Probezeit): 14 Tage nach dem Ende ruht der Hintergrund-Sync — hinter
  // COACH_PROBEZEIT_AKTIV, standardmaessig aus (lib/probezeit.ts). Webhooks
  // und die Knoepfe auf /verbindungen gehen nicht durch diese Funktion und
  // laufen weiter: sie kosten kein Modell und nur den Athleten selbst.
  if (await syncRuhtFuer(userId)) {
    console.info(`Sync für ${userId} ruht — Probezeit abgelaufen (D3a).`);
    return { synced: [], errors: [] };
  }
  const connections = await getConnections(userId);
  const synced: string[] = [];
  const errors: string[] = [];
  // Getrennt von "synced" verfolgt: syncGarminForUser() etc. können werfen,
  // OBWOHL Aktivitäten bereits gespeichert wurden (z.B. bei einem reinen
  // Gesundheitsdaten-Teilfehler, siehe garminConnect.ts) — "synced" allein
  // würde die proaktive Rückmeldung dann fälschlich überspringen, auch wenn
  // neue Trainings tatsächlich da sind.
  let attemptedAny = false;

  for (const conn of connections) {
    const syncer = SYNCERS[conn.provider as ConnectionProvider];
    if (!syncer) continue; // apple_health, telegram, whatsapp — kein periodischer Pull-Sync
    // Vom Aufrufer ausgelassen.
    //
    // Gebraucht fuer Kontingente, die der GANZEN Anwendung gehoeren statt dem
    // einzelnen Athleten: Strava zaehlt alle Konten gegen dasselbe Tagesbudget
    // (lib/strava.ts StravaLimitError — "alle warten bis zum naechsten
    // Fenster"). Es laesst sich also nur begrenzen, indem pro Tick entschieden
    // wird, WER drankommt — nicht, wie oft der einzelne Athlet darf.
    //
    // Vorgabe leer: ohne Angabe verhaelt sich alles wie bisher.
    if (opts.ueberspringe?.includes(conn.provider as ConnectionProvider)) continue;
    // Die Faelligkeit ist jetzt TEIL der Reservierung: beanspruecheSync prueft
    // last_synced_at in derselben Anweisung, mit der es reserviert. Vorher
    // wurde hier entschieden und der Zeitstempel erst am Ende des Syncers
    // geschrieben — zwei gleichzeitige Laeufe sahen beide "veraltet".
    const provider = conn.provider as ConnectionProvider;
    try {
      // Ueber eine Closure statt ueber den Rueckgabewert von mitSyncSperre:
      // die Sperre wird von fuenf weiteren Stellen benutzt (Webhooks, die
      // Einzel-Buttons auf /verbindungen), die alle nur "lief es" wissen
      // wollen. Ihre Signatur dafuer aufzubohren waere fuenf Aenderungen fuer
      // einen Wert, den nur diese eine Stelle braucht.
      let gespeichert = 0;
      const gelaufen = await mitSyncSperre(userId, provider, async () => {
        gespeichert = await syncer(userId);
      }, { minAbstandMs: opts.force ? 0 : autoSyncAbstandMs(provider) });
      if (!gelaufen) continue;
      attemptedAny = true;
      synced.push(conn.provider);
      // Erfolg NUR dann selbst protokollieren, wenn der Anbieter keine eigene,
      // feinere Spur schreibt (Polar und Suunto melden pro Teilabruf, wieviel
      // ankam). Sonst wuerde die grobe Zeile die genaue ueberschreiben.
      //
      // WAS HIER FRUEHER STAND: `{ name: "Abruf", ergebnis: "erfolgreich" }`,
      // unabhaengig davon, ob eine einzige Zeile ankam. "Erfolgreich" hiess
      // also nur "hat nicht geworfen" — und damit war ein Anbieter, der seit
      // Tagen nichts mehr liefert, von einem gesunden nicht zu unterscheiden.
      // Genau so blieb ein Kalender-Ausfall zwoelf Tage unbemerkt.
      //
      // Die Zahl kommt jetzt vom Syncer selbst. Sie geht zusaetzlich an
      // merkeSyncSpur, das daraus meta.letzteLieferung fortschreibt — den
      // einzigen Wert, der "seit wann kommt nichts mehr" beantworten kann.
      // Garmin offiziell schreibt sie auch selbst: dort wird nichts abgerufen,
      // "keine neuen Daten" bei jedem Takt klaenge nach einem Ausfall.
      if (!EIGENE_SYNC_SPUR.has(conn.provider as ConnectionProvider) && !(provider === "garmin" && istOffiziell(conn))) {
        await merkeSyncSpur(
          userId,
          conn.provider as ConnectionProvider,
          [{ name: "Abruf", ergebnis: gespeichert > 0 ? `${gespeichert} Datensätze` : "keine neuen Daten" }],
          gespeichert,
        );
      }
    } catch (err) {
      // Auch ein geworfener Durchgang ZAEHLT als Versuch: Garmin wirft z.B. bei
      // einem reinen Gesundheitsdaten-Teilfehler, obwohl Aktivitaeten bereits
      // gespeichert wurden — die Rueckmeldung soll das nicht verpassen.
      attemptedAny = true;
      const text = fehlerText(err);
      errors.push(`${conn.provider}: ${text}`);
      // ── STRAVAS KONTINGENT IST ERSCHOEPFT ────────────────────────────────
      //
      // Bis hierher wurde StravaLimitError NIRGENDS erkannt (die Klasse gibt es
      // seit jeher, aber kein einziges catch prueft darauf). Die Folge: jeder
      // weitere Athlet dieses Ticks laeuft in denselben 429, und der naechste
      // Tick zehn Minuten spaeter wieder.
      //
      // Anwendungsweit vermerkt, weil das Kontingent anwendungsweit gilt —
      // "alle warten bis zum naechsten Fenster", nicht "bei diesem Athleten
      // stimmt etwas nicht". Der Verteiler liest die Zeile und laesst Strava
      // dann ganz aus. Abgelehnte 429-Antworten zaehlen bei Strava NICHT gegen
      // das Kontingent, ein Wiederversuch nach der Pause ist also unbedenklich.
      if (err instanceof StravaLimitError) {
        await merkePuls("sperre-strava", text.slice(0, 200));
      }
      // Ein Fehlschlag MUSS eine Spur hinterlassen — auch (und gerade) wenn
      // der Anbieter eine eigene schreibt, denn wirft er, bevor er dazu kommt,
      // gaebe es sonst gar keine. `last_synced_at` taugt als Beleg nicht: es
      // wird teils VOR dem gesammelten Wurf gesetzt, ein gescheiterter Lauf
      // sieht dort also aus wie ein erfolgreicher.
      await merkeSyncSpur(userId, conn.provider as ConnectionProvider, [
        { name: "Abruf", ergebnis: text.slice(0, 200), fehler: true },
      ]);
    }
  }

  if (attemptedAny) {
    // Leere Leistungsschwellen auffüllen, solange der Athlet keine eigenen
    // gesetzt hat. Ohne sie rechnet die Trainingslast mit einem pauschalen
    // Ersatzfaktor und Uhr-Workouts bekommen keine Pulsziele — und niemand
    // kennt seine LTHR auswendig. Überschreibt NIE einen eigenen Wert.
    try {
      await fuelleSchwellenAuf(userId);
    } catch (err) {
      console.error("Schwellenwerte konnten nicht bestimmt werden:", err);
    }

    // Die Zeile in der Strava-Beschreibung nach dem Training — nur, wer
    // Strava verbunden hat. Vor der Rueckmeldung, weil sie kein Modell
    // braucht; wirft nie (lib/stravaBeschreibungAblauf.ts).
    if (connections.some((c) => c.provider === "strava")) {
      await schreibeStravaBeschreibungen(userId);
    }
  }

  // Fehler hier dürfen den Sync selbst nicht als fehlgeschlagen markieren
  // — frische Aktivitäten sind wichtiger als die proaktive Rückmeldung.
  // sendPostWorkoutFeedback prüft selbst, ob es überhaupt neue,
  // unkommentierte Aktivitäten gibt — ein Aufruf ohne solche ist billig
  // (ein leerer Query) und schadet nicht.
  //
  // Auch OHNE Abruf in diesem Takt, wenn eine Einheit noch wartet (R-132): sie
  // kam per Webhook oder Sync-App, und der naechste Abruf laege Stunden weg.
  try {
    if (attemptedAny || (await wartetEineEinheit(userId))) await sendPostWorkoutFeedback(userId);
  } catch (err) {
    console.error("Post-Workout-Feedback fehlgeschlagen:", err);
  }

  return { synced, errors };
}

/**
 * Bestimmt fehlende Leistungsschwellen und speichert sie. Nur Lücken werden
 * gefüllt — was der Athlet selbst eingetragen hat, bleibt unangetastet.
 */
async function fuelleSchwellenAuf(userId: string): Promise<void> {
  const profile = await getAthleteProfile(userId);
  const s = profile.performanceSettings;
  // Nichts zu tun, wenn schon alles gesetzt ist, was ergaenzeSchwellen fuellen
  // kann.
  //
  // REPARIERT: Die Abbruchbedingung prüfte früher nur lthrRun UND
  // thresholdPaceMinPerKm. Genau diese beiden setzt aber uebernehmeSchwellenwerte
  // (lib/garminMetrics.ts) bei JEDEM Garmin-Sync aus Garmins eigenen Werten —
  // der Rest dieser Funktion lief damit praktisch nie, und lthrRide blieb bei
  // jedem Garmin-Nutzer dauerhaft leer, obwohl er sich aus den Ausfahrten
  // schätzen lässt. Ohne lthrRide rechnet die Trainingslast für Radeinheiten
  // mit dem pauschalen Ersatzfaktor.
  if (
    s?.lthrRun != null &&
    s?.lthrRide != null &&
    s?.thresholdPaceMinPerKm != null &&
    s?.ftpWatts != null
  ) {
    return;
  }

  // LAST_ZEILEN wie ueberall: hier entsteht zwar keine Lastreihe, aber es ist
  // dasselbe Historienfenster — und fuer eine Schwellenwert-Schaetzung sind mehr
  // Einheiten besser, nicht schlechter. Laeuft ohnehin nur, wenn eine Schwelle
  // fehlt.
  const [roh, quellenReihenfolge] = await Promise.all([getActivities(userId, LAST_ZEILEN), getSourceOrder(userId)]);
  const activities = mergeDuplicateActivities(roh, quellenReihenfolge);
  // Garmins Profil NUR befragen, wenn davon überhaupt noch etwas fehlen kann:
  // es liefert lthrRun, Schwellenpace und FTP. Sind die drei bereits belegt
  // (in der Regel, weil der Schnappschuss sie gerade übernommen hat), wäre das
  // eine Anfrage an Garmins inoffizielle Schnittstelle für nichts — und die
  // fehlende lthrRide kommt ohnehin nur aus der Schätzung darunter.
  const garminKannHelfen = s?.lthrRun == null || s?.thresholdPaceMinPerKm == null || s?.ftpWatts == null;
  // Nur ueber den alten Weg: offiziell lassen sich die Schwellen nicht
  // abfragen, sie kommen mit der Aufzeichnung (lib/garminPush.ts).
  const garminConn = garminKannHelfen ? await getConnection(userId, "garmin") : null;
  const hatGarmin = garminConn?.accessTokenEnc != null && !istOffiziell(garminConn);

  const schaetzung = await bestimmeSchwellen(
    activities,
    hatGarmin
      ? async () => {
          const { garminRawGet } = await import("./garminConnect");
          return garminRawGet(userId, "/userprofile-service/userprofile/user-settings");
        }
      : undefined,
  );
  if (!schaetzung) return;
  // ── AUS DEM STAND IM MOMENT DES SCHREIBENS ──────────────────────────────
  //
  // Bis zum 17.10.2026 rechnete ergaenzeSchwellen aus `s` — dem Profil von
  // VOR der Garmin-Abfrage — und schrieb die ganzen performance_settings
  // daraus zurueck. Der Sync laeuft im Hintergrund, waehrend der Athlet
  // chattet: was der Coach (update_performance_settings), das Formular auf
  // /analytics oder der Garmin-Abgleich in dieser Zeit gesetzt hatte, war
  // danach wieder weg. Jetzt fuellt ergaenzeSchwellen die Luecken des
  // gesperrten, aktuellen Stands; `s` entscheidet nur noch, ob sich die
  // Schaetzung ueberhaupt lohnt.
  await aendereLeistungsschwellen(userId, (bisher) => {
    const { settings, veraendert } = ergaenzeSchwellen(bisher, schaetzung);
    return veraendert ? settings : null;
  });
}

type CoachableActivity = {
  id: string;
  title: string;
  date: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  /** Gemessene Kalorien (activities.calories) — quellen-agnostisch, siehe db/schema.ts. */
  calories?: number | null;
  /** Hoehenmeter (activities.elevation_gain_m) — quellen-agnostisch, wie calories. */
  elevationGainM?: number | null;
  /** … und bergab: nach einem Tag auf der Piste zaehlt die Abfahrt (lib/pistentag.ts). */
  elevationLossM?: number | null;
  /** Die aufgezeichnete Strecke — Begruendung fuers Ergaenzen im Merge unten. */
  route?: unknown;
  garminDetail?: GarminActivityDetail | null;
  workoutSeries?: WorkoutVerlauf | null;
  avgWatts?: number | null;
  normalizedWatts?: number | null;
  maxWatts?: number | null;
  deviceWatts?: boolean | null;
  source: string;
};

// Für die Einordnung zählt die GERÄTE-Aufzeichnung: Titel, Sportart und Dauer
// kommen von der Uhr, nicht von der Weiterleitung. Einzelne Kennzahlen, die
// dort fehlen (Garmin liefert Ø-Puls nur beim Detail-Abruf, siehe
// garminConnect.ts), werden aus der Zweitquelle ergänzt, statt die ganze
// Zeile zu verwerfen — vorher gewann pauschal die Zeile MIT Puls, also fast
// immer Strava, was der Geräte-zuerst-Regel widersprach.
//
// Die Reihenfolge ist dieselbe wie überall sonst (lib/sourcePriority.ts);
// die frühere eigene Liste hier kannte "Manuell" gar nicht, eine von Hand
// erfasste Einheit landete also auf dem letzten Rang.
export function mergeGroupForCoaching<T extends CoachableActivity>(activities: T[], order?: string[]): T {
  // DIESELBE FUEHRUNG WIE IN DER APP (ordneEinheit, lib/analyticsShaping.ts):
  // die Quelle des Athleten, aber nie ein Stummel. Dauer, Puls und Weg, die der
  // Coach nach dem Training nennt, sind damit die der Zeile, die auch Dashboard
  // und /analytics zeigen — sonst steht im Chat eine andere Zahl als in der App.
  const sorted = ordneEinheit(activities, mitManuell(order ?? DEFAULT_SOURCE_PRIORITY));
  const base = { ...sorted[0] };
  // Messwerte kommen vom Geraet, auch wenn die manuelle Zeile fuehrt — wie in
  // mergeDuplicateActivities. Vorher nannte die Rueckmeldung die von Hand
  // geschaetzten "ca. 45 Min", die App die gemessenen 52.
  const geraet = sorted.find((a) => a.source !== MANUAL_SOURCE);
  if (base.source === MANUAL_SOURCE && geraet) {
    if (geraet.distanceKm > 0) base.distanceKm = geraet.distanceKm;
    if (geraet.durationMin > 0) base.durationMin = geraet.durationMin;
  }
  for (const other of sorted.slice(1)) {
    if (base.avgHr == null && other.avgHr != null) base.avgHr = other.avgHr;
    if (base.avgPaceMinPerKm == null && other.avgPaceMinPerKm != null) base.avgPaceMinPerKm = other.avgPaceMinPerKm;
    if ((base.distanceKm <= 0 && other.distanceKm > 0) || wegFehlt(base.distanceKm, other.distanceKm)) base.distanceKm = other.distanceKm;
    if (base.durationMin <= 0 && other.durationMin > 0) base.durationMin = other.durationMin;
    // Kalorien liegen meist nur auf der Strava-Zeile (Detailabruf), die Basis
    // ist aber die Garmin-Zeile — ergänzen, wie beim Puls.
    if (base.calories == null && other.calories != null) base.calories = other.calories;
    // Hoehenmeter ebenso: bei Garmin vorn liegen sie oft nur auf der
    // Strava-Zeile (Garmin traegt sie erst nach dem Detailabruf).
    if (base.elevationGainM == null && other.elevationGainM != null) base.elevationGainM = other.elevationGainM;
    // Aufzeichnung und Leistung wie in der App (mergeDuplicateActivities): fuehrt
    // eine Zeile ohne Runden und Watt, sah der Coach die der anderen Quelle nicht.
    const detail = reicheresDetail(base.garminDetail, other.garminDetail);
    if (detail !== base.garminDetail) base.garminDetail = detail;
    if (!base.workoutSeries && other.workoutSeries) base.workoutSeries = other.workoutSeries;
    ergaenzeLeistung(base, other);
    // Die Strecke ebenso: sie liegt je Quelle getrennt vor, und das
    // Telegram-Bild unten liest sie von der Basis. Eine LEERE Route zaehlt
    // nicht als Wert — sonst verdeckt ein Indoor-Befund der einen Quelle die
    // echte Spur der anderen (siehe hatSpur in lib/route.ts).
    if (!hatSpur(base.route) && hatSpur(other.route)) base.route = other.route;
  }
  return base;
}

// Stellt für die Post-Workout-Rückmeldung ALLE relevanten Daten der Einheit
// zusammen — vorher gingen nur Titel/Distanz/Dauer/Puls mit, sodass der Coach
// weder Pace noch Tagesform noch den Soll-Ist-Vergleich zum Plan kannte und
// entsprechend allgemein bleiben musste.
// Exportiert als Test-Naht: der Faktenblock ist das, was der Athlet nach
// dem Training zu lesen bekommt — er gehoert geprueft, ohne dafuer einen
// Modellaufruf zu brauchen.
export function describeCompletedWorkout(
  activity: {
    title: string;
    date: string;
    type: string;
    distanceKm: number;
    durationMin: number;
    avgHr: number | null;
    avgPaceMinPerKm: number | null;
    rpe?: number | null;
    /** Woher das RPE stammt (lib/rpePruefung.ts). */
    rpeSource?: string | null;
    feeling?: string | null;
    calories?: number | null;
    garminDetail?: GarminActivityDetail | null;
    /** MX-Messwerte (R-55/R-56) — Griffkraft, RPE-Subscores, Baustein. */
    mxMessung?: MxMessung | null;
    /** Ortszeit in den Ziffern (activities.startedAt), textlich gelesen. */
    startedAt?: string | null;
    workoutSeries?: WorkoutVerlauf | null;
  } & WerteEinheit,
  sources: string[],
  healthDays: HealthMetric[],
  plan: PlanDay[],
  settings: PerformanceSettings | null = null,
  /** Seine bisherigen Einheiten, je Einheit EINE Zeile, die neuesten zuerst: daran misst sich die Laufdynamik. */
  bisher: readonly VergleichsEinheit[] = [],
): string {
  // Ohne "gerade" seit dem 20.12.2026: die Rueckmeldung kommt auch fuer eine
  // Einheit, die Stunden spaeter ankommt. Ob sie gerade vorbei ist, sagt der
  // Satz aus lib/nachEinheitZeitpunkt.ts, und dafuer steht hier die Startzeit.
  const startUhr = ortszeitAusStempel(activity.startedAt);
  const lines: string[] = [
    `Der Athlet hat folgendes Training absolviert (Quelle: ${sources.join("/")}):`,
    `- Titel: ${activity.title} (${activity.type})`,
    `- Datum: ${activity.date}${startUhr ? `, Start ${startUhr} Uhr` : ""}`,
  ];
  if (activity.distanceKm > 0) lines.push(`- Distanz: ${activity.distanceKm} km`);
  if (activity.durationMin > 0) lines.push(`- Dauer: ${activity.durationMin} Min`);
  if (activity.avgHr) lines.push(`- Ø Puls: ${activity.avgHr} bpm`);
  // Gemessen vom Gerät (activities.calories, seit Migration 0091 auch für
  // Strava) — die Zahl, an der der Coach das Fueling nach der Einheit
  // festmacht. Vorher kannte er sie nur bei Garmin, und dort nur im jsonb.
  if (activity.calories != null && activity.calories > 0) lines.push(`- Energieumsatz laut Aufzeichnung: ${Math.round(activity.calories)} kcal`);
  // Selbsteinschaetzung von der Uhr (seit 30.08. aus der Vollansicht gelesen):
  // steht sie hier, ist die RPE-Frage am Ende der Nachricht schon beantwortet
  // — der Prompt sagt dem Modell dann, sie aufzugreifen statt erneut zu fragen.
  if (activity.rpe != null) {
    const wo =
      activity.rpeSource === "app"
        ? "Anstrengung, ueber eine KI-App eingetragen"
        : vonIhmGenannt(activity.rpeSource) && activity.rpeSource !== "uhr"
          ? "Selbsteinschaetzung, schon genannt"
          : "Selbsteinschaetzung auf der Uhr";
    // Passt die Zahl nicht zum Puls (R-130), fragt der CODE unter der Nachricht einmal nach. Sonst
    // wird aus einem Fehlgriff auf der Uhr «hoechste Anstrengung» nach einem lockeren Lauf (F-17).
    const offen = rpeOffen(activity, settings);
    lines.push(
      offen
        ? `- ${wo}: RPE ${activity.rpe}/10, UNBESTAETIGT: sie ${rpeUnpassendText(offen)}. Nicht aufgreifen, nichts daraus ableiten und nicht selbst danach fragen: die Rueckfrage mit der Skala steht automatisch unter deiner Nachricht.`
        : `- ${wo}: RPE ${activity.rpe}/10${activity.feeling ? `, Gefuehl "${activity.feeling}"` : ""}`,
    );
  }

  // Pace notfalls selbst ausrechnen: Garmin-Aktivitäten liefern sie beim
  // Sync bewusst nicht mit (siehe garminConnect.ts), sie ist aber genau die
  // Zahl, an der der Coach die Intensität festmacht.
  const pace = activity.avgPaceMinPerKm ?? (activity.distanceKm > 0 && activity.durationMin > 0 ? activity.durationMin / activity.distanceKm : null);
  if (pace) {
    // formatTempo statt formatPace: die Einheit haengt an der Sportart.
    // Hier entstand der vom Athleten gemeldete Fehler — fuer eine Radfahrt
    // ging "- Ø Pace: 2:40/km" raus, obwohl 22.5 km/h gemeint waren, und das
    // Modell machte daraus "55 Km/h Schnitt bei 2:40/km Pace" (die 55 waren
    // die Dauer in Minuten). Siehe formatTempo in lib/analyticsShaping.ts.
    lines.push(`- ${tempoMitLabel(pace, activity.type)}${activity.avgPaceMinPerKm == null ? " (aus Distanz/Dauer berechnet)" : ""}`);
  }

  // Garmins eigenes Urteil zur Einheit (Trainingseffekt, Max-Puls, Hoehenmeter,
  // Hitze): warum eine Einheit schneller oder langsamer war, als Distanz und
  // Dauer vermuten lassen.
  const urteil = renderEinheitUrteil(activity.garminDetail, activity);
  if (urteil) lines.push(urteil);
  // ALLE Messwerte der Aufzeichnung (lib/einheitWerte.ts): hier hat er kein
  // Werkzeug zum Nachsehen. Bis zum 24.12.2026 fehlten Schrittfrequenz,
  // Laufdynamik und sogar die Watt.
  const werte = werteZeilen(activity);
  if (werte.length > 0) {
    const vergleich = vergleichText(activity, bisher);
    lines.push(
      "- Alles, was sonst noch gemessen wurde. Es erklaert die Einheit, zaehl es nicht auf:",
      ...[...werte, vergleich, brauchtOhneSoll(activity.garminDetail) ? OHNE_SOLL : ""].filter(Boolean).map((z) => `  - ${z}`),
    );
  }
  // Die Runden DIESER Einheit — der Soll-Ist-Abgleich eines Intervalltrainings
  // gehoert in die Bewertung, nicht nur in die Datenbank (siehe renderRunden).
  const runden = renderRunden(activity.garminDetail, activity.type, undefined, true);
  // Ohne Runden zeigt nur der Verlauf, ob es hinten hinaus schwer wurde.
  const verlauf = runden ? "" : verlaufText(activity, " | ");
  if (verlauf) lines.push(`- ${verlauf}`);
  if (runden) {
    lines.push(runden);
    // R-132 (23.12.2026): bei 6 x 1000 m sagt der Schnitt der ganzen Einheit
    // nichts ueber die Vorgabe — Einlaufen und Pausen stecken darin.
    lines.push("- Soll-Ist: Vorgaben fuer Tempo, Puls oder Watt an den Runden der Belastung pruefen, nicht am Ø der ganzen Einheit.");
  }

  // ── MX: Runden-Kennzahlen, Griffkraft und Muster (R-56/R-57) ─────────────
  //
  // Nur fuer MX-Aufzeichnungen: die Sportart der Uhr geht vor dem Titel, sonst liest sich eine
  // Radfahrt «Harte Intervalle – MX-Ersatz» wie Motos. Ein Laeufer bekommt stattdessen das Decoupling
  // (R-19) aus lib/execution.ts — beide messen dasselbe Prinzip, aber auf
  // verschiedenen Groessen, und beide nebeneinander waeren zwei Urteile
  // ueber dieselbe Einheit.
  if (istMxAufzeichnung(activity.type, activity.title)) {
    const k = rundenKennzahlen(activity.garminDetail?.runden);
    if (k) lines.push(`- Runden-Kennzahlen (16.4.8): ${k.text}`);

    const grip = werteGripAus(activity.mxMessung);
    if (grip) lines.push(`- Griffkraft (16.4.6): ${grip.text}`);

    const subscores = [
      activity.mxMessung?.cardioRpe != null ? `Cardio ${activity.mxMessung.cardioRpe}/10` : null,
      activity.mxMessung?.armRpe != null ? `Arme ${activity.mxMessung.armRpe}/10` : null,
      activity.mxMessung?.mentalRpe != null ? `mental ${activity.mxMessung.mentalRpe}/10` : null,
    ].filter(Boolean);
    if (subscores.length > 0) {
      lines.push(`- Eigene Teilbewertung: ${subscores.join(', ')} (getrennt vom Gesamt-RPE, nur Beschreibung)`);
    }
    if (activity.mxMessung?.baustein) {
      lines.push(`- Gefahrener Baustein: ${activity.mxMessung.baustein} (16.4.7)`);
    }

    // Das Muster entsteht erst aus der Kombination — deshalb hier und nicht
    // in drei getrennten Zeilen.
    const muster = erkenneMuster({
      lapDecayPct: k?.lapDecayPct ?? null,
      gripDecayPct: grip ? Math.max(grip.decayLinks ?? 0, grip.decayRechts ?? 0) || null : null,
      pulsDriftBpm: pulsDrift(activity.garminDetail?.runden),
    });
    if (muster.text) {
      lines.push(`- Muster (16.4.8): ${muster.text}`);
      lines.push(`- ${MX_GUARDRAILS}`);
    }
  }

  const dayHealth = healthDays.find((h) => h.date === activity.date);
  if (dayHealth) {
    lines.push(
      `- Nacht davor (${activity.date}): Schlaf ${dayHealth.sleepHours ?? "?"}h, Ruhepuls ${dayHealth.restingHr ?? "?"}, HRV ${dayHealth.hrv ?? "?"}`,
    );
  }

  // ALLE Einheiten des Tages (8.4) — bei einem AM/PM-Tag ist die Frage "war
  // das die geplante Einheit?" sonst nicht beantwortbar, und der Coach
  // gratulierte womöglich zur erledigten Morgeneinheit, während die abendliche
  // noch aussteht.
  const geplantText = einheitenText(plan, activity.date);
  lines.push(
    geplantText
      ? `- Geplant war an diesem Tag: ${geplantText}`
      : "- Für diesen Tag lag kein Eintrag im Trainingsplan vor.",
  );
  return lines.join("\n");
}

/**
 * Die Bausteine des Post-Training-Berichts (5.12), die weder
 * `describeCompletedWorkout` noch die Decision Engine liefern.
 *
 * Bewusst hier und nicht in `lib/engines/decision.ts`: die Rehydration braucht
 * einen Wetterabgleich und damit einen `await`. Die Decision Engine ist eine
 * reine, synchrone Funktion — das ist genau der Grund, warum sie ohne
 * Datenbank und ohne Netz testbar ist, und das soll so bleiben.
 */
async function postWorkoutZusatz(p: {
  primary: {
    title: string;
    date: string;
    type: string;
    distanceKm: number;
    durationMin: number;
    avgHr: number | null;
    rpe?: number | null;
    elevationGainM?: number | null;
    elevationLossM?: number | null;
  };
  detail: GarminActivityDetail | null;
  state: AthleteState;
  profile: AthleteState["profile"];
  /** Wie lange die Einheit her ist (lib/nachEinheitZeitpunkt.ts). */
  zeitpunkt: ZeitpunktNachEinheit;
  /** Das heutige Rennen ist schon aufgezeichnet (R-155). */
  rennenGelaufen: boolean;
}): Promise<{ fakten: string[]; essen: boolean }> {
  const { primary, detail, state, profile } = p;
  const zusatz: string[] = [];

  // ── Kern-Trainingsdaten (5.12: "primaerer Berichtsinhalt, nicht optional")
  // Dieselbe Zahl steht im Bild danach (lib/einheitBildDaten.ts).
  const tss = belastungDerEinheit({ ...primary, garminDetail: detail }, profile.performanceSettings);
  const kern: string[] = [];
  if (tss > 0) kern.push(`Belastung ${tss} TSS`);
  if (detail?.maxHr) kern.push(`Max-Puls ${detail.maxHr} bpm`);
  // Spalte vor Detail: bei einem reinen Strava-Konto gibt es kein Detail,
  // die Hoehenmeter stehen nur in der Spalte.
  const hoehe = hoehenText({ ...primary, garminDetail: detail }, 100);
  if (hoehe) kern.push(hoehe);
  const golf = istGolf(primary);
  if (kern.length > 0 && !golf) kern.push("das ist der Hauptteil deiner Nachricht");
  if (kern.length > 0) zusatz.push(`Kerndaten dieser Einheit: ${kern.join(", ")}.`);
  if (istPistentag(primary)) zusatz.push(pistentagFakt(primary.durationMin, detail?.zonenMinuten));
  if (golf) zusatz.push(GOLF_FAKT);

  // ── HRV-Trend statt Rohwert (5.12) ────────────────────────────────────────
  //
  // Der Rohwert von heute steht schon in den Fakten. Was fehlte, ist die
  // Richtung — und nur die ist eine Aussage: ein HRV von 42 heisst fuer sich
  // genommen gar nichts, "seit vier Tagen unter deinem Schnitt" sehr wohl.
  const hrvReihe = state.healthDays.filter((h) => h.hrv != null).slice(0, 30);
  if (hrvReihe.length >= 10) {
    const werte = hrvReihe.map((h) => h.hrv as number);
    const jung = werte.slice(0, 3);
    const alt = werte.slice(3);
    const m = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
    const basis = m(alt);
    if (basis > 0) {
      const pct = Math.round(((m(jung) - basis) / basis) * 100);
      if (Math.abs(pct) >= 5) {
        zusatz.push(
          `HRV-Trend: die letzten drei Tage liegen ${Math.abs(pct)} % ${pct < 0 ? "unter" : "ueber"} seinem Schnitt der Wochen davor.`,
        );
      }
    }
  }

  // ── R-40 / 5.7.2: Morgensignal und Puls-Verhalten gegeneinander ───────────
  const morgen = state.healthDays.find((h) => h.date === primary.date);
  // bestaetigt statt active: R-40 meldet ein KONVERGENTES Ermuedungssignal
  // ("spricht fuer die heutige Reduktion"). Bei einer Athletin ohne
  // Zweitsignal gab es keine Reduktion, und RF-01.4 untersagt ausdruecklich,
  // einen lutealen HRV-Abfall als Uebermuedung zu kommunizieren.
  const hrvSignal = state.overload.signals.find((s) => s.key === "hrv")?.bestaetigt ?? false;
  const rhrSignal = state.overload.signals.find((s) => s.key === "rhr")?.bestaetigt ?? false;
  if (morgen && hrvSignal && rhrSignal) {
    const befund = autonomBefundNachEinheit({
      einheit: { ...primary, garminDetail: detail },
      bisher: state.activities,
      settings: profile.performanceSettings ?? null,
    });
    if (befund) zusatz.push(befund.text);
  }

  // ── Gehoeren Essen und Trinken in diese Nachricht? (lib/essensvorschlag.ts)
  //
  // Bis zum 30.10. stand hier immer die Trinkmenge, und die Anweisung
  // verlangte "genau einen praktischen Hinweis (Essen, Trinken, Dehnen,
  // Schlaf)" — fast jede Nachricht nach dem Training sagte, was er jetzt
  // trinken und essen soll, auch nach 43 Minuten lockerem Rad.
  const ernaehrung = golf ? { ja: false, grund: "eine Runde Golf gilt wie ein Spaziergang" } : ernaehrungNachEinheit({
    dauerMin: primary.durationMin,
    heute: (state.sicht?.plan ?? []).filter((d) => d.date === primary.date),
    // Ein Spiel am Abend steht nicht als Planzeile, sondern in `races`.
    wettkampfHeute: (state.races ?? []).filter((r) => r.date === primary.date && r.kind !== "trainingslager" && !r.cancelledAt).length > (p.rennenGelaufen ? 1 : 0),
    // Seine Einstellung auf /coach: nur "Wenn es zaehlt" spricht hier Essen an.
    stufe: profile.essenHinweise,
    // Liegt die Einheit Stunden zurueck (seit dem 20.12.2026 ohne Nachtruhe
    // auch der Morgenlauf, der um 23:40 ankommt), ist "jetzt" vorbei.
    zeitpunkt: p.zeitpunkt,
    besprochen: essenBesprochen(state.verlauf, new Date()),
  });
  zusatz.push(`Essen/Trinken jetzt: ${ernaehrung.ja ? "ansprechen" : "weglassen"} (${ernaehrung.grund}).`);
  if (!ernaehrung.ja) return { fakten: zusatz, essen: false };

  // ── Rehydration fuer GENAU DIESE Einheit (5.12/14.2.1) ────────────────────
  try {
    const bedingung = await bedingungFuerSession({
      detail,
      datum: primary.date,
      city: profile.city,
      // Auch die Plattformnamen im Titel ("Zwift - 34_26-4") zaehlen: eine
      // Rollentrainer-Fahrt als Aussenfahrt waere beim Fluessigkeitsbedarf genau
      // der falsche Weg herum — drinnen fehlt der Fahrtwind, der Schweissverlust
      // ist HOEHER. Seit dem 23.12.2026 EIN Muster fuer alle (lib/wetterPlausibel.ts).
      indoor: istDrinnen(primary.type, primary.title),
    });
    const reh = renderRehydration(primary.durationMin, bedingung);
    // Will er keine Trinkmengen lesen (R-136), bekommt der Schreiber auch keine.
    if (reh && !profile.textVorlieben?.includes("trinkmengen")) zusatz.push(reh);
  } catch {
    // Ein nicht erreichbarer Wetterdienst darf die Nachricht nicht verhindern.
  }

  return { fakten: zusatz, essen: true };
}

// Nach jedem Sync: für neue, noch nicht kommentierte Aktivitäten der letzten
// 2 Tage generiert der Coach von sich aus eine kurze Einordnung (Bezug zu
// Ziel/Plan, worauf jetzt zu achten ist — Ernährung, Flüssigkeit, Dehnen).
// Wird per Telegram/WhatsApp verschickt, falls verbunden, UND immer als
// Coach-Nachricht gespeichert, damit sie auch im Web-Chat sichtbar ist.
//
// ── KEINE NACHTRUHE fuer die Rueckmeldung nach dem Training (seit 20.12.2026)
//
// Bis dahin ging ab 22 Uhr und vor 6 Uhr (Ortszeit) keine raus. Grund war ein
// Sync um 23:40, der "stark gelaufen gerade — trink jetzt was" fuer einen Lauf
// von morgens um sieben erzeugte. Fynn, 20.12.2026: "Rückmeldung zum Training
// soll eigentlich immer durch, aber nur das" — eine Einheit am spaeten Abend
// blieb bis zum Morgen ohne Antwort. Alle anderen ungefragten Nachrichten
// behalten ihre Nachtruhe (Morgengruss, Alarm, Screening, geplante
// Nachrichten in lib/scheduleTool.ts).
//
// Der Fehler von damals ist seither inhaltlich behoben statt verdeckt: das
// Modell erfaehrt, wann die Einheit endete, und der Hinweis zu Essen und
// Trinken "jetzt" faellt bei einer alten Einheit weg
// (lib/nachEinheitZeitpunkt.ts).

/**
 * Hoechstens so viele Rueckmeldungen pro Lauf.
 *
 * Begrenzt die Modellaufrufe EINER Cron-Invocation. Der naechste Tick kommt in
 * 10 Minuten und das Rueckblickfenster ist zwei Tage breit — es geht nichts
 * verloren, es verschiebt sich nur. Siehe die Begruendung an der Schleife.
 */
const POSTWORKOUT_MAX_PRO_LAUF = 2;

// Eigene Spur: laeuft aus Cron, Webhook oder einem after() heraus und darf
// nicht das Budget einer Chat-Nachricht aufbrauchen, zu der er nicht gehoert.
/**
 * Welche Spur der Gruppe ins Telegram-Bild kommt.
 *
 * Dieselbe Einheit liegt oft zweimal vor — die Garmin-Aufzeichnung und die
 * Kopie, die Strava daraus macht. Beide bekommen ihre Spur zu verschiedenen
 * Zeitpunkten, denn sie stammt aus je einem eigenen Detail-Abruf.
 *
 * DIE PRIMAERE GEWINNT, auch wenn sie weniger Punkte hat: das ist dieselbe
 * Quellen-Priorität, nach der sich der Rest der Nachricht richtet (Garmin vor
 * Strava, gemessen 394 Punkte gegen 226) — zwei verschiedene Rangfolgen in
 * einer Nachricht waeren schlimmer als ein paar Punkte weniger.
 *
 * Fehlt sie, ist die DICHTESTE aus der Gruppe besser als gar kein Bild. Genau
 * dieser Fall trat live auf: der Detail-Abruf der Garmin-Zeile war noch nicht
 * durch, die Strava-Kopie kam eine Minute spaeter mit ihrer eigenen Spur.
 *
 * Reine Funktion, damit ein Test sie ausfuehren kann statt den Quelltext zu
 * lesen.
 */
export function waehleSpurFuerBild(
  primaryId: string,
  gruppenIds: string[],
  routen: Map<string, Route>,
): Route | undefined {
  const eigene = routen.get(primaryId);
  if (eigene) return eigene;
  let beste: Route | undefined;
  for (const id of gruppenIds) {
    const r = routen.get(id);
    if (r && (!beste || r.punkte > beste.punkte)) beste = r;
  }
  return beste;
}

/** So lange darf die Aufzeichnung nach der Einheit noch kommen. */
const AUFZEICHNUNG_GEDULD_MS = 15 * 60 * 1000;

/**
 * Offiziell mit Garmin verbunden, kommen Einheit und Aufzeichnung einzeln an —
 * meist Sekunden auseinander. Faellt der Takt genau dazwischen, schriebe der
 * Coach ueber ein Training ohne Runden, Zonen und Anstrengung. Dann wartet er
 * auf den naechsten Lauf; die Aufzeichnung loest ihn selbst aus.
 */
export async function wartetAufAufzeichnung(
  userId: string,
  einheiten: { source: string; garminDetailAt: Date | null; createdAt: Date }[],
): Promise<boolean> {
  const jung = einheiten.some(
    (a) => a.source === "Garmin" && a.garminDetailAt == null && Date.now() - new Date(a.createdAt).getTime() < AUFZEICHNUNG_GEDULD_MS,
  );
  return jung && istOffiziell(await getConnectionOhneToken(userId, "garmin"));
}

export async function sendPostWorkoutFeedback(userId: string): Promise<void> {
  return mitSpur({ quelle: "hintergrund", userId }, async () => {
    try {
      return await postWorkoutRueckmeldung(userId);
    } finally {
      spurAbschluss();
    }
  });
}

async function postWorkoutRueckmeldung(userId: string): Promise<void> {

  const { getAthleteProfile } = await import("./repo");
  const profilVorab = await getAthleteProfile(userId);

  // ── Einrichtung laeuft: keine Rueckmeldung ──────────────────────────────
  //
  // Die Geraete werden im ERSTEN Schritt der Einrichtung verbunden, der
  // Erst-Sync holt danach 90 Tage — genau in dem Moment, in dem der Athlet
  // die naechsten Fragen beantwortet. Ohne diese Sperre kommen dazwischen
  // Trainings-Rueckmeldungen (live: vier in dreissig Minuten, drei davon zu
  // Duplikaten). Und was WAEHREND der Einrichtung synchronisiert wurde, lag
  // schon da, als sie abgeschlossen wurde — dafuer gibt es auch danach keine
  // Nachricht mehr (nichtVor unten), sonst kaeme derselbe Schwall eine Stunde
  // spaeter. Dieselbe Sperre fuer alle anderen Kanaele: lib/proactive.ts.
  if (!profilVorab.coachIntroCompleted) return;

  // Keine Nachtruhe: siehe "KEINE NACHTRUHE" ueber POSTWORKOUT_MAX_PRO_LAUF.
  const uncoached = await getUncoachedRecentActivities(userId, 2, { nichtVor: profilVorab.setupCompletedAt });
  if (uncoached.length === 0) return;
  // Er hat eben geschrieben und noch keine Antwort: die Einheit bleibt offen, der naechste Takt
  // (hoechstens zehn Minuten) wertet sie aus. Warten geht hier schlecht: die Webhooks haben 60 s,
  // und der Modellaufruf kommt erst noch (R-140).
  if ((await antwortStehtAusMs(userId).catch(() => 0)) > 0) return;
  if (await wartetAufAufzeichnung(userId, uncoached)) return;
  // Fehlt noch eine Quelle, die solche Einheiten ueblicherweise liefert, wartet
  // die Auswertung auf den naechsten Lauf (R-132). Eine leere Aufzeichnung und
  // eine, die nur neu hereinkam, bekommen keine (R-153). Vor allem Teuren, und je
  // Einheit: die andere des Tages geht trotzdem durch (lib/auswertungReifAblauf.ts).
  const zurueckgestellt = await zurueckgestellteEinheiten(userId, uncoached, 2);
  if (uncoached.every((a) => zurueckgestellt.has(a.id))) return;

  // Vor dem Modellaufruf klaeren, ob die Rueckmeldung ueberhaupt jemanden
  // erreichen kann. Hier waere das besonders teuer: der Cron kommt alle 10
  // Minuten vorbei und schaut zwei Tage zurueck — ein fehlender Bot-Token
  // wuerde also dieselbe Aktivitaet bis zu ~290 Mal bezahlen lassen.
  const wege = await zustellwege(userId);
  if (!wege.moeglich) {
    console.warn(`Post-Workout für ${userId} übersprungen: ${wege.grund}`);
    return;
  }

  // Budget VOR jeder Reservierung — und hier besonders wichtig: dieser Pfad
  // laeuft in einer SCHLEIFE ueber alle unkommentierten Einheiten. Bei zehn
  // Trainings am Stueck waeren das zehn Aufrufe; die Sperre muss greifen,
  // bevor der erste davon bezahlt ist.
  const { darfProaktiv } = await import("./budget");
  const { routeFuerAthlet } = await import("./llm/modellWahl");
  const entscheid = await darfProaktiv(userId, "post-workout");
  if (!entscheid.erlaubt) {
    console.warn(`Post-Workout für ${userId} übersprungen: ${entscheid.nachricht}`);
    return;
  }
  // Eigene Aufgabe "nach-einheit" seit dem 20.12.2026: MiniMax M4 statt
  // V4.1 Flash, nach einer Blindprobe an 8 echten Einheiten (Begruendung an
  // MINIMAX in lib/llm/modelle.ts). Der Gate-Block bleibt trotzdem eine
  // Bitte ans Modell: im Wiederholungstest kuerzte MiniMax die Einheit mit
  // "Volumen -10 %" in 3 von 6 Laeufen, V4.1 Flash in 0 von 5.
  const routing = await routeFuerAthlet(userId, "nach-einheit", entscheid.budget, { fremdErlaubt: true });
  // Siehe lib/nutrition.ts — gleicher Review-Befund: Guard am gewaehlten Modell.
  const { schluesselVorhanden } = await import("./llm/aufruf");
  if (!schluesselVorhanden(routing.model)) return;

  const [
    { buildAthleteContext, coachSystemBlocks },
    repo,
    { getWeather, weatherToText },
  ] = await Promise.all([
    import("./coach"),
    import("./repo"),
    import("./weather"),
    // Telegram/WhatsApp werden hier NICHT mehr geladen — die Zustellung läuft
    // zentral über zustellen() weiter unten, für beide Zweige (mit und ohne
    // Modell) derselbe Weg.
  ]);

  // ── EINE Ladung fuer die ganze Phase ────────────────────────────────────
  //
  // Vorher lud dieser Pfad Profil, 500 Aktivitaeten, 60 Gesundheitstage,
  // Wettkaempfe, Gedaechtnis und Garmin-Schnappschuss selbst — und rief
  // weiter unten loadAthleteState, das exakt dieselben Zeilen ein zweites
  // Mal holte. Jetzt ist der Tresor-Zustand die einzige Ladung; die ROHE
  // Liste kommt aus engineState.rawActivities (buildAthleteContext gruppiert
  // selbst, und das Soll-Ist wird wie bisher aus der rohen Liste gerechnet).
  const engineState = await loadAthleteState(userId);
  const { rennserien, bestaetigteWochen, profile, rawActivities: activities, healthDays, krankheitsVorher, zyklusTage, races, memory, garmin, quellenReihenfolge } = engineState;
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil, gemeinsameTermine } = engineState.sicht;
  const adherence = await getPlanAdherence(userId, activities);
  // Der Plan im Kontext beginnt heute. Eine Einheit von gestern braucht ihre Planzeile trotzdem: sonst
  // hiess es «kein Eintrag im Trainingsplan», obwohl einer dastand, und gemessen wurde an nichts.
  const planMitVortagen: PlanDay[] = [...adherence.flatMap((a) => (a.einheit ? [a.einheit] : [])), ...plan];
  const weather = weatherToText(await getWeather(profile.city));
  // Kalender wie im Morgengruss — Kontext-Paritaet der proaktiven Pfade:
  // "heute Abend passt ein lockerer Lauf" ist eine andere Aussage, wenn dort
  // ein Termin steht. Entbehrlich, deshalb darf der Abruf einzeln scheitern.
  let kalender: Awaited<ReturnType<typeof import("./calendar/kontext").ladeKalenderFuerKontext>> = null;
  try {
    const { ladeKalenderFuerKontext } = await import("./calendar/kontext");
    kalender = await ladeKalenderFuerKontext(userId, profile.timezone);
  } catch (err) {
    console.error(`Post-Workout: Kalender fuer ${userId} nicht ladbar:`, err);
  }

  // Garmin lädt oft automatisch zu Strava hoch — dieselbe reale Einheit
  // landet dann als ZWEI Zeilen in activities (unterschiedliche Quelle).
  // Ohne Gruppierung bekäme der Athlet zwei fast identische Nachrichten für
  // ein einziges Training. Dieselbe Heuristik wie im Activity-Log auf
  // /analytics.
  //
  // Gruppiert wird über ALLE Aktivitäten der letzten Tage, nicht nur über die
  // unkommentierten: die zweite Quelle trifft regelmässig erst in einem
  // SPÄTEREN Sync ein (live belegt: Strava-Nachricht 16:50, Garmin-Kopie
  // derselben Ausfahrt 18:01). Zu dem Zeitpunkt ist die Erstquelle längst
  // kommentiert und wäre ohne diesen Abgleich gar nicht mehr sichtbar — die
  // Kopie hätte also erneut eine eigene Nachricht ausgelöst.
  //
  // Das breitere Fenster (3 Tage) dient NUR dem Abgleich. Ausgelöst wird eine
  // Nachricht weiterhin ausschliesslich durch eine Aktivität aus dem
  // ursprünglichen 2-Tage-Fenster — sonst würden ältere, absichtlich nie
  // kommentierte Einheiten nachträglich Nachrichten auslösen.
  const recentAll = await repo.getRecentActivitiesForDedup(userId, 3);
  const triggerIds = new Set(uncoached.map((a) => a.id));
  const alleEinheiten = groupLikelyDuplicateActivities(recentAll);
  const groups = alleEinheiten.filter(
    (g) => g.activities.some((a) => triggerIds.has(a.id)) && !g.activities.some((a) => zurueckgestellt.has(a.id)),
  );
  // Ohne mealsToday behauptet der Kontext-Block "Heute noch nichts erfasst",
  // obwohl Mahlzeiten vorliegen — in genau den proaktiven Kanaelen, die ueber
  // Essen und Erholung reden.
  const { mahlzeitenFenster, mealsToday } = engineState;
  const engineCfg = engineState.settings;
  const contextBlock = buildAthleteContext({ rennserien, bestaetigteWochen, profile, memory, garmin, eigenePrognose: engineState.eigenePrognose, activities, healthDays, krankheitsVorher, zyklusTage, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, gemeinsameTermine, adherence, weather, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday, geplant: engineState.geplant, mahlzeitenFenster, kalender });

  // Was zuletzt besprochen wurde — gehoert NICHT in den gecachten
  // Kontextblock darueber: der Verlauf aendert sich, und dieser Pfad laeuft
  // in einer Schleife, in der der Breakpoint tatsaechlich trifft.
  const verlaufBlock = renderProaktivVerlauf(jungerVerlauf(engineState.verlauf), profile.timezone);

  // Zustand für die Decision Engine. Rein gerechnet, kein Modellaufruf —
  // einmal für alle Gruppen dieses Durchlaufs.
  let mitModell = 0;

  for (const group of groups) {
    const pending = group.activities.filter((a) => a.coachNote == null);
    const alreadyCommented = group.activities.find((a) => a.coachNote != null);

    // Für diese reale Einheit ging schon eine Nachricht raus, es ist nur eine
    // weitere Quelle nachgetröpfelt: die neue Zeile bekommt dieselbe Notiz
    // (damit sie im Aktivitäts-Log nicht ohne Einordnung dasteht) — aber
    // KEINE zweite Nachricht.
    if (alreadyCommented) {
      for (const a of pending) await markActivityCoached(a.id, alreadyCommented.coachNote!);
      await merkeAusgewertet(userId, group.activities);
      continue;
    }

    // ── RENNTAG: EINE NACHRICHT, UND ZWAR ZUM RENNEN (R-155) ──────────────
    //
    // Ein- und Auslaufen zeichnet er getrennt auf. Dazu schreibt der Coach nichts Eigenes, nur einen
    // Vermerk; solange das Rennen fehlt, kommt das Einlaufen gar nicht erst hierher (zurueckgestellteEinheiten).
    // Fehlt es auch Stunden spaeter, fragt er einmal, wie es lief, ausser es war schon Thema.
    const datum = group.activities[0].date;
    const amTag = alleEinheiten
      .filter((g) => g.activities[0].date === datum && istTraining(g.activities))
      .map((g) => ({ gruppe: g, einheit: mergeGroupForCoaching(g.activities, quellenReihenfolge) }));
    const primary = amTag.find((x) => x.gruppe === group)?.einheit ?? mergeGroupForCoaching(group.activities, quellenReihenfolge);
    const geplantAmTag = einheitenAmTag(planMitVortagen, datum);
    const renntag = renntagStand({ datum, rennen: races, zeilen: geplantAmTag, athlet: renntagAthlet(profile), amTag: amTag.map((x) => x.einheit) });
    if (renntag?.nebenbei.includes(primary) && (renntag.teile.length > 0 || schonBesprochen(renntag, primary, engineState.verlauf, zeitzoneOderZurich(profile.timezone)))) {
      for (const a of pending) await markActivityCoached(a.id, drumherumVermerk(renntag));
      await merkeAusgewertet(userId, group.activities);
      continue;
    }

    // ── Obergrenze pro Lauf ──────────────────────────────────────────────
    //
    // BEWUSST HIER und nicht am Schleifenanfang: die Zweige darueber setzen
    // nur eine Notiz (die der Zweitquelle, den Vermerk am Renntag). Das kostet
    // keinen Modellaufruf und darf nie an einer Kostengrenze scheitern.
    //
    // Diese Schleife arbeitete alle offenen Gruppen sequenziell ab, je Gruppe
    // ein bis zwei Modellaufrufe. Der Aufruf liegt INNERHALB des gemessenen
    // Zeitbudgets des Cron-Laufs (app/api/cron/activity-check), dessen Messung
    // aber erst NACH dem ersten Durchgang greift. Ein Athlet mit drei bis vier
    // offenen Einheiten — Doppeltag plus nachgetroepfelte Zweitquelle — konnte
    // die Invocation damit mitten in bereits BEZAHLTEN Aufrufen abschneiden.
    // Ein harter Vercel-Abbruch umgeht jedes catch: das Geld ist weg, die
    // Nachricht kam nie an, und die Reservierung verfaellt erst nach 10 Min.
    //
    // Zwei pro Lauf reichen: der Cron kommt alle 10 Minuten wieder, und das
    // Rueckblickfenster ist zwei Tage breit. Was hier liegen bleibt, wird
    // aufgegriffen — nur eben im naechsten Tick statt im selben.
    if (mitModell >= POSTWORKOUT_MAX_PRO_LAUF) {
      console.log(
        `Post-Workout für ${userId}: Obergrenze von ${POSTWORKOUT_MAX_PRO_LAUF} erreicht — ` +
          `weitere Einheiten bleiben für den nächsten Lauf offen.`,
      );
      break;
    }

    // Atomar reservieren: laufen Dashboard-Aufruf, Cron und manueller Sync
    // gleichzeitig, gewinnt genau einer. Wer nichts bekommt, macht nichts —
    // sonst entstehen mehrere Nachrichten für dieselbe Einheit (live belegt:
    // sechs Nachrichten in neun Sekunden).
    const claimed = await repo.claimActivitiesForFeedback(pending.map((a) => a.id));
    if (claimed.length === 0) continue;
    // NUR DIE GANZE EINHEIT. Bekommt dieser Lauf nur einen Teil der Zeilen,
    // haelt ein anderer Lauf den Rest — er schreibt gerade die Rueckmeldung zu
    // derselben Einheit, die Notiz steht nur noch nicht. Bis zum 30.10.2026
    // reichte eine einzige reservierte Zeile: lief die Rueckmeldung zur
    // Garmin-Zeile noch, als die Strava-Kopie hereinkam, reservierte der
    // zweite Lauf nur die Strava-Zeile und schrieb eine ZWEITE Rueckmeldung
    // (Erich, 16.09. und 06.10.: zwei verschiedene Texte in derselben Minute,
    // einer kuerzte die Intervalle, der andere strich sie). Jetzt gibt er frei
    // und wartet; der naechste Lauf findet die Notiz und vererbt sie.
    if (claimed.length < pending.length) {
      await repo.releaseActivityClaims(claimed);
      continue;
    }

    // ── WAS HAT ER ZU DIESER EINHEIT SCHON GESAGT? (R-141, R-151) ─────────
    //
    // Frisch geladen, je Einheit: zwischen zwei Nachrichten dieses Laufs kann er geschrieben haben.
    // Nannte er die Anstrengung schon, bevor die Uhr lieferte, gehoert die Zahl jetzt an die Einheit.
    const frageStand: FrageStand | null = await ladeFrageStand(userId).catch((err) => {
      console.error(`Post-Workout ${primary.id}: Gespraechsstand nicht ladbar:`, err);
      return null;
    });
    const genannt = frageStand && !group.activities.some((a) => a.rpe != null) ? genannteAnstrengung(primary.id, frageStand, new Date()) : null;
    if (genannt != null && (await bewerteEinheit(userId, primary.id, genannt, "chat").catch(() => null))?.ok) {
      for (const a of [primary, ...group.activities]) if (a.id === primary.id) Object.assign(a, { rpe: genannt, rpeSource: "chat" });
    }
    // Welche Planeinheit das war — ueber ALLE Aufzeichnungen des Tages verteilt,
    // nicht einfach die erste des Tages (R-132, lib/doppeltagZuordnung.ts).
    const zuordnung = ordneTagZu(
      geplantAmTag,
      amTag.map((x) => x.einheit).filter((e) => !renntag?.nebenbei.includes(e)),
    );

    // ── DECISION ENGINE ENTSCHEIDET, OB DAS MODELL ÜBERHAUPT RANMUSS ───────
    //
    // Das ist der grösste Kostenhebel im ganzen System: Vorher bekam JEDE
    // synchronisierte Einheit einen Modellaufruf (bei Werkzeug-Nutzung sogar
    // zwei), also ein bis zwei bezahlte Aufrufe pro Athlet und Trainingstag —
    // auch für den vierten unauffälligen Dauerlauf der Woche.
    //
    // Jetzt prüfen Regeln (lib/engines/decision.ts) erst, ob es etwas zu
    // sagen gibt: Überlastung, stark negative Form, deutliche Abweichung vom
    // eigenen Normalmass, Training an einem Ruhetag, erste Einheit nach einer
    // Pause. Nur dann lohnt die Einordnung durch das Modell. Routine bekommt
    // eine deterministische Rückmeldung mit den echten Zahlen — inklusive der
    // Frage nach dem Empfinden, die ohnehin das Wichtigste an dieser
    // Nachricht ist (RPE, siehe Abschnitt 5.3).
    const entscheidung = entscheideNachTraining({ ...engineState, plan: planMitVortagen }, {
      title: primary.title,
      date: primary.date,
      type: primary.type,
      distanceKm: primary.distanceKm,
      durationMin: primary.durationMin,
      avgHr: primary.avgHr,
      avgPaceMinPerKm: primary.avgPaceMinPerKm,
    }, {
      dauerFaktor: engineCfg.bemerkenswertDauerFaktor,
      distanzFaktor: engineCfg.bemerkenswertDistanzFaktor,
      tsbStarkErmuedet: engineCfg.tsbStarkErmuedet,
      langePauseTage: engineCfg.langePauseTage,
      langeEinheitMin: engineCfg.langeEinheitMin,
      // 5.7 wurde bisher gerechnet, aber nie als Ausloeser gewertet.
      execution: berechneExecution(
        {
          date: primary.date,
          type: primary.type,
          title: primary.title,
          durationMin: primary.durationMin,
          distanceKm: primary.distanceKm,
          avgHr: primary.avgHr,
          avgWatts: null,
          normalizedWatts: null,
          garminDetail: (primary.garminDetail ?? null) as GarminActivityDetail | null,
          hoehenmeter: primary.elevationGainM,
        },
        profile.performanceSettings ?? null,
      ),
      sessionTyp: zuordnung.get(primary.id)?.sessionTyp ?? null,
      zuordnung: zuordnungsFakt(geplantAmTag, zuordnung, primary.id),
      // Spalte vor Detail — sonst gilt die 5.7.1-Ausnahme am Berg nur fuer
      // Athleten mit Garmin-Detail, nicht fuer ein reines Strava-Konto.
      hoehenmeter: primary.elevationGainM ?? (primary.garminDetail as GarminActivityDetail | null)?.hoehenmeter ?? null,
    });

    // ── WORAN WIRD GEMESSEN? (R-145, R-149, lib/massstab.ts) ──────────────
    //
    // An der einen Groesse, die fuer diese Einheit fuehrt. Alles andere ist Kontrolle: haelt er die
    // Vorgabe, gibt es keinen Tadel, auch wenn eine zweite Zahl nicht dazu passte. Dieselbe Rechnung
    // steht im Morgengruss und im Chat (lib/auswertung.ts).
    const massstab = massstabDerEinheit(
      { ...primary, garminDetail: primary.garminDetail as GarminActivityDetail | null, avgWatts: group.activities.find((a) => (a.avgWatts ?? 0) > 0)?.avgWatts ?? null },
      zuordnung.get(primary.id),
      { schwellen: profile.performanceSettings, einheiten: activities, regeln: profile.trainingSkeleton?.festeRegeln },
    );

    // ── §5.12: die Bausteine, die die Decision Engine nicht kennt ──────────
    //
    // Der Abschnitt listet den Berichtsinhalt namentlich auf. Drei Bausteine
    // davon standen nirgends: die Belastung DIESER Einheit (Load/TSS, im
    // Dokument ausdruecklich "primaerer Berichtsinhalt, nicht optional"), der
    // HRV-Trend als Trend statt als Rohwert, und die Rehydration fuer genau
    // die abgeschlossene Einheit. Dazu R-40 (5.7.2), das zwei bereits
    // gerechnete Signale erstmals gegeneinander haelt.
    // ── WIE LANGE IST DIE EINHEIT HER? ───────────────────────────────────
    //
    // Seit dem 20.12.2026 ohne Nachtruhe: auch ein Morgenlauf, der erst um
    // 23:40 ankommt, bekommt jetzt sofort seine Nachricht. Das Modell muss
    // dann wissen, dass er nicht "gerade" trainiert hat, und Essen/Trinken
    // "jetzt" faellt weg (lib/nachEinheitZeitpunkt.ts).
    const zeitpunkt = zeitpunktNachEinheit(primary, new Date(), zeitzoneOderZurich(profile.timezone));

    const { fakten: zusatzFakten, essen: essenErlaubt } = await postWorkoutZusatz({
      primary,
      detail: (primary.garminDetail ?? null) as GarminActivityDetail | null,
      state: engineState,
      profile,
      zeitpunkt,
      // Im Motocross kommen an einem Tag mehrere Laeufe: dort kann immer noch einer anstehen.
      rennenGelaufen: renntag != null && renntag.art !== "mx" && renntag.teile.length > 0,
    });

    // ── BEKOMMT JEDE EINHEIT EINE NACHRICHT? ───────────────────────────────
    //
    // Hier stehen zwei Vorgaben des Nutzers gegeneinander, und die Antwort
    // hat mehrfach gewechselt:
    //
    //   - 26.07.: "die Rueckmeldung soll immer von der AI kommen" — daraufhin
    //     wurde der deterministische Textbaustein abgeschafft.
    //   - Referenzdokument v4, 5.12: bei einer unauffaelligen Z1/Z2-Einheit
    //     reiche "ggf. GAR KEINE proaktive Nachricht", um
    //     Benachrichtigungsmuedigkeit zu vermeiden.
    //   - 13.08.: nachdem eine echte Einheit (Easy Run, 56 Min) still blieb,
    //     ausdrueckliche Entscheidung fuer "immer eine Nachricht, wie frueher".
    //
    // Deshalb ist es jetzt eine EINSTELLUNG statt einer festen Regel — auf
    // /admin umschaltbar, ohne Deploy. Vorgabe 0 = nach jeder Einheit. Wer
    // die Kosten druecken will (grob ein Modellaufruf pro Training), stellt
    // auf 1 und bekommt wieder nur bei Auffaelligkeit eine Nachricht.
    //
    // Wird uebersprungen, gilt die Einheit trotzdem als behandelt. Ohne das
    // versuchte es der Hintergrund-Lauf alle zehn Minuten erneut, zwei Tage
    // lang — genau die Schleife, die in Session 19 schon einmal Geld gekostet
    // hat. Der Vermerk steht im Aktivitaets-Popup, geht aber ueber KEINEN
    // Kanal raus.
    if (engineCfg.postWorkoutNurBeiAuffaelligkeit === 1 && !entscheidung.needsLlm) {
      const vermerk = "Unauffällige Einheit — keine Nachricht nötig (5.12).";
      for (const a of pending) await markActivityCoached(a.id, vermerk);
      await merkeAusgewertet(userId, group.activities);
      continue;
    }

    // Ab hier gibt es etwas zu sagen — und dann kommt die Nachricht IMMER vom
    // Modell. Bis 2026-07-29 schrieb hier ein fertiger Textbaustein ("X
    // eingetragen: 5.5 km in 35 Min. Passt zum Plan."); das war billig, aber
    // der Athlet hat genau das bemaengelt. Die Decision Engine liefert den
    // gerechneten FAKTENBLOCK, das Modell formuliert nur noch.

    // ── EINE EINGEPLANTE NACHFRAGE ZU DIESER EINHEIT GEHT HIER MIT ────────
    //
    // Am 29.10.2026 fragte diese Nachricht nach dem Empfinden, Fynn antwortete
    // "rpe 3" — und 15 Minuten spaeter kam die Nachfrage, die der Coach am
    // Vortag fuer den Abend eingeplant hatte, mit derselben Frage. Die
    // Nachricht hier hatte sie sogar angekuendigt ("Die RPE-Abfrage kommt in
    // ein paar Minuten"). Jetzt ersetzt sie die Nachfrage: das Modell erfaehrt
    // es, und nach der Zustellung wird die Nachfrage zurueckgenommen
    // (lib/einheitNachfrage.ts sagt, welche zu dieser Einheit gehoert).
    const zoneNachfrage = zeitzoneOderZurich(profile.timezone);
    const ersetzteNachfragen = (engineState.geplant ?? []).filter(
      // Nur eine REINE Nachfrage zur Einheit: fragt sie nach der Wade oder nach
      // Husten, kommt sie trotzdem (lib/einheitNachfrage.ts, fragtNachGesundheit).
      (n) => nachfrageErsetzbar(n) && group.activities.some((a) => nachfrageGehoertZu(n, a, zoneNachfrage)),
    );

    // EINE Frage je Nachricht (R-140): der Code waehlt sie, das Modell stellt sie.
    // Und nur eine, die heute noch niemand gestellt und er nicht schon beantwortet hat (R-151).
    const empfindenZu = frageStand != null && empfindenGesperrt(primary.id, frageStand, new Date()) != null;
    const schluss = schlussFrage({
      einheit: primary,
      beschwerden: profile.beschwerden,
      empfindenDa: group.activities.some((a) => a.rpe != null || a.feeling),
      gesperrt: { beschwerde: (b) => frageStand != null && beschwerdeGesperrt(b, frageStand, new Date()) != null, empfinden: empfindenZu },
      rennenFehlt: renntag != null && rennenFehlt(renntag, primary),
    });
    const fadenBlock = fadenFuerSchreiber(
      { verlauf: engineState.verlauf, einheiten: engineState.activities, tage: healthDays, profil: profile, geplant: engineState.geplant, plan },
      { einheit: primary.id },
    );

    let feedback = "";
    let nurSchonGefragt = false;
    try {
      // Der Kanal darf HANDELN, nicht nur kommentieren. Bisher hatte die
      // Nachricht nach dem Training keinerlei Werkzeuge: der Coach konnte
      // feststellen, dass eine Überlastung vorliegt, und musste trotzdem
      // zusehen, wie der Plan unverändert weiterlief — genau das Verhalten,
      // das dem Athleten aufgefallen ist ("er sagte, ich soll den Longrun
      // noch machen"). Bewusst NUR das synchrone Plan-Werkzeug: es schreibt
      // sofort und beweisbar, im Gegensatz zur asynchronen Neuplanung.
      const messages: AnthropicTypes.MessageParam[] = [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `<athlete_context>\n${contextBlock}\n</athlete_context>`,
              cache_control: { type: "ephemeral" },
            },
            {
              type: "text",
              text:
                (verlaufBlock ? `${verlaufBlock}\n\n` : "") +
                (fadenBlock ? `${fadenBlock}\n\n` : "") +
                `${describeCompletedWorkout(primary, group.sources, healthDays, planMitVortagen, profile.performanceSettings, engineState.activities)}\n\n` +
                // Von der Decision Engine gerechnet: Vergleich zum eigenen
                // Schnitt, Plan-Soll, Wochenstand, Form, Überlastung. Ohne das
                // schreibt das Modell allgemein ("schöne Einheit") — mit dem
                // Block kann es so konkret werden wie die Referenznachricht,
                // die der Athlet als Vorbild geschickt hat.
                `Gerechnete Fakten (nutze sie, statt selbst zu rechnen):\n${[...entscheidung.fakten, ...massstab.fakten, ...(renntag ? renntagFakten(renntag, primary) : []), ...(schluss.art === "rennen" ? [] : zusatzFakten)].map((f) => `- ${f}`).join("\n")}\n\n` +
                (ersetzteNachfragen.length > 0 ? `${nachfrageErsetztHinweis(ersetzteNachfragen, zoneNachfrage)}\n\n` : "") +
                (zeitpunkt.satz ? `${zeitpunkt.satz}\n\n` : "") +
                (zeitpunkt.frisch ? "Er hat gerade trainiert und du meldest dich von dir aus. " : "Er hat trainiert, die Einheit kam eben erst bei dir an, und du meldest dich von dir aus. ") +
                "So baust du die Nachricht: " +
                "(1) zuerst die Reaktion auf das, was er geleistet hat — konkret, mit Bezug auf das, was wirklich passiert ist, nicht allgemein; " +
                "(2) ob es zum geplanten Tag passt (Plan-Block im Kontext) und was das für das Ziel bedeutet; " +
                // Seit dem 30.10. "hoechstens" und Essen/Trinken nur auf das
                // gerechnete Signal (lib/essensvorschlag.ts): vorher stand nach
                // fast jeder Einheit, was er jetzt essen und trinken soll.
                "(3) hoechstens ein praktischer Hinweis für JETZT, und nur, wenn er heute wirklich zählt (Dehnen, Schlaf, Erholung vor dem nächsten Termin). Essen und Trinken NUR, wenn unter den Fakten 'Essen/Trinken jetzt: ansprechen' steht — bei 'weglassen' kein Wort dazu; " +
                // 5.12, Gewichtungsregel. Wörtlich beobachteter Fehlzustand:
                // "Berichte mit ca. 2/3 Ernährungsinhalt und nur 1/3
                // Trainingsfeedback sind falsch gewichtet."
                "GEWICHTUNG: die Trainingsdaten und deine Einordnung dazu sind der Hauptteil, Ernährung und Trinken eine kurze Ergänzung von einem Satz — nie umgekehrt und nie gleich lang. " +
                schluss.auftrag +
                `Sieh dir zwingend die Überlastungs-Prüfung im Kontext an, aber schreib nur davon, wenn dort steht, dass du es ihm sagst: bleibt der Plan, wie er ist, braucht das sonst keinen Satz. ${PROAKTIV_VERLAUF_HINWEIS} ${PROAKTIV_WERKZEUG_HINWEIS} ` +
                `Schreib wie ein Mensch, der sich freut oder Sorgen macht — nicht wie eine Auswertung. ${FORMAT_KURZ} Zahlen immer als Ziffern (8.4 km, 152 bpm), nie ausgeschrieben. Korrekte Gross- und Kleinschreibung, Hochdeutsch ohne Dialekt, Schweizer Rechtschreibung heisst nur ss statt ß.`,
            },
          ],
        },
      ];

      // Kanal-Hinweis samt Satzzahl zuerst, dann das Auftreten — dieselbe
      // Rangfolge wie in den Chat-Pfaden (RANGFOLGE im Basisblock,
      // lib/coach.ts). Die Satzzahl haengt jetzt an der Laenge, die der Athlet
      // eingestellt hat; die Spanne bleibt enger als beim Morgengruss, weil
      // das hier eine Push-Nachricht kurz nach dem Training ist.
      const stil = stilFuer(profile);
      const system: AnthropicTypes.MessageCreateParams["system"] = coachSystemBlocks(
        `\n- Dies ist eine proaktive Nachricht nach dem Training, im Messenger: ${satzzahlFuer(stil.length, "kurznachricht")}. ${FORMAT_KURZ}` +
          stilSuffix(stil),
      );

      // Höchstens eine Werkzeug-Runde — seit dem 30.08. über die GETEILTE
      // Runde (lib/proaktivRunde.ts), die auch Morgengruss und Alarm benutzen.
      // Werkzeuge: edit_planned_workouts wie bisher, NEU schedule_message
      // (der Coach kann sich fuer spaeter am Tag selbst eine Nachricht
      // einplanen, z.B. am Abend nach dem Empfinden fragen).
      const ergebnis = await proaktiveWerkzeugRunde({
        userId,
        label: "post-workout",
        model: routing.model,
        thinking: routing.thinking,
        ...(routing.reasoning !== undefined ? { reasoning: routing.reasoning } : {}),
        // Geroutetes Budget mit erprobter Untergrenze (Muster lib/meal.ts) —
        // GLMs Pflicht-Reasoning zaehlt gegen dieselbe Grenze wie Text und
        // Werkzeug-Aufruf.
        maxTokens: Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS) + 1500,
        system,
        messages,
        einheit: primary.id,
        pruefeDazu: (t) => pruefeTadel(t, massstab),
        lastHinweis: engineState.overload.grosserTag?.hinweis,
      });
      nurSchonGefragt = !ergebnis.text && ergebnis.gestrichen.length > 0;
      // Der EINZIGE proaktive Pfad, der seinen cache_control-Breakpoint BEHAELT:
      // er laeuft in einer Schleife ueber alle unkommentierten Aktivitaeten,
      // derselbe Athletenkontext kommt also mehrfach in derselben Minute vor.
      // Genau hier muss cache_read > 0 stehen — sonst waere die Annahme falsch.
      for (const a of ergebnis.aufrufe) merkeTokens(userId, "post-workout", a.usage, a.model, a.rueckfall);

      feedback = ergebnis.text;
      // Nie einen halben Satz verschicken (stop_reason max_tokens).
      if (ergebnis.stopReason === "max_tokens" && feedback) {
        console.warn(`Post-Workout ${primary.id}: abgeschnitten — am Satzende gekappt.`);
        feedback = kappeAmSatzende(feedback);
      }

      // ── "weglassen" HEISST OHNE ESSEN (01.11.2026) ─────────────────────────
      //
      // Dieselbe Pruefung wie im Morgengruss (lib/essensvorschlag.ts), aber
      // OHNE zweiten Aufruf: diese Nachricht laeuft im Hintergrund-Lauf mit
      // knapper Frist und in einer Schleife ueber mehrere Einheiten, und der
      // Hinweis ist laut Anweisung ohnehin ein einzelner Satz. Eine Warnung bei
      // zu wenig Energie bleibt stehen.
      const energieWarnung = engineState.reds.level === "hinweis" || engineState.reds.level === "verdacht";
      if (feedback && !essenErlaubt && !energieWarnung && essenImText(feedback).length > 0) {
        console.warn(`Post-Workout ${primary.id}: Essen ohne 'ansprechen' — die Saetze fallen weg.`);
        feedback = ohneEssen(feedback) || feedback;
      }
      // Die Nacht hat er heute schon gehoert (R-141): Saetze, die ihre Werte nochmals aufzaehlen, fallen weg.
      feedback = ohneSchonGenanntes(feedback, vonHeute(engineState.verlauf, new Date(), zeitzoneOderZurich(profile.timezone)), new Date());
    } catch (err) {
      console.error(`Post-Workout-Feedback fehlgeschlagen für Aktivität ${primary.id}:`, err);
      // Reservierung sofort zurückgeben, sonst wartet der nächste Durchlauf
      // unnötig bis zum Ablauf der Frist.
      await repo.releaseActivityClaims(claimed);
      continue;
    }
    if (!feedback) {
      // Reservierung BEWUSST NICHT freigeben. Der Aufruf ist bereits bezahlt,
      // und eine leere Antwort ist so gut wie nie ein Zufall (in Session 37
      // war es systematisch ein zu knappes max_tokens). Freigeben hiesse: bei
      // jedem Cron-Tick derselbe teure Aufruf mit demselben Ergebnis — alle 10
      // Minuten über ein 2-Tage-Fenster, also bis zu ~290 Mal für EINE Einheit.
      // Genau dieser Kostenlauf wurde in lib/healthAlert.ts schon geschlossen;
      // hier war er beim Aufräumen übersehen worden.
      if (nurSchonGefragt) console.log(`Post-Workout ${primary.id}: nur eine Frage, die er heute schon hatte — keine Nachricht.`);
      else console.error(`Post-Workout ${primary.id}: leere Antwort vom Modell — Reservierung bleibt, kein zweiter Versuch.`);
      continue;
    }

    // Kritischer Schritt SOFORT nach dem (bereits bezahlten) Claude-Aufruf,
    // NOCH VOR Zustellung/Chatverlauf: schlägt Telegram/WhatsApp oder das
    // Speichern danach fehl, darf das NICHT dazu führen, dass exakt dieselbe
    // Anfrage beim nächsten Cron-Tick (alle 10 Min., bis zu 2 Tage Rückblick
    // — siehe getUncoachedRecentActivities) erneut voll abgerechnet wird.
    // Genau diese Kopplung war die Hauptursache der unerwartet hohen Kosten.
    // ALLE Aktivitäten der Gruppe markieren, nicht nur die primäre — sonst
    // würde die andere Quelle (z.B. die Strava-Kopie derselben Garmin-
    // Aktivität) beim nächsten Sync eine zweite Nachricht auslösen.
    for (const a of group.activities) {
      await markActivityCoached(a.id, feedback);
    }
    await merkeAusgewertet(userId, group.activities);

    // ── DIE SKALA 1–10 DARUNTER (25.09.2026) ────────────────────────────────
    //
    // In Telegram Knoepfe, im Web-Chat eine Skala (lib/chatMarker.ts, rpe).
    // Gemessen: in 30 Tagen fragte der Coach 22 Mal nach 1–10, und nur 46 von
    // 282 Einheiten hatten danach ein Empfinden. Ein Tipp schreibt es direkt
    // an DIESE Einheit, ohne Modell. Nur wenn noch keine Kopie der Einheit
    // eines traegt (die Uhr liefert es oft schon, und dann fragt auch der
    // Coach nicht). NICHT in coachNote: die steht im Aktivitaets-Popup, und
    // der Marker gehoert nur in die Nachricht.
    //
    // Traegt sie eines, das nicht zum Puls passt (R-130), steht die eine neutrale
    // Rueckfrage darunter, mit derselben Skala: ein Tipp bestaetigt oder korrigiert.
    const unpassend = group.activities
      .map((a) => ({ id: a.id, offen: rpeOffen(a, profile.performanceSettings) }))
      .find((x) => x.offen);
    // Fragt der Text nach etwas anderem (der Wade), kommt die Skala als EIGENE Nachricht (R-140):
    // darunter waere ein Tipp auf die 2 fuer ihn die Antwort zur Wade.
    const [erste, ...danach] = mitSkala(
      feedback,
      // Er soll vom Rennen erzaehlen: eine Skala darunter galt sonst dem Einlaufen. Zu Golf naehme sie niemand (R-161).
      schluss.art === "rennen" || istGolf(primary)
        ? null
        : unpassend?.offen
          ? { activityId: unpassend.id, rueckfrage: rpeRueckfrage(unpassend.offen) }
          : group.activities.some((a) => a.rpe != null) || empfindenZu
            ? null
            : { activityId: primary.id },
    );
    // Zuletzt die Quelle der Werte (lib/coachQuelle.ts): das Geraet dieser Einheit.
    const nachricht = mitQuelle(erste, coachQuelle({ einheiten: group.activities }));

    await antwortZuerst(userId);
    try {
      for (const teil of [nachricht, ...danach]) await repo.addCoachMessage(userId, "assistant", teil);
    } catch (err) {
      console.error(`Post-Workout-Feedback: Speichern im Chatverlauf fehlgeschlagen für ${primary.id}:`, err);
    }

    const zustellung = await zustellen(wege, nachricht, `Post-Workout ${userId}`);
    for (const teil of zustellung.ok ? danach : []) {
      const skala = await zustellen(wege, teil, `Skala nach der Einheit ${userId}`);
      if (!skala.ok) console.error(`Post-Workout ${primary.id}: Skala nicht zugestellt — ${skala.fehler}`);
    }
    // Erst NACH der Zustellung zuruecknehmen: kam diese Nachricht nicht an,
    // bleibt die Nachfrage der einzige Weg, auf dem er noch gefragt wird.
    if (zustellung.ok) {
      for (const n of ersetzteNachfragen) {
        // entfalleNachricht, nicht storniere: eine Serie ("jeden Di um 21:15")
        // geht mit dem naechsten Termin weiter.
        await repo.entfalleNachricht(userId, n.id).catch((err) =>
          console.warn(`Post-Workout ${primary.id}: Nachfrage ${n.id} nicht zurueckgenommen —`, err),
        );
      }
    }
    if (!zustellung.ok) {
      // Die Einheit bleibt als erledigt markiert (der Aufruf ist bezahlt), aber
      // der Fehlschlag muss sichtbar sein — vorher wurde das Ergebnis verworfen
      // und ein blockierter Bot sah aus wie ein erfolgreicher Versand. Der Text
      // steht immerhin im Chatverlauf und ist im Web sichtbar.
      console.error(`Post-Workout ${primary.id}: Zustellung fehlgeschlagen — ${zustellung.fehler}`);
    }

    // Das Bild nach der Einheit hinterher — NACH der Nachricht, nie statt ihr.
    //
    // Seit dem 24.10.2026 nicht mehr nur die Strecke, sondern die ganze
    // Einheit: Kennzahlen, Karte, Kurven, Pulszonen, Runden
    // (lib/einheitBildAblauf.ts). Das Streckenbild bleibt der Rueckfall.
    //
    // Nur im Messenger und nur, wenn die Nachricht ankam: ein Bild ohne den
    // Text daneben ist wertlos, und im Web-Chat gibt es die Karte ohnehin
    // (components/RouteBild.tsx). Scheitert es, bleibt es folgenlos —
    // bildNachEinheit, sendPhoto und sendeWhatsAppBild werfen nicht, und die
    // Einheit gilt weiterhin als kommentiert. WhatsApp bekommt es nur bei
    // offenem 24-Stunden-Fenster: sonst kam eben nur die Vorlage mit dem Anfang an.
    if (schluss.art !== "rennen" && zustellung.ok && zustellung.kanal === "messenger" && (wege.telegramChatId != null || wege.whatsappTo != null)) {
      try {
        // Die Spur FRISCH lesen, nicht aus `primary`. Die Zeile wurde geladen,
        // bevor der Detail-Abruf sie geschrieben hat — live um 203 ms verpasst
        // (Begruendung an getRoutenFuerAktivitaeten). Der Modellaufruf davor
        // dauert Sekunden, die Spur ist hier also praktisch immer da.
        //
        // Die ganze GRUPPE fragen, nicht nur die primaere Zeile: dieselbe
        // Einheit liegt oft zweimal vor (Garmin und die Strava-Kopie), und die
        // Spuren erscheinen zu verschiedenen Zeitpunkten. Die primaere gewinnt
        // — das ist die Quellen-Priorität, und sie ist meist die dichtere
        // (gemessen: 394 Punkte gegen 226). Fehlt sie, ist die dichteste aus
        // der Gruppe besser als gar kein Bild.
        const routen = await repo.getRoutenFuerAktivitaeten(
          userId,
          group.activities.map((a) => a.id),
        );
        const route = waehleSpurFuerBild(primary.id, group.activities.map((a) => a.id), routen);
        // Erst hier geladen: next/og und die Schrift braucht nur, wer ein Bild
        // schickt — nicht jeder Sync, der diese Datei laedt.
        const { bildNachEinheit } = await import("./einheitBildAblauf");
        const ergebnis = await bildNachEinheit({
          userId,
          einheit: primary,
          gruppe: group.activities,
          route: route ?? null,
          einstellungen: profile.performanceSettings,
        });
        if (ergebnis) {
          const km = primary.distanceKm > 0 ? primary.distanceKm : route ? route.laengeM / 1000 : 0;
          const caption = km > 0 ? `${primary.title} · ${km.toFixed(1)} km` : primary.title;
          const dateiname = ergebnis.art === "einheit" ? "einheit.jpg" : undefined;
          if (wege.telegramChatId != null) await sendPhoto(wege.telegramChatId, ergebnis.bild, { caption, dateiname });
          if (wege.whatsappTo != null) await sendeWhatsAppBild(userId, wege.whatsappTo, ergebnis.bild, caption);
        }
      } catch (err) {
        console.warn(`Post-Workout ${primary.id}: Bild nach der Einheit fehlgeschlagen —`, err);
      }
    }
    mitModell++;
  }

  if (mitModell > 0) {
    // Für die Kostenkontrolle sichtbar machen, wie oft die Regeln den
    // Modellaufruf tatsächlich erspart haben.
    console.log(`Post-Workout für ${userId}: ${mitModell} Nachricht(en).`);
  }
}

