// Zwift — inoffizielle Anbindung ueber den Keycloak-Passwort-Grant.
//
// ── WAS HIER GILT, BEVOR JEMAND ETWAS AENDERT ──────────────────────────────
//
// Zwifts Schnittstelle ist NICHT offiziell. Die Nutzungsbedingungen verbieten
// ausdruecklich "applications that emulate or redirect the communication
// protocols used by Zwift" OHNE vorherige schriftliche Genehmigung — der Satz
// steht wortgleich in der US- und in der Europa-Fassung. Der Betreiber hat das
// in Kenntnis dieser Lage entschieden, so wie zuvor bei Garmin.
//
// Zwei Unterschiede zur US-Fassung, die fuer einen Schweizer Athleten gelten
// (Europe-ToS, "residents of Switzerland, the UK and the EEA"):
//   - eine Sperre setzt einen "materially or repeatedly" Verstoss voraus, nicht
//     "sole discretion, for any reason",
//   - waehrend einer Sperre wird das Abo NICHT belastet.
// Es gibt ausserdem einen dokumentierten Weg zur Genehmigung im Einzelfall:
// five-o@zwift.com, laut Zwifts eigener ToS-FAQ fallweise erteilt.
//
// DIE ASYMMETRIE, DIE DAS VERHALTEN HIER BESTIMMT: eine Sperre trifft nicht
// den Betreiber, sondern den Athleten in seinem bezahlten Konto — und kein
// Code kann sie zurueckstellen. Deshalb ist jeder Abruf hier sparsam
// ausgelegt, es gibt eine harte Sperre nach einem 429, und die Zahl der
// Detail-Abrufe ist gedeckelt. Wer hier etwas "schneller" macht, erhoeht ein
// Risiko, das jemand anderes traegt.
//
// ── WARUM ZWIFT IN ZugangProvider GEHOERT UND NICHT DEN GARMIN-WEG NIMMT ───
//
// Garmin steht ausserhalb von ZugangProvider, weil es kein OAuth-Erneuerungs-
// Token hat — daher DbTokenStorage und restoreGarminSession. Zwift hat den
// Standard-Refresh-Grant (Keycloak), die Token-Antwort ist byte-genau die
// Form, die ERNEUERN.whoop bereits verarbeitet. Damit erbt Zwift
// frischesToken(), die Erneuerungssperre und die Fehleruebersetzung, ohne eine
// Zeile Sonderweg. Passwort ist nur der LOGIN.
//
// ── FELDNAMEN WERDEN NICHT GERATEN ─────────────────────────────────────────
//
// Die Feldliste unten stammt aus drei unabhaengigen Clients, aber ein
// vollstaendiges echtes JSON lag der Recherche NICHT vor. Deshalb wird
// tolerant gelesen (Kandidatenlisten wie in lib/garminMetrics.ts) und bei
// "Antwort da, aber kein Feld lesbar" werden die TATSAECHLICHEN Schluessel
// protokolliert. Genau dieses Vorgehen hat in diesem Projekt vier
// Garmin-Mapping-Fehler aufgedeckt, die ein starres Schema stumm verschluckt
// haette.

import { ANBIETER_FRIST_MS, anbieterFetch, apiUrl, tokenFetch } from "./anbieterFetch";
import { frischesToken } from "./anbieterZugang";

/** Keycloak-Realm von Zwift. Live geprobt: der Password-Grant wird angenommen. */
const TOKEN_URL = "https://secure.zwift.com/auth/realms/zwift/protocol/openid-connect/token";

/**
 * Datenhost. Zwift betreibt mehrere regionale Hosts; dieser ist der in allen
 * gelesenen Clients uebereinstimmend benutzte.
 */
const API_BASE = "https://us-or-rly101.zwift.com";

/**
 * Public Client ohne Secret — live belegt: eine erfundene client_id gibt
 * `401 invalid_client`, diese gibt `400 invalid_grant` (also "Client gueltig,
 * nur die Zugangsdaten waren falsch").
 */
const CLIENT_ID = "Zwift Game Client";

/**
 * Quellenname in `activities`. MUSS byte-gleich zu DEFAULT_SOURCE_PRIORITY und
 * SOURCE_BY_PROVIDER sein — sonst ueberlebt die Zeile das Trennen der
 * Verbindung, und der Umschalter kennt sie nicht.
 */
export const ZWIFT_SOURCE = "Zwift";

/** Wie viele Einheiten pro Lauf ihr Detail (= Puls) nachgeholt bekommen. */
export const ZWIFT_DETAIL_MAX = 5;

/** Seitengroesse. Zwifts eigene App fragt 30 an; groesser wird still gedeckelt. */
const SEITE = 30;

/** Obergrenze fuer die Paginierung — Notbremse, kein erwarteter Fall. */
const MAX_SEITEN = 12;

export class ZwiftApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ZwiftApiError";
    this.status = status;
  }
}

export type ZwiftTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

function tokenAus(roh: unknown, wo: string): ZwiftTokenResponse {
  const o = (roh ?? {}) as Record<string, unknown>;
  const access = typeof o.access_token === "string" ? o.access_token : "";
  const refresh = typeof o.refresh_token === "string" ? o.refresh_token : "";
  const expires = typeof o.expires_in === "number" ? o.expires_in : 0;
  if (!access) {
    // Die tatsaechlichen Schluessel ins Log, nicht die Werte: ein Token gehoert
    // in keine Protokollzeile.
    console.error(`Zwift ${wo}: keine access_token im Antwortobjekt. Schluessel: ${Object.keys(o).join(", ")}`);
    throw new ZwiftApiError("Zwift hat kein Zugriffstoken geliefert.", 502);
  }
  // expires_in fehlt bei Keycloak praktisch nie; faellt es weg, lieber kurz
  // ansetzen und frueher erneuern als eine Gueltigkeit zu behaupten.
  return { access_token: access, refresh_token: refresh, expires_in: expires > 0 ? expires : 3600 };
}

async function tokenAnfrage(body: URLSearchParams, wo: string): Promise<ZwiftTokenResponse> {
  const res = await tokenFetch(
    TOKEN_URL,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ZwiftApiError(zwiftFehlertext(res.status, text), res.status);
  }
  return tokenAus(await res.json().catch(() => null), wo);
}

/**
 * Fehlertexte auf Deutsch — sie landen in der Sync-Spur auf /verbindungen, also
 * vor den Augen des Athleten.
 */
function zwiftFehlertext(status: number, text: string): string {
  if (status === 400 || status === 401) {
    // Keycloak antwortet mit invalid_grant sowohl bei falschem Passwort als
    // auch bei einem abgelaufenen Refresh-Token. Beides fuehrt zum selben
    // Schritt: neu verbinden.
    return "Zwift hat die Anmeldung abgelehnt — bitte E-Mail und Passwort prüfen und erneut verbinden.";
  }
  if (status === 429) return "Zwift hat zu viele Anfragen kurz hintereinander blockiert.";
  if (status >= 500) return "Zwift ist gerade nicht erreichbar. Der nächste automatische Abruf versucht es erneut.";
  return `Zwift hat den Abruf abgelehnt (HTTP ${status}).${text ? ` ${text.slice(0, 120)}` : ""}`;
}

/** Schritt 1 des Verbindens: Benutzername und Passwort gegen Tokens tauschen. */
export async function loginZwift(email: string, password: string): Promise<ZwiftTokenResponse> {
  return tokenAnfrage(
    new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: "password",
      username: email,
      password,
    }),
    "Login",
  );
}

/**
 * Von ERNEUERN.zwift aufgerufen. Signatur wie refreshWhoopToken.
 *
 * Ob Zwifts Realm Refresh-Tokens ROTIERT, ist unbelegt. Deshalb wird das
 * mitgelieferte immer uebernommen — wie bei WHOOP, wo es nachweislich einweg
 * ist. Ein rotiertes und nicht gespeichertes Token hiesse: die Verbindung ist
 * beim uebernaechsten Ablauf tot.
 */
export async function refreshZwiftToken(refreshToken: string): Promise<ZwiftTokenResponse> {
  return tokenAnfrage(
    new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    "Erneuerung",
  );
}

// ── Tolerantes Lesen ────────────────────────────────────────────────────────
//
// Kandidatenlisten statt eines starren Schemas, aus dem Grund im Kopfkommentar.
// Die Reihenfolge ist die Rangfolge: der erste Treffer gewinnt.

function zahl(o: Record<string, unknown>, kandidaten: string[]): number | null {
  for (const k of kandidaten) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    // Zwift liefert IDs teils als Zeichenkette; bei Zahlen ist das seltener,
    // kostet aber nichts.
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

function text(o: Record<string, unknown>, kandidaten: string[]): string | null {
  for (const k of kandidaten) {
    const v = o[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
    if (typeof v === "number") return String(v);
  }
  return null;
}

export type ZwiftEinheit = {
  id: string;
  name: string;
  sport: string;
  /** ISO-Zeitstempel wie von Zwift geliefert. Die Tagesgrenze zieht der Sync. */
  startDate: string | null;
  distanceKm: number;
  durationMin: number;
  avgWatts: number | null;
  /** Nur aus dem Detail-Abruf. */
  avgHr: number | null;
  maxWatts: number | null;
  /** Die FTP, die zum Zeitpunkt der Fahrt galt — nur aus dem Detail. */
  profileFtp: number | null;
};

/**
 * Eine Listenzeile in unsere Form bringen.
 *
 * Gibt `null` zurueck, wenn nicht einmal eine ID oder eine Dauer lesbar ist —
 * dann ist die Zeile fuer uns wertlos, und ein erfundener Ersatzwert waere
 * schlimmer als sie auszulassen.
 */
export function leseEinheit(roh: unknown): ZwiftEinheit | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>;
  const id = text(o, ["id_str", "id", "activityId"]);
  if (!id) return null;

  // Dauer: Zwift fuehrt Millisekunden. Bewegungszeit bevorzugt, weil Strava
  // fuer dieselbe Fahrt ebenfalls die Bewegungszeit zaehlt — das haelt die
  // Duplikat-Erkennung (Dauer bis 40 % Abweichung) auf der sicheren Seite.
  const ms = zahl(o, ["movingTimeInMs", "elapsedTimeInMs", "durationInMs"]);
  const sekunden = zahl(o, ["duration", "durationInSeconds"]);
  const durationMin = ms != null ? ms / 60_000 : sekunden != null ? sekunden / 60 : 0;
  if (!(durationMin > 0)) return null;

  const meter = zahl(o, ["distanceInMeters", "distance"]);
  return {
    id,
    name: text(o, ["name", "title"]) ?? "Zwift",
    sport: text(o, ["sport", "activityType"]) ?? "CYCLING",
    startDate: text(o, ["startDate", "startDateLocal", "start_date"]),
    distanceKm: meter != null ? meter / 1000 : 0,
    durationMin,
    avgWatts: zahl(o, ["avgWatts", "averageWatts"]),
    avgHr: zahl(o, ["avgHeartRate", "averageHeartRate"]),
    maxWatts: zahl(o, ["maxWatts", "maximumWatts"]),
    profileFtp: zahl(o, ["profileFtp", "ftp"]),
  };
}

async function zwiftGet<T>(userId: string, pfad: string): Promise<T> {
  // Die Sperre wird HIER geprueft und nicht beim Aufrufer: alle Datenabrufe
  // gehen durch diese eine Funktion, ein Aufrufer kann sie also nicht
  // vergessen. Dieselbe Stelle wie bei Garmin (restoreGarminSession).
  const { leseAnbieterSperre, merkeAnbieterSperre, RATE_LIMIT_PAUSE_MS } = await import("./repo");
  const gesperrtBis = await leseAnbieterSperre(userId, "zwift");
  if (gesperrtBis) {
    const uhrzeit = gesperrtBis.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
    throw new ZwiftApiError(`Zwift pausiert bis ${uhrzeit} Uhr (zu viele Anfragen).`, 429);
  }

  const token = await frischesToken(userId, "zwift");
  const res = await anbieterFetch(
    apiUrl(API_BASE, pfad),
    {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
      },
    },
    ANBIETER_FRIST_MS,
  );

  if (res.status === 429) {
    const retry = Number(res.headers.get("retry-after"));
    await merkeAnbieterSperre(userId, "zwift", Number.isFinite(retry) && retry > 0 ? retry * 1000 : RATE_LIMIT_PAUSE_MS);
    throw new ZwiftApiError("Zwift hat zu viele Anfragen blockiert — Abruf pausiert.", 429);
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new ZwiftApiError(zwiftFehlertext(res.status, t), res.status);
  }
  return (await res.json()) as T;
}

/** Das eigene Profil — liefert die profileId, die alle Listen-Abrufe brauchen. */
export async function fetchZwiftProfile(userId: string): Promise<{ id: string; ftp: number | null }> {
  const roh = await zwiftGet<unknown>(userId, "/api/profiles/me");
  const o = (roh ?? {}) as Record<string, unknown>;
  const id = text(o, ["id", "publicId", "profileId"]);
  if (!id) {
    console.error(`Zwift-Profil: keine id lesbar. Schluessel: ${Object.keys(o).join(", ")}`);
    throw new ZwiftApiError("Zwift hat kein Profil geliefert.", 502);
  }
  return { id, ftp: zahl(o, ["ftp"]) };
}

/**
 * Die Einheiten seit `seitIso`, paginiert.
 *
 * Zwift kennt keinen Zeitfilter in dieser Form — es wird von vorn geblaettert
 * und abgebrochen, sobald eine Seite komplett aelter ist. Das ist der Grund
 * fuer MAX_SEITEN: ohne Notbremse laeuft die Schleife bei einem unerwarteten
 * Antwortformat bis ans Ende der Kontohistorie.
 */
export async function fetchZwiftActivities(userId: string, profileId: string, seitIso: string): Promise<ZwiftEinheit[]> {
  const out: ZwiftEinheit[] = [];
  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const roh = await zwiftGet<unknown>(userId, `/api/profiles/${profileId}/activities?start=${seite * SEITE}&limit=${SEITE}`);
    const liste = Array.isArray(roh) ? roh : [];
    if (liste.length === 0) break;
    if (seite === 0 && out.length === 0) {
      const erste = leseEinheit(liste[0]);
      if (!erste && liste[0] && typeof liste[0] === "object") {
        // Antwort da, aber nichts lesbar: die tatsaechlichen Schluessel ins Log.
        // Ohne das waere ein geaendertes Feldschema von "keine Fahrten" nicht
        // zu unterscheiden.
        console.error(`Zwift-Einheiten: kein Feld lesbar. Schluessel: ${Object.keys(liste[0] as object).join(", ")}`);
      }
    }
    let alleAelter = true;
    for (const e of liste) {
      const gelesen = leseEinheit(e);
      if (!gelesen) continue;
      if (gelesen.startDate && gelesen.startDate >= seitIso) {
        out.push(gelesen);
        alleAelter = false;
      } else if (!gelesen.startDate) {
        // Ohne Datum koennen wir nicht entscheiden — mitnehmen, der Sync
        // verwirft sie beim Bilden des Tagesdatums.
        out.push(gelesen);
        alleAelter = false;
      }
    }
    if (alleAelter) break;
    if (liste.length < SEITE) break;
  }
  return out;
}

/**
 * Das Detail EINER Einheit — der einzige Weg zum Puls.
 *
 * Bewusst einzeln und gedeckelt (ZWIFT_DETAIL_MAX): das ist ein N+1 gegen eine
 * inoffizielle Schnittstelle ohne bekanntes Kontingent, dieselbe Entscheidung
 * wie beim Garmin-Aktivitaetsdetail.
 */
export async function fetchZwiftActivityDetail(userId: string, activityId: string): Promise<ZwiftEinheit | null> {
  const roh = await zwiftGet<unknown>(userId, `/api/activities/${activityId}`);
  return leseEinheit(roh);
}

/**
 * Login, Profil holen, Tokens speichern.
 *
 * Das Passwort lebt nur als Parameter dieser Funktion. Es geht NICHT in den
 * Vault, nicht in eine Fehlermeldung, nicht in ein Log — der letzte Punkt ist
 * der wahrscheinlichste Fehler, weil man im Fehlerfall gern den ganzen Request
 * protokolliert.
 */
export async function connectZwiftForUser(
  userId: string,
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const tokens = await loginZwift(email, password);
    const { encrypt } = await import("./vault");
    const { upsertConnection } = await import("./repo");
    await upsertConnection(userId, "zwift", {
      accessTokenEnc: encrypt(tokens.access_token),
      refreshTokenEnc: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    });
    // Die profileId ERST NACH dem Speichern holen: der Abruf braucht das
    // Token, das gerade erst in den Vault gewandert ist.
    try {
      const profil = await fetchZwiftProfile(userId);
      await upsertConnection(userId, "zwift", { externalId: profil.id });
    } catch (err) {
      // Kein Grund, das Verbinden scheitern zu lassen — der Sync holt die
      // profileId beim ersten Lauf nach. Nur nicht stillschweigend.
      console.warn("Zwift verbunden, aber Profil-Abruf fehlgeschlagen:", err);
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof ZwiftApiError ? err.message : "Verbindung zu Zwift fehlgeschlagen.",
    };
  }
}

/**
 * Ein Sync-Lauf. Gibt zurueck, wieviel gespeichert wurde — nicht nur, dass
 * nichts geworfen hat (daran haengt meta.letzteLieferung und damit die einzige
 * Anzeige, die einen stillen Ausfall von einem ruhigen Tag unterscheidet).
 */
export async function syncZwiftForUser(userId: string): Promise<number> {
  const repo = await import("./repo");
  const { zonenTeile } = await import("./time");

  const conn = await repo.getConnection(userId, "zwift");
  if (!conn) throw new NichtVerbundenErrorZwift();

  let profileId = conn.externalId ?? "";
  if (!profileId) {
    const profil = await fetchZwiftProfile(userId);
    profileId = profil.id;
    await repo.upsertConnection(userId, "zwift", { externalId: profileId });
  }

  // Erst-Sync tief, danach schmal — dasselbe Muster wie bei WHOOP und Suunto.
  // Die Trainingslast braucht Historie, der laufende Betrieb nicht.
  const schonDa = await repo.hasActivitiesFromSource(userId, ZWIFT_SOURCE);
  const tage = schonDa ? 14 : 90;
  const seitIso = new Date(Date.now() - tage * 24 * 3600 * 1000).toISOString();

  const roh = await fetchZwiftActivities(userId, profileId, seitIso);

  // Das DATUM in der Zeitzone des Athleten bilden, nicht ueber toISOString().
  //
  // Daran haengt alles: groupLikelyDuplicateActivities verlangt `a.date ===
  // b.date` als HARTE Vorbedingung. Eine Fahrt um 23:40 Ortszeit faellt bei
  // UTC-Ableitung auf den Folgetag — dann sind es zwei Tage, die Strava-Kopie
  // wird nicht mehr zugeordnet, und dieselbe Fahrt zaehlt doppelt in
  // CTL/ATL/TSB. Diese Fehlerklasse hat in diesem Projekt bereits viermal
  // zugeschlagen (Morgennachricht, Fallback-Plan, Apple-Health-Ingest,
  // Oura-Sync).
  const profil = await repo.getAthleteProfile(userId);
  const tz = profil.timezone;

  // Puls nur fuer die neuesten Einheiten nachholen: ein N+1 gegen eine
  // inoffizielle Schnittstelle ohne bekanntes Kontingent. Sequenziell, damit
  // kein Stoss entsteht; ein 429 bricht sofort ab, weil zwiftGet dann die
  // Sperre gesetzt hat und jeder weitere Aufruf ohnehin scheitert.
  const ohnePuls = roh.filter((e) => e.avgHr == null).slice(0, ZWIFT_DETAIL_MAX);
  for (const e of ohnePuls) {
    try {
      const detail = await fetchZwiftActivityDetail(userId, e.id);
      if (detail) {
        e.avgHr = detail.avgHr;
        e.maxWatts = detail.maxWatts ?? e.maxWatts;
        e.profileFtp = detail.profileFtp ?? e.profileFtp;
      }
    } catch (err) {
      if (err instanceof ZwiftApiError && err.status === 429) break;
      console.warn(`Zwift-Detail fuer ${e.id} nicht abrufbar:`, err);
    }
  }

  const items = roh
    .map((e) => {
      if (!e.startDate) return null;
      const at = new Date(e.startDate);
      if (!Number.isFinite(at.getTime())) return null;
      const { iso } = zonenTeile(at, tz);
      return {
        externalId: `zwift-${e.id}`,
        date: iso,
        title: e.name,
        // "Rad" wie Stravas VirtualRide-Zuordnung — damit typeFamily() auf
        // beiden Seiten "ride" ergibt und die Zusammenfuehrung nicht an der
        // Sportart-Pruefung scheitert.
        type: e.sport.toUpperCase().includes("RUN") ? "Lauf" : "Rad",
        distanceKm: Number(e.distanceKm.toFixed(2)),
        durationMin: Math.round(e.durationMin),
        avgHr: e.avgHr,
        avgPaceMinPerKm: null,
        avgWatts: e.avgWatts,
        normalizedWatts: null,
        maxWatts: e.maxWatts,
        // Auf dem Rollentrainer kommt die Leistung IMMER von einem Messgeraet,
        // nie aus Stravas Schaetzung.
        deviceWatts: e.avgWatts != null ? true : null,
        source: ZWIFT_SOURCE,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (items.length > 0) await repo.upsertActivities(userId, items);
  await repo.markConnectionSynced(userId, "zwift");
  return items.length;
}

/** Eigene Klasse statt des Imports aus anbieterZugang — vermeidet einen Zyklus. */
class NichtVerbundenErrorZwift extends Error {
  constructor() {
    super("Zwift ist nicht verbunden.");
    this.name = "NichtVerbundenError";
  }
}
