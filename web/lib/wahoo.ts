// Wahoo Cloud API — Trainingseinheiten von Wahoo-Radcomputern und -Rollen.
//
// ── WAS WAHOO IST UND WAS NICHT ────────────────────────────────────────────
//
// Wahoo baut Radcomputer (ELEMNT), Smart-Rollen (KICKR) und Pulsgurte (TICKR).
// Die Cloud API liefert davon EINE Sache: abgeschlossene Trainingseinheiten mit
// ihrer Zusammenfassung. Kein Schlaf, keine HRV, kein Ruhepuls, keine
// Rundenliste, keine Zeitreihen — Wahoo ist ein Trainings-, kein
// Gesundheitsanbieter. Deshalb steht hier auch nur ein Syncer fuer
// Aktivitaeten und nichts in health_metrics.
//
// ── WAS DIESE ANBINDUNG NICHT LEISTET, UND WARUM SIE TROTZDEM DA IST ───────
//
// Wer sein ELEMNT ohnehin zu Strava oder Garmin hochlaedt, bekommt hier keine
// neuen Felder — dieselbe Einheit kommt dann ueber zwei Wege, und die
// Duplikat-Zusammenfuehrung raeumt das auf. Der Gewinn liegt bei Athleten, die
// AUSSCHLIESSLICH Wahoo nutzen: fuer die war bisher gar nichts da. Und bei
// Rollen-Einheiten liefert Wahoo Normalized Power direkt mit, die Strava ohne
// Premium-Konto nicht herausgibt.
//
// ── DREI FALLEN, DIE DIE DOKUMENTATION AUSDRUECKLICH NENNT ─────────────────
//
// 1. ALLE Zahlen der Zusammenfassung kommen als ZEICHENKETTE ("Responses
//    return strings for decimal"). `Number("")` ist 0 und `Number(null)` ist
//    ebenfalls 0 — wer stumpf castet, macht aus einem fehlenden Wert eine
//    gemessene Null. Genau diese Fehlerklasse hat dieses Projekt beim
//    Apple-Health-Parser schon einmal bezahlt. Deshalb `zahl()` unten.
// 2. `starts` ist UTC, die Zeitzone der Einheit steht im
//    workout_summary.time_zone — und die Zusammenfassung kann null sein. Wer
//    das Datum aus dem UTC-Stempel schneidet, verschiebt jede Abendeinheit um
//    einen Tag. Dieselbe Falle wie bei WHOOPs Aufwach-Tag.
// 3. Die Liste hat KEINEN Datumsfilter, ist aber laut Dokumentation "always
//    sorted by the starts field in descending order". Deshalb wird von der
//    neuesten Seite an geblaettert und abgebrochen, sobald eine Einheit aus
//    dem Fenster faellt — ohne diese Zusage muesste man alles holen.
//
// ── ZUGANG ─────────────────────────────────────────────────────────────────
//
// Die Registrierung ist NICHT selbstbedienbar: ein Konto auf
// developers.wahooligan.com anlegen, App eintragen, und produktive Apps
// "will have to go through a review process with Wahoo Fitness". Bis dahin
// laesst sich die Anbindung nicht benutzen — dieselbe Lage wie bei Suunto.
// Ohne WAHOO_CLIENT_ID/SECRET blockiert die Authorize-Route das Verbinden
// vorher, statt eine tote Verbindung anzulegen.

import { anbieterFetch, apiUrl, tokenFetch } from "./anbieterFetch";
import { publicAppUrl } from "./appUrl";
import { zonenTeile } from "./time";

const API_BASE = "https://api.wahooligan.com";
const AUTHORIZE_URL = `${API_BASE}/oauth/authorize`;
const TOKEN_URL = `${API_BASE}/oauth/token`;

/**
 * Nur was gebraucht wird.
 *
 * `user_read` liefert die Wahoo-Nutzerkennung — die braucht der Webhook, um
 * ein eingehendes Ereignis einem Konto zuzuordnen. `workouts_read` sind die
 * Einheiten selbst. `offline_data` ist die Bedingung dafuer, ueberhaupt ein
 * Erneuerungs-Token zu bekommen; ohne es waere die Verbindung nach zwei
 * Stunden tot. Seit dem 09.09.2026 fordern wir zusaetzlich Schreibrechte an:
 * diese Anbindung liest Trainings UND legt geplante Einheiten an
 * (lib/uhr/wahooZiel.ts).
 */
// Scopes, durch LEERZEICHEN getrennt (Wahoos eigenes Beispiel: scope=user_read%20user_write).
//
// user_read ist PFLICHT: "If the user_read scope is not included the API will
// return a 403 response." Die Schreib-Scopes kamen am 09.09.2026 dazu, damit
// geplante Einheiten auf ELEMNT und RIVAL landen koennen. Die Scope-Tabelle der
// API-Seite fuehrt plans_write NICHT — die vollstaendige Liste steht im
// Entwicklerportal (developers.wahooligan.com/cloud), und die Endpunkte selbst
// verlangen sie ausdruecklich ("Requires the plans_write scope").
//
// WER SCHON VERBUNDEN IST, MUSS EINMAL NEU VERBINDEN: ein Token traegt die
// Scopes, die beim Erteilen galten. Ohne das scheitert der Push mit 403,
// waehrend das Lesen weiterlaeuft — dieselbe Lage wie bei Stravas
// erweiterten Scopes.
const SCOPE = "user_read workouts_read workouts_write plans_read plans_write offline_data";

/** Quellenname in activities — muss exakt so heissen (lib/sourcePriority.ts). */
export const WAHOO_SOURCE = "Wahoo";

/**
 * Wahoos Zugriffs-Token lebt laut Dokumentation ZWEI STUNDEN.
 *
 * Steht hier als benannte Konstante, weil es der Grund ist, warum die
 * Erneuerung bei diesem Anbieter Pflicht ist und nicht Kuer: bei einem
 * 10-Minuten-Cron laeuft das Token zwoelfmal am Tag ab. Nur als Rueckfall,
 * wenn die Token-Antwort wider Erwarten kein `expires_in` traegt.
 */
const TOKEN_LEBENSDAUER_SEK = 7200;

export class WahooApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "WahooApiError";
    this.status = status;
  }
}

export function wahooConfigured(): boolean {
  return Boolean(process.env.WAHOO_CLIENT_ID && process.env.WAHOO_CLIENT_SECRET);
}

function redirectUri(): string {
  return `${publicAppUrl()}/api/connections/wahoo/callback`;
}

export function wahooAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.WAHOO_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    scope: SCOPE,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export type WahooTokenResponse = {
  access_token: string;
  refresh_token?: string;
  /** Laut Dokumentation 7200 (zwei Stunden). */
  expires_in?: number;
  token_type?: string;
  scope?: string;
  created_at?: number;
};

/**
 * Token-Aufruf fuer beide Grant-Typen.
 *
 * ZUGANGSDATEN IM RUMPF, NICHT IN DER ADRESSE. Wahoos Beispiele zeigen
 * `?client_secret=...` als Query — RFC 6749 verlangt fuer den Token-Endpunkt
 * ausdruecklich den Rumpf, und ein Geheimnis in einer URL landet in jedem
 * Proxy- und Zugriffsprotokoll auf dem Weg.
 *
 * DASS DAS HIER TRAEGT, IST GEMESSEN UND NICHT ANGENOMMEN. Drei Aufrufe gegen
 * den echten Endpunkt, alle mit erfundenen Zugangsdaten und deshalb ohne
 * Wirkung — entscheidend ist die FORM der Ablehnung:
 *
 *   Rumpf ohne redirect_uri  -> 400 invalid_request
 *                               "Missing required parameter: redirect_uri."
 *     Der Server hat grant_type und code aus dem RUMPF gelesen und genau das
 *     eine fehlende Feld benannt.
 *   Rumpf mit redirect_uri   -> 401 invalid_client
 *     Parametersatz vollstaendig, es scheitert nur noch an den erfundenen
 *     Zugangsdaten — also werden auch client_id/client_secret aus dem Rumpf
 *     gelesen.
 *   grant_type=refresh_token -> 400 invalid_grant
 *     Kein "missing parameter": der Erneuerungs-Rumpf ist ebenfalls komplett.
 *
 * Damit ist die riskanteste Entscheidung dieser Datei belegt, ohne dass je ein
 * Konto noetig war. Was NICHT geprueft ist, steht im Kopf der Datei.
 */
async function tokenRequest(body: Record<string, string>): Promise<WahooTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: process.env.WAHOO_CLIENT_ID ?? "",
      client_secret: process.env.WAHOO_CLIENT_SECRET ?? "",
      ...body,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new WahooApiError(
      `Wahoo-Token-Austausch fehlgeschlagen (HTTP ${res.status})${text ? `: ${text.slice(0, 200)}` : ""}`,
      res.status,
    );
  }
  return res.json();
}

export async function exchangeWahooCode(code: string): Promise<WahooTokenResponse> {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
}

export async function refreshWahooToken(refreshToken: string): Promise<WahooTokenResponse> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
}

/** Wie lange das frisch ausgestellte Token gilt — mit belegtem Rueckfall. */
export function wahooGueltigBis(r: WahooTokenResponse): Date {
  return new Date(Date.now() + (r.expires_in ?? TOKEN_LEBENSDAUER_SEK) * 1000);
}

// ── Rohabruf ────────────────────────────────────────────────────────────────

async function wahooGet<T>(pfad: string, accessToken: string): Promise<T | null> {
  const res = await anbieterFetch(apiUrl(API_BASE, pfad), {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });

  if (res.status === 204 || res.status === 404) return null;

  if (res.ok) {
    try {
      return (await res.json()) as T;
    } catch {
      throw new WahooApiError(
        `Wahoo hat auf ${pfad} keine verwertbaren Daten geliefert (unerwartetes Format). Der naechste automatische Sync versucht es erneut.`,
        res.status,
      );
    }
  }

  if (res.status === 401) {
    throw new WahooApiError(
      "Wahoo-Zugriff abgelaufen oder widerrufen — bitte unter Verbindungen neu verbinden.",
      401,
    );
  }
  if (res.status === 429) {
    throw new WahooApiError(
      "Wahoo hat vorübergehend zu viele Anfragen erhalten. Der naechste automatische Sync versucht es erneut.",
      429,
    );
  }
  throw new WahooApiError(`Wahoo-Abruf fehlgeschlagen (HTTP ${res.status}).`, res.status);
}

// ── Werte lesen ─────────────────────────────────────────────────────────────

/**
 * Eine Zahl aus Wahoos Zusammenfassung — die wichtigste Funktion dieser Datei.
 *
 * Wahoo liefert Dezimalwerte als ZEICHENKETTE ("12403.5"), und fehlende Werte
 * als null, leeren String oder gar nicht. `Number("")` und `Number(null)` sind
 * beide 0 — ein stumpfer Cast macht daraus eine gemessene Null, und die
 * wandert in Distanz, Puls und Trainingslast. Deshalb: nur echte, endliche
 * Zahlen, alles andere ist "kein Wert".
 */
function zahl(obj: Record<string, unknown> | null | undefined, ...kandidaten: string[]): number | null {
  if (!obj) return null;
  for (const k of kandidaten) {
    const v = obj[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

const MESSFELDER = [
  "duration_active_accum",
  "duration_total_accum",
  "distance_accum",
  "heart_rate_avg",
  "power_avg",
  "calories_accum",
] as const;

/**
 * Hat Wahoo zu diesem Workout etwas GEMESSEN? Ein Termin (auch einer, den wir
 * selbst angelegt haben) hat keine Zusammenfassung oder eine ohne Werte.
 * Eine gemessene Null zaehlt nicht: sie ist bei einem Termin genauso leer.
 */
function hatMessung(s: Record<string, unknown> | null): boolean {
  return MESSFELDER.some((k) => {
    const v = zahl(s, k);
    return v != null && v > 0;
  });
}

function text(obj: Record<string, unknown> | null | undefined, ...kandidaten: string[]): string | null {
  if (!obj) return null;
  for (const k of kandidaten) {
    const v = obj[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

/**
 * Wahoos Trainingsarten auf unsere Sportart-Namen.
 *
 * Die vollstaendige Tabelle steht in Wahoos Dokumentation (IDs 0-71 plus 255);
 * hier stehen alle Eintraege, die fuer einen Trainingscoach eine Bedeutung
 * haben. Der Rest faellt bewusst auf "Sonstiges" — ein geratener Name waere
 * schlechter als ein ehrlich unspezifischer, und die unbekannte ID wird
 * einmalig protokolliert, damit sie ergaenzt werden kann.
 *
 * Die Namen muessen zu denen des Strava-Syncs passen: die Duplikat-Erkennung
 * vergleicht Sportart-FAMILIEN, und "Rad" aus Wahoo muss dieselbe Einheit
 * meinen wie "Rad" aus Strava.
 */
const TRAININGSART: Record<number, string> = {
  0: "Rad",
  1: "Lauf",
  3: "Lauf",
  4: "Lauf",
  5: "Lauf",
  6: "Gehen",
  7: "Gehen",
  8: "Gehen",
  9: "Wandern",
  10: "Wandern",
  11: "Rad",
  12: "Rad",
  13: "Mountainbike",
  14: "Rad",
  15: "Rad",
  16: "Rad",
  20: "Crosstrainer",
  22: "Rudern",
  25: "Schwimmen",
  26: "Schwimmen",
  27: "Snowboard",
  28: "Ski",
  29: "Ski alpin",
  30: "Skilanglauf",
  37: "Kanu",
  38: "Kajak",
  39: "Rudern",
  42: "Krafttraining",
  43: "Cardio",
  44: "Treppensteiger",
  46: "Golf",
  49: "Rad",
  56: "Gehen",
  61: "Rad",
  64: "Rad",
  66: "Yoga",
  67: "Lauf",
  68: "Rad",
  70: "Rad",
  71: "Lauf",
};

// Reiner LOG-ENTPRELLER, kein fachlicher Zustand: ohne ihn schreibt jeder Sync
// dieselbe Warnung erneut ins Log. Prozess-lokal ist hier genau richtig — auf
// Vercel warnt eine neue Invocation eben einmal, und das ist der Zweck der
// Meldung (TRAININGSART ergaenzen). Nichts davon beeinflusst, was der Athlet
// sieht oder was gespeichert wird.
const unbekannteArten = new Set<number>();

function sportart(id: number | null): string {
  if (id == null) return "Sonstiges";
  const name = TRAININGSART[id];
  if (name) return name;
  if (!unbekannteArten.has(id)) {
    unbekannteArten.add(id);
    console.warn(`[wahoo] unbekannte workout_type_id ${id} — faellt auf "Sonstiges"`);
  }
  return "Sonstiges";
}

// ── Trainingseinheiten ──────────────────────────────────────────────────────

export type WahooActivity = {
  externalId: string;
  date: string;
  startedAt: string | null;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  source: string;
};

/**
 * Eine Einheit aus Wahoos Antwortform lesen.
 *
 * Als eigene, reine Funktion, damit sie ohne Netz pruefbar ist — die
 * Einheiten-Fallen dieser API (Meter, Sekunden, Zeichenketten, UTC gegen
 * Ortszeit) sind genau die Stellen, an denen ein Fehler still bleibt.
 *
 * `zeitzoneFallback` ist die Zeitzone des Athleten. Sie greift nur, wenn die
 * Zusammenfassung keine nennt — dann ist die Zone des Athleten die beste
 * verfuegbare Annahme, und sie ist fuer jemanden, der zu Hause trainiert, die
 * richtige.
 *
 * OHNE MESSUNG KEINE EINHEIT. `/v1/workouts` fuehrt nicht nur, was gefahren
 * oder gelaufen wurde, sondern auch jeden TERMIN — und seit dem 09.09.2026
 * legen wir selbst welche an (lib/uhr/wahooZiel.ts: POST /v1/workouts mit
 * plan_id, workout_token "sniixx-…"). Frueher galt ein Workout ohne
 * Zusammenfassung als "noch nicht fertig gewertet" und kam mit der
 * geplanten Dauer (`minutes`) herein. In Produktion (24.09.2026) bestand
 * dadurch die GANZE Historie eines Athleten aus unseren eigenen Plan-Einheiten:
 * 27 Zeilen, 0 km, kein Puls, Start 12:00, je Push eine weitere Kopie, sechs
 * davon in der Zukunft — und alle zaehlten als erledigtes Training. Ein
 * echtes Workout, dessen Zusammenfassung noch fehlt, geht dabei nicht
 * verloren: jeder Sync holt das ganze Fenster neu, und der Webhook meldet sich,
 * sobald die Zusammenfassung da ist.
 */
export function leseWahooEinheit(w: unknown, zeitzoneFallback: string | null): WahooActivity | null {
  if (!w || typeof w !== "object") return null;
  const roh = w as Record<string, unknown>;

  const id = roh.id;
  if (typeof id !== "number" && typeof id !== "string") return null;

  const starts = text(roh, "starts");
  if (!starts) return null;
  const startMs = Date.parse(starts);
  if (!Number.isFinite(startMs)) return null;

  const s = (roh.workout_summary && typeof roh.workout_summary === "object"
    ? (roh.workout_summary as Record<string, unknown>)
    : null);
  if (!hatMessung(s)) return null;

  // DAS DATUM KOMMT AUS DER ZONE DER EINHEIT, nicht aus dem UTC-Stempel.
  // Wahoo nennt sie im Sommaire; fehlt sie, gilt die des Athleten.
  const zone = text(s, "time_zone") ?? zeitzoneFallback;
  const t = zonenTeile(startMs, zone);

  // DAUER: bevorzugt die aktive Zeit, also ohne Pausen — das ist die Zeit, in
  // der wirklich trainiert wurde, und dieselbe Groesse, die Strava als
  // "moving time" liefert. `minutes` am Workout ist der letzte Rueckfall.
  const sekunden =
    zahl(s, "duration_active_accum") ?? zahl(s, "duration_total_accum") ?? (zahl(roh, "minutes") ?? 0) * 60;
  const durationMin = Math.round(sekunden / 60);

  // Distanz in METERN.
  const meter = zahl(s, "distance_accum") ?? 0;
  const distanceKm = Math.round((meter / 1000) * 100) / 100;

  // Tempo aus Distanz und aktiver Zeit — dieselbe Paarung wie bei den anderen
  // Quellen. `speed_avg` (m/s) waere die Alternative, ist aber ein eigener
  // Mittelwert und wuerde bei derselben Einheit eine andere Zahl ergeben als
  // die Anzeige "x km in y Min" daneben.
  const avgPaceMinPerKm =
    distanceKm > 0 && durationMin > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null;

  const avgHr = zahl(s, "heart_rate_avg");

  return {
    externalId: String(id),
    date: t.iso,
    // Ortszeit als Wanduhr, wie sie alle anderen Quellen ablegen (siehe
    // ortszeitAusStempel in lib/time.ts).
    startedAt: `${t.iso}T${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}:00`,
    title: text(roh, "name") ?? text(s, "name") ?? "Wahoo-Einheit",
    type: sportart(zahl(roh, "workout_type_id")),
    distanceKm,
    durationMin,
    avgHr: avgHr != null && avgHr > 20 && avgHr < 250 ? Math.round(avgHr) : null,
    avgPaceMinPerKm,
    avgWatts: rundeWatt(zahl(s, "power_avg")),
    // Normalized Power liefert Wahoo bei Rad-Einheiten direkt mit — genau der
    // Wert, den Strava ohne Premium-Konto nicht herausgibt.
    normalizedWatts: rundeWatt(zahl(s, "power_bike_np_last")),
    source: WAHOO_SOURCE,
  };
}

function rundeWatt(w: number | null): number | null {
  return w != null && w > 0 && w < 3000 ? Math.round(w) : null;
}

const SEITENGROESSE = 50;
/**
 * Obergrenze fuer das Blaettern.
 *
 * Greift nur, wenn die Abbruchbedingung nicht zieht — also wenn ein Athlet
 * mehr als 500 Einheiten INNERHALB des Fensters hat. Ohne Deckel waere ein
 * unerwartetes Antwortformat (etwa eine Seite, die immer dieselben Eintraege
 * liefert) eine Endlosschleife im Cron.
 */
const MAX_SEITEN = 10;

type WahooListe = {
  workouts?: unknown[];
  total?: number;
  page?: number;
  per_page?: number;
};

/**
 * Alle Einheiten seit `sinceMs`.
 *
 * Die Liste hat keinen Datumsfilter, ist laut Dokumentation aber "always
 * sorted by the starts field in descending order". Deshalb wird von der
 * neuesten Seite an geblaettert und abgebrochen, sobald eine Einheit vor dem
 * Fenster liegt. Diese Zusage ist die einzige Grundlage fuer den Abbruch —
 * traefe sie nicht zu, kaeme zu wenig zurueck statt zu viel, und der
 * Seiten-Deckel begrenzt den Schaden.
 */
export async function fetchWahooWorkouts(
  accessToken: string,
  sinceMs: number,
  zeitzoneFallback: string | null,
): Promise<WahooActivity[]> {
  const out: WahooActivity[] = [];
  const gesehen = new Set<string>();

  for (let seite = 1; seite <= MAX_SEITEN; seite++) {
    const antwort = await wahooGet<WahooListe>(
      `/v1/workouts?page=${seite}&per_page=${SEITENGROESSE}`,
      accessToken,
    );
    const roh = Array.isArray(antwort?.workouts) ? antwort.workouts : [];
    if (roh.length === 0) break;

    let ausserhalb = false;
    for (const w of roh) {
      const a = leseWahooEinheit(w, zeitzoneFallback);
      if (!a) continue;
      const starts = Date.parse(String((w as Record<string, unknown>).starts));
      if (Number.isFinite(starts) && starts < sinceMs) {
        ausserhalb = true;
        continue;
      }
      // Doppelte Kennungen ueber Seitengrenzen sind moeglich, wenn waehrend
      // des Blaetterns eine neue Einheit hochgeladen wird und alles um eine
      // Position rutscht.
      if (gesehen.has(a.externalId)) continue;
      gesehen.add(a.externalId);
      out.push(a);
    }

    // Fertig, sobald diese Seite in die Zeit VOR dem Fenster reicht oder sie
    // nicht mehr voll war.
    if (ausserhalb || roh.length < SEITENGROESSE) break;
    if (seite === MAX_SEITEN) {
      console.warn(
        `[wahoo] Seiten-Deckel erreicht (${MAX_SEITEN}x${SEITENGROESSE}) — aeltere Einheiten im Fenster wurden nicht geholt`,
      );
    }
  }

  return out;
}

// ── Nutzerkennung ───────────────────────────────────────────────────────────

/**
 * Wahoos eigene Nutzerkennung.
 *
 * Sie ist die Zuordnung fuer den Webhook: das Ereignis nennt `user.id`, und
 * ohne die gespeicherte Kennung wuesste niemand, zu welchem Konto es gehoert.
 * Wird beim Verbinden geholt und in connections.externalId abgelegt —
 * dasselbe Muster wie bei WHOOP und Strava.
 */
export async function fetchWahooUserId(accessToken: string): Promise<string | null> {
  const u = await wahooGet<Record<string, unknown>>("/v1/user", accessToken);
  const id = u?.id;
  return typeof id === "number" || typeof id === "string" ? String(id) : null;
}

// ── Sync ────────────────────────────────────────────────────────────────────

/**
 * Wahoos Einheiten in die Datenbank.
 *
 * Dynamische Importe, damit dieses Modul beim Laden nicht das halbe Repo
 * mitzieht — es haengt in SYNCERS und wird nur gebraucht, wenn wirklich jemand
 * verbunden ist.
 */
export async function syncWahooForUser(userId: string): Promise<number> {
  const repo = await import("./repo");
  const { frischesToken } = await import("./anbieterZugang");
  const { merkeSyncSpur } = repo;

  // Pflicht, nicht Kuer: das Zugriffs-Token lebt zwei Stunden.
  const accessToken = await frischesToken(userId, "wahoo");

  // Die Zeitzone des Athleten als Rueckfall — Wahoo nennt die Zone der Einheit
  // nur in der Zusammenfassung, und die kann fehlen. Wovon das abhaengt, steht
  // bei leseWahooEinheit.
  const profil = await repo.getAthleteProfile(userId);

  // Erst-Sync tief (die Trainingslast braucht Historie), danach schmal.
  const schonDa = await repo.hasActivitiesFromSource(userId, WAHOO_SOURCE);
  const tage = schonDa ? 14 : 90;
  const seitMs = Date.now() - tage * 24 * 3600 * 1000;

  try {
    const items = await fetchWahooWorkouts(accessToken, seitMs, profil.timezone);
    if (items.length > 0) await repo.upsertActivities(userId, items);
    await repo.markConnectionSynced(userId, "wahoo");
    await merkeSyncSpur(userId, "wahoo", [
      {
        name: "Trainings",
        ergebnis: items.length > 0 ? `${items.length} übernommen` : `keine im Zeitraum (${tage} Tage)`,
      },
    ]);
    return items.length;
  } catch (err) {
    // Die Spur VOR dem Werfen schreiben — sonst fehlt sie ausgerechnet im
    // Fehlerfall, und auf /verbindungen ist ein Ausfall nicht von einem
    // ruhigen Tag zu unterscheiden.
    const { fehlerText } = await import("./fehlerText");
    const text = fehlerText(err);
    await merkeSyncSpur(userId, "wahoo", [{ name: "Trainings", ergebnis: text, fehler: true }]);
    throw err;
  }
}
