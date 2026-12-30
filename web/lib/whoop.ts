// WHOOP API v2 (OAuth 2.0) — gebaut gegen die offizielle OpenAPI-Spezifikation
// (https://api.prod.whoop.com/developer/doc/openapi.json, abgerufen 2026-07-30)
// statt gegen Annahmen: die frühere Fassung dieser Datei sprach v1 an, das es
// nicht mehr gibt (im Spec existiert nur noch ein v1→v2-ID-Mapping-Endpunkt) —
// jeder Sync wäre an einem 404 gescheitert. Ausserdem wurden Workouts nie
// abgerufen, nur Gesundheitsdaten.
//
// App anlegen: https://developer-dashboard.whoop.com — Redirect-URI unten,
// Webhook-URL (optional, siehe app/api/webhooks/whoop/route.ts) und
// Modellversion v2 auswählen.

import { publicAppUrl } from "./appUrl";
import { anbieterFetch, tokenFetch, apiUrl } from "./anbieterFetch";

const AUTHORIZE_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v2";

// "offline" ist Voraussetzung für ein Refresh-Token; die read-Scopes decken
// alles ab, was der Sync nutzt (Recovery, Schlaf, Workouts, Profil für die
// Webhook-Zuordnung, Körpermasse für das Gewicht).
const SCOPES = "offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement";

// Seitengrösse ist laut Spec auf 25 gedeckelt; mehr Seiten als das Limit holt
// die Pagination unten nie — mit Log statt stillem Abschneiden.
const PAGE_LIMIT = 25;
const MAX_PAGES = 10;

export class WhoopApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "WhoopApiError";
    this.status = status;
  }
}

export function whoopAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.WHOOP_CLIENT_ID ?? "",
    redirect_uri: `${publicAppUrl()}/api/connections/whoop/callback`,
    response_type: "code",
    scope: SCOPES,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type WhoopTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Sekunden (typisch 3600)
};

export async function exchangeWhoopCode(code: string): Promise<WhoopTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.WHOOP_CLIENT_ID ?? "",
      client_secret: process.env.WHOOP_CLIENT_SECRET ?? "",
      code,
      redirect_uri: `${publicAppUrl()}/api/connections/whoop/callback`,
    }),
  });
  if (!res.ok) throw new WhoopApiError(`WHOOP-Token-Austausch fehlgeschlagen: ${res.status}`, res.status);
  return res.json();
}

// WICHTIG: WHOOP-Refresh-Tokens sind Einweg-Tokens — die Antwort enthält ein
// NEUES refresh_token, das der Aufrufer zwingend persistieren muss (macht
// lib/sync.ts), sonst ist die Verbindung nach dem nächsten Ablauf tot.
export async function refreshWhoopToken(refreshToken: string): Promise<WhoopTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.WHOOP_CLIENT_ID ?? "",
      client_secret: process.env.WHOOP_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      scope: "offline",
    }),
  });
  if (!res.ok) {
    throw new WhoopApiError(
      res.status === 400 || res.status === 401
        ? "WHOOP-Zugriff ist abgelaufen oder wurde widerrufen — bitte unter Verbindungen neu verbinden."
        : `WHOOP-Token-Refresh fehlgeschlagen: ${res.status}`,
      res.status,
    );
  }
  return res.json();
}

async function whoopGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await anbieterFetch(apiUrl(API_BASE, path), { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    throw new WhoopApiError(
      res.status === 401
        ? "WHOOP-Zugriff wurde abgelehnt (Token ungültig) — bitte unter Verbindungen neu verbinden."
        : `WHOOP-Abruf fehlgeschlagen (${path.split("?")[0]}): ${res.status}`,
      res.status,
    );
  }
  return res.json();
}

// Alle Seiten einer paginierten Collection (records + next_token) einsammeln.
async function whoopGetAll<T>(basePath: string, sinceIso: string, accessToken: string): Promise<T[]> {
  const out: T[] = [];
  let nextToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT), start: `${sinceIso}T00:00:00.000Z` });
    if (nextToken) params.set("nextToken", nextToken);
    const res = await whoopGet<{ records?: T[]; next_token?: string }>(`${basePath}?${params.toString()}`, accessToken);
    out.push(...(res.records ?? []));
    nextToken = res.next_token || undefined;
    if (!nextToken) return out;
  }
  console.warn(`WHOOP: ${basePath} hat nach ${MAX_PAGES} Seiten (${out.length} Einträge) noch mehr Daten — Rest ausgelassen.`);
  return out;
}

// ── Profil (für die Webhook-Zuordnung user_id → Athlet) ─────────────────────

export async function fetchWhoopProfile(accessToken: string): Promise<{ userId: string; email?: string }> {
  const p = await whoopGet<{ user_id: number; email?: string }>("/user/profile/basic", accessToken);
  return { userId: String(p.user_id), email: p.email };
}

// ── Gesundheitsdaten (Schlaf + Recovery + Gewicht) ──────────────────────────

type WhoopSleep = {
  id: string; // UUID
  start: string;
  end: string;
  timezone_offset: string; // "+02:00" | "-05:30" | "Z"
  nap: boolean;
  score_state: "SCORED" | "PENDING_SCORE" | "UNSCORABLE";
  score?: {
    stage_summary?: {
      total_in_bed_time_milli?: number;
      total_awake_time_milli?: number;
      total_light_sleep_time_milli?: number;
      total_slow_wave_sleep_time_milli?: number;
      total_rem_sleep_time_milli?: number;
      sleep_cycle_count?: number;
      disturbance_count?: number;
    };
    sleep_performance_percentage?: number;
    respiratory_rate?: number;
  };
};

type WhoopRecovery = {
  sleep_id: string; // UUID der zugehörigen Schlafphase
  created_at: string;
  score_state: "SCORED" | "PENDING_SCORE" | "UNSCORABLE";
  score?: {
    user_calibrating?: boolean;
    recovery_score?: number; // 0-100
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number; // ms, float
  };
};

// Instant + WHOOP-Zeitzonen-Offset → lokales Kalenderdatum des Athleten.
// Bewusst NICHT einfach `iso.slice(0, 10)`: die Zeitstempel sind UTC, und ein
// Aufwachen um 07:00 in Zürich ist UTC 05:00/06:00 — beim Schlaf entscheidet
// das über den Tag, dem die Nacht zugerechnet wird.
function whoopLocalDate(iso: string, tzOffset: string | undefined): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso.slice(0, 10);
  let offsetMin = 0;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(tzOffset ?? "");
  if (m) offsetMin = (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  return new Date(t + offsetMin * 60_000).toISOString().slice(0, 10);
}

export type WhoopDailyMetric = {
  date: string;
  sleepHours: number | null;
  // score_state der Nacht: PENDING_SCORE heisst "WHOOP wertet noch aus" — das
  // Pendant zu Garmins AUTO_TENTATIVE. lib/engines/wake.ts hält die
  // Morgennachricht zurück, solange der Wert nicht final ist.
  sleepStatus: string | null;
  /** Ende der Nacht (sleep.end) — das "seit wann wach"-Signal fuer die Morgennachricht. */
  sleepEndAt: Date | null;
  restingHr: number | null;
  hrv: number | null;
  bodyBattery: number | null; // WHOOP Recovery-Score (0-100), siehe Dashboard-Label
  /**
   * Schlafphasen fuer den Coach-Kontext — dieselbe Spalte, die Garmin und
   * Polar bereits fuellen (health_metrics.sleep_detail). WHOOPs
   * `stage_summary` enthaelt sie; sie wurden bisher nur fuer die
   * Gesamtdauer gelesen und danach verworfen. Ein WHOOP-Nutzer konnte den
   * Coach deshalb nicht nach seinen Schlafphasen fragen — genau die Luecke,
   * die bei Garmin schon als Fehler behoben wurde.
   */
  sleepDetail: Record<string, unknown> | null;
};

export async function fetchWhoopDailyMetrics(accessToken: string, sinceIso: string): Promise<WhoopDailyMetric[]> {
  const [sleeps, recoveries] = await Promise.all([
    whoopGetAll<WhoopSleep>("/activity/sleep", sinceIso, accessToken),
    whoopGetAll<WhoopRecovery>("/recovery", sinceIso, accessToken),
  ]);

  const byDate = new Map<string, WhoopDailyMetric>();
  const entry = (date: string): WhoopDailyMetric => {
    let e = byDate.get(date);
    if (!e) {
      e = { date, sleepHours: null, sleepStatus: null, sleepEndAt: null, restingHr: null, hrv: null, bodyBattery: null, sleepDetail: null };
      byDate.set(date, e);
    }
    return e;
  };

  // Schlaf: die Nacht zählt zum AUFWACH-Tag (end + Zeitzonen-Offset). Nickerchen
  // (nap) bleiben aussen vor — sie würden sonst die Nachtdauer überschreiben.
  // Bei mehreren Nächten am selben Tag gewinnt die längste.
  const sleepDateById = new Map<string, string>();
  const sleepHoursByDate = new Map<string, number>();
  for (const s of sleeps) {
    if (s.nap) continue;
    const date = whoopLocalDate(s.end, s.timezone_offset);
    sleepDateById.set(s.id, date);

    const stages = s.score?.stage_summary;
    // Echter Schlaf = Zeit im Bett minus Wachzeit. Ohne Score (WHOOP wertet
    // noch aus) als Näherung die Zeitspanne der Nacht — analog zu Garmins
    // wachsendem vorläufigem Wert; der Status verhindert, dass darauf
    // aufbauende Nachrichten zu früh rausgehen.
    const ms =
      stages?.total_in_bed_time_milli != null
        ? stages.total_in_bed_time_milli - (stages.total_awake_time_milli ?? 0)
        : Date.parse(s.end) - Date.parse(s.start);
    if (!Number.isFinite(ms) || ms <= 0) continue;
    const hours = Math.round((ms / 3_600_000) * 10) / 10;

    const bisher = sleepHoursByDate.get(date) ?? 0;
    if (hours <= bisher) continue;
    sleepHoursByDate.set(date, hours);
    const e = entry(date);
    e.sleepHours = hours;
    e.sleepStatus = s.score_state;
    e.sleepEndAt = Number.isNaN(Date.parse(s.end)) ? null : new Date(s.end);

    // Phasen in Minuten, gleiche Feldnamen wie bei Garmin (lib/garminSleep.ts),
    // damit lib/coach.ts sie ohne Sonderfall rendern kann.
    const min = (ms?: number) => (ms != null && ms > 0 ? Math.round(ms / 60_000) : null);
    const detail: Record<string, unknown> = {};
    const tief = min(stages?.total_slow_wave_sleep_time_milli);
    const leicht = min(stages?.total_light_sleep_time_milli);
    const rem = min(stages?.total_rem_sleep_time_milli);
    const wach = min(stages?.total_awake_time_milli);
    if (tief != null) detail.tiefMin = tief;
    if (leicht != null) detail.leichtMin = leicht;
    if (rem != null) detail.remMin = rem;
    if (wach != null) detail.wachMin = wach;
    if (s.score?.sleep_performance_percentage != null) detail.score = Math.round(s.score.sleep_performance_percentage);
    if (s.score?.respiratory_rate != null) detail.atmung = Math.round(s.score.respiratory_rate * 10) / 10;
    if (stages?.disturbance_count != null) detail.unruhig = stages.disturbance_count;
    e.sleepDetail = Object.keys(detail).length > 0 ? detail : null;
  }

  // Recovery: über sleep_id derselben Nacht zugeordnet (gleiche Zeile wie der
  // Schlaf), Fallback auf das Erstellungsdatum. Nur SCORED trägt Werte; der
  // Recovery-Score wird während der Kalibrierungsphase weggelassen (WHOOP
  // markiert ihn selbst als noch nicht belastbar), HRV/Ruhepuls sind auch dann
  // echte Messwerte.
  for (const r of recoveries) {
    if (r.score_state !== "SCORED" || !r.score) continue;
    const date = sleepDateById.get(r.sleep_id) ?? r.created_at.slice(0, 10);
    const e = entry(date);
    if (r.score.resting_heart_rate != null) e.restingHr = Math.round(r.score.resting_heart_rate);
    if (r.score.hrv_rmssd_milli != null) e.hrv = Math.round(r.score.hrv_rmssd_milli * 10) / 10;
    if (r.score.recovery_score != null && !r.score.user_calibrating) {
      e.bodyBattery = Math.round(r.score.recovery_score);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Aktuelles Körpergewicht (kg) — WHOOP führt es als Momentaufnahme, nicht als
// Zeitreihe; der Aufrufer legt es auf den heutigen Tag.
export async function fetchWhoopWeightKg(accessToken: string): Promise<number | null> {
  const m = await whoopGet<{ weight_kilogram?: number }>("/user/measurement/body", accessToken);
  return m.weight_kilogram != null ? Math.round(m.weight_kilogram * 10) / 10 : null;
}

// ── Workouts → Aktivitäten ──────────────────────────────────────────────────

type WhoopWorkout = {
  id: string; // UUID
  start: string;
  end: string;
  timezone_offset: string;
  sport_name: string; // z.B. "running", "weightlifting"
  score_state: "SCORED" | "PENDING_SCORE" | "UNSCORABLE";
  score?: {
    average_heart_rate?: number;
    max_heart_rate?: number;
    distance_meter?: number;
  };
};

// WHOOP-Sportnamen → Titel/Typ wie beim Strava-Sync ("Lauf"|"Rad"|"Kraft"|…),
// damit classifySport (lib/trainingLoad.ts) und die Duplikat-Gruppierung
// dieselben Begriffe sehen. Unbekanntes wird lesbar gemacht statt verworfen.
const SPORT_MAP: Record<string, { title: string; type: string }> = {
  running: { title: "Lauf", type: "Lauf" },
  track_running: { title: "Bahntraining", type: "Lauf" },
  trail_running: { title: "Trail-Lauf", type: "Lauf" },
  treadmill_running: { title: "Laufband", type: "Lauf" },
  cycling: { title: "Radfahrt", type: "Rad" },
  mountain_biking: { title: "Mountainbike", type: "Rad" },
  spin: { title: "Indoor-Rad", type: "Rad" },
  swimming: { title: "Schwimmen", type: "Schwimmen" },
  weightlifting: { title: "Krafttraining", type: "Kraft" },
  powerlifting: { title: "Krafttraining", type: "Kraft" },
  functional_fitness: { title: "Functional Training", type: "Kraft" },
  hiit: { title: "HIIT", type: "Kraft" },
  crossfit: { title: "CrossFit", type: "Kraft" },
  rowing: { title: "Rudern", type: "Rudern" },
  elliptical: { title: "Crosstrainer", type: "Sonstiges" },
  stairmaster: { title: "Treppensteigen", type: "Sonstiges" },
  walking: { title: "Spaziergang", type: "Gehen" },
  golf: { title: "Golf", type: "Golf" },
  hiking_rucking: { title: "Wanderung", type: "Wandern" },
  yoga: { title: "Yoga", type: "Yoga" },
  pilates: { title: "Pilates", type: "Sonstiges" },
  soccer: { title: "Fussball", type: "Fussball" },
  football: { title: "Fussball", type: "Fussball" },
  tennis: { title: "Tennis", type: "Sonstiges" },
  basketball: { title: "Basketball", type: "Sonstiges" },
  skiing: { title: "Ski", type: "Ski" },
  snowboarding: { title: "Snowboard", type: "Ski" },
  ice_hockey: { title: "Eishockey", type: "Sonstiges" },
  motocross: { title: "Motocross", type: "MX" },
  duathlon: { title: "Duathlon", type: "Lauf" },
  triathlon: { title: "Triathlon", type: "Sonstiges" },
};

function mapSport(sportName: string): { title: string; type: string } {
  const hit = SPORT_MAP[sportName];
  if (hit) return hit;
  const lesbar = sportName.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return { title: lesbar || "Training", type: "Sonstiges" };
}

export async function fetchWhoopWorkouts(accessToken: string, sinceIso: string) {
  const raw = await whoopGetAll<WhoopWorkout>("/activity/workout", sinceIso, accessToken);

  return raw
    // PENDING_SCORE auslassen: die Einheit käme ohne Puls/Distanz an und würde
    // sofort eine Coach-Nachricht ohne Fakten auslösen. Sobald WHOOP fertig
    // gewertet hat, meldet der Webhook (workout.updated) bzw. der nächste
    // Sync dieselbe Einheit als SCORED. UNSCORABLE bleibt drin — das wird nie
    // mehr gewertet, war aber ein echtes Training.
    .filter((w) => w.score_state !== "PENDING_SCORE")
    .map((w) => {
      const { title, type } = mapSport(w.sport_name);
      const durationMin = Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60_000);
      const distanceKm = w.score?.distance_meter != null ? Math.round((w.score.distance_meter / 1000) * 100) / 100 : 0;
      return {
        externalId: w.id,
        date: whoopLocalDate(w.start, w.timezone_offset),
        title,
        type,
        distanceKm,
        durationMin,
        avgHr: w.score?.average_heart_rate != null ? Math.round(w.score.average_heart_rate) : null,
        avgPaceMinPerKm: distanceKm > 0 && durationMin > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
        source: "Whoop" as const,
      };
    })
    .filter((w) => w.durationMin > 0);
}

/** Roher Abruf fuer die Live-Werkzeuge (Phase 10) — ueber denselben Helfer wie der Sync. */
export async function whoopRawGet<T>(pfad: string, accessToken: string): Promise<T> {
  return whoopGet<T>(pfad, accessToken);
}
