// COROS Open API (Referenz V2.1.1, September 2026) — OAuth, Trainings,
// Tagesdaten und der Sync. Das Schreiben geplanter Einheiten liegt daneben
// in lib/corosSchreiben.ts (nur der Push braucht es, der Lesepfad nicht).
//
// ── WAS COROS LIEFERT UND WAS NICHT ────────────────────────────────────────
//
// Zwei Datenquellen, beide per Abruf UND per Push von COROS:
//   * Trainings (4.2 / 5.3): Zusammenfassung je Einheit — Distanz, Dauer,
//     Kalorien, Pace, Kadenz, Schritte, Start/Ende samt Zeitzone, und eine
//     .fit-Datei. KEIN Puls in der Liste; der kommt aus der FIT-Datei
//     (lib/corosFit.ts), zusammen mit Runden, Zonen und Leistung.
//   * Tagesdaten (4.3 / 5.5): Schlafbeginn/-ende, Ruhepuls, naechtliche HRV
//     (ppgHrv), Schritte, Kalorien, mittlerer Schlafpuls.
//
// Was es nicht gibt: Schlafphasen, Body Battery, Trainingsstatus/VO2max
// (die Uhr kennt sie, die Open API nicht) — dafuer gibt es keine Spalte zu
// fuellen, und nichts wird geraten.
//
// ── VIER EIGENHEITEN, AUS DER REFERENZ, NICHT ANGENOMMEN ───────────────────
//
// 1. DIE ERNEUERUNG GIBT KEIN NEUES TOKEN AUS. `/oauth2/refresh-token` antwortet
//    nur mit {result:"0000"} und verlaengert das BESTEHENDE Zugriffs-Token um
//    30 Tage ("the effective time of the current accessToken will be
//    updated"). Das Refresh-Token laeuft laut Referenz nie ab. Wer hier wie
//    bei Strava ein neues Token erwartet, schreibt `undefined` in den Vault.
//    Deshalb hat lib/anbieterZugang.ts fuer genau diesen Fall ein optionales
//    `access` in der Erneuerung.
// 2. `avgSpeed` IST EINE PACE: "Average pace, Unit: second/km" — trotz des
//    Namens. Die 55-km/h-Verwechslung vom 09.08. stand kurz davor, sich hier
//    zu wiederholen. Gerechnet wird das Tempo ohnehin aus Distanz und Dauer
//    (wie bei Wahoo), avgSpeed ist nur der Rueckfall.
// 3. KALORIEN KOMMEN IN KLEINKALORIEN. Die Tabelle sagt "Unit: calorie", und
//    das Triathlon-Beispiel der Referenz belegt es: 748 m Schwimmen in 15 Min
//    = 117'738, 19.9 km Rad in 46 Min = 391'220, 5.1 km Lauf in 27 Min =
//    248'338 — geteilt durch 1000 sind das plausible kcal, ungeteilt nicht.
//    Fuer die Tagesdaten sagt 4.3 "calorie" und 5.5 "kcal" bei identischem
//    Beispielwert. Deshalb `kcalAusCoros`: eine Plausibilitaetspruefung ueber
//    die Rate statt eines blinden Teilers.
// 4. ZEITZONEN IN VIERTELSTUNDEN: `startTimezone` 32 heisst UTC+8, 8 heisst
//    UTC+2. Der Kalendertag der Einheit ist der ORTStag — eine Abendfahrt
//    um 23:30 Ortszeit darf nicht auf den Folgetag rutschen (UTC) und nicht
//    auf den Vortag (Server in einer anderen Zone).
//
// Dazu die Grenzen der Abfrage: hoechstens 30 Tage je Aufruf und nichts
// aelter als drei Monate (seit dem 01.01.2024). Der Erst-Sync holt also
// genau diese 90 Tage in drei Fenstern; die Trainingslast braucht die Tiefe.
//
// ── ZUGANG ─────────────────────────────────────────────────────────────────
//
// Partnerprogramm (Antrag mit Firmenname, Logo, Callback-Domain — siehe
// DEPLOYMENT.md 10e). Es gibt ein Testsystem (opentest.coros.com), auf dem
// COROS die Anbindung vor der Freigabe pruefen laesst; COROS_TEST_UMGEBUNG=1
// schaltet dorthin um. 1000 Aufrufe je Minute, darueber 429.

import { anbieterFetch, apiUrl, tokenFetch } from "./anbieterFetch";
import { publicAppUrl } from "./appUrl";
import { RHR_DEVICE } from "./restingHrMethod";
import { zonenTeile } from "./time";

/** Quellenname in activities/health_metrics — muss exakt so heissen (lib/sourcePriority.ts). */
export const COROS_SOURCE = "Coros";

/** Zugriffs-Token leben laut Referenz 30 Tage; die Erneuerung setzt wieder 30 an. */
export const COROS_TOKEN_LEBENSDAUER_SEK = 30 * 24 * 3600;

/** Laengstes Fenster je Abruf (4.2 / 4.3). */
export const COROS_FENSTER_TAGE = 30;
/** Aelter als das laesst COROS keine Abfrage zu (seit 01.01.2024). */
export const COROS_MAX_RUECKBLICK_TAGE = 90;

/**
 * Produktiv- oder Testsystem. Die Referenz nennt beide Hosts ausdruecklich
 * (1.1); waehrend der Partner-Pruefung laeuft alles gegen das Testsystem.
 */
export function corosApiBase(): string {
  return process.env.COROS_TEST_UMGEBUNG === "1" ? "https://opentest.coros.com" : "https://open.coros.com";
}

export class CorosApiError extends Error {
  readonly status: number;
  /** COROS' eigener Ergebniscode ("5006", "30009", …), wenn einer kam. */
  readonly code: string | null;
  readonly gedrosselt: boolean;
  constructor(message: string, status: number, code: string | null = null, gedrosselt = false) {
    super(message);
    this.name = "CorosApiError";
    this.status = status;
    this.code = code;
    this.gedrosselt = gedrosselt;
  }
}

export function corosConfigured(): boolean {
  return Boolean(process.env.COROS_CLIENT_ID && process.env.COROS_CLIENT_SECRET);
}

function redirectUri(): string {
  return `${publicAppUrl()}/api/connections/coros/callback`;
}

// ── OAuth (Abschnitt 3) ─────────────────────────────────────────────────────

export function corosAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.COROS_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    state,
    response_type: "code",
  });
  return `${corosApiBase()}/oauth2/authorize?${params.toString()}`;
}

export type CorosToken = {
  accessToken: string;
  refreshToken: string;
  /** Sekunden ab jetzt. */
  expiresIn: number;
  openId: string;
};

/**
 * Ein COROS-Antwortrumpf. COROS schreibt je nach Endpunkt snake_case
 * (Token-Beispiel: expires_in) und camelCase (Tabelle: expiresIn) — beide
 * Schreibweisen werden gelesen, sonst haengt die Verbindung an einem
 * Tippfehler in der Referenz.
 */
function feld(obj: Record<string, unknown> | null | undefined, ...namen: string[]): unknown {
  if (!obj) return undefined;
  for (const n of namen) if (obj[n] != null) return obj[n];
  return undefined;
}

function zahl(obj: Record<string, unknown> | null | undefined, ...namen: string[]): number | null {
  const v = feld(obj, ...namen);
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function text(obj: Record<string, unknown> | null | undefined, ...namen: string[]): string | null {
  const v = feld(obj, ...namen);
  if (typeof v === "string" && v.trim() !== "") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

async function tokenRequest(pfad: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await tokenFetch(apiUrl(corosApiBase(), pfad), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: process.env.COROS_CLIENT_ID ?? "",
      client_secret: process.env.COROS_CLIENT_SECRET ?? "",
      ...body,
    }),
  });
  const roh = await res.text().catch(() => "");
  if (!res.ok) {
    throw new CorosApiError(
      `COROS-Token-Aufruf fehlgeschlagen (HTTP ${res.status})${roh ? `: ${roh.slice(0, 200)}` : ""}`,
      res.status,
    );
  }
  try {
    return JSON.parse(roh) as Record<string, unknown>;
  } catch {
    throw new CorosApiError("COROS hat auf den Token-Aufruf keine lesbare Antwort geliefert.", res.status);
  }
}

export async function exchangeCorosCode(code: string): Promise<CorosToken> {
  const r = await tokenRequest("/oauth2/accesstoken", {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
  });
  // Ein Fehlschlag kommt hier als {result, message} statt als HTTP-Fehler.
  const result = text(r, "result");
  if (result && result !== "0000") {
    throw new CorosApiError(`COROS hat den Code nicht angenommen (${result}: ${text(r, "message") ?? "ohne Meldung"}).`, 400, result);
  }
  const accessToken = text(r, "access_token", "accessToken");
  const refreshToken = text(r, "refresh_token", "refreshToken");
  const openId = text(r, "openId", "open_id", "openid");
  if (!accessToken || !refreshToken || !openId) {
    throw new CorosApiError("COROS hat Token oder Nutzerkennung (openId) nicht mitgeliefert.", 200);
  }
  return {
    accessToken,
    refreshToken,
    expiresIn: zahl(r, "expires_in", "expiresIn") ?? COROS_TOKEN_LEBENSDAUER_SEK,
    openId,
  };
}

/**
 * Verlaengert das BESTEHENDE Zugriffs-Token um 30 Tage (3.3). Es kommt kein
 * neues Token zurueck — der Aufrufer behaelt das alte und setzt nur den
 * Ablauf neu (lib/anbieterZugang.ts).
 */
export async function refreshCorosToken(refreshToken: string): Promise<void> {
  const r = await tokenRequest("/oauth2/refresh-token", { grant_type: "refresh_token", refresh_token: refreshToken });
  const result = text(r, "result");
  if (result !== "0000") {
    throw new CorosApiError(
      `COROS hat die Erneuerung abgelehnt (${result ?? "ohne Code"}: ${text(r, "message") ?? "ohne Meldung"}) — bitte unter Verbindungen neu verbinden.`,
      401,
      result,
    );
  }
}

/**
 * Freigabe zurueckziehen (3.4). Danach sind Zugriffs- UND Refresh-Token tot.
 * Token laut Referenz "in the header field" — und im Beispiel als Query;
 * beides geht mit, damit es an keiner der zwei Lesarten scheitert.
 */
export async function deauthorizeCoros(accessToken: string): Promise<void> {
  const url = new URL(apiUrl(corosApiBase(), "/oauth2/deauthorize"));
  url.searchParams.set("token", accessToken);
  const res = await anbieterFetch(url, { method: "POST", headers: { token: accessToken, Accept: "application/json" } });
  if (!res.ok) throw new CorosApiError(`COROS-Abmeldung fehlgeschlagen (HTTP ${res.status}).`, res.status);
}

// ── Rohabruf (Abschnitt 4) ──────────────────────────────────────────────────

export type CorosZugang = { token: string; openId: string };

/**
 * GET mit Token und openId als Query — so verlangt es die Referenz fuer alle
 * Datenendpunkte (4.1-4.3, 5.4). Ein Token in einer URL ist nicht schoen, aber
 * COROS' Design; die Adresse geht nur an COROS und wird hier nie geloggt.
 *
 * Liefert `data`, oder null bei "5016 No data found" — das ist eine Auskunft
 * ("in dem Zeitraum gibt es nichts"), kein Fehler.
 */
export async function corosGet<T>(zugang: CorosZugang, pfad: string, params: Record<string, string>): Promise<T | null> {
  const url = new URL(apiUrl(corosApiBase(), pfad));
  url.searchParams.set("token", zugang.token);
  url.searchParams.set("openId", zugang.openId);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await anbieterFetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 429) {
    throw new CorosApiError("COROS bremst gerade (zu viele Anfragen). Der nächste automatische Abruf versucht es erneut.", 429, null, true);
  }
  if (res.status === 401 || res.status === 403) {
    throw new CorosApiError("COROS-Zugriff abgelaufen oder widerrufen — bitte unter Verbindungen neu verbinden.", res.status);
  }
  if (!res.ok) throw new CorosApiError(`COROS-Abruf fehlgeschlagen (HTTP ${res.status}).`, res.status);

  let r: Record<string, unknown>;
  try {
    r = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new CorosApiError(`COROS hat auf ${pfad} keine lesbaren Daten geliefert.`, res.status);
  }
  const result = text(r, "result");
  if (result === "5016") return null;
  if (result && result !== "0000") throw corosFehler(result, text(r, "message"), res.status);
  return (r.data ?? null) as T | null;
}

/** COROS' Ergebniscodes in Klartext — die Zahl allein sagt dem Athleten nichts. */
export function corosFehler(code: string, message: string | null, status = 200): CorosApiError {
  if (code === "5006") return new CorosApiError("COROS meldet eine ungültige Freigabe — bitte unter Verbindungen neu verbinden.", 401, code);
  if (code === "5010") return new CorosApiError("COROS kennt diese Nutzerkennung nicht mehr — bitte unter Verbindungen neu verbinden.", 401, code);
  if (code === "30009") {
    return new CorosApiError(
      "COROS hat dieser App den Zugriff auf diese Funktion nicht freigeschaltet (Code 30009). Das ist eine Einstellung im COROS-Partnerportal, kein Fehler deines Kontos.",
      403,
      code,
    );
  }
  return new CorosApiError(`COROS antwortete ${code}${message ? `: ${message}` : ""}`, status, code);
}

// ── Sportarten (Tabelle "Workout type details") ─────────────────────────────

type Sportart = { type: string; label: string };

/**
 * mode -> unsere Sportart. Bei einigen Eltern-Typen entscheidet subMode.
 *
 * Die `type`-Namen muessen zu Strava und Wahoo passen: die Duplikat-Erkennung
 * vergleicht Sportart-FAMILIEN (lib/sportFamilie.ts), und "Rad" von COROS muss
 * dieselbe Fahrt meinen wie "Rad" von Strava. `label` ist der Titel der
 * Einheit — spezifischer, weil COROS keinen Titel liefert.
 */
const SPORT: Record<number, Sportart | ((sub: number | null) => Sportart)> = {
  8: (sub) => (sub === 2 ? { type: "Lauf", label: "Laufband" } : { type: "Lauf", label: "Lauf" }),
  9: (sub) => {
    if (sub === 2) return { type: "Rad", label: "Rolle" };
    // E-Bike als EIGENES Label wie bei Strava: zaehlt im Rad-Volumen mit,
    // steht aber nicht als Ausdauerleistung neben einer echten Fahrt.
    if (sub === 3 || sub === 5) return { type: "E-Bike", label: "E-Bike" };
    if (sub === 4) return { type: "Rad", label: "Mountainbike" };
    if (sub === 6) return { type: "Rad", label: "Gravel" };
    return { type: "Rad", label: "Rad" };
  },
  10: (sub) => ({ type: "Schwimmen", label: sub === 1 ? "Freiwasser" : "Schwimmen" }),
  13: (sub) => {
    if (sub === 2) return { type: "Multisport", label: "Multisport" };
    if (sub === 3) return { type: "Skitour", label: "Skitour" };
    if (sub === 4) return { type: "Klettern", label: "Klettern" };
    return { type: "Triathlon", label: "Triathlon" };
  },
  14: { type: "Bergsteigen", label: "Bergsteigen" },
  15: { type: "Lauf", label: "Trailrun" },
  16: { type: "Wandern", label: "Wandern" },
  18: (sub) => ({ type: "Cardio", label: sub === 2 ? "Cardio (Gym)" : "Cardio" }),
  19: { type: "Skilanglauf", label: "Skilanglauf" },
  20: { type: "Lauf", label: "Bahnlauf" },
  21: (sub) => (sub === 2 ? { type: "Snowboard", label: "Snowboard" } : { type: "Ski alpin", label: "Ski alpin" }),
  23: { type: "Krafttraining", label: "Krafttraining" },
  24: (sub) => ({ type: "Rudern", label: sub === 2 ? "Rudern (Ergometer)" : "Rudern" }),
  25: { type: "Kajak", label: "Wildwasser" },
  26: { type: "Kanu", label: "Kanu" },
  27: { type: "Surfen", label: "Windsurfen" },
  28: { type: "Surfen", label: "Speedsurfen" },
  29: { type: "Skitour", label: "Skitour" },
  31: { type: "Gehen", label: "Gehen" },
  33: { type: "Klettern", label: "Klettern" },
  34: { type: "Seilspringen", label: "Seilspringen" },
  36: { type: "Badminton", label: "Badminton" },
  37: { type: "Tischtennis", label: "Tischtennis" },
  38: { type: "Basketball", label: "Basketball" },
  39: { type: "Fussball", label: "Fussball" },
  40: { type: "Pickleball", label: "Pickleball" },
  41: { type: "Crosstrainer", label: "Crosstrainer" },
  42: { type: "Yoga", label: "Yoga" },
  43: { type: "Pilates", label: "Pilates" },
  44: { type: "Boxen", label: "Boxen" },
  45: { type: "Frisbee", label: "Frisbee" },
  46: { type: "Skateboard", label: "Skateboard" },
  47: { type: "Tennis", label: "Tennis" },
  48: { type: "Padel", label: "Padel" },
  49: { type: "Klettern", label: "Klettern" },
  50: { type: "Cardio", label: "Mixed Training" },
};

// Reiner LOG-ENTPRELLER wie bei Wahoo: jede unbekannte Kennung einmal je
// Prozess melden, damit sie ergaenzt werden kann — kein fachlicher Zustand.
const unbekannt = new Set<string>();

export function corosSportart(mode: number | null, subMode: number | null): Sportart {
  if (mode == null) return { type: "Sonstiges", label: "Training" };
  const e = SPORT[mode];
  if (e) return typeof e === "function" ? e(subMode) : e;
  const k = `${mode}/${subMode ?? "-"}`;
  if (!unbekannt.has(k)) {
    unbekannt.add(k);
    console.warn(`[coros] unbekannte Trainingsart mode/subMode ${k} — faellt auf "Sonstiges"`);
  }
  return { type: "Sonstiges", label: "Training" };
}

// ── Einheiten lesen ─────────────────────────────────────────────────────────

/**
 * Kleinkalorien oder kcal? Die Rate entscheidet, nicht ein blinder Teiler.
 *
 * Plausibel sind 1-40 kcal je Minute (ein Spaziergang ~3, ein Rennen ~20).
 * Passt der Wert geteilt durch 1000 in dieses Band, waren es Kleinkalorien
 * (der belegte Normalfall, siehe Kopfkommentar); passt er roh, waren es kcal;
 * passt keins, gibt es keinen Wert — lieber leer als ein Zehntausendfaches in
 * der Tagesbilanz. Fuer TAGESsummen (kein `minuten`) gilt: alles ab 20'000 ist
 * kein kcal-Tag mehr, sondern ein Kalorien-Tag.
 */
export function kcalAusCoros(v: number | null, minuten?: number | null): number | null {
  if (v == null || !Number.isFinite(v) || v <= 0) return null;
  if (minuten != null && minuten > 0) {
    const proMin = (k: number) => k / minuten;
    const geteilt = v / 1000;
    if (proMin(geteilt) >= 1 && proMin(geteilt) <= 40) return Math.round(geteilt);
    if (proMin(v) >= 1 && proMin(v) <= 40) return Math.round(v);
    return null;
  }
  if (v >= 20_000) return Math.round(v / 1000);
  return Math.round(v);
}

/**
 * Ortszeit einer Einheit aus Unix-Sekunden und COROS' Viertelstunden-Zone.
 * Ohne Zone gilt die des Athleten (fuer jemanden, der zu Hause trainiert,
 * die richtige Annahme; dieselbe Regel wie bei Wahoo).
 */
export function corosOrtszeit(
  startSek: number,
  viertelstunden: number | null,
  zeitzoneFallback: string | null,
): { iso: string; hh: string; mm: string } {
  if (viertelstunden != null && Number.isFinite(viertelstunden) && Math.abs(viertelstunden) <= 60) {
    const lokal = new Date((startSek + viertelstunden * 900) * 1000);
    return {
      iso: lokal.toISOString().slice(0, 10),
      hh: String(lokal.getUTCHours()).padStart(2, "0"),
      mm: String(lokal.getUTCMinutes()).padStart(2, "0"),
    };
  }
  const t = zonenTeile(startSek * 1000, zeitzoneFallback);
  return { iso: t.iso, hh: String(t.hour).padStart(2, "0"), mm: String(t.minute).padStart(2, "0") };
}

export type CorosActivity = {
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
  /** Nur fuer den Detailabruf im selben Lauf — wird NICHT gespeichert. */
  fitUrl: string | null;
  mode: number | null;
  subMode: number | null;
  /** Kadenz aus der Liste (Schritte/min) — Rueckfall, falls die FIT-Datei keine traegt. */
  cadence: number | null;
  /** Unsere geplante Einheit, falls die Uhr das Training aus dem Plan gestartet hat (6.x). */
  planWorkoutId: string | null;
};

/**
 * Eine Einheit aus COROS' Antwortform (4.2 und 5.3 sind deckungsgleich).
 * Rein und ohne Netz — die Einheiten-Fallen (Sekunden/km, Kleinkalorien,
 * Viertelstunden-Zone) sind genau die Stellen, an denen ein Fehler still bleibt.
 */
export function leseCorosEinheit(w: unknown, zeitzoneFallback: string | null): CorosActivity | null {
  if (!w || typeof w !== "object") return null;
  const roh = w as Record<string, unknown>;

  const labelId = text(roh, "labelId");
  const start = zahl(roh, "startTime");
  if (!labelId || start == null || start <= 0) return null;

  const mode = zahl(roh, "mode");
  const subMode = zahl(roh, "subMode");
  const sport = corosSportart(mode, subMode);

  const ort = corosOrtszeit(start, zahl(roh, "startTimezone"), zeitzoneFallback);

  const ende = zahl(roh, "endTime");
  const dauerSek = zahl(roh, "duration") ?? (ende != null && ende > start ? ende - start : 0);
  const durationMin = Math.round(dauerSek / 60);

  const meter = zahl(roh, "distance") ?? 0;
  const distanceKm = Math.round((meter / 1000) * 100) / 100;

  // Tempo aus Distanz und Dauer wie bei allen anderen Quellen; COROS'
  // avgSpeed (Sekunden je km!) nur, wenn eines von beiden fehlt.
  const avgSpeed = zahl(roh, "avgSpeed");
  const avgPaceMinPerKm =
    distanceKm > 0 && durationMin > 0
      ? Math.round((durationMin / distanceKm) * 100) / 100
      : avgSpeed != null && avgSpeed > 0
        ? Math.round((avgSpeed / 60) * 100) / 100
        : null;

  const cadence = zahl(roh, "avgFrequency");
  const geraet = text(roh, "deviceName");

  return {
    externalId: labelId,
    date: ort.iso,
    startedAt: `${ort.iso} ${ort.hh}:${ort.mm}:00`,
    title: geraet ? `${sport.label} (${geraet})` : sport.label,
    type: sport.type,
    distanceKm,
    durationMin,
    // Die Liste traegt keinen Puls — er kommt aus der FIT-Datei.
    avgHr: null,
    avgPaceMinPerKm,
    calories: kcalAusCoros(zahl(roh, "calorie"), durationMin),
    source: COROS_SOURCE,
    fitUrl: text(roh, "fitUrl"),
    mode,
    subMode,
    cadence: cadence != null && cadence > 0 && cadence < 300 ? Math.round(cadence) : null,
    planWorkoutId: text(roh, "planWorkoutId"),
  };
}

// ── Tagesdaten lesen ────────────────────────────────────────────────────────

export type CorosTag = {
  date: string;
  sleepHours: number | null;
  sleepEndAt: Date | null;
  restingHr: number | null;
  restingHrMethod: string | null;
  hrv: number | null;
  steps: number | null;
};

/** "20200615" -> "2020-06-15". */
function happenDayIso(v: number | string | null): string | null {
  if (v == null) return null;
  const s = String(v);
  if (!/^\d{8}$/.test(s)) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

/** "2020-06-14 22:00:01" als Millisekunden, so gelesen als waere es UTC — nur fuer Differenzen. */
function lokalAlsUtcMs(s: string | null): number | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
}

/**
 * Ein Tag aus dailyList (4.3 und 5.5 sind deckungsgleich).
 *
 * Schlafbeginn und -ende kommen als ORTSZEIT ohne Zonenangabe. Die Dauer ist
 * davon unabhaengig (Differenz zweier Ortszeiten). Fuer `sleepEndAt` — den
 * echten Zeitpunkt, an dem die Aufwach-Erkennung haengt — braucht es eine
 * Zone, und die einzige, die wir kennen, ist die des Athleten. Das ist eine
 * benannte Annahme; wer auf Reisen in einer anderen Zone schlaeft, bekommt
 * das Nachtende um den Zonenunterschied verschoben.
 */
export function leseCorosTag(d: unknown, zoneDesAthleten: string, ortszeitZuDate: (lokal: string, zone: string) => Date | null): CorosTag | null {
  if (!d || typeof d !== "object") return null;
  const roh = d as Record<string, unknown>;
  const date = happenDayIso(text(roh, "happenDay"));
  if (!date) return null;

  const startMs = lokalAlsUtcMs(text(roh, "sleepStartTime"));
  const endeStr = text(roh, "sleepEndTime");
  const endeMs = lokalAlsUtcMs(endeStr);
  let sleepHours: number | null = null;
  if (startMs != null && endeMs != null && endeMs > startMs) {
    const h = (endeMs - startMs) / 3_600_000;
    if (h > 0 && h <= 24) sleepHours = Math.round(h * 10) / 10;
  }
  const sleepEndAt = endeStr && sleepHours != null ? ortszeitZuDate(endeStr.slice(0, 16).replace(" ", "T"), zoneDesAthleten) : null;

  const rhr = zahl(roh, "rhr");
  const hrv = zahl(roh, "ppgHrv");
  const steps = zahl(roh, "step");

  return {
    date,
    sleepHours,
    sleepEndAt,
    restingHr: rhr != null && rhr > 0 ? Math.round(rhr) : null,
    // COROS' eigener, gerechneter Ruhepuls — dieselbe Klasse wie Garmins
    // (RHR_DEVICE), nicht unsere Naeherung und kein Nacht-Minimum.
    restingHrMethod: rhr != null && rhr > 0 ? RHR_DEVICE : null,
    hrv: hrv != null && hrv > 0 ? Math.round(hrv * 10) / 10 : null,
    steps: steps != null && steps >= 0 ? Math.round(steps) : null,
  };
}

// ── Fenster ─────────────────────────────────────────────────────────────────

/** "2026-09-15" -> 20260915 */
export function corosDatum(iso: string): string {
  return iso.replace(/-/g, "");
}

function tagPlus(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(j, m - 1, t));
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/**
 * [von, bis] in Fenster von hoechstens 30 Tagen (beide Grenzen inklusive),
 * und nie weiter zurueck als COROS erlaubt. Rein, damit die Grenzfaelle
 * (genau 30, 31, 90 Tage) ohne Netz pruefbar sind.
 */
export function corosFenster(vonIso: string, bisIso: string): { start: string; end: string }[] {
  const fruehestens = tagPlus(bisIso, -COROS_MAX_RUECKBLICK_TAGE);
  let start = vonIso < fruehestens ? fruehestens : vonIso;
  const out: { start: string; end: string }[] = [];
  while (start <= bisIso) {
    const end = tagPlus(start, COROS_FENSTER_TAGE - 1);
    out.push({ start, end: end < bisIso ? end : bisIso });
    start = tagPlus(end, 1);
  }
  return out;
}

// ── Abrufe ──────────────────────────────────────────────────────────────────

export async function fetchCorosWorkouts(
  zugang: CorosZugang,
  vonIso: string,
  bisIso: string,
  zeitzoneFallback: string | null,
): Promise<CorosActivity[]> {
  const out: CorosActivity[] = [];
  const gesehen = new Set<string>();
  for (const f of corosFenster(vonIso, bisIso)) {
    const data = await corosGet<unknown>(zugang, "/v2/coros/sport/list", {
      startDate: corosDatum(f.start),
      endDate: corosDatum(f.end),
    });
    const liste = Array.isArray(data) ? data : [];
    for (const w of liste) {
      const a = leseCorosEinheit(w, zeitzoneFallback);
      if (!a || gesehen.has(a.externalId)) continue;
      gesehen.add(a.externalId);
      out.push(a);
    }
  }
  return out;
}

export async function fetchCorosDaily(
  zugang: CorosZugang,
  vonIso: string,
  bisIso: string,
  zoneDesAthleten: string,
): Promise<CorosTag[]> {
  const { ortszeitZuDate } = await import("./scheduleTool");
  const out: CorosTag[] = [];
  for (const f of corosFenster(vonIso, bisIso)) {
    const data = await corosGet<{ dailyList?: unknown[] }>(zugang, "/coros/daily/query", {
      startDate: corosDatum(f.start),
      endDate: corosDatum(f.end),
    });
    for (const d of data?.dailyList ?? []) {
      const t = leseCorosTag(d, zoneDesAthleten, ortszeitZuDate);
      if (t) out.push(t);
    }
  }
  return out;
}

/** .fit-Adresse nachschlagen, falls die Liste keine trug (5.4). */
export async function fetchCorosFitUrl(zugang: CorosZugang, a: { externalId: string; mode: number | null; subMode: number | null }): Promise<string | null> {
  if (a.mode == null || a.subMode == null) return null;
  const data = await corosGet<Record<string, unknown>>(zugang, "/v2/coros/sport/detail/fit", {
    labelId: a.externalId,
    mode: String(a.mode),
    subMode: String(a.subMode),
  });
  return text(data, "fitUrl");
}

/** Ist die Freigabe aus COROS' Sicht noch aktiv? (3.5) */
export async function fetchCorosBindState(zugang: CorosZugang): Promise<boolean | null> {
  const data = await corosGet<Record<string, unknown>>(zugang, "/coros/bindState", {});
  const s = zahl(data, "bindState");
  return s == null ? null : s === 1;
}

// ── Sync ────────────────────────────────────────────────────────────────────

/** Wie viele Einheiten je Lauf eine FIT-Datei bekommen — jede kostet einen Download plus das Parsen. */
export const COROS_DETAIL_PRO_LAUF = 3;

/**
 * Der Zugang eines Athleten: gueltiges Token plus openId. Beides ist bei
 * COROS Pflicht in JEDEM Datenaufruf; die openId liegt seit dem Verbinden in
 * connections.externalId und ist zugleich die Zuordnung fuer den Push.
 */
export async function corosZugangFuer(userId: string): Promise<CorosZugang> {
  const { frischesToken } = await import("./anbieterZugang");
  const { getConnectionOhneToken } = await import("./repo");
  const token = await frischesToken(userId, "coros");
  const conn = await getConnectionOhneToken(userId, "coros");
  if (!conn?.externalId) {
    throw new CorosApiError("COROS-Verbindung ohne Nutzerkennung (openId) — bitte unter Verbindungen neu verbinden.", 401);
  }
  return { token, openId: conn.externalId };
}

/**
 * COROS' Daten in die Datenbank — Trainings (mit FIT-Detail), Tagesdaten.
 *
 * Dynamische Importe, damit dieses Modul beim Laden nicht das halbe Repo
 * mitzieht: es haengt in SYNCERS und wird nur gebraucht, wenn wirklich jemand
 * verbunden ist.
 */
export async function syncCorosForUser(userId: string): Promise<number> {
  const repo = await import("./repo");
  const { fehlerText } = await import("./fehlerText");
  const { zeitzoneOderZurich, todayIsoIn } = await import("./time");

  const zugang = await corosZugangFuer(userId);
  const profil = await repo.getAthleteProfile(userId);
  const zone = zeitzoneOderZurich(profil.timezone);
  const heute = todayIsoIn(zone);

  const spur: { name: string; ergebnis: string; fehler?: boolean }[] = [];
  const fehler: string[] = [];
  let gespeichert = 0;
  let neueEinheiten: CorosActivity[] = [];

  // Trainings: Erst-Sync tief (die Trainingslast braucht Historie — und
  // weiter als 90 Tage laesst COROS ohnehin nicht), danach schmal.
  const erstSync = !(await repo.hasActivitiesFromSource(userId, COROS_SOURCE));
  const tage = erstSync ? COROS_MAX_RUECKBLICK_TAGE : 14;
  try {
    neueEinheiten = await fetchCorosWorkouts(zugang, tagPlus(heute, -tage), heute, zone);
    if (neueEinheiten.length > 0) {
      // Nur die Spalten, die activities kennt — fitUrl, mode, Kadenz und
      // planWorkoutId sind Arbeitsdaten dieses Laufs, keine Zeilenwerte.
      await repo.upsertActivities(
        userId,
        neueEinheiten.map((a) => ({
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
    gespeichert += neueEinheiten.length;
    spur.push({
      name: "Trainings",
      ergebnis: neueEinheiten.length > 0 ? `${neueEinheiten.length} übernommen` : `keine im Zeitraum (${tage} Tage)`,
    });
  } catch (err) {
    const t = fehlerText(err);
    fehler.push(`Trainings: ${t}`);
    spur.push({ name: "Trainings", ergebnis: t, fehler: true });
  }

  // FIT-Detail fuer die neuesten Einheiten ohne Detail. Die .fit-Adresse
  // kommt aus der Liste dieses Laufs; was aelter ist als das Fenster, hat
  // seinen Detailabruf schon hinter sich oder bekommt ihn ueber 5.4.
  try {
    const offen = await repo.getActivitiesOhneDetail(userId, COROS_DETAIL_PRO_LAUF, COROS_SOURCE);
    if (offen.length > 0) {
      const { verarbeiteCorosDetails } = await import("./corosFit");
      const r = await verarbeiteCorosDetails(userId, zugang, offen, neueEinheiten, profil.performanceSettings);
      if (r.angesehen > 0) {
        spur.push({
          name: "Details",
          ergebnis: `${r.gelesen} von ${r.angesehen} FIT-Dateien gelesen${r.gedrosselt ? " (COROS bremst, Rest beim nächsten Mal)" : ""}`,
          fehler: r.gelesen === 0 && r.angesehen > 0 && !r.gedrosselt,
        });
      }
    }
  } catch (err) {
    const t = fehlerText(err);
    spur.push({ name: "Details", ergebnis: t, fehler: true });
  }

  // Tagesdaten: beim ersten Mal die vollen 90 Tage (Baseline fuer Ueberlastung
  // und Bereitschaft), danach 25 wie bei den anderen Quellen.
  try {
    const bekannt = await repo.countHealthDaysFromSource(userId, COROS_SOURCE);
    const rueck = bekannt < 7 ? COROS_MAX_RUECKBLICK_TAGE : 25;
    const tageDaten = await fetchCorosDaily(zugang, tagPlus(heute, -rueck), heute, zone);
    if (tageDaten.length > 0) await repo.upsertHealthMetrics(userId, COROS_SOURCE, tageDaten);
    gespeichert += tageDaten.length;
    spur.push({
      name: "Schlaf/Ruhepuls",
      ergebnis: tageDaten.length > 0 ? `${tageDaten.length} Tage` : `keine Tage im Zeitraum (${rueck} Tage)`,
    });
  } catch (err) {
    const t = fehlerText(err);
    fehler.push(`Tagesdaten: ${t}`);
    spur.push({ name: "Schlaf/Ruhepuls", ergebnis: t, fehler: true });
  }

  // Auch bei einem Teilfehler als synchronisiert markieren: die Trainings
  // koennen schon gespeichert sein, und daran haengt die Rueckmeldung nach dem
  // Training. Spur VOR dem Werfen — sonst fehlt sie ausgerechnet im Fehlerfall.
  await repo.markConnectionSynced(userId, "coros");
  await repo.merkeSyncSpur(userId, "coros", spur, gespeichert);

  if (fehler.length > 0) throw new Error(`COROS — ${fehler.join(" | ")}`);
  return gespeichert;
}
