// Google Health API (v4) — die Nachfolgerin der Fitbit Web API, und zugleich
// der Weg zu allem, was ein Athlet ueber die Google-Health-App auf dem Handy
// einsammelt. Gebaut gegen Googles REST-Referenz (developers.google.com/health,
// Stand September 2026), nicht gegen Annahmen; was sich dort nicht belegen
// liess, steht unten als "NICHT GEBAUT" oder wird tolerant gelesen.
//
// ── WAS DIESE QUELLE IST, UND WAS SIE NICHT IST ────────────────────────────
//
// Sie ist ein AGGREGATOR, kein Geraet. Ein Fitbit oder eine Pixel Watch
// schreibt direkt in das Google-Konto; alles andere (Amazfit ueber Zepp,
// Xiaomi ueber Mi Fitness, Samsung Health, Garmin) kommt nur an, wenn der
// Athlet die Google-Health-App installiert und dort Health Connect (Android)
// oder Apple Health (iPhone) freigegeben hat. Jeder Messpunkt traegt seine
// Herkunft (`dataSource`: Geraetename, Plattform, Aufzeichnungsart) — die
// landet in health_metrics.origin, damit "laut Google Health" zu "laut Fitbit
// Charge 6" oder "laut Zepp" wird. Dieselbe Loesung wie bei Apple Health, aus
// demselben Grund: der Sammler misst nichts.
//
// Auf dem iPhone bringt die Quelle NICHTS, was die eigene Sync-App nicht
// schon holt (sie liest dasselbe Apple Health). Ihr Wert liegt bei Android:
// dort schliesst sie die Luecke, fuer die es sonst eine eigene Android-App
// braeuchte.
//
// ── DREI DINGE, DIE GOOGLE ANDERS MACHT ────────────────────────────────────
//
// 1. GOOGLE-OAUTH, NICHT FITBIT-OAUTH. Zugangsdaten aus einem Google-Cloud-
//    Projekt; alle Health-Scopes gelten als "restricted". Ohne Verifizierung
//    (App-Review plus CASA-Sicherheitspruefung) ist die App auf 100 Nutzer
//    begrenzt und zeigt beim Verbinden einen Warnbildschirm. Und: steht der
//    OAuth-Client im Status "Testing", laufen Refresh-Tokens nach 7 Tagen ab
//    — dieselbe Falle wie beim Google-Kalender (lib/calendar/google.ts).
// 2. EIN REFRESH GIBT KEIN NEUES REFRESH-TOKEN. Google rotiert es nicht; das
//    alte bleibt gueltig. lib/anbieterZugang.ts uebernimmt deshalb nur das
//    Zugriffs-Token und den Ablauf.
// 3. ALLE ZAHLEN ALS ZEICHENKETTEN ODER IN GRUNDEINHEITEN. int64-Felder
//    kommen als String ("count": "1234"), Distanz in MILLIMETERN, Gewicht in
//    GRAMM, Dauern als "1234.5s". Wer hier Meter oder Kilogramm liest, hat
//    eine Einheit um den Faktor 1000 daneben.
//
// ── ZEIT ───────────────────────────────────────────────────────────────────
//
// Jeder Zeitraum traegt neben dem UTC-Stempel den Offset UND die zivile
// Ortszeit (`civilStartTime`: {date, time}). Genommen wird die zivile Zeit,
// wenn sie da ist — sie ist die Wanduhr am Trainingsort, ohne Umrechnung.
// Fehlt sie, gilt Stempel plus Offset; erst danach die Zone des Athleten.
// Diese Reihenfolge ist keine Kosmetik: eine Einheit um 23:40 Ortszeit darf
// weder auf den Folgetag (UTC) noch auf den Vortag (Serverzone) rutschen —
// die Fehlerklasse hat in diesem Projekt schon viermal zugeschlagen.

import { anbieterFetch, apiUrl, tokenFetch } from "./anbieterFetch";
import { publicAppUrl } from "./appUrl";
import { tokenFehlerText } from "./oauthFehler";
import { RHR_DEVICE } from "./restingHrMethod";
import { shiftIsoDate, zonenTeile } from "./time";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://health.googleapis.com/v4";

/** Quellenname in activities/health_metrics — muss exakt so heissen (lib/sourcePriority.ts). */
export const GOOGLE_HEALTH_SOURCE = "Google Health";

/**
 * Die angeforderten Scopes — alle nur lesend, und GENAU die vier, deren
 * Daten der Code auch benutzt:
 *   activity_and_fitness  Trainings (exercise), Schritte, VO2max
 *   health_metrics_…      Puls, Ruhepuls, HRV, SpO2, Atmung, Gewicht, Fett
 *   sleep                 Naechte mit Phasen
 *   settings              gekoppelte Geraete (Live-Werkzeug get_google_health_devices)
 *
 * BEWUSST NICHT dabei: `profile` (getIdentity nimmt jeden der obigen Scopes,
 * getProfile wird nie aufgerufen), `location` (der TCX-Export mit Strecke ist
 * nicht gebaut) und `nutrition` (Ernaehrung kommt aus der eigenen
 * Foto-Analyse). Jeder Health-Scope gilt bei Google als "restricted" und
 * verlangt in der Verifizierung eine eigene Begruendung plus Demovideo, in
 * dem seine Verwendung zu sehen ist — ein Scope ohne Verwendung ist dort ein
 * Ablehnungsgrund, kein Vorrat. Braucht ein spaeteres Feature einen weiteren,
 * kommt er ueber `include_granted_scopes` dazu, ohne die bestehende Freigabe
 * zu verlieren. Die Liste steht in DEPLOYMENT.md 10h wortgleich; die
 * Konsole (Datenzugriff) muss genau dieselben vier zeigen.
 */
export const GOOGLE_HEALTH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.settings.readonly",
];

export class GoogleHealthApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GoogleHealthApiError";
    this.status = status;
  }
}

export function googleHealthKonfiguriert(): boolean {
  return Boolean(process.env.GOOGLE_HEALTH_CLIENT_ID && process.env.GOOGLE_HEALTH_CLIENT_SECRET);
}

function redirectUri(): string {
  return `${publicAppUrl()}/api/connections/google-health/callback`;
}

// ── OAuth ───────────────────────────────────────────────────────────────────

export function googleHealthAuthorizeUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_HEALTH_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_HEALTH_SCOPES.join(" "),
    state,
    // Ohne diese beiden kommt KEIN Refresh-Token: access_type=offline fordert
    // eines an, prompt=consent erzwingt es auch bei einer erneuten Freigabe
    // (Google liefert es sonst nur beim allerersten Mal).
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  return `${AUTH_URL}?${p.toString()}`;
}

export type GoogleHealthTokenAntwort = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
};

async function tokenAnfrage(body: Record<string, string>): Promise<GoogleHealthTokenAntwort> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    // invalid_grant heisst fast immer: Freigabe entzogen ODER das
    // Refresh-Token ist abgelaufen, weil der OAuth-Client noch im Status
    // "Testing" steht (7-Tage-Frist).
    if (text.includes("invalid_grant")) {
      throw new GoogleHealthApiError(
        "Google hat den Zugang abgelehnt — die Freigabe wurde entzogen oder ist abgelaufen. Bitte neu verbinden.",
        res.status,
      );
    }
    throw new GoogleHealthApiError(tokenFehlerText("Google", res.status, text), res.status);
  }
  return JSON.parse(text) as GoogleHealthTokenAntwort;
}

export function exchangeGoogleHealthCode(code: string): Promise<GoogleHealthTokenAntwort> {
  return tokenAnfrage({
    code,
    client_id: process.env.GOOGLE_HEALTH_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_HEALTH_CLIENT_SECRET ?? "",
    redirect_uri: redirectUri(),
    grant_type: "authorization_code",
  });
}

/** Google rotiert das Refresh-Token NICHT — die Antwort traegt keines. */
export function refreshGoogleHealthToken(refreshToken: string): Promise<GoogleHealthTokenAntwort> {
  return tokenAnfrage({
    refresh_token: refreshToken,
    client_id: process.env.GOOGLE_HEALTH_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_HEALTH_CLIENT_SECRET ?? "",
    grant_type: "refresh_token",
  });
}

/**
 * Freigabe bei Google zurueckziehen (beim Trennen). Best-effort: Google
 * antwortet 200 bei Erfolg, 400 wenn das Token schon ungueltig ist — beides
 * heisst "es gibt nichts mehr".
 */
export async function revokeGoogleHealthToken(token: string): Promise<void> {
  await tokenFetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" });
}

// ── Rohabruf ────────────────────────────────────────────────────────────────

function fehlerText(status: number, pfad: string, rumpf: string): string {
  if (status === 401) return "Google-Zugang abgelaufen oder widerrufen — bitte unter Verbindungen neu verbinden.";
  if (status === 403) {
    // Drei Ursachen, alle nur vom Betreiber oder Athleten zu beheben — und
    // Google nennt sie im Rumpf beim Namen.
    if (/ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient/i.test(rumpf)) {
      return "Google verweigert den Zugriff: eine Berechtigung fehlt. Bitte trennen und neu verbinden, dann alle Haken setzen.";
    }
    if (/API has not been used|is disabled|not enabled/i.test(rumpf)) {
      return "Die Google Health API ist im Google-Cloud-Projekt nicht aktiviert (DEPLOYMENT.md 10h).";
    }
    return "Google verweigert den Zugriff (Kontingent, fehlende Verifizierung oder der 100-Nutzer-Deckel).";
  }
  if (status === 429) return "Google bremst (zu viele Anfragen) — der nächste automatische Abruf versucht es erneut.";
  // Googles Fehlerkatalog: ACCOUNT_NOT_LINKED, "The Google account is not linked
  // to a Fitbit account." (400). Die Antwort selbst sagt "not linked to Google
  // Health". So stand es am 24.09.2026 bei der einzigen Verbindung in
  // Produktion — kein Fehler im Code, nur der Athlet kann es beheben.
  if (status === 400 && /ACCOUNT_NOT_LINKED|not linked to (Google Health|a Fitbit)/i.test(rumpf)) {
    return "Dieses Google-Konto ist mit keinem Fitbit- bzw. Google-Health-Konto verknüpft, deshalb hat Google dazu keine Daten. In der Fitbit- bzw. Google-Health-App mit genau diesem Google-Konto anmelden — danach klappt der nächste Abruf von selbst.";
  }
  const grund = googleGrund(rumpf);
  return `Google Health antwortete auf ${pfad} mit Fehler ${status}${grund ? ` (${grund})` : ""}.`;
}

/**
 * Googles eigene Begründung aus dem Fehlerrumpf ({error: {status, message}}),
 * gekürzt. Ohne sie war ein 400 nicht zu deuten: in Produktion scheiterte ein
 * Konto vom 21.09.2026 an bei jedem Abruf mit "Fehler 400", und weder die
 * Sync-Spur noch sonst etwas nannte den Grund. Der Rumpf nennt nur, was an der
 * Anfrage oder am Konto nicht stimmt — keine Gesundheitsdaten.
 */
function googleGrund(rumpf: string): string | null {
  try {
    const j = JSON.parse(rumpf) as { error?: { status?: unknown; message?: unknown } };
    const teile = [j.error?.status, j.error?.message]
      .filter((x): x is string => typeof x === "string" && x.trim() !== "")
      .map((x) => x.trim());
    return teile.length ? teile.join(": ").slice(0, 240) : null;
  } catch {
    return null;
  }
}

async function antwort<T>(res: Response, pfad: string): Promise<T | null> {
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) {
    const rumpf = await res.text().catch(() => "");
    throw new GoogleHealthApiError(fehlerText(res.status, pfad, rumpf), res.status);
  }
  // Nicht ungeprueft res.json(): eine HTML-Wartungsseite bei Status 200 waere
  // sonst ein roher englischer SyntaxError auf /verbindungen.
  try {
    return (await res.json()) as T;
  } catch {
    throw new GoogleHealthApiError(
      `Google Health hat auf ${pfad} keine verwertbaren Daten geliefert (unerwartetes Format).`,
      200,
    );
  }
}

/** Ein authentifizierter GET. `null` bei 204/404 ("dazu gibt es nichts"). */
export async function googleHealthGet<T>(
  pfad: string,
  token: string,
  query: Record<string, string> = {},
): Promise<T | null> {
  const url = new URL(apiUrl(API_BASE, pfad));
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await anbieterFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  return antwort<T>(res, pfad);
}

async function googleHealthPost<T>(pfad: string, token: string, body: unknown): Promise<T | null> {
  const res = await anbieterFetch(apiUrl(API_BASE, pfad), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return antwort<T>(res, pfad);
}

// ── Typen der Antworten (nur, was gelesen wird) ─────────────────────────────

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** int64 kommt als String, Gleitkomma als Zahl — beides zu einer Zahl. */
function zahl(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Protobuf-Duration ("1234.5s") in Sekunden. */
export function dauerSekunden(v: unknown): number | null {
  if (typeof v !== "string") return zahl(v);
  const m = /^(-?\d+(?:\.\d+)?)s$/.exec(v.trim());
  // Ohne "s" eine nackte Zahl als Zeichenkette (int64-Schreibweise).
  return m ? Number(m[1]) : zahl(v);
}

export type CivilDateTime = {
  date?: { year?: number; month?: number; day?: number };
  time?: { hours?: number; minutes?: number; seconds?: number };
};

type Intervall = {
  startTime?: string;
  endTime?: string;
  startUtcOffset?: string;
  endUtcOffset?: string;
  civilStartTime?: CivilDateTime;
  civilEndTime?: CivilDateTime;
};

type SampleTime = { physicalTime?: string; utcOffset?: string; civilTime?: CivilDateTime };

export type GoogleHealthDataSource = {
  recordingMethod?: string;
  device?: { displayName?: string; formFactor?: string; manufacturer?: string; model?: string };
  application?: { platform?: string; packageName?: string; name?: string };
};

export type GoogleHealthDataPoint = {
  name?: string;
  dataSource?: GoogleHealthDataSource;
  exercise?: Obj;
  sleep?: Obj;
  steps?: Obj;
  weight?: Obj;
  bodyFat?: Obj;
  dailyRestingHeartRate?: Obj;
  dailyHeartRateVariability?: Obj;
  dailyOxygenSaturation?: Obj;
  dailyRespiratoryRate?: Obj;
  dailyVo2Max?: Obj;
  vo2Max?: Obj;
  [k: string]: unknown;
};

// ── Zeit ────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function civilDatum(c: CivilDateTime | undefined): string | null {
  const d = c?.date;
  if (!d || !d.year || !d.month || !d.day) return null;
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

function civilUhrzeit(c: CivilDateTime | undefined): string | null {
  const t = c?.time;
  if (!t || typeof t.hours !== "number") return null;
  return `${pad(t.hours)}:${pad(t.minutes ?? 0)}:${pad(t.seconds ?? 0)}`;
}

/**
 * Ortsdatum und -uhrzeit eines Zeitpunkts: zivile Zeit > Stempel+Offset >
 * Zone des Athleten. Siehe Kopfkommentar, Abschnitt ZEIT.
 */
export function ortszeit(
  stempel: string | undefined,
  offset: string | undefined,
  civil: CivilDateTime | undefined,
  zone: string,
): { datum: string; uhrzeit: string } | null {
  const cd = civilDatum(civil);
  if (cd) return { datum: cd, uhrzeit: civilUhrzeit(civil) ?? "00:00:00" };
  if (!stempel) return null;
  const ms = Date.parse(stempel);
  if (!Number.isFinite(ms)) return null;
  const off = dauerSekunden(offset);
  if (off != null) {
    const lokal = new Date(ms + off * 1000);
    return {
      datum: lokal.toISOString().slice(0, 10),
      uhrzeit: lokal.toISOString().slice(11, 19),
    };
  }
  const t = zonenTeile(ms, zone);
  return { datum: t.iso, uhrzeit: `${pad(t.hour)}:${pad(t.minute)}:00` };
}

function datumAusDate(v: unknown): string | null {
  if (!istObj(v)) return null;
  return civilDatum({ date: v as CivilDateTime["date"] });
}

// ── Herkunft ────────────────────────────────────────────────────────────────

/**
 * Lesbarer Name der messenden Stelle fuer health_metrics.origin.
 *
 * Geraetename zuerst ("Fitbit Charge 6", "Pixel Watch 3"), sonst der Name
 * der schreibenden App — bei Health-Connect-Daten ist das die Fremd-App
 * (Zepp, Samsung Health), und genau die will der Athlet lesen. Ein
 * Paketname ("com.huami.watch.hmwatchmanager") wird uebersetzt, wenn er
 * bekannt ist, sonst so gezeigt, wie er ist: besser als nichts.
 */
export function herkunftAus(q: GoogleHealthDataSource | undefined): string | null {
  if (!q) return null;
  const geraet = q.device?.displayName?.trim();
  if (geraet) return geraet;
  const hersteller = q.device?.manufacturer?.trim();
  const modell = q.device?.model?.trim();
  if (hersteller || modell) return [hersteller, modell].filter(Boolean).join(" ");
  const app = q.application?.name?.trim();
  if (app) return app;
  const paket = q.application?.packageName?.toLowerCase() ?? "";
  if (!paket) return null;
  if (paket.includes("huami") || paket.includes("zepp")) return "Zepp";
  if (paket.includes("xiaomi") || paket.includes("mi.health") || paket.includes("mifit")) return "Mi Fitness";
  // Samsungs Paket heisst "com.sec.android.app.shealth" — kein "samsung" drin.
  if (paket.includes("shealth") || (paket.includes("samsung") && paket.includes("health"))) return "Samsung Health";
  if (paket.includes("garmin")) return "Garmin";
  if (paket.includes("fitbit")) return "Fitbit";
  if (paket.includes("polar")) return "Polar";
  if (paket.includes("withings")) return "Withings";
  if (paket.includes("ouraring")) return "Oura";
  if (paket.includes("whoop")) return "WHOOP";
  if (paket.includes("strava")) return "Strava";
  if (paket.includes("google") && paket.includes("fitness")) return "Google Fit";
  return q.application?.packageName ?? null;
}

// ── Sportarten ──────────────────────────────────────────────────────────────

/**
 * Googles exerciseType (200+ Werte) auf unsere Typen — dieselben Begriffe
 * wie bei Strava und WHOOP ("Lauf" | "Rad" | "Kraft" | …), damit
 * classifySport und die Duplikat-Gruppierung sie wiedererkennen.
 *
 * Exakte Treffer zuerst, danach Schluesselwoerter: die Aufzaehlung ist lang
 * und wird von Google erweitert; ein unbekannter Wert wird lesbar gemacht
 * statt verworfen.
 */
const SPORT_EXAKT: Record<string, { title: string; type: string }> = {
  RUNNING: { title: "Lauf", type: "Lauf" },
  TRAIL_RUN: { title: "Trail-Lauf", type: "Lauf" },
  TRAIL_RUNNING: { title: "Trail-Lauf", type: "Lauf" },
  TREADMILL: { title: "Laufband", type: "Lauf" },
  TREADMILL_RUNNING: { title: "Laufband", type: "Lauf" },
  INCLINE_RUN: { title: "Bergauf-Lauf", type: "Lauf" },
  TRACK_RUN: { title: "Bahntraining", type: "Lauf" },
  BIKING: { title: "Radfahrt", type: "Rad" },
  CYCLING: { title: "Radfahrt", type: "Rad" },
  MOUNTAIN_BIKE: { title: "Mountainbike", type: "Rad" },
  MOUNTAIN_BIKING: { title: "Mountainbike", type: "Rad" },
  STATIONARY_BIKE: { title: "Indoor-Rad", type: "Rad" },
  SPINNING: { title: "Indoor-Rad", type: "Rad" },
  E_BIKE: { title: "E-Bike", type: "E-Bike" },
  EBIKE: { title: "E-Bike", type: "E-Bike" },
  SWIMMING: { title: "Schwimmen", type: "Schwimmen" },
  SWIMMING_POOL: { title: "Schwimmen", type: "Schwimmen" },
  SWIMMING_OPEN_WATER: { title: "Freiwasser", type: "Schwimmen" },
  STRENGTH_TRAINING: { title: "Krafttraining", type: "Kraft" },
  WEIGHTS: { title: "Krafttraining", type: "Kraft" },
  FREE_WEIGHTS: { title: "Krafttraining", type: "Kraft" },
  WEIGHT_TRAINING: { title: "Krafttraining", type: "Kraft" },
  CROSSFIT: { title: "CrossFit", type: "Kraft" },
  HIIT: { title: "HIIT", type: "Kraft" },
  HIGH_INTENSITY_INTERVAL_TRAINING: { title: "HIIT", type: "Kraft" },
  CIRCUIT_TRAINING: { title: "Zirkeltraining", type: "Kraft" },
  BOOTCAMP: { title: "Bootcamp", type: "Kraft" },
  CALISTHENICS: { title: "Calisthenics", type: "Kraft" },
  KETTLEBELL: { title: "Kettlebell", type: "Kraft" },
  HIKING: { title: "Wanderung", type: "Wandern" },
  WALKING: { title: "Spaziergang", type: "Gehen" },
  WALK: { title: "Spaziergang", type: "Gehen" },
  ROWING: { title: "Rudern", type: "Rudern" },
  ROWING_MACHINE: { title: "Rudern", type: "Rudern" },
  ELLIPTICAL: { title: "Crosstrainer", type: "Sonstiges" },
  STAIR_CLIMBING: { title: "Treppensteigen", type: "Sonstiges" },
  STAIRMASTER: { title: "Treppensteigen", type: "Sonstiges" },
  YOGA: { title: "Yoga", type: "Yoga" },
  PILATES: { title: "Pilates", type: "Sonstiges" },
  STRETCHING: { title: "Dehnen", type: "Sonstiges" },
  SOCCER: { title: "Fussball", type: "Fussball" },
  FOOTBALL_SOCCER: { title: "Fussball", type: "Fussball" },
  SKIING: { title: "Ski", type: "Ski" },
  DOWNHILL_SKIING: { title: "Ski alpin", type: "Ski alpin" },
  CROSS_COUNTRY_SKIING: { title: "Langlauf", type: "Ski" },
  SNOWBOARDING: { title: "Snowboard", type: "Snowboard" },
  MOTORCYCLING: { title: "Motocross", type: "MX" },
  MOTOCROSS: { title: "Motocross", type: "MX" },
  TRIATHLON: { title: "Triathlon", type: "Sonstiges" },
  DUATHLON: { title: "Duathlon", type: "Lauf" },
};

export function sportAusTyp(exerciseType: string | undefined, displayName?: string): { title: string; type: string } {
  const key = (exerciseType ?? "").toUpperCase();
  const exakt = SPORT_EXAKT[key];
  if (exakt) return { title: displayName?.trim() || exakt.title, type: exakt.type };
  // Schluesselwoerter — Reihenfolge zaehlt: "TREADMILL_WALKING" ist Gehen,
  // nicht Lauf; "E_BIKE" wurde oben schon abgefangen.
  const type =
    key.includes("WALK") ? "Gehen"
    : key.includes("HIK") ? "Wandern"
    : key.includes("RUN") || key.includes("JOG") ? "Lauf"
    : key.includes("BIK") || key.includes("CYCL") ? "Rad"
    : key.includes("SWIM") ? "Schwimmen"
    : key.includes("STRENGTH") || key.includes("WEIGHT") || key.includes("LIFT") ? "Kraft"
    : key.includes("ROW") ? "Rudern"
    : key.includes("SNOWBOARD") ? "Snowboard"
    : key.includes("SKI") ? "Ski"
    : key.includes("SOCCER") ? "Fussball"
    : key.includes("YOGA") ? "Yoga"
    : key.includes("MOTO") ? "MX"
    : key.includes("GOLF") ? "Golf"
    : "Sonstiges";
  const lesbar =
    displayName?.trim() ||
    (key && key !== "OTHER" && key !== "EXERCISE_TYPE_UNSPECIFIED"
      ? key.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      : "Training");
  return { title: lesbar, type };
}

// ── Trainings ───────────────────────────────────────────────────────────────

export type GoogleHealthActivity = {
  externalId: string;
  date: string;
  startedAt: string | null;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  calories: number | null;
  source: string;
  /** Wer die Einheit aufgezeichnet hat — nur fuer die Sync-Spur, keine Spalte. */
  herkunft: string | null;
};

function idAus(name: string | undefined): string | null {
  if (!name) return null;
  const teil = name.split("/").pop();
  return teil ? teil : null;
}

/** Eine Exercise-Session in eine Aktivitaet — `null`, wenn Pflichtangaben fehlen. */
export function leseExercise(dp: GoogleHealthDataPoint, zone: string): GoogleHealthActivity | null {
  const e = dp.exercise;
  if (!istObj(e)) return null;
  const id = idAus(dp.name);
  if (!id) return null;
  const iv = istObj(e.interval) ? (e.interval as Intervall) : {};
  const start = ortszeit(iv.startTime, iv.startUtcOffset, iv.civilStartTime, zone);
  if (!start) return null;

  // activeDuration (ohne Pausen) vor der Spanne — die Spanne enthaelt die
  // Pausen und macht aus einem 45-Minuten-Lauf mit Kaffeestopp eine Stunde.
  let sekunden = dauerSekunden(e.activeDuration);
  if (sekunden == null || sekunden <= 0) {
    const a = iv.startTime ? Date.parse(iv.startTime) : NaN;
    const b = iv.endTime ? Date.parse(iv.endTime) : NaN;
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) sekunden = (b - a) / 1000;
  }
  if (sekunden == null || sekunden <= 0) return null;
  const durationMin = Math.round(sekunden / 60);
  if (durationMin <= 0) return null;

  const m = istObj(e.metricsSummary) ? e.metricsSummary : {};
  const mm = zahl(m.distanceMillimeters);
  const distanceKm = mm != null && mm > 0 ? Math.round((mm / 1_000_000) * 100) / 100 : 0;
  const hr = zahl(m.averageHeartRateBeatsPerMinute);
  const kcal = zahl(m.caloriesKcal);
  const sport = sportAusTyp(typeof e.exerciseType === "string" ? e.exerciseType : undefined, typeof e.displayName === "string" ? e.displayName : undefined);

  return {
    // Mit Praefix: der Schluessel in activities ist (userId, externalId) OHNE
    // Quelle — eine reine Ziffernfolge koennte eine Strava-Aktivitaet
    // ueberschreiben.
    externalId: `google-health-${id}`,
    date: start.datum,
    startedAt: `${start.datum} ${start.uhrzeit.slice(0, 5)}:00`,
    title: sport.title,
    type: sport.type,
    distanceKm,
    durationMin,
    avgHr: hr != null && hr > 0 ? Math.round(hr) : null,
    avgPaceMinPerKm: distanceKm > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
    calories: kcal != null && kcal > 0 ? Math.round(kcal) : null,
    source: GOOGLE_HEALTH_SOURCE,
    herkunft: herkunftAus(dp.dataSource),
  };
}

/** Sessions werden zu hoechstens 25 je Seite geliefert. */
const SESSION_SEITE = 25;
/** Sicherheitsdeckel: 40 Seiten = 1000 Sessions je Lauf. */
const MAX_SEITEN = 40;

async function listeDataPoints(
  token: string,
  dataType: string,
  filter: string,
  pageSize: number,
  maxSeiten = MAX_SEITEN,
): Promise<GoogleHealthDataPoint[]> {
  const out: GoogleHealthDataPoint[] = [];
  let pageToken: string | undefined;
  for (let seite = 0; seite < maxSeiten; seite++) {
    const r = await googleHealthGet<{ dataPoints?: GoogleHealthDataPoint[]; nextPageToken?: string }>(
      `/users/me/dataTypes/${dataType}/dataPoints`,
      token,
      { filter, pageSize: String(pageSize), ...(pageToken ? { pageToken } : {}) },
    );
    out.push(...(r?.dataPoints ?? []));
    pageToken = r?.nextPageToken || undefined;
    if (!pageToken) break;
    if (seite === maxSeiten - 1) {
      console.warn(`Google Health ${dataType}: Abbruch nach ${maxSeiten} Seiten — Rest beim naechsten Mal.`);
    }
  }
  return out;
}

/** Filter fuer eine Session/ein Intervall ueber zivile Ortstage [von, bis]. */
export function zivilFilter(feld: string, vonIso: string, bisIso: string): string {
  return `${feld}.interval.civil_start_time >= "${vonIso}" AND ${feld}.interval.civil_start_time < "${shiftIsoDate(bisIso, 1)}"`;
}

/** Filter fuer Tageswerte ueber [von, bis]. */
export function tagesFilter(feld: string, vonIso: string, bisIso: string): string {
  return `${feld}.date >= "${vonIso}" AND ${feld}.date < "${shiftIsoDate(bisIso, 1)}"`;
}

/** Filter fuer Einzelmessungen (Gewicht, Koerperfett) ueber zivile Tage. */
export function probenFilter(feld: string, vonIso: string, bisIso: string): string {
  return `${feld}.sample_time.civil_time >= "${vonIso}" AND ${feld}.sample_time.civil_time < "${shiftIsoDate(bisIso, 1)}"`;
}

export async function fetchGoogleHealthExercises(
  token: string,
  vonIso: string,
  bisIso: string,
  zone: string,
): Promise<GoogleHealthActivity[]> {
  const punkte = await listeDataPoints(token, "exercise", zivilFilter("exercise", vonIso, bisIso), SESSION_SEITE);
  const out: GoogleHealthActivity[] = [];
  const gesehen = new Set<string>();
  for (const dp of punkte) {
    const a = leseExercise(dp, zone);
    if (!a || gesehen.has(a.externalId)) continue;
    gesehen.add(a.externalId);
    out.push(a);
  }
  return out;
}

// ── Schlaf ──────────────────────────────────────────────────────────────────

export type GoogleHealthNacht = {
  /** Tag des Aufwachens. */
  date: string;
  sleepHours: number;
  sleepEndAt: Date | null;
  sleepDetail: Record<string, unknown>;
  herkunft: string | null;
};

const PHASEN: Record<string, "tiefMin" | "leichtMin" | "remMin" | "wachMin"> = {
  DEEP: "tiefMin",
  LIGHT: "leichtMin",
  REM: "remMin",
  AWAKE: "wachMin",
  RESTLESS: "wachMin",
};

/** Eine Sleep-Session — `null` ohne Ende oder ohne Dauer. */
export function leseSleep(dp: GoogleHealthDataPoint, zone: string): GoogleHealthNacht | null {
  const s = dp.sleep;
  if (!istObj(s)) return null;
  const iv = istObj(s.interval) ? (s.interval as Intervall) : {};
  const ende = ortszeit(iv.endTime, iv.endUtcOffset, iv.civilEndTime, zone);
  if (!ende) return null;

  const summary = istObj(s.summary) ? s.summary : {};
  let asleep = zahl(summary.minutesAsleep);
  const inBett = zahl(summary.minutesInSleepPeriod);
  const wach = zahl(summary.minutesAwake);
  if (asleep == null && inBett != null) asleep = inBett - (wach ?? 0);

  // Phasen: aus der Zusammenfassung, sonst aus den Abschnitten gerechnet.
  // Bei "CLASSIC" (nur AWAKE/RESTLESS/ASLEEP) bleiben Tief/Leicht/REM leer —
  // eine Aufteilung, die das Geraet nicht gemessen hat, wird nicht erfunden.
  const detail: Record<string, unknown> = {};
  const summen: Record<string, number> = {};
  const stagesSummary = Array.isArray(summary.stagesSummary) ? summary.stagesSummary : [];
  for (const st of stagesSummary) {
    if (!istObj(st)) continue;
    const feld = PHASEN[String(st.type ?? "")];
    const min = zahl(st.minutes);
    if (feld && min != null) summen[feld] = (summen[feld] ?? 0) + min;
  }
  if (Object.keys(summen).length === 0 && Array.isArray(s.stages)) {
    for (const st of s.stages) {
      if (!istObj(st)) continue;
      const feld = PHASEN[String(st.type ?? "")];
      const a = typeof st.startTime === "string" ? Date.parse(st.startTime) : NaN;
      const b = typeof st.endTime === "string" ? Date.parse(st.endTime) : NaN;
      if (feld && Number.isFinite(a) && Number.isFinite(b) && b > a) summen[feld] = (summen[feld] ?? 0) + (b - a) / 60000;
    }
    if (asleep == null) {
      const geschlafen = (summen.tiefMin ?? 0) + (summen.leichtMin ?? 0) + (summen.remMin ?? 0);
      if (geschlafen > 0) asleep = geschlafen;
    }
  }
  for (const [k, v] of Object.entries(summen)) detail[k] = Math.round(v);
  if (asleep == null || asleep <= 0) return null;

  const endeMs = iv.endTime ? Date.parse(iv.endTime) : NaN;
  return {
    date: ende.datum,
    sleepHours: Math.round((asleep / 60) * 10) / 10,
    sleepEndAt: Number.isFinite(endeMs) ? new Date(endeMs) : null,
    sleepDetail: detail,
    herkunft: herkunftAus(dp.dataSource),
  };
}

/**
 * Naechte je Aufwach-Tag — bei mehreren Sessions an einem Tag (Nickerchen)
 * zaehlt die laengste. Der Filter laeuft ueber das ENDE, weil eine Nacht zum
 * Tag des Aufwachens gehoert.
 */
export async function fetchGoogleHealthSleep(
  token: string,
  vonIso: string,
  bisIso: string,
  zone: string,
): Promise<Map<string, GoogleHealthNacht>> {
  // Ende-Filter in UTC, grosszuegig um einen Tag erweitert — die zivile
  // Zuordnung uebernimmt leseSleep.
  const filter = `sleep.interval.end_time >= "${shiftIsoDate(vonIso, -1)}T00:00:00Z" AND sleep.interval.end_time < "${shiftIsoDate(bisIso, 2)}T00:00:00Z"`;
  const punkte = await listeDataPoints(token, "sleep", filter, SESSION_SEITE);
  const out = new Map<string, GoogleHealthNacht>();
  for (const dp of punkte) {
    const n = leseSleep(dp, zone);
    if (!n || n.date < vonIso || n.date > bisIso) continue;
    const bisher = out.get(n.date);
    if (!bisher || n.sleepHours > bisher.sleepHours) out.set(n.date, n);
  }
  return out;
}

// ── Tageswerte ──────────────────────────────────────────────────────────────

export type GoogleHealthTag = {
  date: string;
  sleepHours: number | null;
  sleepStatus: string | null;
  sleepDetail: Record<string, unknown> | null;
  sleepEndAt: Date | null;
  restingHr: number | null;
  restingHrMethod: string | null;
  hrv: number | null;
  bodyBattery: number | null;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  steps?: number | null;
  vo2max?: number | null;
  /** Fuer health_metrics.origin — die haeufigste Herkunft des Tages. */
  herkunft?: string | null;
};

function leererTag(date: string): GoogleHealthTag {
  return {
    date,
    sleepHours: null,
    sleepStatus: null,
    sleepDetail: null,
    sleepEndAt: null,
    restingHr: null,
    restingHrMethod: null,
    hrv: null,
    bodyBattery: null,
  };
}

/** Tageswert-Typen: API-Pfad, Filterfeld und was aus dem Punkt gelesen wird. */
type TagesTyp = {
  pfad: string;
  feld: string;
  lies: (dp: GoogleHealthDataPoint, tag: GoogleHealthTag) => boolean;
};

const TAGES_TYPEN: TagesTyp[] = [
  {
    pfad: "daily-resting-heart-rate",
    feld: "dailyRestingHeartRate",
    lies: (dp, tag) => {
      const v = zahl(dp.dailyRestingHeartRate?.beatsPerMinute);
      if (v == null || v <= 0) return false;
      tag.restingHr = Math.round(v);
      // Der vom Geraet gerechnete Tageswert — dieselbe Groesse wie bei Garmin
      // und WHOOP, deshalb RHR_DEVICE und keine eigene Kennung (anders als
      // Polars 4-Stunden-Mittel oder Suuntos Nacht-Minimum).
      tag.restingHrMethod = RHR_DEVICE;
      return true;
    },
  },
  {
    pfad: "daily-heart-rate-variability",
    feld: "dailyHeartRateVariability",
    lies: (dp, tag) => {
      // RMSSD in Millisekunden — dieselbe Einheit wie hrv bei Garmin/WHOOP.
      const v = zahl(dp.dailyHeartRateVariability?.averageHeartRateVariabilityMilliseconds);
      if (v == null || v <= 0) return false;
      tag.hrv = Math.round(v * 10) / 10;
      return true;
    },
  },
  {
    pfad: "daily-oxygen-saturation",
    feld: "dailyOxygenSaturation",
    lies: (dp, tag) => {
      const v = zahl(dp.dailyOxygenSaturation?.averagePercentage);
      if (v == null || v <= 0) return false;
      tag.sleepDetail = { ...(tag.sleepDetail ?? {}), spo2Prozent: Math.round(v * 10) / 10 };
      return true;
    },
  },
  {
    pfad: "daily-respiratory-rate",
    feld: "dailyRespiratoryRate",
    lies: (dp, tag) => {
      const r = dp.dailyRespiratoryRate;
      const v = zahl(r?.breathsPerMinute ?? r?.breaths_per_minute);
      if (v == null || v <= 0) return false;
      tag.sleepDetail = { ...(tag.sleepDetail ?? {}), atmungProMin: Math.round(v * 10) / 10 };
      return true;
    },
  },
  {
    pfad: "daily-vo2-max",
    feld: "dailyVo2Max",
    lies: (dp, tag) => {
      const v = zahl(dp.dailyVo2Max?.vo2Max);
      // Plausibles Band wie bei Polar — ausserhalb ist es kein Messwert.
      if (v == null || v < 15 || v > 95) return false;
      tag.vo2max = Math.round(v * 10) / 10;
      return true;
    },
  },
];

/** Datum eines Tageswert-Punkts (das `date`-Feld im jeweiligen Unterobjekt). */
function tagesDatum(dp: GoogleHealthDataPoint, feld: string): string | null {
  const u = dp[feld];
  return istObj(u) ? datumAusDate(u.date) : null;
}

/** Datum einer Einzelmessung aus ihrer sampleTime. */
function probenDatum(u: Obj | undefined, zone: string): string | null {
  const st = istObj(u?.sampleTime) ? (u!.sampleTime as SampleTime) : {};
  return ortszeit(st.physicalTime, st.utcOffset, st.civilTime, zone)?.datum ?? null;
}

/**
 * Schritte je Tag ueber dailyRollUp. Die Feldnamen des StepsRollupValue sind
 * in der Referenz nur als Muster "{feld}_{aggregation}" beschrieben — deshalb
 * werden die plausiblen Namen tolerant gelesen; ist keiner davon da, wird
 * einmal gewarnt und der Tag bleibt ohne Schritte statt mit einer 0.
 */
let rollupGewarnt = false;
function schritteAusRollup(v: unknown): number | null {
  if (!istObj(v)) return null;
  for (const k of ["count_sum", "countSum", "count", "total", "sum", "steps"]) {
    const n = zahl(v[k]);
    if (n != null) return Math.round(n);
  }
  if (!rollupGewarnt) {
    rollupGewarnt = true;
    console.warn(`Google Health: StepsRollupValue mit unbekannten Feldern (${Object.keys(v).join(", ")}) — Schritte bleiben leer.`);
  }
  return null;
}

async function fetchSchritte(token: string, vonIso: string, bisIso: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const [vj, vm, vt] = vonIso.split("-").map(Number);
  const [bj, bm, bt] = shiftIsoDate(bisIso, 1).split("-").map(Number);
  let pageToken: string | undefined;
  for (let seite = 0; seite < 5; seite++) {
    const r = await googleHealthPost<{ rollupDataPoints?: Obj[]; nextPageToken?: string }>(
      "/users/me/dataTypes/steps/dataPoints:dailyRollUp",
      token,
      {
        range: {
          start: { date: { year: vj, month: vm, day: vt }, time: { hours: 0 } },
          end: { date: { year: bj, month: bm, day: bt }, time: { hours: 0 } },
        },
        windowSizeDays: 1,
        pageSize: 400,
        ...(pageToken ? { pageToken } : {}),
      },
    );
    for (const p of r?.rollupDataPoints ?? []) {
      const datum = istObj(p.civilStartTime) ? civilDatum(p.civilStartTime as CivilDateTime) : null;
      const n = schritteAusRollup(p.steps);
      if (datum && n != null && n > 0) out.set(datum, n);
    }
    pageToken = r?.nextPageToken || undefined;
    if (!pageToken) break;
  }
  return out;
}

export async function fetchGoogleHealthDaily(
  token: string,
  vonIso: string,
  bisIso: string,
  zone: string,
): Promise<{ tage: GoogleHealthTag[]; teile: { name: string; ergebnis: string; fehler?: boolean }[] }> {
  const nachTag = new Map<string, GoogleHealthTag>();
  const herkunftZaehler = new Map<string, Map<string, number>>();
  const tag = (d: string) => {
    let t = nachTag.get(d);
    if (!t) {
      t = leererTag(d);
      nachTag.set(d, t);
    }
    return t;
  };
  const merkeHerkunft = (d: string, h: string | null) => {
    if (!h) return;
    const z = herkunftZaehler.get(d) ?? new Map<string, number>();
    z.set(h, (z.get(h) ?? 0) + 1);
    herkunftZaehler.set(d, z);
  };
  const teile: { name: string; ergebnis: string; fehler?: boolean }[] = [];
  const meldung = (err: unknown) => (err instanceof Error ? err.message : String(err));

  // Schlaf zuerst — er ist der Anker des Tages.
  try {
    const naechte = await fetchGoogleHealthSleep(token, vonIso, bisIso, zone);
    for (const [d, n] of naechte) {
      const t = tag(d);
      t.sleepHours = n.sleepHours;
      t.sleepEndAt = n.sleepEndAt;
      t.sleepDetail = { ...(t.sleepDetail ?? {}), ...n.sleepDetail };
      merkeHerkunft(d, n.herkunft);
    }
    teile.push({ name: "Schlaf", ergebnis: naechte.size > 0 ? `${naechte.size} Nächte` : "keine Nächte im Zeitraum" });
  } catch (err) {
    teile.push({ name: "Schlaf", ergebnis: meldung(err), fehler: true });
  }

  // Tageswerte — jeder Typ ein eigener Abruf, jeder Fehler fuer sich.
  let tageswerte = 0;
  const tagesFehler: string[] = [];
  for (const typ of TAGES_TYPEN) {
    try {
      const punkte = await listeDataPoints(token, typ.pfad, tagesFilter(typ.feld, vonIso, bisIso), 400, 3);
      for (const dp of punkte) {
        const d = tagesDatum(dp, typ.feld);
        if (!d || d < vonIso || d > bisIso) continue;
        if (typ.lies(dp, tag(d))) {
          tageswerte++;
          merkeHerkunft(d, herkunftAus(dp.dataSource));
        }
      }
    } catch (err) {
      tagesFehler.push(`${typ.pfad}: ${meldung(err)}`);
    }
  }
  teile.push({
    name: "Ruhepuls, HRV, SpO2, Atmung, VO2max",
    ergebnis: tagesFehler.length > 0 ? tagesFehler.join(" | ") : tageswerte > 0 ? `${tageswerte} Werte` : "keine Werte im Zeitraum",
    ...(tagesFehler.length > 0 ? { fehler: true } : {}),
  });

  // Gewicht und Koerperfett: Einzelmessungen, die letzte des Tages gilt.
  try {
    const gewicht = await listeDataPoints(token, "weight", probenFilter("weight", vonIso, bisIso), 400, 3);
    let n = 0;
    for (const dp of gewicht) {
      const g = zahl(dp.weight?.weightGrams);
      const d = probenDatum(dp.weight, zone);
      if (g == null || g <= 0 || !d) continue;
      tag(d).weightKg = Math.round((g / 1000) * 10) / 10;
      merkeHerkunft(d, herkunftAus(dp.dataSource));
      n++;
    }
    const fett = await listeDataPoints(token, "body-fat", probenFilter("bodyFat", vonIso, bisIso), 400, 3);
    for (const dp of fett) {
      const p = zahl(dp.bodyFat?.percentage);
      const d = probenDatum(dp.bodyFat, zone);
      if (p == null || p <= 0 || p >= 100 || !d) continue;
      tag(d).bodyFatPct = Math.round(p * 10) / 10;
      n++;
    }
    teile.push({ name: "Gewicht", ergebnis: n > 0 ? `${n} Messungen` : "keine Messungen im Zeitraum" });
  } catch (err) {
    teile.push({ name: "Gewicht", ergebnis: meldung(err), fehler: true });
  }

  // Schritte je Tag.
  try {
    const schritte = await fetchSchritte(token, vonIso, bisIso);
    for (const [d, n] of schritte) {
      if (d < vonIso || d > bisIso) continue;
      tag(d).steps = n;
    }
    teile.push({ name: "Schritte", ergebnis: schritte.size > 0 ? `${schritte.size} Tage` : "keine Schritte im Zeitraum" });
  } catch (err) {
    teile.push({ name: "Schritte", ergebnis: meldung(err), fehler: true });
  }

  for (const [d, t] of nachTag) {
    const z = herkunftZaehler.get(d);
    if (z) t.herkunft = [...z.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  return { tage: [...nachTag.values()].sort((a, b) => a.date.localeCompare(b.date)), teile };
}

// ── Identitaet und Geraete ──────────────────────────────────────────────────

export type GoogleHealthIdentity = { healthUserId: string | null; legacyUserId: string | null };

export async function fetchGoogleHealthIdentity(token: string): Promise<GoogleHealthIdentity> {
  const r = await googleHealthGet<{ healthUserId?: string; legacyUserId?: string }>("/users/me/identity", token);
  return { healthUserId: r?.healthUserId ?? null, legacyUserId: r?.legacyUserId ?? null };
}

export type GoogleHealthGeraet = {
  displayName: string | null;
  deviceType: string | null;
  manufacturer: string | null;
  model: string | null;
  batteryLevel: number | null;
  lastSyncTime: string | null;
};

/** Gekoppelte Erstanbieter-Geraete (Fitbit, Pixel Watch) — Scope settings.readonly. */
export async function fetchGoogleHealthDevices(token: string): Promise<GoogleHealthGeraet[]> {
  const r = await googleHealthGet<{ pairedDevices?: Obj[] }>("/users/me/pairedDevices", token, { pageSize: "50" });
  return (r?.pairedDevices ?? []).map((d) => ({
    displayName: typeof d.displayName === "string" ? d.displayName : null,
    deviceType: typeof d.deviceType === "string" ? d.deviceType : null,
    manufacturer: typeof d.manufacturer === "string" ? d.manufacturer : null,
    model: typeof d.model === "string" ? d.model : null,
    batteryLevel: zahl(d.batteryLevel),
    lastSyncTime: typeof d.lastSyncTime === "string" ? d.lastSyncTime : null,
  }));
}

// ── Sync ────────────────────────────────────────────────────────────────────

/** Erst-Sync: 90 Tage (die Trainingslast braucht 42 fuer den Einschwung), danach schmal. */
export const GOOGLE_HEALTH_ERST_RUECKBLICK_TAGE = 90;

/**
 * Google Health in die Datenbank — Trainings, Schlaf, Tageswerte, Gewicht,
 * Schritte. Dynamische Importe wie bei COROS: das Modul haengt in SYNCERS
 * und wird nur gebraucht, wenn wirklich jemand verbunden ist.
 */
export async function syncGoogleHealthForUser(userId: string): Promise<number> {
  const repo = await import("./repo");
  const { frischesToken } = await import("./anbieterZugang");
  const { fehlerText: fehlerAls } = await import("./fehlerText");
  const { zeitzoneOderZurich, todayIsoIn } = await import("./time");

  const token = await frischesToken(userId, "google_health");
  const profil = await repo.getAthleteProfile(userId);
  const zone = zeitzoneOderZurich(profil.timezone);
  const heute = todayIsoIn(zone);

  const spur: { name: string; ergebnis: string; fehler?: boolean }[] = [];
  const fehler: string[] = [];
  let gespeichert = 0;

  // Die healthUserId nachtragen, falls sie beim Verbinden nicht mitkam — an
  // ihr haengt die Zuordnung der Webhook-Nachrichten.
  try {
    const conn = await repo.getConnectionOhneToken(userId, "google_health");
    if (conn && !conn.externalId) {
      const id = await fetchGoogleHealthIdentity(token);
      if (id.healthUserId) await repo.upsertConnection(userId, "google_health", { externalId: id.healthUserId });
    }
  } catch (err) {
    console.warn("Google Health: Identitaet nicht nachtragbar:", err);
  }

  // Trainings: Erst-Sync tief, danach 14 Tage.
  const erstSync = !(await repo.hasActivitiesFromSource(userId, GOOGLE_HEALTH_SOURCE));
  const tage = erstSync ? GOOGLE_HEALTH_ERST_RUECKBLICK_TAGE : 14;
  try {
    const einheiten = await fetchGoogleHealthExercises(token, shiftIsoDate(heute, -tage), heute, zone);
    if (einheiten.length > 0) {
      await repo.upsertActivities(
        userId,
        einheiten.map((a) => ({
          externalId: a.externalId,
          date: a.date,
          startedAt: a.startedAt,
          title: a.title,
          type: a.type,
          distanceKm: a.distanceKm,
          durationMin: a.durationMin,
          avgHr: a.avgHr,
          avgPaceMinPerKm: a.avgPaceMinPerKm,
          calories: a.calories,
          source: a.source,
        })),
      );
    }
    gespeichert += einheiten.length;
    const quellen = [...new Set(einheiten.map((a) => a.herkunft).filter(Boolean))];
    spur.push({
      name: "Trainings",
      ergebnis:
        einheiten.length > 0
          ? `${einheiten.length} übernommen${quellen.length > 0 ? ` (${quellen.join(", ")})` : ""}`
          : `keine im Zeitraum (${tage} Tage)`,
    });
  } catch (err) {
    const t = fehlerAls(err);
    fehler.push(`Trainings: ${t}`);
    spur.push({ name: "Trainings", ergebnis: t, fehler: true });
  }

  // Tageswerte: beim ersten Mal 90 Tage (Baseline), danach 25 wie ueberall.
  try {
    const bekannt = await repo.countHealthDaysFromSource(userId, GOOGLE_HEALTH_SOURCE);
    const rueck = bekannt < 7 ? GOOGLE_HEALTH_ERST_RUECKBLICK_TAGE : 25;
    const { tage: tageDaten, teile } = await fetchGoogleHealthDaily(token, shiftIsoDate(heute, -rueck), heute, zone);
    spur.push(...teile);
    if (teile.some((t) => t.fehler)) fehler.push(...teile.filter((t) => t.fehler).map((t) => `${t.name}: ${t.ergebnis}`));
    if (tageDaten.length > 0) {
      await repo.upsertHealthMetrics(
        userId,
        GOOGLE_HEALTH_SOURCE,
        // `herkunft` wird zu `origin` — die messende Stelle hinter dem
        // Sammler, wie bei Apple Health ("laut Fitbit Charge 6", nicht "laut
        // Google Health").
        tageDaten.map(({ herkunft, ...t }) => ({ ...t, origin: herkunft ?? null })),
      );
    }
    gespeichert += tageDaten.length;
  } catch (err) {
    const t = fehlerAls(err);
    fehler.push(`Tageswerte: ${t}`);
    spur.push({ name: "Tageswerte", ergebnis: t, fehler: true });
  }

  await repo.markConnectionSynced(userId, "google_health");
  await repo.merkeSyncSpur(userId, "google_health", spur, gespeichert);

  if (fehler.length > 0) throw new Error(`Google Health — ${fehler.join(" | ")}`);
  return gespeichert;
}
