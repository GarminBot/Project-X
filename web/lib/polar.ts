// Polar AccessLink API v3 (OAuth 2.0) — gebaut gegen Polars eigene
// OpenAPI-Spezifikation (polar-swagger.yaml, `info.version: v3`), nicht gegen
// Annahmen. Jede Route, jeder Feldname und jede Einheit unten steht dort;
// alles, was sich nicht belegen liess, wurde NICHT gebaut (siehe die
// "NICHT GEBAUT"-Abschnitte weiter unten).
//
// Client anlegen: https://admin.polaraccesslink.com — Redirect-URI unten
// eintragen, danach POLAR_CLIENT_ID/POLAR_CLIENT_SECRET setzen.
//
// ── Drei Dinge, die Polar anders macht als Strava/WHOOP/Oura ────────────────
//
// 1. KEIN TRANSAKTIONSMODELL MEHR. Die frueher noetige Abfolge
//    (Transaktion oeffnen -> lesen -> committen), bei der ein Commit die Daten
//    dauerhaft unabrufbar machte, ist in der Spezifikation ausdruecklich als
//    deprecated markiert ("This resource is deprecated. Please use
//    non-transactional [Exercises] instead."). Dieses Modul nutzt
//    ausschliesslich die nicht-transaktionalen Endpunkte: sie sind idempotent,
//    liefern dieselben Daten beliebig oft und kennen kein Commit. Ein
//    abgebrochener Sync ist damit folgenlos wiederholbar — die gefaehrlichste
//    Fehlerklasse dieser Anbindung existiert auf diesem Weg gar nicht.
//    Die transaktionalen Endpunkte werden bewusst NICHT angesprochen; sie
//    wuerden genau dieses Risiko zurueckholen, ohne etwas hinzuzufuegen.
//
// 2. ZWEITER REGISTRIERUNGSSCHRITT. Nach dem OAuth-Austausch muss der Athlet
//    zusaetzlich bei unserem Client registriert werden (POST /v3/users), sonst
//    liefert kein Datenendpunkt etwas. Siehe registerPolarUser().
//
// 3. TOKENS LAUFEN NICHT AB. Die Token-Antwort enthaelt kein refresh_token —
//    laut Polar bleibt ein Access-Token gueltig, bis Partner oder Nutzer es
//    widerrufen. Deshalb gibt es hier bewusst KEINE Refresh-Funktion; ein 401
//    bedeutet "widerrufen", nicht "abgelaufen", und ist nur durch erneutes
//    Verbinden zu heilen.

import { publicAppUrl } from "./appUrl";
import { RHR_POLAR_NIGHTLY } from "./restingHrMethod";
import { anbieterFetch, tokenFetch, apiUrl } from "./anbieterFetch";
import { shiftIsoDate, todayIsoZurich } from "./time";

const AUTHORIZE_URL = "https://flow.polar.com/oauth2/authorization";
const TOKEN_URL = "https://polarremote.com/v2/oauth2/token";
// servers[0].url der Spezifikation.
const API_BASE = "https://www.polaraccesslink.com";

// Der einzige Scope, den die Spezifikation kennt
// (components.securitySchemes.OAuth2.flows.authorizationCode.scopes).
const SCOPE = "accesslink.read_all";

/** Quellenname in activities/health_metrics — muss exakt so heissen (lib/sourcePriority.ts). */
export const POLAR_SOURCE = "Polar";

export class PolarApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "PolarApiError";
    this.status = status;
  }
}

function redirectUri(): string {
  return `${publicAppUrl()}/api/connections/polar/callback`;
}

export function polarAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.POLAR_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    scope: SCOPE,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export type PolarTokenResponse = {
  access_token: string;
  /** Polars eigene Nutzer-ID. Wird als connections.externalId gespeichert. */
  x_user_id?: number | string;
  token_type?: string;
  expires_in?: number;
};

/**
 * Autorisierungscode gegen ein Access-Token tauschen.
 *
 * Der Token-Endpunkt erwartet die Client-Zugangsdaten als HTTP-Basic-Auth
 * (components.securitySchemes.Basic) und nicht im Body — deshalb hier anders
 * als bei Strava/WHOOP/Oura.
 */
export async function exchangePolarCode(code: string): Promise<PolarTokenResponse> {
  const basic = Buffer.from(
    `${process.env.POLAR_CLIENT_ID ?? ""}:${process.env.POLAR_CLIENT_SECRET ?? ""}`,
  ).toString("base64");

  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
    }),
  });
  if (!res.ok) {
    throw new PolarApiError(`Polar-Token-Austausch fehlgeschlagen: ${res.status}`, res.status);
  }
  return res.json();
}

// ── Rohabruf ────────────────────────────────────────────────────────────────

/**
 * Ein authentifizierter GET gegen AccessLink.
 *
 * Gibt `null` zurueck, wenn Polar "es gibt dazu nichts" sagt (204/404) — das
 * ist bei einem Athleten ohne Nachtdaten der Normalfall und darf keinen Fehler
 * erzeugen. Alles andere wird zu einem typisierten Fehler mit deutschem Text,
 * weil diese Meldungen auf /verbindungen direkt sichtbar werden.
 */
async function polarGet<T>(path: string, accessToken: string): Promise<T | null> {
  const res = await anbieterFetch(apiUrl(API_BASE, path), {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });

  if (res.status === 204 || res.status === 404) return null;
  if (res.ok) {
    // Nicht ungeprueft `res.json()`: antwortet ein Zwischenserver mit HTML
    // (Wartungsseite, Portal-Fehler) bei Status 200, waere das ein roher
    // englischer SyntaxError — und der landet ueber syncPolarAction direkt als
    // Fehlerbanner auf /verbindungen, waehrend jeder andere Fehlerpfad hier
    // sauber deutsch ist.
    try {
      return (await res.json()) as T;
    } catch {
      throw new PolarApiError(
        `Polar hat auf ${path} keine verwertbaren Daten geliefert (unerwartetes Format). Der naechste automatische Sync versucht es erneut.`,
        res.status,
      );
    }
  }

  if (res.status === 401) {
    throw new PolarApiError(
      "Polar-Zugriff wurde widerrufen — bitte unter Verbindungen neu verbinden. (Polar-Tokens laufen nicht ab; ein 401 heisst, dass der Zugriff aufgehoben wurde.)",
      401,
    );
  }
  if (res.status === 403) {
    // Steht bei praktisch jedem Endpunkt der Spezifikation: "User has not
    // accepted all mandatory consents." Das ist NICHTS, was wir beheben
    // koennen — der Athlet muss die Einwilligung selbst erteilen, deshalb ein
    // eigener Text statt eines allgemeinen "Sync fehlgeschlagen".
    throw new PolarApiError(
      "Polar verweigert den Zugriff: es fehlen Einwilligungen in deinem Polar-Konto. Bitte auf account.polar.com anmelden, die offenen Zustimmungen erteilen und danach hier erneut synchronisieren.",
      403,
    );
  }
  if (res.status === 429) {
    // Ein voller Sync braucht drei Abrufe, das Limit sollte nie greifen —
    // falls doch, sagen wir es ehrlich statt es als Datenfehler auszugeben.
    //
    // `RateLimit-Reset` ist laut Polars Dokumentation KEINE einzelne Zahl,
    // sondern "two comma separated values, short term followed by long term
    // reset time in seconds" — also z.B. "412,53812". Unveraendert in einen
    // Satz gesetzt las sich das auf Schweizer Zahlenformat als "412,5
    // Sekunden", eine Zahl, die es nicht gibt. Genau die Sorte "Wert sieht aus
    // wie etwas, das er nicht ist", die dieses Projekt schon zweimal getroffen
    // hat. Deshalb der kurzfristige Wert, ausdruecklich als solcher.
    const kurzfristig = Number(res.headers.get("RateLimit-Reset")?.split(",")[0]?.trim());
    const wieder =
      Number.isFinite(kurzfristig) && kurzfristig > 0
        ? ` — wieder frei in ca. ${Math.ceil(kurzfristig / 60)} Minuten`
        : "";
    throw new PolarApiError(
      `Polar-Anfragelimit erreicht${wieder}. Der naechste automatische Sync holt das nach.`,
      429,
    );
  }
  throw new PolarApiError(`Polar-Abruf fehlgeschlagen (${path}): ${res.status}`, res.status);
}

// ── Registrierung ───────────────────────────────────────────────────────────

/**
 * Athlet bei unserem Client registrieren — Pflichtschritt nach dem OAuth.
 *
 * Spezifikation, woertlich: "Once partner has been authorized by user, partner
 * must register the user before being able to access its data." Ohne diesen
 * Aufruf antworten die Datenendpunkte leer.
 *
 * WICHTIG — 409 ist der NORMALFALL, kein Fehler: die Spezifikation nennt fuer
 * 409 "User already registered to partner or duplicated member-id". Wer das
 * als Fehler behandelt, macht ein zweites Verbinden (nach einem Trennen, nach
 * einem Geraetewechsel) dauerhaft unmoeglich.
 *
 * Die Rueckgabe unterscheidet 409 ausdruecklich von "registriert, aber Polar
 * hat keine ID mitgeschickt". Vorher war beides `null`, und der Aufrufer
 * konnte den einen Fall nicht vom anderen trennen: eine Nachtrags-Logik
 * "hole die ID, falls sie fehlt" lief damit per Konstruktion immer ins Leere,
 * denn genau dann, wenn nachzutragen waere (schon registriert), antwortet
 * Polar mit 409 — und die 409-Antwort traegt keinen Body mit der ID. Es gibt
 * auch keinen Endpunkt, der sie ohne ID nachschlagen koennte
 * (`GET /v3/users/{id}` braucht sie ja bereits). Der einzige verlaessliche
 * Weg ist `x_user_id` aus der Token-Antwort beim Verbinden.
 */
export type PolarRegistration =
  | { status: "registriert"; polarUserId: string | null }
  | { status: "bereits-registriert" };

export async function registerPolarUser(accessToken: string, memberId: string): Promise<PolarRegistration> {
  const res = await anbieterFetch(`${API_BASE}/v3/users`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ "member-id": memberId }),
  });

  if (res.status === 409) return { status: "bereits-registriert" }; // alles in Ordnung
  if (res.status === 403) {
    throw new PolarApiError(
      "Polar verweigert die Registrierung: es fehlen Einwilligungen in deinem Polar-Konto. Bitte auf account.polar.com die offenen Zustimmungen erteilen und erneut verbinden.",
      403,
    );
  }
  if (!res.ok) {
    throw new PolarApiError(`Polar-Registrierung fehlgeschlagen: ${res.status}`, res.status);
  }

  const body = (await res.json().catch(() => null)) as { "polar-user-id"?: number | string } | null;
  const id = body?.["polar-user-id"];
  return { status: "registriert", polarUserId: id == null ? null : String(id) };
}

/**
 * Athlet wieder abmelden. Laut Spezifikation widerruft das zugleich das
 * Access-Token ("This will revoke the access token authorized by user").
 *
 * Wird beim Trennen der Verbindung aufgerufen — nicht nur aus Hoeflichkeit:
 * unsere `member-id` ist die userId, und Polar lehnt eine zweite Registrierung
 * mit derselben member-id mit 409 ab. Ohne Abmeldung koennte derselbe Athlet
 * spaeter kein anderes Polar-Konto mehr verbinden.
 */
export async function deregisterPolarUser(accessToken: string, polarUserId: string): Promise<void> {
  const res = await anbieterFetch(`${API_BASE}/v3/users/${encodeURIComponent(polarUserId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  // 204 laut Spezifikation. 401/404 heisst: gibt es ohnehin nicht mehr.
  if (!res.ok && res.status !== 404 && res.status !== 401) {
    throw new PolarApiError(`Polar-Abmeldung fehlgeschlagen: ${res.status}`, res.status);
  }
}

// ── Hilfsfunktionen ─────────────────────────────────────────────────────────

/**
 * ISO-8601-Dauer ("PT2H44M") in Sekunden.
 *
 * Polar liefert Trainingsdauern ausschliesslich in diesem Format — eine
 * naive Zahl-Umwandlung ergaebe NaN und damit eine Einheit ohne Dauer, die
 * ueberall (Trainingslast, Pace, Plan-Abgleich) still danebenlaege.
 * Bruchteile sind erlaubt (PT1M30.5S) und werden mitgerechnet.
 */
export function iso8601DauerInSekunden(dauer: string | null | undefined): number | null {
  if (!dauer || typeof dauer !== "string") return null;
  const m = /^P(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/.exec(
    dauer.trim(),
  );
  if (!m) return null;
  const z = (v: string | undefined) => (v == null ? 0 : Number(v.replace(",", ".")));
  const sek = z(m[1]) * 86_400 + z(m[2]) * 3_600 + z(m[3]) * 60 + z(m[4]);
  if (!Number.isFinite(sek) || sek <= 0) return null;
  return sek;
}

/**
 * Kalendertag einer Trainingseinheit.
 *
 * `start_time` ist laut Spezifikation die LOKALE Zeit des Geraets ("Start time
 * of the training session in local time", Beispiel '2008-10-13T10:40:02' ohne
 * Zeitzonen-Anhang) — die ersten zehn Zeichen sind also bereits der richtige
 * Tag. Nur falls Polar wider Erwarten doch einen Zeitzonen-Anhang mitschickt,
 * wird `start_time_utc_offset` (Minuten) angewandt; sonst laege der Tag bei
 * frueh morgens oder spaet abends begonnenen Einheiten daneben.
 */
export function polarLocalDate(startTime: string, utcOffsetMin: number | null | undefined): string {
  if (!startTime) return "";
  const hatZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(startTime);
  if (!hatZone) return startTime.slice(0, 10);
  const t = Date.parse(startTime);
  if (Number.isNaN(t)) return startTime.slice(0, 10);
  const offset = typeof utcOffsetMin === "number" && Number.isFinite(utcOffsetMin) ? utcOffsetMin : 0;
  return new Date(t + offset * 60_000).toISOString().slice(0, 10);
}

// ── Trainingseinheiten ──────────────────────────────────────────────────────

type PolarExercise = {
  id?: string;
  start_time?: string;
  start_time_utc_offset?: number;
  duration?: string;
  distance?: number;
  heart_rate?: { average?: number; maximum?: number };
  sport?: string;
  detailed_sport_info?: string;
};

/**
 * Sportart-Zuordnung auf unsere deutschen Typen ("Lauf", "Rad", ...), an denen
 * classifySport (lib/trainingLoad.ts) und die Duplikat-Gruppierung haengen.
 *
 * BEWUSST ueber Stichwoerter statt ueber eine feste Liste: Polars
 * Spezifikation nennt fuer `sport` und `detailed_sport_info` nur BEISPIELE
 * ("OTHER", "WATERSPORTS_WATERSKI"), nie die vollstaendige Aufzaehlung. Eine
 * fest verdrahtete Liste waere also geraten und wuerde bei jedem Wert, den wir
 * nicht kennen, still danebenliegen. Was nicht passt, wird "Sonstiges" — und
 * der Rohwert landet einmalig im Log, damit sich die Liste ohne Raten
 * erweitern laesst.
 *
 * Verglichen wird WORTWEISE (am Unterstrich getrennt), nicht als Teilstring
 * irgendwo im Text. Der Unterschied ist nicht theoretisch: mit einem einfachen
 * Teilstring-Vergleich wurde ausgerechnet Polars eigenes Beispiel
 * "WATERSPORTS_WATERSKI" zu "Ski", weil "SKI" in "WATERSKI" steckt —
 * Wasserski waere damit als Skitour in die Trainingslast eingegangen. Ein
 * Stichwort trifft jetzt nur, wenn ein ganzes Wort damit BEGINNT ("RUNNING"
 * trifft "RUN", "WATERSKI" trifft "SKI" nicht).
 */
const SPORT_STICHWORTE: { stichwort: string; typ: string }[] = [
  { stichwort: "TRAIL", typ: "Lauf" },
  { stichwort: "RUN", typ: "Lauf" },
  { stichwort: "JOGGING", typ: "Lauf" },
  { stichwort: "CYCLING", typ: "Rad" },
  { stichwort: "BIKING", typ: "Rad" },
  { stichwort: "BIKE", typ: "Rad" },
  { stichwort: "SWIM", typ: "Schwimmen" },
  { stichwort: "STRENGTH", typ: "Kraft" },
  { stichwort: "WEIGHT", typ: "Kraft" },
  { stichwort: "CIRCUIT", typ: "Kraft" },
  { stichwort: "CROSSFIT", typ: "Kraft" },
  { stichwort: "FUNCTIONAL", typ: "Kraft" },
  { stichwort: "ROWING", typ: "Rudern" },
  { stichwort: "WALKING", typ: "Gehen" },
  { stichwort: "HIKING", typ: "Wandern" },
  { stichwort: "GOLF", typ: "Golf" },
  { stichwort: "YOGA", typ: "Yoga" },
  { stichwort: "SOCCER", typ: "Fussball" },
  { stichwort: "FOOTBALL", typ: "Fussball" },
  { stichwort: "SKI", typ: "Ski" },
  { stichwort: "SNOWBOARD", typ: "Ski" },
];

// Reiner LOG-ENTPRELLER, kein fachlicher Zustand: ohne ihn schreibt jeder
// Sync dieselbe Warnung erneut ins Log. Prozess-lokal ist hier genau richtig
// — auf Vercel warnt eine neue Invocation eben einmal, und das ist der Zweck
// der Meldung (SPORT_STICHWORTE ergaenzen). Nichts davon beeinflusst, was der Athlet
// sieht oder was gespeichert wird.
const unbekannteSportarten = new Set<string>();

/**
 * Lesbarer Titel aus dem Sportnamen.
 *
 * Polar liefert fuer eine Einheit KEINEN Titel — das Feld existiert in der
 * Spezifikation nicht. Der Titel hier ist also abgeleitet, nicht das, was der
 * Athlet in Polar Flow sieht. Deshalb bewusst der schlichte Sportname und
 * kein erfundener Name wie "Lauf am Morgen": ein hinzugedichteter Titel waere
 * nicht als abgeleitet erkennbar.
 */
function lesbar(rohwert: string): string {
  return rohwert
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function mapPolarSport(sport?: string, detailliert?: string): { title: string; type: string } {
  const roh = (detailliert || sport || "").trim();
  const gross = roh.toUpperCase();
  const woerter = gross.split(/[^A-Z0-9]+/).filter(Boolean);
  const treffer = SPORT_STICHWORTE.find((s) => woerter.some((w) => w.startsWith(s.stichwort)));

  if (!treffer && gross && gross !== "OTHER" && !unbekannteSportarten.has(gross)) {
    unbekannteSportarten.add(gross);
    console.warn(`Polar: unbekannte Sportart "${roh}" — wird als "Sonstiges" gefuehrt.`);
  }

  return {
    title: roh && gross !== "OTHER" ? lesbar(roh) : "Training",
    type: treffer?.typ ?? "Sonstiges",
  };
}

export type PolarActivity = {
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
 * Trainingseinheiten der letzten 30 Tage (GET /v3/exercises).
 *
 * Kein Zeitraum-Parameter: der Endpunkt liefert von sich aus, was in den
 * letzten 30 Tagen zu Polar Flow hochgeladen wurde — und ausschliesslich
 * Einheiten, die NACH der Registrierung des Athleten bei unserem Client
 * hochgeladen wurden. Ein Erst-Sync bringt deshalb KEINE Historie mit (anders
 * als bei Strava/WHOOP mit 90 Tagen); das steht so auch auf /verbindungen,
 * damit eine leere Trainingslast nicht wie ein Fehler wirkt.
 */
export async function fetchPolarExercises(accessToken: string): Promise<PolarActivity[]> {
  // Antworttyp ist laut Spezifikation ein ARRAY (schema `exercisesHashId`),
  // kein Umschlag-Objekt — anders als bei Schlaf und Nightly Recharge.
  const roh = (await polarGet<PolarExercise[]>("/v3/exercises", accessToken)) ?? [];
  if (!Array.isArray(roh)) return [];

  const out: PolarActivity[] = [];
  for (const e of roh) {
    if (!e?.id || !e.start_time) continue;
    const sek = iso8601DauerInSekunden(e.duration);
    if (sek == null) continue; // ohne Dauer waere die Einheit fuer jede Rechnung wertlos

    const durationMin = Math.round(sek / 60);
    if (durationMin <= 0) continue;
    // `distance` ist laut Spezifikation in METERN.
    const distanceKm =
      typeof e.distance === "number" && e.distance > 0 ? Math.round((e.distance / 1000) * 100) / 100 : 0;
    const { title, type } = mapPolarSport(e.sport, e.detailed_sport_info);

    out.push({
      // Polars Kennung ist ein HASH ("2AC312F"), keine Zahl. Bewusst mit
      // Praefix gespeichert: der Schluessel in activities ist (userId,
      // externalId) OHNE Quelle, ein reiner Ziffern-Hash koennte also eine
      // Strava-Aktivitaet ueberschreiben. Das Praefix haelt Polar ausserdem
      // aus Pfaden heraus, die eine numerische Geraete-ID erwarten.
      externalId: `polar-${e.id}`,
      date: polarLocalDate(e.start_time, e.start_time_utc_offset),
      title,
      type,
      distanceKm,
      durationMin,
      avgHr: typeof e.heart_rate?.average === "number" ? Math.round(e.heart_rate.average) : null,
      // Polar liefert keine Pace — aus Distanz und Dauer gerechnet, wie es der
      // Post-Workout-Text ohnehin fuer Garmin tut.
      avgPaceMinPerKm:
        distanceKm > 0 && durationMin > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
      source: POLAR_SOURCE,
    });
  }
  return out.filter((a) => a.date.length === 10);
}

// ── Gesundheitsdaten ────────────────────────────────────────────────────────

type PolarSleep = {
  date?: string;
  sleep_start_time?: string;
  sleep_end_time?: string;
  light_sleep?: number;
  deep_sleep?: number;
  rem_sleep?: number;
  unrecognized_sleep_stage?: number;
  total_interruption_duration?: number;
  sleep_score?: number;
  sleep_cycles?: number;
};

type PolarRecharge = {
  date?: string;
  heart_rate_avg?: number;
  heart_rate_variability_avg?: number;
  breathing_rate_avg?: number;
  nightly_recharge_status?: number;
  ans_charge?: number;
};

export type PolarDailyMetric = {
  date: string;
  sleepHours: number | null;
  sleepStatus: string | null;
  sleepDetail: Record<string, unknown> | null;
  sleepEndAt: Date | null;
  restingHr: number | null;
  restingHrMethod: string | null;
  hrv: number | null;
  bodyBattery: number | null;
  /** Schritte des Tages (fetchPolarActivities) — vom Sync ergaenzt. */
  steps?: number | null;
  /** VO2max aus physical-info, nur auf dem heutigen Tag (Momentaufnahme). */
  vo2max?: number | null;
};

const inMinuten = (sekunden: number | undefined): number | null =>
  typeof sekunden === "number" && Number.isFinite(sekunden) ? Math.round(sekunden / 60) : null;

/**
 * Schlafdauer aus Anfang, Ende und der dokumentierten Wachzeit.
 *
 * Alle drei Groessen stehen so in der Spezifikation (`sleep_start_time`,
 * `sleep_end_time`, `total_interruption_duration` in Sekunden) — das ist keine
 * Schaetzung, sondern die zweite belegte Rechnung fuer dieselbe Zahl.
 */
function schlafAusFenster(s: PolarSleep): number | null {
  const start = s.sleep_start_time ? Date.parse(s.sleep_start_time) : NaN;
  const ende = s.sleep_end_time ? Date.parse(s.sleep_end_time) : NaN;
  if (Number.isNaN(start) || Number.isNaN(ende) || ende <= start) return null;
  const wach = typeof s.total_interruption_duration === "number" ? s.total_interruption_duration : 0;
  const sek = (ende - start) / 1000 - wach;
  return sek > 0 ? Math.round((sek / 3600) * 10) / 10 : null;
}

/**
 * Wie plausibel die Phasensumme das Bett-Fenster ausfuellen muss, damit sie
 * gilt. Unter diesem Anteil ist von einer unvollstaendigen Lieferung
 * auszugehen (siehe schlafStunden).
 */
const PHASEN_MINDESTANTEIL = 0.6;

/**
 * Schlafdauer einer Nacht in Stunden.
 *
 * Polar hat KEIN Feld "Gesamtschlaf" — die Dauer ist die Summe der vier
 * Schlafphasen (light + deep + rem + unrecognized), jeweils in Sekunden und
 * jeweils definiert als "zwischen Einschlafen und Aufwachen".
 *
 * ZWEI FALLSTRICKE, die beide zu einem stillen Ausfall gefuehrt haetten:
 *
 *  1. Die Phasenfelder koennen VORHANDEN, aber 0 sein — plausibel bei einem
 *     Geraet ohne Phasenerkennung, und Polars Spezifikation fuehrt beide
 *     Geraeteklassen (Sleep Plus und Sleep Plus Stages) ueber denselben
 *     Endpunkt. Eine Pruefung "gibt es Phasen?" ist dann `true` (vier Nullen),
 *     die Summe ist 0, und die Ersatzrechnung wird nie erreicht: die Nacht
 *     kaeme als `null` zurueck. Folge waere nicht nur eine fehlende Kachel —
 *     `hasSleepDataForDate` meldet dann dauerhaft "nicht wach", und dieser
 *     Athlet bekaeme NIE eine Morgennachricht.
 *  2. Das Schema hat KEINE `required`-Liste, jedes Phasenfeld ist einzeln
 *     optional. Kaeme nur eine Phase, waere die Summe um Stunden zu klein —
 *     4.0 h statt 7.5 h loest einen Schlaf-Alarm aus und drueckt die Tagesform.
 *
 * Deshalb gewinnt die Phasensumme nur, wenn sie ueberhaupt positiv ist UND das
 * Bett-Fenster plausibel ausfuellt. Sonst gilt die Fensterrechnung, und wenn
 * es auch die nicht gibt, das, was da ist. Dass Polar je unvollstaendige
 * Phasen liefert, ist NICHT belegt — die Spezifikation laesst es nur zu, und
 * die Absicherung kostet nichts.
 */
function schlafStunden(s: PolarSleep): number | null {
  const phasen = [s.light_sleep, s.deep_sleep, s.rem_sleep, s.unrecognized_sleep_stage].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  const ausPhasen =
    phasen.length > 0 ? (() => {
      const sek = phasen.reduce((a, b) => a + b, 0);
      return sek > 0 ? Math.round((sek / 3600) * 10) / 10 : null;
    })() : null;
  const ausFenster = schlafAusFenster(s);

  if (ausPhasen == null) return ausFenster;
  if (ausFenster == null) return ausPhasen;
  return ausPhasen >= ausFenster * PHASEN_MINDESTANTEIL ? ausPhasen : ausFenster;
}

/**
 * Schlaf und Nightly Recharge der letzten 28 Tage — je EIN Abruf.
 *
 * Beide Endpunkte liefern das ganze Fenster auf einmal (keine Pagination, kein
 * Tag-fuer-Tag-Abruf wie bei Garmin). Zusammengefuehrt wird ueber Polars
 * eigenes `date`-Feld ("Result date of the sleep"), nicht ueber eine selbst
 * gerechnete Tagesgrenze: Polar ordnet die Nacht bereits dem Aufwach-Tag zu,
 * und dessen Zuordnung ist verlaesslicher als unsere Nachrechnung.
 */
export async function fetchPolarDailyMetrics(accessToken: string): Promise<PolarDailyMetric[]> {
  const [naechte, recharges] = await Promise.all([
    polarGet<{ nights?: PolarSleep[] }>("/v3/users/sleep", accessToken),
    polarGet<{ recharges?: PolarRecharge[] }>("/v3/users/nightly-recharge", accessToken),
  ]);

  const byDate = new Map<string, PolarDailyMetric>();
  const entry = (date: string): PolarDailyMetric => {
    let e = byDate.get(date);
    if (!e) {
      e = {
        date,
        sleepHours: null,
        // KEIN Pendant zu Garmins AUTO_TENTATIVE oder WHOOPs PENDING_SCORE:
        // die Spezifikation kennt fuer Schlaf und Nightly Recharge kein Feld,
        // das eine noch nicht fertig ausgewertete Nacht kennzeichnet
        // (gezielt gegen "tentative|pending|score_state|is_final" geprueft,
        // kein Treffer). `null` heisst hier also ehrlich "Polar sagt dazu
        // nichts" — die Aufwach-Erkennung faellt fuer Polar auf ihre
        // Stabilitaets-Pruefung zurueck (lib/engines/wake.ts).
        sleepStatus: null,
        sleepDetail: null,
        sleepEndAt: null,
        restingHr: null,
        restingHrMethod: null,
        hrv: null,
        // Polar hat KEINE Groesse, die Garmins Body Battery oder WHOOPs
        // Recovery-Score (beide 0-100) entspricht. Am naechsten kaeme
        // `nightly_recharge_status` (Skala 1-6) oder `ans_charge` (-10 bis
        // +10) — beides auf 0-100 umzurechnen waere eine erfundene Skala, die
        // auf dem Dashboard exakt wie ein gemessener Wert aussaehe. Deshalb
        // bleibt das Feld fuer Polar bewusst leer.
        bodyBattery: null,
      };
      byDate.set(date, e);
    }
    return e;
  };

  for (const s of naechte?.nights ?? []) {
    if (!s?.date) continue;
    const e = entry(s.date);
    e.sleepHours = schlafStunden(s);
    if (s.sleep_end_time) {
      const t = Date.parse(s.sleep_end_time);
      if (!Number.isNaN(t)) e.sleepEndAt = new Date(t);
    }
    // Dieselben Schluessel wie SchlafDetail (lib/garminSleep.ts), damit
    // renderSchlafDetail die Polar-Nacht ohne Sonderfall im Coach-Kontext
    // ausgeben kann. `unerkanntMin` ist ein zusaetzlicher Schluessel: er
    // fliesst in die Gesamtdauer ein, wird aber nicht gerendert (Garmin kennt
    // die Kategorie nicht) — gespeichert statt weggeworfen.
    const detail: Record<string, unknown> = {
      tiefMin: inMinuten(s.deep_sleep),
      leichtMin: inMinuten(s.light_sleep),
      remMin: inMinuten(s.rem_sleep),
      wachMin: inMinuten(s.total_interruption_duration),
      unerkanntMin: inMinuten(s.unrecognized_sleep_stage),
      score: typeof s.sleep_score === "number" ? s.sleep_score : null,
      scoreLabel: null,
      atmungProMin: null,
      spo2Prozent: null,
      stressSchnitt: null,
      unruhigeMomente: null,
      schlafzyklen: typeof s.sleep_cycles === "number" ? s.sleep_cycles : null,
    };
    if (Object.values(detail).some((v) => v != null)) e.sleepDetail = detail;
  }

  for (const r of recharges?.recharges ?? []) {
    if (!r?.date) continue;
    const e = entry(r.date);
    if (typeof r.heart_rate_avg === "number") {
      // ACHTUNG, das ist NICHT Garmins Ruhepuls. `heart_rate_avg` ist laut
      // Spezifikation der Durchschnittspuls "during a 4-hour period starting
      // at 30 minutes after falling asleep" — ein echter Messwert, aber
      // systematisch anders als ein Ruhepuls. Deshalb bekommt er eine EIGENE
      // Methodenkennung: gleicheRhrMethode() (lib/restingHrMethod.ts) laesst
      // Polar-Tage damit nie in dieselbe Baseline wie Garmin-Tage. Genau
      // dieser Bruch — zwei Definitionen derselben Groesse in einer Reihe —
      // hatte am 03.08. eine Trainingsbereitschaft von 8/100 erzeugt.
      //
      // Polars `physical-info.resting_heart_rate` waere die naheliegendere
      // Wahl gewesen und ist bewusst NICHT genommen: das ist eine
      // Profileinstellung (steht neben Geburtstag und Maximalpuls), kein
      // Tagesmesswert.
      e.restingHr = Math.round(r.heart_rate_avg);
      e.restingHrMethod = RHR_POLAR_NIGHTLY;
    }
    if (typeof r.heart_rate_variability_avg === "number") {
      // RMSSD in ms — dieselbe Einheit wie bei Garmin und WHOOP, aber ueber
      // ein anderes Messfenster gemittelt. Innerhalb einer Polar-Reihe ist das
      // konsistent; gemischte Reihen entschaerft lib/healthMerge.ts, das
      // Fremdwerte aus der Vergleichsreihe nimmt statt sie zu verrechnen.
      e.hrv = Math.round(r.heart_rate_variability_avg);
    }
    if (typeof r.breathing_rate_avg === "number" && e.sleepDetail) {
      // Passt in dasselbe Feld wie Garmins Atemfrequenz und wird von
      // renderSchlafDetail bereits ausgegeben.
      e.sleepDetail.atmungProMin = Math.round(r.breathing_rate_avg * 10) / 10;
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ── Koerpergewicht ──────────────────────────────────────────────────────────

type PolarPhysicalInfo = {
  weight?: number;
  weight_source?: string;
  /** ml/kg/min — die Spezifikation fuehrt den Wert numerisch, OHNE Quellenangabe (nur das Gewicht hat eine). */
  vo2_max?: number;
};

export type PolarPhysical = { weightKg: number | null; vo2max: number | null };

/**
 * Koerpergewicht und VO2max aus GET /v3/users/physical-info — EIN Abruf.
 *
 * Gewicht NUR, wenn Polar den Wert als gemessen oder vom Athleten selbst
 * gesetzt ausweist. Die uebrigen dokumentierten Quellen (SOURCE_DEFAULT,
 * SOURCE_ESTIMATE, SOURCE_KEEP) sind Polars eigene Annahmen — die als
 * Koerpergewicht zu speichern hiesse, eine Schaetzung als Messung
 * auszugeben, und der Wert geht in Ernaehrungsbedarf und RED-S-Screening ein.
 *
 * VO2max: hier gibt es keine Quellenangabe, also nur das Plausibilitaetsband
 * (dieselben Grenzen wie lib/healthLimits.ts). Auf dem Dashboard steht der
 * Wert mit "laut Polar" — als Geraetewert, nie als Schwelle in
 * performanceSettings (das braeuchte die Herkunfts-Buchfuehrung des
 * Garmin-Wegs).
 */
export async function fetchPolarPhysical(accessToken: string): Promise<PolarPhysical> {
  const info = await polarGet<PolarPhysicalInfo>("/v3/users/physical-info", accessToken);
  return { weightKg: gewichtAus(info), vo2max: vo2Aus(info) };
}

function gewichtAus(info: PolarPhysicalInfo | null): number | null {
  if (!info || typeof info.weight !== "number" || !Number.isFinite(info.weight)) return null;
  if (info.weight_source !== "SOURCE_MEASURED" && info.weight_source !== "SOURCE_USER") return null;
  if (info.weight < 30 || info.weight > 250) return null;
  return Math.round(info.weight * 10) / 10;
}

function vo2Aus(info: PolarPhysicalInfo | null): number | null {
  const v = info?.vo2_max;
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (v < 15 || v > 95) return null;
  return Math.round(v * 10) / 10;
}

// ── Schritte ────────────────────────────────────────────────────────────────

type PolarTagesaktivitaet = { start_time?: string; steps?: number };

/** Fenster fuer die Tagesaktivitaet — wie die 28 Tage der Schlaf-Endpunkte. */
export const POLAR_ACTIVITY_TAGE = 28;

/**
 * Schritte je Tag aus GET /v3/users/activities?from&to (NICHT-transaktional;
 * die transaktionalen Activity-Endpunkte bleiben aussen vor, siehe Kopf).
 *
 * Laut Referenz eine Liste von Tagesobjekten mit `start_time` und `steps`;
 * ein Datumsfeld gibt es nicht, der Tag ist der Datumsteil von start_time.
 * Tolerant gelesen: kommt die Liste unter einem Schluessel oder fehlt
 * `steps`, faellt nur dieser Tag weg — nie der Abruf.
 */
export async function fetchPolarActivities(accessToken: string): Promise<{ date: string; steps: number }[]> {
  const bis = todayIsoZurich();
  const von = shiftIsoDate(bis, -(POLAR_ACTIVITY_TAGE - 1));
  const roh = await polarGet<unknown>(`/v3/users/activities?from=${von}&to=${bis}`, accessToken);
  const liste: unknown[] = Array.isArray(roh)
    ? roh
    : roh && typeof roh === "object"
      ? ((Object.values(roh as Record<string, unknown>).find(Array.isArray) as unknown[] | undefined) ?? [])
      : [];
  const byDate = new Map<string, number>();
  for (const a of liste as PolarTagesaktivitaet[]) {
    const date = typeof a?.start_time === "string" ? a.start_time.slice(0, 10) : null;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (typeof a.steps !== "number" || !Number.isFinite(a.steps) || a.steps < 0) continue;
    // Mehrere Eintraege an einem Tag: der hoechste Stand ist der spaeteste.
    byDate.set(date, Math.max(byDate.get(date) ?? 0, Math.round(a.steps)));
  }
  return [...byDate].map(([date, steps]) => ({ date, steps })).sort((x, y) => x.date.localeCompare(y.date));
}

// ── BEWUSST NICHT GEBAUT ────────────────────────────────────────────────────
//
// - WEBHOOKS (POST /v3/webhooks, Signatur ueber Header
//   `Polar-Webhook-Signature`). Technisch belegt und der Weg, auf dem eine
//   fertige Nacht sofort statt im 10-Minuten-Takt ankaeme. Faellt aus dem
//   Zuschnitt dieser Aenderung (eigener Endpunkt unter app/api/webhooks/) und
//   braucht einen einmaligen Einrichtungsschritt in Produktion — der
//   bestehende Hintergrund-Sync deckt Polar bereits ab.
// - CARDIO LOAD (GET /v3/users/cardio-load): Polars eigene Trainingslast
//   (TRIMP, strain/tolerance/ratio, Status PRODUCTIVE/OVERREACHING/...). Waere
//   das Gegenstueck zu Garmins Trainingsstatus, braucht aber eine eigene
//   Ablage und eine saubere Trennung von unserer gerechneten Last — sonst
//   stehen zwei verschiedene Urteile unter demselben Etikett.
// - SCHWELLENWERTE aus physical-info (aerobic_threshold, anaerobic_threshold):
//   die Uebernahme in performanceSettings braucht dieselbe
//   Herkunfts-Buchfuehrung wie beim Garmin-Weg ("nur fuellen was leer ist",
//   Markierung welcher Wert von uns kam) — ohne die wuerde ein selbst
//   gepflegter Wert ueberschrieben. (Die vo2_max daraus geht seit dem
//   03.09. als GERAETEWERT nach health_metrics, siehe fetchPolarPhysical —
//   nicht in die Schwellen.)
// - TRAININGS-DETAILS (samples, zones, route), SleepWise, Elixir Biosensing,
//   Continuous Heart Rate: liefern nichts, was unser Datenmodell heute
//   aufnehmen kann. (Daily Activity liefert seit dem 03.09. die Schritte,
//   siehe fetchPolarActivities.)
// - Die TRANSAKTIONALEN Endpunkte: in der Spezifikation als deprecated
//   markiert, siehe Kopf dieser Datei.

/** Roher Abruf fuer die Live-Werkzeuge (Phase 10) — 204/404 kommen als null zurueck. */
export async function polarRawGet<T>(pfad: string, accessToken: string): Promise<T | null> {
  return polarGet<T>(pfad, accessToken);
}
