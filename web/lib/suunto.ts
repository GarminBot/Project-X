// Suunto Cloud API (OAuth 2.0) — gebaut gegen Suuntos eigene Dokumentation
// auf apizone.suunto.com, nicht gegen Annahmen.
//
// ── Vier Dinge, die Suunto anders macht als Polar/Strava/WHOOP ──────────────
//
// 1. ZWEI ZUGANGSDATEN STATT EINER. Jeder Datenabruf braucht NEBEN dem
//    OAuth-Token einen Abonnement-Schluessel im Header
//    `Ocp-Apim-Subscription-Key` — Suunto betreibt die API hinter Azure API
//    Management, und das Gateway weist ohne diesen Schluessel jeden Aufruf ab,
//    auch mit voellig gueltigem Token. Deshalb SUUNTO_SUBSCRIPTION_KEY
//    zusaetzlich zu CLIENT_ID/SECRET.
//
// 2. ZUGANG NUR AUF ANTRAG. Anders als bei Polar, Strava, WHOOP und Oura gibt
//    es KEINE Selbstregistrierung: Suunto verlangt eine Bewerbung ueber das
//    Partnerprogramm ("request to get access to suunto partner program by
//    filling out the application form in the Suunto web site", Antwort laut
//    FAQ "within two weeks"), und PRIVATNUTZUNG IST AUSDRUECKLICH
//    AUSGESCHLOSSEN. Erst nach Annahme laesst sich die "Development API"
//    abonnieren (voller Funktionsumfang, kleinere Kontingente), spaeter die
//    Produktions-API. Das ist derselbe Weg, an dem die Garmin-Anbindung dieses
//    Projekts gescheitert ist — der Code hier ist fertig, aber bis zur
//    Freigabe nicht benutzbar. Steht so auch auf /verbindungen, damit es nicht
//    wie ein Fehler aussieht.
//
// 3. SCHLAFDATEN GIBT ES DOCH — die FAQ ist an dieser Stelle VERALTET.
//    Suuntos FAQ behauptet "The Suunto Cloud API doesn't yet support the sleep
//    data fetch/push". Das stimmt nicht mehr, und der Irrtum ist teuer: er
//    haette hier fast dazu gefuehrt, den halben Nutzen der Anbindung
//    wegzulassen. Am lebenden Gateway gemessen (unauthentifizierte GETs,
//    2026-08-04):
//
//      /247samples/sleep?from=..&to=..     -> 401 "missing subscription key"
//      /247samples/recovery?from=..&to=..  -> 401 "missing subscription key"
//      /247samples/activity?from=..&to=..  -> 401 "missing subscription key"
//      /v2/workouts?since=..               -> 401 "missing subscription key"
//      /v3/workouts                        -> 401 "missing subscription key"
//      /erfunden/xyz?from=..&to=..         -> 404 "Resource not found"
//
//    401 heisst: der Pfad IST registriert, es fehlt nur der Schluessel. 404
//    heisst: gibt es nicht. Der erfundene Kontrollpfad trennt beides sauber.
//
//    METHODEN-FALLE, die hier zuerst zum falschen Schluss gefuehrt hat: OHNE
//    die Pflicht-Parameter `from`/`to` antwortet /247samples/sleep ebenfalls
//    mit 404. Azure API Management gleicht Vorgaenge naemlich inklusive ihrer
//    Pflicht-Query-Parameter ab — passt nichts, faellt die Anfrage auf "kein
//    API getroffen" durch und ist von einem frei erfundenen Pfad nicht mehr zu
//    unterscheiden. Wer Endpunkte auf einem APIM-Gateway prueft, MUSS die
//    Parameter mitschicken, sonst misst er systematisch falsch-negativ.
//
//    Geholt werden deshalb Trainings UND Schlaf. Bewusst NICHT geholt:
//    Erholung (`Balance`, `StressState`) — deren Wertebereiche sind nirgends
//    dokumentiert, und eine erfundene Umrechnung auf die 0-100-Skala von Body
//    Battery waere dieselbe Sorte Falschaussage wie bei Polar.
//
// 4. TOKENS LAUFEN AB (24 h) UND ES GIBT REFRESH-TOKENS. Genau umgekehrt zu
//    Polar (dort laeuft nichts ab, dafuer gibt es keinen Refresh). Der Sync
//    muss also erneuern, sonst ist die Verbindung nach einem Tag tot.

import { publicAppUrl } from "./appUrl";
import { RHR_SUUNTO_SLEEP_MIN } from "./restingHrMethod";
import { anbieterFetch, tokenFetch, apiUrl } from "./anbieterFetch";

const AUTHORIZE_URL = "https://cloudapi-oauth.suunto.com/oauth/authorize";
const TOKEN_URL = "https://cloudapi-oauth.suunto.com/oauth/token";
const API_BASE = "https://cloudapi.suunto.com";

// Der einzige Scope, den die Token-Antwort der Dokumentation zeigt
// ("scope": "workout"). Passt zu Punkt 3 oben: mehr gibt die API nicht her.
const SCOPE = "workout";

/** Quellenname in activities — muss exakt so heissen (lib/sourcePriority.ts). */
export const SUUNTO_SOURCE = "Suunto";

export class SuuntoApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "SuuntoApiError";
    this.status = status;
  }
}

/** Ist Suunto ueberhaupt konfiguriert? Alle DREI Werte werden gebraucht. */
export function suuntoConfigured(): boolean {
  return Boolean(
    process.env.SUUNTO_CLIENT_ID && process.env.SUUNTO_CLIENT_SECRET && process.env.SUUNTO_SUBSCRIPTION_KEY,
  );
}

function redirectUri(): string {
  return `${publicAppUrl()}/api/connections/suunto/callback`;
}

/**
 * Autorisierungs-URL.
 *
 * `state` ist NICHT in Suuntos Beispiel-URL aufgefuehrt (dort stehen nur
 * response_type, client_id und redirect_uri). Wir schicken es trotzdem mit und
 * pruefen es im Callback: es ist Standard-OAuth2 (RFC 6749) und der einzige
 * Schutz gegen untergeschobene Autorisierungscodes. Sollte Suunto es wider
 * Erwarten NICHT zurueckspiegeln, schlaegt das Verbinden mit einer eindeutigen
 * Meldung fehl statt still unsicher zu werden — siehe callback/route.ts.
 */
export function suuntoAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SUUNTO_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    scope: SCOPE,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export type SuuntoTokenResponse = {
  access_token: string;
  refresh_token?: string;
  /** Laut Dokumentation 86400 (24 Stunden). */
  expires_in?: number;
  token_type?: string;
  scope?: string;
  /** Suuntos Nutzerkennung — in der Token-Antwort als eigener Anspruch `user`. */
  user?: string;
};

/**
 * Gemeinsamer Token-Aufruf fuer beide Grant-Typen.
 *
 * Client-Zugangsdaten gehen als HTTP-Basic mit (`--user
 * <CLIENT_ID>:<CLIENT_SECRET>` in Suuntos eigenem Beispiel), nicht im Body.
 */
async function tokenRequest(body: Record<string, string>): Promise<SuuntoTokenResponse> {
  const basic = Buffer.from(
    `${process.env.SUUNTO_CLIENT_ID ?? ""}:${process.env.SUUNTO_CLIENT_SECRET ?? ""}`,
  ).toString("base64");

  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams(body),
  });

  if (!res.ok) {
    // Suuntos Fehlerantworten sind nicht dokumentiert — der Rohtext ist hier
    // wertvoller als ein selbst erfundener Text, deshalb angehaengt (gekuerzt).
    const text = await res.text().catch(() => "");
    throw new SuuntoApiError(
      `Suunto-Token-Austausch fehlgeschlagen (HTTP ${res.status})${text ? `: ${text.slice(0, 200)}` : ""}`,
      res.status,
    );
  }
  return res.json();
}

export async function exchangeSuuntoCode(code: string): Promise<SuuntoTokenResponse> {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
}

export async function refreshSuuntoToken(refreshToken: string): Promise<SuuntoTokenResponse> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
}

// ── Rohabruf ────────────────────────────────────────────────────────────────

/**
 * Ein authentifizierter GET gegen die Cloud API.
 *
 * Traegt BEIDE Pflicht-Header (siehe Punkt 1 oben). Gibt `null` zurueck, wenn
 * Suunto "dazu gibt es nichts" sagt (204/404) — bei einem Athleten ohne
 * Einheiten im Zeitraum der Normalfall und kein Fehler.
 */
async function suuntoGet<T>(pfad: string, accessToken: string): Promise<T | null> {
  const res = await anbieterFetch(apiUrl(API_BASE, pfad), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Ocp-Apim-Subscription-Key": process.env.SUUNTO_SUBSCRIPTION_KEY ?? "",
      Accept: "application/json",
    },
  });

  if (res.status === 204 || res.status === 404) return null;

  if (res.ok) {
    // Nicht ungeprueft `res.json()`: antwortet das Azure-Gateway mit einer
    // HTML-Fehlerseite bei Status 200, waere das ein roher englischer
    // SyntaxError mitten im Sync — jeder andere Pfad hier ist sauber deutsch.
    try {
      return (await res.json()) as T;
    } catch {
      throw new SuuntoApiError(
        `Suunto hat auf ${pfad} keine verwertbaren Daten geliefert (unerwartetes Format). Der naechste automatische Sync versucht es erneut.`,
        res.status,
      );
    }
  }

  if (res.status === 401) {
    throw new SuuntoApiError(
      "Suunto-Zugriff abgelaufen oder widerrufen — bitte unter Verbindungen neu verbinden.",
      401,
    );
  }
  if (res.status === 403) {
    // Bei Azure API Management heisst 403 fast immer: Abonnement-Schluessel
    // fehlt, ist falsch, oder das Abonnement deckt diesen Endpunkt nicht ab.
    // Das ist NICHTS, was der Athlet beheben kann — es ist unsere Konfiguration.
    throw new SuuntoApiError(
      "Suunto verweigert den Zugriff (403). Sehr wahrscheinlich stimmt der Abonnement-Schluessel nicht oder das Suunto-Abonnement deckt diesen Endpunkt nicht ab — das ist eine Einstellung der App, nicht deines Kontos.",
      403,
    );
  }
  if (res.status === 429) {
    throw new SuuntoApiError(
      "Suunto hat vorübergehend zu viele Anfragen erhalten (Kontingent der Entwickler-API). Der naechste automatische Sync versucht es erneut.",
      429,
    );
  }

  throw new SuuntoApiError(`Suunto-Abruf fehlgeschlagen (HTTP ${res.status}).`, res.status);
}

// ── Trainingseinheiten ──────────────────────────────────────────────────────

export type SuuntoActivity = {
  externalId: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  source: string;
};

/**
 * Suuntos Antwort-Umschlag ist nicht eindeutig dokumentiert (mal als blosses
 * Array beschrieben, mal mit einem `payload`-Feld). Statt auf eine Variante zu
 * wetten, werden beide akzeptiert — dieselbe tolerante Lesart wie bei den
 * Garmin-Kennzahlen, wo genau diese Wette schon zweimal danebenging.
 */
function liste(roh: unknown): Record<string, unknown>[] {
  if (Array.isArray(roh)) return roh as Record<string, unknown>[];
  if (roh && typeof roh === "object") {
    // "payload" ist der Umschlag der Workout-API (Antworttyp
    // STTResponse«LimitedWorkouts»), "samples" der der 24/7-Proben.
    for (const schluessel of ["payload", "samples", "workouts", "data", "items", "results"]) {
      const wert = (roh as Record<string, unknown>)[schluessel];
      if (Array.isArray(wert)) return wert as Record<string, unknown>[];
    }
  }
  return [];
}

/**
 * Ein Feld, das auch eine Ebene tiefer liegen darf.
 *
 * Noetig, weil Suunto die Herzfrequenz nach vorliegenden Beschreibungen in
 * einem `hrdata`-Unterobjekt fuehrt (`workoutAvgHR`, `workoutMaxHR`), das
 * Antwortschema aber nicht oeffentlich abrufbar ist. Statt auf eine Variante
 * zu wetten, werden beide gelesen — kostet nichts und macht die Anbindung
 * gegen genau die Unsicherheit robust, die hier nicht aufloesbar ist.
 */
function zahlTief(
  obj: Record<string, unknown>,
  unterobjekte: string[],
  ...kandidaten: string[]
): number | null {
  const direkt = zahl(obj, ...kandidaten);
  if (direkt != null) return direkt;
  for (const u of unterobjekte) {
    const sub = obj[u];
    if (sub && typeof sub === "object" && !Array.isArray(sub)) {
      const tiefer = zahl(sub as Record<string, unknown>, ...kandidaten);
      if (tiefer != null) return tiefer;
    }
  }
  return null;
}

function zahl(obj: Record<string, unknown>, ...kandidaten: string[]): number | null {
  for (const k of kandidaten) {
    const w = obj[k];
    if (typeof w === "number" && Number.isFinite(w)) return w;
    if (typeof w === "string" && w.trim() !== "" && Number.isFinite(Number(w))) return Number(w);
  }
  return null;
}

function text(obj: Record<string, unknown>, ...kandidaten: string[]): string | null {
  for (const k of kandidaten) {
    const w = obj[k];
    if (typeof w === "string" && w.trim()) return w.trim();
  }
  return null;
}

/**
 * Herzfrequenz robust in bpm.
 *
 * WARUM DAS NOETIG IST: Suunto fuehrt die Herzfrequenz an mehreren Stellen in
 * HERTZ statt bpm (die inoffizielle App-API tut das nachweislich, und die
 * Werte stammen aus denselben FIT-Aufzeichnungen). Ein ungeprueft
 * uebernommener Hz-Wert waere ein Ruhepuls von "2" — und wuerde als
 * Durchschnittspuls in die Trainingslast einfliessen, wo er die Berechnung
 * still verfaelscht statt aufzufallen.
 *
 * Die Trennung ist eindeutig: ein menschlicher Puls liegt bei 25-250 bpm, in
 * Hertz waeren das 0.4-4.2. Zwischen beiden Baendern liegt eine Luecke von
 * ueber dem Doppelten, ein Schwellwert von 10 kann also nicht danebenliegen.
 */
function pulsBpm(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  const bpm = wert < 10 ? wert * 60 : wert;
  if (bpm < 25 || bpm > 250) return null;
  return Math.round(bpm);
}

/**
 * Startzeitpunkt in Millisekunden.
 *
 * Dokumentiert als "UNIX epoch milliseconds". Ein Wert unterhalb von 10^12
 * waere ein Datum vor 2001 und damit fuer eine Trainingseinheit unmoeglich —
 * dann sind es Sekunden, und ohne diese Umrechnung landete die Einheit im Jahr
 * 1970 und faende in keiner Auswertung je statt.
 */
function startMs(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  return wert < 1e12 ? wert * 1000 : wert;
}

/**
 * Lokales Kalenderdatum der Einheit.
 *
 * Suunto liefert `timeOffsetInMinutes` — den Versatz der Ortszeit des
 * Athleten. Damit gehoert ein Lauf um 23:30 Ortszeit auf DIESEN Tag, nicht auf
 * den Folgetag in UTC. Ohne den Versatz haetten Abendeinheiten regelmaessig
 * das falsche Datum, und der Soll-Ist-Abgleich auf /plan wuerde sie als
 * "ausgefallen" fuehren.
 */
function lokalesDatum(ms: number, offsetMin: number | null): string {
  return new Date(ms + (offsetMin ?? 0) * 60_000).toISOString().slice(0, 10);
}

/**
 * Sportart aus Suuntos numerischer `activityId`.
 *
 * BEWUSST UNVOLLSTAENDIG: Suunto fuehrt ueber 100 Aktivitaets-IDs in einem
 * eigenen PDF ("Sports/Activity name ID for the sport"). Hier stehen nur die,
 * die belegt sind. Alles andere landet NICHT bei einer geratenen Sportart,
 * sondern bei "Training" — und die unbekannte ID wird protokolliert, damit sie
 * nach dem ersten echten Sync in einer Zeile ergaenzt werden kann.
 *
 * Warum das wichtiger ist als es aussieht: die Sportart steuert die
 * Trainingslast (classifySport in lib/trainingLoad.ts) und die
 * Duplikat-Erkennung gegenueber Strava. Eine falsch geratene Sportart rechnet
 * still mit dem falschen Schwellenpuls; ein ehrliches "Training" tut das
 * sichtbar nicht.
 */
const AKTIVITAETS_IDS: Record<number, string> = {
  // Aus Suuntos Aktivitaets-PDF, hoher Bereich (belegt):
  92: "Swimrun",
  93: "Duathlon",
  94: "Aquathlon",
  95: "Hindernislauf",
  96: "Angeln",
  97: "Jagd",
  98: "Wechsel",
  99: "Gravel",
};

// Reiner LOG-ENTPRELLER, kein fachlicher Zustand: ohne ihn schreibt jeder
// Sync dieselbe Warnung erneut ins Log. Prozess-lokal ist hier genau richtig
// — auf Vercel warnt eine neue Invocation eben einmal, und das ist der Zweck
// der Meldung (AKTIVITAETS_IDS ergaenzen). Nichts davon beeinflusst, was der Athlet
// sieht oder was gespeichert wird.
const unbekannteIds = new Set<number>();

function sportart(w: Record<string, unknown>): string {
  // Ein Textfeld ist immer besser als eine Zahlen-Zuordnung: es kommt direkt
  // von Suunto und kann nicht veralten.
  const ausText = text(w, "activityName", "activityType", "sport", "activity");
  if (ausText) return ausText;

  const id = zahl(w, "activityId");
  if (id != null) {
    const name = AKTIVITAETS_IDS[id];
    if (name) return name;
    if (!unbekannteIds.has(id)) {
      unbekannteIds.add(id);
      console.warn(
        `Suunto: unbekannte activityId ${id} — laeuft als "Training". ` +
          "Ergaenzbar in AKTIVITAETS_IDS (lib/suunto.ts) anhand von Suuntos Aktivitaets-PDF.",
      );
    }
  }
  return "Training";
}

/** Suuntos Vorgabe ist 50; darueber hinaus wird geblaettert. */
const SEITENGROESSE = 50;
/** Sicherheitsdeckel, damit ein unerwarteter Umschlag keine Endlosschleife erzeugt. */
const MAX_SEITEN = 20;

/**
 * Trainingseinheiten abrufen (GET /v3/workouts).
 *
 * WARUM v3 UND NICHT v2: Suuntos eigenes API-Register
 * (GET https://apizone.suunto.com/developer/apis?api-version=2022-04-01-preview,
 * oeffentlich ohne Login abrufbar) fuehrt `suunto-workout-api` mit dem Pfad
 * `v3/workouts` — und `workout-api` mit dem Pfad `v2` traegt dort den Namen
 * "SUUNTO WORKOUT API (DEPRECATED)". Gegen die veraltete zu bauen waere ein
 * vermeidbarer Neubau in einem halben Jahr.
 *
 * `filter-by-modification-time` ist der Parameter, an dem diese Anbindung
 * still falsch geworden waere: seine Vorgabe ist laut Register `True`, dann
 * filtern `since`/`until` nach der AENDERUNGSZEIT statt nach dem
 * Trainingsdatum. Ein Erst-Sync ueber 90 Tage haette damit nur Einheiten
 * geliefert, die in diesen 90 Tagen BEARBEITET wurden — bei einem Athleten,
 * der seine Trainings nie nachtraeglich anfasst, praktisch nichts, und das
 * ohne jede Fehlermeldung. Deshalb ausdruecklich `false`.
 */
export async function fetchSuuntoWorkouts(accessToken: string, sinceMs: number): Promise<SuuntoActivity[]> {
  const zeilen: Record<string, unknown>[] = [];
  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const roh = await suuntoGet<unknown>(
      `/v3/workouts?since=${sinceMs}&limit=${SEITENGROESSE}&offset=${seite * SEITENGROESSE}` +
        `&filter-by-modification-time=false`,
      accessToken,
    );
    // Der Umschlag kann laut Antworttyp ein `error`-Objekt tragen, auch bei
    // HTTP 200 — eine leise Fehlermeldung, die sonst als "keine Trainings"
    // durchginge.
    if (roh && typeof roh === "object" && !Array.isArray(roh)) {
      const fehler = (roh as Record<string, unknown>).error;
      if (fehler && typeof fehler === "object") {
        const beschreibung =
          zahl(fehler as Record<string, unknown>, "code") ??
          text(fehler as Record<string, unknown>, "description", "message");
        if (beschreibung) throw new SuuntoApiError(`Suunto meldet einen Fehler: ${beschreibung}`, 200);
      }
    }
    const teil = liste(roh);
    zeilen.push(...teil);
    if (teil.length < SEITENGROESSE) break;
  }

  const out: SuuntoActivity[] = [];
  for (const w of zeilen) {
    const id = text(w, "workoutKey", "workoutId", "key", "id");
    if (!id) continue;

    const ms = startMs(zahl(w, "startTime", "startTimeMs", "start_time"));
    if (ms == null || ms < sinceMs) continue;

    // `totalTime` ist in SEKUNDEN dokumentiert. Ein Wert ueber zwei Tagen
    // waere fuer eine einzelne Einheit unrealistisch und deutet auf
    // Millisekunden hin — dann kaeme sonst eine 40-Stunden-Einheit in die
    // Wochenbilanz und verzerrte die gesamte Trainingslast.
    const rohZeit = zahl(w, "totalTime", "duration", "totalTimeSeconds");
    if (rohZeit == null || rohZeit <= 0) continue;
    const sekunden = rohZeit > 172_800 ? rohZeit / 1000 : rohZeit;
    const durationMin = Math.round(sekunden / 60);
    if (durationMin <= 0) continue;

    // `totalDistance` ist in METERN dokumentiert (die inoffizielle App-API
    // fuehrt dasselbe Feld in Kilometern — nicht verwechseln).
    const meter = zahl(w, "totalDistance", "distance");
    const distanceKm = meter != null && meter > 0 ? Math.round((meter / 1000) * 100) / 100 : 0;

    const art = sportart(w);
    out.push({
      // Suuntos Kennung ist eine Zeichenkette. Bewusst mit Praefix: der
      // Schluessel in activities ist (userId, externalId) OHNE Quelle — eine
      // reine Ziffernfolge koennte sonst eine Strava-Aktivitaet ueberschreiben.
      externalId: `suunto-${id}`,
      date: lokalesDatum(ms, zahl(w, "timeOffsetInMinutes", "timeOffset")),
      // Der vom Athleten vergebene Name, falls vorhanden — sonst die Sportart.
      // Ein echter Titel ("Künten - Longrun") ist fuer die Rueckmeldung nach
      // dem Training deutlich wertvoller als "Laufen".
      title: text(w, "workoutName", "name", "description") ?? art,
      type: art,
      distanceKm,
      durationMin,
      // Die Herzfrequenz liegt nach vorliegenden Beschreibungen in einem
      // `hrdata`-Unterobjekt; das Antwortschema ist nicht oeffentlich, deshalb
      // werden flache UND verschachtelte Namen gelesen.
      avgHr: pulsBpm(
        zahlTief(w, ["hrdata", "hrData", "heartRate"], "workoutAvgHR", "avgHeartRate", "averageHeartRate", "hrAvg", "average"),
      ),
      // Suunto liefert keine Pace — aus Distanz und Dauer gerechnet, wie bei Polar.
      avgPaceMinPerKm:
        distanceKm > 0 && durationMin > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
      source: SUUNTO_SOURCE,
    });
  }
  return out.filter((a) => a.date.length === 10);
}

// ── Gesundheitsdaten: Schlaf (GET /247samples/sleep) ────────────────────────

export type SuuntoDailyMetric = {
  date: string;
  sleepHours: number | null;
  sleepStatus: string | null;
  sleepDetail: Record<string, number> | null;
  /** Ende der Nacht als Date — daran haengt die Aufwach-Erkennung (lib/engines/wake.ts). */
  sleepEndAt: Date | null;
  restingHr: number | null;
  restingHrMethod: string | null;
  hrv: number | null;
  bodyBattery: number | null;
};

/**
 * Sekunden aus einem Feld, das eine Dauer meint.
 *
 * Suuntos Schlaf-Felder heissen `*Duration` und sind laut den Beispielwerten
 * der Webhook-Dokumentation SEKUNDEN (Duration 32460 = 9 h 01 min, passend zur
 * Spanne zwischen BedtimeStart und BedtimeEnd desselben Beispiels).
 */
function dauerSek(obj: Record<string, unknown>, ...kandidaten: string[]): number | null {
  const w = zahl(obj, ...kandidaten);
  return w != null && w >= 0 ? w : null;
}

/**
 * Zeitstempel als ISO-Zeichenkette.
 *
 * `BedtimeStart`/`BedtimeEnd` koennen als Millisekunden-Zahl oder als
 * ISO-Zeichenkette kommen — beides wird akzeptiert, statt auf eine Variante zu
 * wetten. Ein unbrauchbarer Wert wird zu `null` und nicht zu "Invalid Date",
 * das sonst als Zeichenkette in der Datenbank landen wuerde.
 */
function zeitpunkt(obj: Record<string, unknown>, ...kandidaten: string[]): Date | null {
  for (const k of kandidaten) {
    const w = obj[k];
    if (typeof w === "number" && w > 0) {
      const d = new Date(w < 1e12 ? w * 1000 : w);
      if (!Number.isNaN(d.getTime())) return d;
    }
    if (typeof w === "string" && w.trim()) {
      const d = new Date(w);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

/**
 * Schlafproben der letzten Tage.
 *
 * `from`/`to` sind PFLICHT (siehe Methoden-Falle im Kopf) und in
 * Millisekunden. Die Antwort traegt ein `samples`-Array, jede Probe ein
 * `entryData`-Objekt mit den eigentlichen Werten — so zeigt es Suuntos
 * Webhook-Dokumentation fuer dasselbe Datenformat.
 *
 * Die Feldnamen sind belegt (DeepSleepDuration, LightSleepDuration,
 * REMSleepDuration, Duration, HRAvg, HRMin, AvgHRV, SleepQualityScore,
 * BedtimeStart, BedtimeEnd, IsNap, SleepOnsetLatencyDuration,
 * WakeAfterSleepOnsetDuration), das RESPONSE-SCHEMA des Pull-Endpunkts ist es
 * nicht — deshalb wird durchgehend tolerant gelesen und ein fehlendes Feld
 * wird zu `null` statt zu einem Fehler.
 */
export async function fetchSuuntoSleep(
  accessToken: string,
  vonMs: number,
  bisMs: number,
): Promise<SuuntoDailyMetric[]> {
  const roh = await suuntoGet<unknown>(`/247samples/sleep?from=${vonMs}&to=${bisMs}`, accessToken);
  const proben = liste(roh);

  const proTag = new Map<string, SuuntoDailyMetric>();

  for (const probe of proben) {
    // Die Werte liegen eine Ebene tiefer in `entryData`; manche Umschlaege
    // legen sie flach daneben. Beides zulassen kostet nichts.
    const e = (probe.entryData && typeof probe.entryData === "object"
      ? (probe.entryData as Record<string, unknown>)
      : probe) as Record<string, unknown>;

    // Nickerchen zaehlen nicht als Nacht — sonst ueberschriebe ein
    // Mittagsschlaf die echte Nacht desselben Tages (dieselbe Regel wie bei
    // Polar und WHOOP).
    if (e.IsNap === true) continue;

    const ende = zeitpunkt(e, "BedtimeEnd", "bedtimeEnd", "DateTime");
    if (!ende) continue;

    // Der AUFWACH-Tag ist der richtige Tag: eine Nacht von 23:00 bis 07:00
    // gehoert zum Morgen, an dem sie ausgewertet wird — daran haengen
    // Morgennachricht und Tagesform.
    const datum = ende.toISOString().slice(0, 10);

    const tief = dauerSek(e, "DeepSleepDuration");
    const leicht = dauerSek(e, "LightSleepDuration");
    const rem = dauerSek(e, "REMSleepDuration");

    // Echte Schlafzeit, nicht Bettzeit. Erste Wahl: die Summe der Phasen.
    // Ersatzweise Gesamtdauer minus Einschlafzeit und Wachliegen — sonst
    // zaehlte die Zeit im Bett als Schlaf, derselbe Fehler, der bei WHOOP
    // schon einmal 8.4 statt 8.0 Stunden ergab.
    let sek: number | null = null;
    if (tief != null || leicht != null || rem != null) {
      sek = (tief ?? 0) + (leicht ?? 0) + (rem ?? 0);
    } else {
      const gesamt = dauerSek(e, "Duration");
      if (gesamt != null) {
        sek = gesamt - (dauerSek(e, "SleepOnsetLatencyDuration") ?? 0) - (dauerSek(e, "WakeAfterSleepOnsetDuration") ?? 0);
      }
    }
    // Eine "Nacht" unter 30 Minuten ist keine — meist ein Messfehler oder ein
    // nicht als solches markiertes Nickerchen.
    if (sek != null && sek < 1800) sek = null;

    const detail: Record<string, number> = {};
    if (tief != null) detail.tiefMin = Math.round(tief / 60);
    if (leicht != null) detail.leichtMin = Math.round(leicht / 60);
    if (rem != null) detail.remMin = Math.round(rem / 60);
    const wach = dauerSek(e, "WakeAfterSleepOnsetDuration");
    if (wach != null) detail.wachMin = Math.round(wach / 60);
    const score = zahl(e, "SleepQualityScore");
    if (score != null) detail.score = Math.round(score);
    const spo2 = zahl(e, "MaxSpo2");
    if (spo2 != null && spo2 > 0 && spo2 <= 100) detail.spo2 = Math.round(spo2);

    const hrv = zahl(e, "AvgHRV");
    const eintrag: SuuntoDailyMetric = {
      date: datum,
      sleepHours: sek != null ? Math.round((sek / 3600) * 10) / 10 : null,
      // Suunto kennzeichnet nach aktueller Doku keine noch nicht fertig
      // ausgewertete Nacht (kein Pendant zu Garmins AUTO_TENTATIVE oder WHOOPs
      // PENDING_SCORE). `null` heisst hier ehrlich "keine Angabe" — die
      // Aufwach-Erkennung faellt dann auf ihre Stabilitaetspruefung zurueck.
      sleepStatus: null,
      sleepDetail: Object.keys(detail).length > 0 ? detail : null,
      sleepEndAt: ende,
      // HRMin, nicht HRAvg — siehe RHR_SUUNTO_SLEEP_MIN in restingHrMethod.ts.
      // pulsBpm faengt dabei auch eine Angabe in Hertz ab.
      restingHr: pulsBpm(zahl(e, "HRMin")),
      restingHrMethod: null,
      hrv: hrv != null && hrv > 0 && hrv < 500 ? Math.round(hrv) : null,
      // Balance/StressState BEWUSST nicht auf Body Battery umgerechnet: die
      // Wertebereiche sind nirgends dokumentiert.
      bodyBattery: null,
    };
    if (eintrag.restingHr != null) eintrag.restingHrMethod = RHR_SUUNTO_SLEEP_MIN;

    // Liegen fuer denselben Aufwach-Tag mehrere Proben vor, gewinnt die
    // laengere Nacht — sonst koennte ein kurzes Aufwachen die Hauptnacht
    // verdraengen.
    const vorhanden = proTag.get(datum);
    if (!vorhanden || (eintrag.sleepHours ?? 0) > (vorhanden.sleepHours ?? 0)) proTag.set(datum, eintrag);
  }

  return [...proTag.values()];
}

// ── NICHT GEBAUT, und warum ─────────────────────────────────────────────────
//
// ERHOLUNG (/247samples/recovery): liefert `Balance` und `StressState`. Beide
// ohne dokumentierten Wertebereich — eine Umrechnung auf die 0-100-Skala von
// Body Battery waere geraten. Sobald ein echter Zugang die Spannweite zeigt,
// ist das ein Einzeiler hier plus ein Feld im Sync.
//
// TAGESAKTIVITAET (/247samples/activity): Schritte und Kalorien. Das Projekt
// wertet beides nirgends aus (die Trainingslast kommt aus Einheiten, nicht aus
// Schrittzahlen) — es waere ein Abruf pro Sync ohne Leser.
//
// FIT-DATEI-DOWNLOAD (/v2/workout/exportFit/{id}): waere der Weg zu
// Rundenzeiten und Herzfrequenz-Verlauf. Braucht einen FIT-Parser als neue
// Abhaengigkeit und lohnt erst, wenn die Grundanbindung ueberhaupt laeuft.
//
// TRAININGS AUF DIE UHR SCHIEBEN: Suuntos API kennt Routen (GPX) und
// SuuntoPlus-Guides, aber nichts, was Garmins Workout-Kalender entspraeche.
// Der "Auf die Uhr"-Knopf auf /plan bleibt deshalb Garmin-only.

/** Roher Abruf fuer die Live-Werkzeuge (Phase 10) — inklusive Subscription-Key-Header. */
export async function suuntoRawGet<T>(pfad: string, accessToken: string): Promise<T | null> {
  return suuntoGet<T>(pfad, accessToken);
}
