// Strava OAuth + Aktivitäten-Sync (API v3, https://developers.strava.com).
// App anlegen: https://www.strava.com/settings/api — Callback-Domain muss
// APP_URL entsprechen (lokal: localhost).

import { anbieterFetch, tokenFetch } from "./anbieterFetch";
import { merkeKontingent } from "./heartbeat";

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

/** Die Rechte, um die wir Strava beim Verbinden bitten. */
export const STRAVA_SCOPE = "read,activity:read_all,activity:write,profile:read_all";

export function stravaAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID ?? "",
    redirect_uri: `${appUrl()}/api/connections/strava/callback`,
    response_type: "code",
    approval_prompt: "auto",
    // profile:read_all ist Pflicht fuer /athlete/zones ("Requires profile:read_all",
    // Strava-Doku) und fuer die DETAILLIERTE Athletenansicht, in der ueberhaupt
    // erst "shoes"/"bikes" stehen ("Tokens with profile:read_all scope will
    // receive a detailed athlete representation; all others will receive a
    // summary representation"). Ohne ihn konnten get_strava_zones und
    // get_strava_gear nie etwas liefern — get_strava_gear meldete sogar "keine
    // Ausruestung hinterlegt", was wie ein legitimer Leerzustand aussah.
    //
    // ACHTUNG: Strava schreibt den Scope beim Verbinden fest. Wer bereits
    // verbunden ist, behaelt den alten und muss EINMAL neu verbinden.
    //
    // activity:write seit dem 28.09.2026: die Beschreibung nach dem Training
    // (lib/stravaBeschreibung.ts). Strava laesst den Athleten diesen Haken
    // abwaehlen — welche Rechte er wirklich erteilt hat, steht danach in
    // connections.meta.scope (Callback), nicht hier.
    scope: STRAVA_SCOPE,
    state,
  });
  return `https://www.strava.com/oauth/authorize?${params.toString()}`;
}

type StravaTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix-Timestamp
  athlete?: { id: number; firstname: string; lastname: string };
};

/** Strava hat den Token-Tausch abgelehnt — mit Status und Rumpf, damit der Rueckweg sagen kann, warum. */
// Felder ausgeschrieben, keine Parameter-Properties: die Tests laufen mit
// Nodes eingebautem TypeScript-Stripper, und der kann sie nicht (tests/hook.mjs).
export class StravaTokenFehler extends Error {
  readonly status: number;
  readonly rumpf: string;
  constructor(status: number, rumpf: string) {
    super(`Strava-Token-Austausch fehlgeschlagen: ${status}${rumpf ? ` — ${rumpf.slice(0, 200)}` : ""}`);
    this.name = "StravaTokenFehler";
    this.status = status;
    this.rumpf = rumpf;
  }
}

export async function exchangeStravaCode(code: string): Promise<StravaTokenResponse> {
  const res = await tokenFetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new StravaTokenFehler(res.status, await res.text().catch(() => ""));
  return res.json();
}

/**
 * Die Freigabe bei Strava zurueckziehen. Ohne das belegt ein getrenntes oder
 * geloeschtes Konto bei Strava weiter einen der wenigen Plaetze der
 * Standardstufe (lib/stravaKapazitaet.ts) — unsere Zaehlung sieht ihn nicht
 * mehr, Strava schon. Best effort: wirft nie.
 */
export async function deauthorizeStrava(accessToken: string): Promise<void> {
  try {
    const res = await tokenFetch("https://www.strava.com/oauth/deauthorize", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: accessToken }).toString(),
    });
    if (!res.ok) console.warn(`Strava-Freigabe nicht zurueckgezogen: ${res.status}`);
  } catch (err) {
    console.warn("Strava-Freigabe nicht zurueckgezogen:", err);
  }
}

export async function refreshStravaToken(refreshToken: string): Promise<StravaTokenResponse> {
  const res = await tokenFetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Strava-Token-Refresh fehlgeschlagen: ${res.status}`);
  return res.json();
}

type StravaActivity = {
  id: number;
  name: string;
  type: string; // "Run" | "Ride" | "WeightTraining" | ...
  start_date_local: string; // ISO
  distance: number; // Meter
  moving_time: number; // Sekunden
  /** Gesamtzeit samt Stopps, Sekunden — steht in derselben Antwort (activities.gesamt_min). */
  elapsed_time?: number;
  average_heartrate?: number;
  // ── Leistung ──────────────────────────────────────────────────────────────
  // Diese Felder stehen in DERSELBEN Antwort (Stravas SummaryActivity), die wir
  // schon immer abrufen — sie fehlten nur in dieser Typdeklaration und wurden
  // deshalb nie gelesen. Kein zusätzlicher Aufruf, kein zusätzliches Scope.
  average_watts?: number;
  weighted_average_watts?: number; // Normalized Power
  max_watts?: number;
  /** true = echter Leistungsmesser. false/fehlend = Strava hat GESCHÄTZT. */
  device_watts?: boolean;
  /**
   * Hoehenmeter bergauf, in Metern. Steht in derselben Antwort wie alles oben
   * und fehlte bis zum 23.09.2026 in dieser Typdeklaration — genau wie vorher
   * die Watt. Einen Abstieg liefert Strava nicht.
   */
  total_elevation_gain?: number;
};

/**
 * Hoehenmeter aus der Strava-Liste. 0 ist ein echter Wert (Laufband, Bahn),
 * anders als bei den Watt; unplausibles faellt weg — dieselbe Grenze wie in
 * Migration 0106 und ELE_MAX in lib/gpx.ts.
 */
export function stravaHoehenmeter(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 9000 ? Math.round(v) : null;
}

// Stravas interne Typbezeichnungen auf unsere deutschen Labels.
//
// Was hier NICHT drinsteht, landet als "Sonstiges" — und das ist keine
// Kosmetik: classifySport() (lib/trainingLoad.ts) leitet daraus den Bucket ab,
// und der bestimmt, welcher Schwellenpuls für die Trainingslast benutzt wird.
// "Sonstiges" bedeutet Lauf-Schwelle als Näherung, für eine Radfahrt also die
// falsche. In der Produktions-Datenbank lagen dadurch fünf E-MTB-Ausfahrten
// (38-52 km) als "Sonstiges".
const TYPE_MAP: Record<string, string> = {
  Run: "Lauf",
  TrailRun: "Lauf",
  VirtualRun: "Lauf", // Zwift/Treadmill-Läufe
  Ride: "Rad",
  VirtualRide: "Rad", // Zwift & Co.
  MountainBikeRide: "Rad",
  GravelRide: "Rad",
  Handcycle: "Rad",
  // E-Bike bewusst als EIGENES Label, nicht als "Rad":
  // - classifySport() bucketet es über den Teilstring "bik" trotzdem als
  //   "ride", es bekommt also die richtige Rad-Schwelle und zählt im
  //   Rad-Volumen mit (besser als die bisherige Lauf-Näherung).
  // - Beim Vergleich "gegen deinen eigenen Schnitt bei dieser Trainingsart"
  //   (lib/engines/decision.ts) wird eine Motor-unterstützte Ausfahrt aber
  //   NICHT gegen Ausfahrten aus eigener Kraft gehalten. Genau dafür braucht
  //   es das eigene Label — beides zusammen ginge mit "Rad" nicht.
  EBikeRide: "E-Bike",
  EMountainBikeRide: "E-Bike",
  Swim: "Schwimmen",
  Hike: "Wandern",
  Walk: "Gehen",
  WeightTraining: "Kraft",
  Workout: "Kraft",
  Crossfit: "Kraft",
};

// Strava deckelt eine Seite auf 200; 100 ist der uebliche, ressourcenschonende
// Wert. Der Rueckblick betraegt 90 Tage — wer haeufig trainiert, hat darin
// deutlich mehr als eine Seite.
const SEITENGROESSE = 100;
// Sicherheitsnetz gegen eine Endlosschleife, falls Strava wider Erwarten immer
// volle Seiten liefert. 20 Seiten = 2000 Einheiten in 90 Tagen, unerreichbar.
const MAX_SEITEN = 20;
/**
 * Ab so vielen Eintraegen kann die Liste abgeschnitten sein (MAX_SEITEN volle
 * Seiten). Darunter ist sie vollstaendig — erst dann darf der Abgleich
 * (lib/stravaLoeschung.ts) aus einem fehlenden Eintrag schliessen, dass die
 * Aktivitaet bei Strava geloescht ist.
 */
export const STRAVA_LISTE_GRENZE = SEITENGROESSE * MAX_SEITEN;

// ── STRAVAS EIGENE AUSLASTUNGSANGABE LESEN ────────────────────────────────
//
// Stravas Rate-Limit gilt PRO ANWENDUNG, nicht pro Athlet: alle Konten teilen
// sich dasselbe Kontingent. Strava liefert den Stand bei JEDER Antwort mit.
//
// Diese Funktion aendert bewusst KEIN Verhalten — sie liest nur. Festgehalten
// wird der Stand in protokolliereLimit (system_pulse, sichtbar auf /admin);
// vorher ging er ausschliesslich in ein console.warn ab 60 %, und Vercels Logs
// sind von hier aus nicht einsehbar.
//
// UNSER Kontingent ist doppelt so gross wie Stravas Vorgabe (am 25.08. aus den
// Antwort-Headern gelesen): 400/4000 gesamt und 200/2000 lesen, statt der
// dokumentierten 200/2000 und 100/1000. Nicht darauf verlassen — Strava kann
// es aendern, und genau deshalb wird der Stand jetzt laufend mitgeschrieben
// statt einmal von Hand geholt.
//
// Vier UNABHAENGIGE Zaehler, je "15min,tag":
//   x-ratelimit-usage     / -limit      Gesamtzaehler
//   x-readratelimit-usage / -limit      Lesezaehler (eigenes, niedrigeres Limit)
// Das Verhaeltnis ist nur INNERHALB eines Zaehlers definiert. Sie zu mischen
// (etwa max(usage)/min(limit)) ergibt Werte ueber 100 %, obwohl kein einziger
// Zaehler nahe an seinem Limit ist — deshalb vier Quotienten einzeln bilden
// und den groessten nehmen.
export type StravaLimitStand = { quote: number; zaehler: string; usage: number; limit: number };

export function limitAus(res: Response): StravaLimitStand | null {
  const paar = (name: string): [number, number] | null => {
    const roh = res.headers.get(name);
    if (!roh) return null;
    const teile = roh.split(",").map((t) => Number(t.trim()));
    if (teile.length < 2 || !teile.every((n) => Number.isFinite(n))) return null;
    return [teile[0], teile[1]];
  };
  const gesamt = paar("x-ratelimit-usage");
  const gesamtLimit = paar("x-ratelimit-limit");
  const lesen = paar("x-readratelimit-usage");
  const lesenLimit = paar("x-readratelimit-limit");

  const kandidaten: StravaLimitStand[] = [];
  const nimm = (zaehler: string, usage: number | undefined, limit: number | undefined) => {
    if (usage == null || limit == null || !(limit > 0)) return;
    kandidaten.push({ quote: usage / limit, zaehler, usage, limit });
  };
  nimm("gesamt/15min", gesamt?.[0], gesamtLimit?.[0]);
  nimm("gesamt/tag", gesamt?.[1], gesamtLimit?.[1]);
  nimm("lesen/15min", lesen?.[0], lesenLimit?.[0]);
  nimm("lesen/tag", lesen?.[1], lesenLimit?.[1]);

  if (kandidaten.length === 0) return null;
  return kandidaten.reduce((a, b) => (b.quote > a.quote ? b : a));
}

/**
 * Stravas Kontingent ist erschoepft.
 *
 * EIGENE KLASSE, weil dieser Fehl schlag anders zu lesen ist als jeder andere:
 * das Kontingent gilt fuer die GANZE ANWENDUNG, nicht pro Athlet. Ein 429
 * heisst also nicht "bei diesem Athleten stimmt etwas nicht", sondern "alle
 * warten bis zum naechsten Fenster". Als gewoehnlicher Fehler stand in der
 * Sync-Spur "fehlgeschlagen: 429", und niemand konnte daraus die Ursache
 * lesen — man haette bei den Zugangsdaten des einen Athleten gesucht.
 *
 * Abgelehnte 429-Antworten zaehlen bei Strava NICHT gegen das Kontingent, der
 * Wiederholversuch im naechsten Cron-Takt ist also unbedenklich.
 */
export class StravaLimitError extends Error {
  constructor(wo: string, stand: string | null) {
    super(
      `Stravas Kontingent ist erschöpft (${wo})${stand ? `: ${stand}` : ""}. ` +
        "Das Limit gilt für die ganze Anwendung, nicht für dein Konto — der nächste Abruf holt es nach.",
    );
    this.name = "StravaLimitError";
  }
}

/**
 * Wirft, wenn Strava mit 429 abgewiesen hat.
 *
 * VOR der allgemeinen !res.ok-Pruefung aufrufen — sonst geht der Fall in
 * einem `Strava-Abruf fehlgeschlagen: 429` unter.
 */
export function pruefeLimit(res: Response, wo: string): void {
  if (res.status !== 429) return;
  const stand = limitAus(res);
  throw new StravaLimitError(wo, stand ? `${stand.zaehler} ${stand.usage}/${stand.limit}` : null);
}

/** Ab hier wird geloggt. Darunter ist es Rauschen. */
const LIMIT_WARNSCHWELLE = 0.6;

/**
 * Den Kontingentstand festhalten — und zwar IMMER, nicht erst ab der Warnschwelle.
 *
 * Der frueher einzige Weg nach draussen war ein console.warn ab 60 %. Das hat
 * zwei Luecken: Vercels Logs sind von hier aus nicht einsehbar, und der
 * Normalzustand — genau der, den man fuer eine Takt-Entscheidung braucht —
 * wurde gar nicht erst festgehalten. Ohne ihn ist "vertraegt der Takt noch
 * einen Athleten mehr?" eine Extrapolation.
 *
 * Persistiert wird deshalb der laufende Stand (gedrosselt, siehe
 * merkeKontingent), geloggt weiterhin nur das Auffaellige.
 *
 * Wirft nie: eine Diagnose-Notiz darf einen Sync nicht mitreissen.
 */
export async function protokolliereLimit(res: Response, wo: string): Promise<void> {
  const stand = limitAus(res);
  if (!stand) return;
  try {
    await merkeKontingent("strava", stand);
  } catch (err) {
    console.error("Strava-Kontingentstand konnte nicht festgehalten werden:", err);
  }
  if (stand.quote < LIMIT_WARNSCHWELLE) return;
  console.warn(
    `Strava-Kontingent bei ${Math.round(stand.quote * 100)} % (${wo}): ` +
      `${stand.zaehler} ${stand.usage}/${stand.limit}. Das Limit gilt fuer die GANZE Anwendung, nicht pro Athlet.`,
  );
}

export async function fetchStravaActivities(accessToken: string, afterUnix: number) {
  // MIT PAGINIERUNG.
  //
  // Vorher wurde genau eine Seite mit 50 Eintraegen geholt, ohne `page`. Bei
  // sechs Einheiten pro Woche liegen im 90-Tage-Fenster rund 77 — der Rest kam
  // NIE an, auch nicht spaeter, weil das Fenster mitwandert. Und weil Strava
  // bei gesetztem `after` aufsteigend nach Datum liefert, fehlten ausgerechnet
  // die NEUESTEN Einheiten; ohne den Webhook haette der Polling-Pfad ein neues
  // Training bei so einem Athleten gar nicht mehr gesehen.
  const raw: StravaActivity[] = [];
  for (let seite = 1; seite <= MAX_SEITEN; seite++) {
    const res = await anbieterFetch(
      `https://www.strava.com/api/v3/athlete/activities?after=${afterUnix}&per_page=${SEITENGROESSE}&page=${seite}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    await protokolliereLimit(res, "Aktivitäten");
    pruefeLimit(res, "Aktivitäten");
    if (!res.ok) throw new Error(`Strava-Aktivitäten-Abruf fehlgeschlagen: ${res.status}`);
    const teil = (await res.json()) as StravaActivity[];
    raw.push(...teil);
    // Eine nicht volle Seite ist die letzte.
    if (teil.length < SEITENGROESSE) break;
    if (seite === MAX_SEITEN) {
      console.warn(`Strava: Abbruch nach ${MAX_SEITEN} Seiten (${raw.length} Einheiten) — Rest wird nicht geholt.`);
    }
  }

  if (raw.some((a) => !TYPE_MAP[a.type])) {
    // Nicht stillschweigend auf "Sonstiges" fallen lassen: genau so blieben
    // fünf E-MTB-Ausfahrten monatelang mit der falschen Schwelle in der
    // Trainingslast. Steht hier ein Typ, ist es eine Zeile in TYPE_MAP.
    const unbekannt = [...new Set(raw.filter((a) => !TYPE_MAP[a.type]).map((a) => a.type))];
    console.warn(`Strava: unbekannte Aktivitätstypen -> "Sonstiges": ${unbekannt.join(", ")}`);
  }

  // Watt nur übernehmen, wenn sie plausibel sind. 0 heisst bei Strava "kein
  // Wert" und darf nicht als "0 Watt getreten" in der Datenbank landen.
  const watt = (v: number | undefined) => (typeof v === "number" && v > 0 && v < 2500 ? Math.round(v) : null);

  return raw.map((a) => {
    const distanceKm = a.distance / 1000;
    const durationMin = a.moving_time / 60;
    return {
      externalId: String(a.id),
      date: a.start_date_local.slice(0, 10),
      // Dieselbe Zeichenkette, aus der schon das Datum kommt — Stravas
      // start_date_local ist die ORTSZEIT des Athleten (das angehaengte "Z"
      // ist eine bekannte Eigenheit von Strava und bedeutet hier NICHT UTC).
      // Genau das ist die Semantik, die activities.started_at verlangt.
      startedAt: a.start_date_local,
      title: a.name,
      type: TYPE_MAP[a.type] ?? "Sonstiges",
      distanceKm: Math.round(distanceKm * 100) / 100,
      durationMin: Math.round(durationMin),
      // Die Gesamtzeit samt Stopps, nur fuer den Wochenumfang (lib/wochenumfang.ts
      // umfangsMinuten). duration_min bleibt die Bewegungszeit.
      gesamtMin: typeof a.elapsed_time === "number" && a.elapsed_time > 0 ? Math.round(a.elapsed_time / 60) : null,
      avgHr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
      avgPaceMinPerKm: distanceKm > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
      avgWatts: watt(a.average_watts),
      normalizedWatts: watt(a.weighted_average_watts),
      maxWatts: watt(a.max_watts),
      // Nur setzen, wenn Watt vorliegen — sonst stünde bei einer Laufeinheit
      // "geschätzt: nein" für einen Wert, den es gar nicht gibt.
      deviceWatts: watt(a.average_watts) != null ? a.device_watts === true : null,
      elevationGainM: stravaHoehenmeter(a.total_elevation_gain),
      source: "Strava" as const,
    };
  });
}

/**
 * Roher Abruf fuer die Live-Werkzeuge (Phase 10).
 *
 * Geht durch DIESELBE Kontingent-Buchhaltung wie der Sync — das ist der Punkt:
 * Stravas Kontingent gehoert der ganzen Anwendung, nicht einem Aufrufer. Ein
 * Live-Abruf, der daran vorbeigeht, waere im Kontingentstand auf /admin
 * unsichtbar und wuerde die Drossel des Syncs untergraben.
 */
/** Fehlende Strava-Freigabe — behebbar nur durch erneutes Verbinden, nicht durch Warten. */
export class StravaScopeError extends Error {}

/**
 * Strava hat das Schreiben abgelehnt (401/403): das Schreibrecht fehlt.
 *
 * Eigene Klasse, weil die Folge eine andere ist als bei einem Lesefehler: der
 * Ablauf vermerkt es an der Verbindung und versucht es bis zum naechsten
 * Verbinden nicht wieder — sonst fragte jeder Takt erneut und bekaeme
 * dieselbe Absage.
 */
export class StravaSchreibrechtError extends Error {
  constructor() {
    super(
      "Strava hat das Schreiben abgelehnt — das Schreibrecht fehlt. Strava auf /verbindungen einmal neu verbinden und dabei " +
        "das Hochladen/Bearbeiten von Aktivitäten erlauben.",
    );
    this.name = "StravaSchreibrechtError";
  }
}

/** Nur Ziffern: die Kennung landet im Pfad der Anfrage. */
const STRAVA_ID = /^\d{1,20}$/;

/**
 * Die Beschreibung einer Aktivitaet, so wie sie JETZT bei Strava steht.
 *
 * Direkt vor dem Schreiben gelesen, nicht aus dem Detailabruf des Syncs
 * uebernommen: zwischen beiden liegen Sekunden bis Minuten, und andere Apps
 * (Wetter, Hoehenprofil) schreiben ihre Zeile genau in diesem Fenster dazu.
 * Wer mit dem alten Stand schreibt, loescht ihre.
 *
 * null = die Aktivitaet gibt es bei Strava nicht (mehr).
 */
export async function holeStravaBeschreibung(accessToken: string, stravaId: string): Promise<{ beschreibung: string } | null> {
  if (!STRAVA_ID.test(stravaId)) throw new Error(`Keine Strava-Kennung: ${stravaId}`);
  const res = await anbieterFetch(`https://www.strava.com/api/v3/activities/${stravaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await protokolliereLimit(res, "Beschreibung lesen");
  pruefeLimit(res, "Beschreibung lesen");
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) {
    throw new StravaScopeError("Strava gibt diese Aktivität nicht heraus — Strava auf /verbindungen einmal neu verbinden.");
  }
  if (!res.ok) throw new Error(`Strava-Aktivität ${stravaId} nicht lesbar: ${res.status}`);
  const data = (await res.json()) as { description?: string | null };
  return { beschreibung: typeof data.description === "string" ? data.description : "" };
}

/**
 * Die Beschreibung einer Aktivitaet ersetzen (PUT /activities/{id}).
 *
 * Schickt NUR `description` — Titel, Sportart, Sichtbarkeit und Ausruestung
 * bleiben, wie sie sind. Verlangt activity:write (und activity:read_all fuer
 * "Nur ich"-Aktivitaeten, das haben wir seit jeher).
 *
 * "weg" = die Aktivitaet gibt es bei Strava nicht mehr.
 */
export async function schreibeStravaBeschreibungRoh(
  accessToken: string,
  stravaId: string,
  beschreibung: string,
): Promise<"ok" | "weg"> {
  if (!STRAVA_ID.test(stravaId)) throw new Error(`Keine Strava-Kennung: ${stravaId}`);
  const res = await anbieterFetch(`https://www.strava.com/api/v3/activities/${stravaId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ description: beschreibung }),
  });
  await protokolliereLimit(res, "Beschreibung schreiben");
  pruefeLimit(res, "Beschreibung schreiben");
  if (res.status === 404) return "weg";
  if (res.status === 401 || res.status === 403) throw new StravaSchreibrechtError();
  if (!res.ok) throw new Error(`Strava hat die Beschreibung abgelehnt: ${res.status}`);
  return "ok";
}

/**
 * Bestaetigt Strava, dass es etwas noch gibt? `true` NUR bei einer 2xx-Antwort.
 *
 * Gebraucht, bevor Sniixx auf ein Webhook-Ereignis hin loescht
 * (lib/stravaLoeschung.ts). Strava signiert seine Ereignisse nicht, und eine
 * Athleten-ID ist oeffentlich: ohne diese Gegenfrage koennte jeder mit einem
 * gefaelschten POST die Daten eines Athleten loeschen lassen. Die Regel ist
 * deshalb einseitig: nur eine ausdrueckliche Bestaetigung haelt das Loeschen
 * auf. 404, 401 (Freigabe entzogen), 403 (privat ohne Freigabe — Policy 7.1)
 * und jede Stoerung lassen es zu, damit ein echtes Ereignis nie liegen bleibt.
 *
 * Kein pruefeLimit: ein 429 soll hier nicht werfen, sondern "nicht bestaetigt"
 * heissen. Wirft nie.
 */
async function stravaBestaetigt(pfad: string, accessToken: string, wo: string): Promise<boolean> {
  try {
    const res = await anbieterFetch(`https://www.strava.com/api/v3${pfad}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    await protokolliereLimit(res, wo);
    return res.ok;
  } catch {
    return false;
  }
}

/** Lebt die Freigabe des Athleten noch? Ja nur, wenn Strava mit dem Token das Profil liefert. */
export function stravaFreigabeLebt(accessToken: string): Promise<boolean> {
  return stravaBestaetigt("/athlete", accessToken, "Freigabe prüfen");
}

/** Gibt es die Aktivitaet bei Strava noch (und darf Sniixx sie sehen)? */
export function stravaAktivitaetBesteht(accessToken: string, stravaId: string): Promise<boolean> {
  if (!STRAVA_ID.test(stravaId)) return Promise.resolve(false);
  return stravaBestaetigt(`/activities/${stravaId}`, accessToken, "Aktivität prüfen");
}

export async function stravaRawGet<T>(pfad: string, accessToken: string, wo: string): Promise<T | null> {
  const res = await anbieterFetch(`https://www.strava.com/api/v3${pfad}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await protokolliereLimit(res, wo);
  pruefeLimit(res, wo);
  if (res.status === 404) return null;
  // 401/403 heisst hier fast immer: das Token wurde vor der Scope-Erweiterung
  // erteilt. Die rohe Statuszahl half dem Coach nicht weiter — er soll dem
  // Athleten sagen koennen, was zu tun ist.
  if (res.status === 401 || res.status === 403) {
    throw new StravaScopeError(
      `Fuer "${wo}" fehlt die Profil-Freigabe in Strava. Der Athlet muss Strava auf /verbindungen einmal neu ` +
        "verbinden — eine bestehende Freigabe laesst sich nicht nachtraeglich erweitern.",
    );
  }
  if (!res.ok) throw new Error(`Strava-Abruf "${wo}" fehlgeschlagen: ${res.status}`);
  return (await res.json()) as T;
}
