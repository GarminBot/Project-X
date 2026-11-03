// MyWhoosh — inoffizielle Anbindung ueber Benutzername und Passwort.
//
// ── DER UNTERSCHIED ZU ZWIFT, DER ALLES BESTIMMT ───────────────────────────
//
// Zwift hat den Standard-Refresh-Grant und steht deshalb in ZugangProvider.
// MyWhoosh nicht: der Login GIBT ein `RefreshToken` zurueck, aber es ist
// nirgends ein Endpunkt dokumentiert oder implementiert, um es einzuloesen.
// Beide gelesenen Reimplementierungen melden sich statt dessen bei HTTP 401
// mit Benutzername und Passwort NEU an.
//
// Das tun wir ausdruecklich NICHT. Es hiesse, das Passwort dauerhaft zu
// speichern, und genau daran ist in diesem Projekt schon eine Anbindung
// gescheitert (Eight Sleep): ein Passwort ist auch verschluesselt ein
// Passwort — unbefristet gueltig, nicht widerrufbar, und es oeffnet mehr als
// eine Sitzung. Der Vault schuetzt gegen Datenbank-Diebstahl, nicht gegen die
// Frage, ob wir es ueberhaupt haben sollten.
//
// FOLGE, die der Athlet kennen muss: laeuft das Token ab, ist die Verbindung
// zu Ende und er verbindet neu. Der Hinweis dazu steht auf /verbindungen, und
// die Fehlermeldung unten sagt es im Klartext statt "Abruf fehlgeschlagen".
//
// ── UND DER GRUND, WARUM DAS VERTRETBAR IST ────────────────────────────────
//
// Die Token-Lebensdauer ist unbelegt — sie steht im JWT (`exp`) und wird beim
// ersten echten Login gemessen, nicht geraten (siehe `ablaufAusJwt`). Ist sie
// kurz, sieht der Athlet das sofort an der Aufforderung, neu zu verbinden;
// nichts daran ist still. Ein gespeichertes Passwort waere die Alternative,
// und die ist ausgeschlossen.
//
// ── FELDNAMEN ──────────────────────────────────────────────────────────────
//
// Wie bei Zwift: tolerant lesen, und bei "Antwort da, kein Feld lesbar" die
// tatsaechlichen Schluessel protokollieren. Hier ist die Belegdichte besser
// (zwei unabhaengige Implementierungen stimmen in Host, Pfaden und Antwortform
// ueberein), aber die Warnzeichen im fremden Code sind deutlich: ein Kommentar
// "handle new API structure", eine Schleife ueber mehrere Payload-Varianten
// und ein durchnummerierter Host.

import { ANBIETER_FRIST_MS, anbieterFetch, apiUrl, tokenFetch } from "./anbieterFetch";
import { NichtVerbundenError } from "./anbieterZugang";

const LOGIN_URL = "https://services.mywhoosh.com/http-service/api/login";
const API_BASE = "https://service14.mywhoosh.com/v2";

/**
 * Quellenname in `activities`. MUSS byte-gleich zu DEFAULT_SOURCE_PRIORITY und
 * SOURCE_BY_PROVIDER sein.
 */
export const MYWHOOSH_SOURCE = "MyWhoosh";

export class MyWhooshApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "MyWhooshApiError";
    this.status = status;
  }
}

function fehlertext(status: number): string {
  if (status === 401 || status === 403) {
    return "MyWhoosh-Zugang abgelaufen oder abgelehnt — bitte unter Verbindungen neu verbinden.";
  }
  if (status === 429) return "MyWhoosh hat zu viele Anfragen kurz hintereinander blockiert.";
  if (status >= 500) return "MyWhoosh ist gerade nicht erreichbar. Der nächste automatische Abruf versucht es erneut.";
  return `MyWhoosh hat den Abruf abgelehnt (HTTP ${status}).`;
}

export type MyWhooshLogin = {
  accessToken: string;
  whooshId: string;
  /** Aus dem JWT gelesen, nicht geraten. Null, wenn nicht lesbar. */
  gueltigBis: Date | null;
};

/**
 * `exp` aus einem JWT lesen, ohne Signaturpruefung.
 *
 * Wir pruefen die Signatur bewusst nicht: das Token ist fuer UNS undurchsichtig
 * und wird nur weitergereicht — der einzige, der es beurteilt, ist MyWhoosh
 * selbst. Was wir brauchen, ist der Ablauf, damit ein abgelaufener Zugang zu
 * einer ehrlichen Aufforderung fuehrt statt zu einem 401 mitten im Sync.
 *
 * Gibt null zurueck, wenn irgendetwas nicht passt — dann gilt der Zugang als
 * unbefristet, und der erste 401 klaert es. Lieber das als ein erfundenes
 * Ablaufdatum, das die Verbindung vorzeitig fuer tot erklaert.
 */
export function ablaufAusJwt(token: string): Date | null {
  const teile = token.split(".");
  if (teile.length !== 3) return null;
  try {
    const roh = Buffer.from(teile[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const o = JSON.parse(roh) as Record<string, unknown>;
    const exp = typeof o.exp === "number" ? o.exp : null;
    if (exp == null) return null;
    const d = new Date(exp * 1000);
    // Plausibilitaet: ein Ablauf in der Vergangenheit oder in zehn Jahren ist
    // kein Ablauf, sondern ein Lesefehler.
    const jetzt = Date.now();
    if (d.getTime() < jetzt || d.getTime() > jetzt + 10 * 365 * 24 * 3600 * 1000) return null;
    return d;
  } catch {
    return null;
  }
}

/** Schritt 1 des Verbindens. Das Passwort wird NICHT gespeichert. */
export async function loginMyWhoosh(email: string, password: string): Promise<MyWhooshLogin> {
  const res = await tokenFetch(
    LOGIN_URL,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        Username: email,
        Password: password,
        Platform: "Android",
        Action: 1001,
        CorrelationId: crypto.randomUUID(),
        DeviceId: crypto.randomUUID(),
        Authorization: "",
      }),
    },
  );
  if (!res.ok) throw new MyWhooshApiError(fehlertext(res.status), res.status);

  const o = ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const token = typeof o.AccessToken === "string" ? o.AccessToken : "";
  if (!token) {
    // Schluessel, nie Werte — hier liegt ein Token in der Antwort.
    console.error(`MyWhoosh-Login: kein AccessToken lesbar. Schluessel: ${Object.keys(o).join(", ")}`);
    const msg = typeof o.Message === "string" ? o.Message : "";
    throw new MyWhooshApiError(
      msg ? `MyWhoosh hat die Anmeldung abgelehnt: ${msg}` : "MyWhoosh hat kein Zugriffstoken geliefert.",
      502,
    );
  }
  return {
    accessToken: token,
    whooshId: typeof o.WhooshId === "string" ? o.WhooshId : "",
    gueltigBis: ablaufAusJwt(token),
  };
}

/**
 * Das gespeicherte Token — OHNE Erneuerung.
 *
 * Bewusst nicht ueber `frischesToken`: das gehoert zu ZugangProvider und
 * verspricht eine Erneuerung, die es hier nicht gibt. Ein Eintrag dort waere
 * eine Behauptung ueber ein Verfahren, das niemand belegen kann.
 */
async function myWhooshToken(userId: string): Promise<string> {
  const { getConnection } = await import("./repo");
  const { decrypt } = await import("./vault");
  const conn = await getConnection(userId, "mywhoosh");
  if (!conn?.accessTokenEnc) throw new NichtVerbundenError("MyWhoosh ist nicht verbunden.");
  if (conn.expiresAt && new Date(conn.expiresAt).getTime() <= Date.now()) {
    throw new MyWhooshApiError(
      "MyWhoosh-Zugang abgelaufen — bitte unter Verbindungen neu verbinden. (MyWhoosh bietet keine automatische Erneuerung an.)",
      401,
    );
  }
  return decrypt(conn.accessTokenEnc);
}

async function myWhooshPost<T>(userId: string, pfad: string, body: unknown): Promise<T> {
  // Sperre an DER Netzgrenze, nicht beim Aufrufer — wie bei Zwift und Garmin.
  const { leseAnbieterSperre, merkeAnbieterSperre, RATE_LIMIT_PAUSE_MS } = await import("./repo");
  const gesperrtBis = await leseAnbieterSperre(userId, "mywhoosh");
  if (gesperrtBis) {
    const uhrzeit = gesperrtBis.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
    throw new MyWhooshApiError(`MyWhoosh pausiert bis ${uhrzeit} Uhr (zu viele Anfragen).`, 429);
  }

  const token = await myWhooshToken(userId);
  const res = await anbieterFetch(
    apiUrl(API_BASE, pfad),
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body ?? {}),
    },
    ANBIETER_FRIST_MS,
  );

  if (res.status === 429) {
    const retry = Number(res.headers.get("retry-after"));
    await merkeAnbieterSperre(userId, "mywhoosh", Number.isFinite(retry) && retry > 0 ? retry * 1000 : RATE_LIMIT_PAUSE_MS);
    throw new MyWhooshApiError("MyWhoosh hat zu viele Anfragen blockiert — Abruf pausiert.", 429);
  }
  if (!res.ok) throw new MyWhooshApiError(fehlertext(res.status), res.status);
  return (await res.json()) as T;
}

function zahl(o: Record<string, unknown>, kandidaten: string[]): number | null {
  for (const k of kandidaten) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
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

export type MyWhooshEinheit = {
  id: string;
  name: string;
  /** Unix-Sekunden. Die Tagesgrenze zieht der Sync in der Zeitzone des Athleten. */
  startSek: number | null;
  distanceKm: number;
  durationMin: number;
  avgWatts: number | null;
  avgHr: number | null;
  elevationM: number | null;
};

/**
 * Eine Listenzeile lesen.
 *
 * ACHTUNG BEI DER DISTANZ: MyWhoosh fuehrt sie laut beiden Implementierungen
 * bereits in KILOMETERN, nicht in Metern wie Zwift und Strava. Ein
 * uebersehenes /1000 hier waere kein Absturz, sondern eine 30-km-Fahrt als
 * 30'000 km — und die Duplikat-Erkennung (Distanz auf 2 %) haette danach keine
 * Chance mehr, die Strava-Kopie zuzuordnen.
 */
export function leseMyWhooshEinheit(roh: unknown): MyWhooshEinheit | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>;
  const id = text(o, ["id", "activityId", "rideId", "_id"]);
  if (!id) return null;

  const min = zahl(o, ["rideDuration", "duration", "durationInMinutes"]);
  const sek = zahl(o, ["durationInSeconds", "elapsedTime"]);
  const durationMin = min != null ? min : sek != null ? sek / 60 : 0;
  if (!(durationMin > 0)) return null;

  return {
    id,
    name: text(o, ["name", "title", "routeName", "worldName"]) ?? "MyWhoosh",
    startSek: zahl(o, ["date", "startTime", "startedAt", "timestamp"]),
    distanceKm: zahl(o, ["distance", "distanceKm"]) ?? 0,
    durationMin,
    avgWatts: zahl(o, ["watt", "avgPower", "averagePower"]),
    avgHr: zahl(o, ["heartrate", "avgHeartRate", "averageHeartRate"]),
    elevationM: zahl(o, ["elevation", "elevationGain"]),
  };
}

/**
 * Wo die Einheiten liegen. Am 03.11.2026 ohne Zugangsdaten nachgemessen:
 * `POST /v2/rider/activities` (bis dahin hier) antwortet mit 404 „Cannot POST“,
 * genau wie ein erfundener Pfad — es gibt ihn nicht mehr. Jede Verbindung
 * haette sich anlegen lassen und danach bei jedem Abruf mit HTTP 404
 * geendet. `POST /v2/rider/profile/activities` antwortet mit 401
 * „Authentication token not found“: den Pfad gibt es, er will nur das Token.
 * Dieselbe Adresse nimmt die gepflegte Reimplementierung
 * (github.com/marcelorodrigo/mywhoosh-to-garmin, services/mywhoosh_service.py).
 */
export const MYWHOOSH_EINHEITEN_PFAD = "/rider/profile/activities";

/**
 * Die Einheiten des Athleten.
 *
 * Ein Abruf, keine Paginierung: beide Implementierungen holen die Liste am
 * Stueck. Sollte MyWhoosh sie deckeln, faellt das an einer zu kurzen Liste auf
 * — und nicht an einer Endlosschleife gegen eine inoffizielle Schnittstelle.
 */
export async function fetchMyWhooshActivities(userId: string): Promise<MyWhooshEinheit[]> {
  const roh = await myWhooshPost<unknown>(userId, MYWHOOSH_EINHEITEN_PFAD, {});
  // Die Liste steckt je nach Antwortvariante direkt oder unter einem Schluessel.
  // Beide Implementierungen probieren mehrere durch — hier dasselbe, statt auf
  // eine Form zu wetten. "rides" und "rideHistory" liest die Reimplementierung
  // vom 03.11.2026 zusaetzlich.
  const kandidaten: unknown[] = [];
  if (Array.isArray(roh)) kandidaten.push(...roh);
  else if (roh && typeof roh === "object") {
    const o = roh as Record<string, unknown>;
    for (const k of ["Data", "data", "Activities", "activities", "Result", "result", "items", "rides", "rideHistory"]) {
      if (Array.isArray(o[k])) {
        kandidaten.push(...(o[k] as unknown[]));
        break;
      }
    }
    if (kandidaten.length === 0) {
      console.error(`MyWhoosh-Einheiten: keine Liste gefunden. Schluessel: ${Object.keys(o).join(", ")}`);
    }
  }
  const out: MyWhooshEinheit[] = [];
  for (const e of kandidaten) {
    const gelesen = leseMyWhooshEinheit(e);
    if (gelesen) out.push(gelesen);
  }
  if (kandidaten.length > 0 && out.length === 0 && typeof kandidaten[0] === "object" && kandidaten[0]) {
    console.error(`MyWhoosh-Einheiten: kein Feld lesbar. Schluessel: ${Object.keys(kandidaten[0] as object).join(", ")}`);
  }
  return out;
}

/**
 * Login und Speichern. Das Passwort wird NICHT gespeichert.
 *
 * Gespeichert wird ausschliesslich der AccessToken. Ein RefreshToken kommt
 * zwar zurueck, wird aber bewusst NICHT abgelegt: es gibt keinen Endpunkt, um
 * es einzuloesen (siehe Kopfkommentar). Ein Token aufzubewahren, das niemand
 * benutzen kann, waere ein Geheimnis ohne Zweck — und im Fall eines
 * Datenbank-Lecks ein zusaetzliches.
 */
export async function connectMyWhooshForUser(
  userId: string,
  email: string,
  password: string,
): Promise<{ ok: true; gueltigBis: Date | null } | { ok: false; error: string }> {
  try {
    const login = await loginMyWhoosh(email, password);
    const { encrypt } = await import("./vault");
    const { upsertConnection } = await import("./repo");
    await upsertConnection(userId, "mywhoosh", {
      accessTokenEnc: encrypt(login.accessToken),
      refreshTokenEnc: null,
      expiresAt: login.gueltigBis,
      externalId: login.whooshId || null,
    });
    return { ok: true, gueltigBis: login.gueltigBis };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof MyWhooshApiError ? err.message : "Verbindung zu MyWhoosh fehlgeschlagen.",
    };
  }
}

/** Ein Sync-Lauf. Gibt zurueck, wieviel gespeichert wurde. */
export async function syncMyWhooshForUser(userId: string): Promise<number> {
  const repo = await import("./repo");
  const { zonenTeile } = await import("./time");

  const roh = await fetchMyWhooshActivities(userId);

  // Erst-Sync tief, danach schmal. MyWhoosh liefert die Liste am Stueck, der
  // Zeitraum wird also HIER begrenzt und nicht im Abruf.
  const schonDa = await repo.hasActivitiesFromSource(userId, MYWHOOSH_SOURCE);
  const abMs = Date.now() - (schonDa ? 14 : 90) * 24 * 3600 * 1000;

  const profil = await repo.getAthleteProfile(userId);
  const tz = profil.timezone;

  const items = roh
    .map((e) => {
      if (e.startSek == null) return null;
      // Unix-SEKUNDEN, nicht Millisekunden — beide Implementierungen fuehren
      // es so. Ein uebersehener Faktor 1000 ergaebe das Jahr 1970 und damit
      // Einheiten, die aus jedem Zeitfenster fallen.
      const at = new Date(e.startSek * 1000);
      if (!Number.isFinite(at.getTime())) return null;
      if (at.getTime() < abMs) return null;
      // Datum in der Zeitzone des Athleten — siehe die ausfuehrliche
      // Begruendung in lib/zwift.ts (Duplikat-Erkennung verlangt denselben Tag).
      const { iso } = zonenTeile(at, tz);
      return {
        externalId: `mywhoosh-${e.id}`,
        date: iso,
        title: e.name,
        // MyWhoosh ist reines Indoor-Rad.
        type: "Rad",
        distanceKm: Number(e.distanceKm.toFixed(2)),
        durationMin: Math.round(e.durationMin),
        avgHr: e.avgHr,
        avgPaceMinPerKm: null,
        avgWatts: e.avgWatts,
        normalizedWatts: null,
        maxWatts: null,
        deviceWatts: e.avgWatts != null ? true : null,
        source: MYWHOOSH_SOURCE,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (items.length > 0) await repo.upsertActivities(userId, items);
  await repo.markConnectionSynced(userId, "mywhoosh");
  return items.length;
}
