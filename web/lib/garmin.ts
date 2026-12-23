// Garmin Connect Developer Program — die OFFIZIELLE Anbindung: Anmeldung
// (OAuth 2.0 mit PKCE), Nutzer-ID, Freigaben, Abmelden, Verlauf anfordern.
//
// Der alte Weg ueber Benutzername und Passwort liegt in lib/garminConnect.ts.
// Welchen ein Konto benutzt, sagt lib/garminWeg.ts.
//
// ── WAS HIER ANDERS IST ALS BEI STRAVA ODER WAHOO ──────────────────────────
//
//  1. Garmin SCHICKT die Daten (lib/garminPush.ts). Fuer uns gibt es
//     keinen Abruf "gib mir die Schritte von gestern". Was zurueckliegt, laesst
//     sich nur ANFORDERN (fordereVerlaufAn) und kommt danach ebenfalls als Push.
//  2. Das Erneuerungs-Token laeuft ab und wird bei JEDER Erneuerung
//     ausgetauscht. Ein nicht gespeichertes neues Token heisst: neu verbinden.
//     Erneuert wird nur in lib/anbieterZugang.ts, unter der Datenbanksperre.
//  3. Trennen MUSS bei Garmin gemeldet werden (meldeNutzerAb). Sonst schickt
//     Garmin weiter Gesundheitsdaten eines Menschen, der das beendet hat.
//
// Garmins Dokumente sind vertraulich und gehoeren NICHT in dieses Repo (auch
// nicht auszugsweise). Hier steht, was der Code braucht, in eigenen Worten.

import { createHash, randomBytes } from "node:crypto";
import { anbieterFetch, tokenFetch } from "./anbieterFetch";
import { publicAppUrl } from "./appUrl";
import type { GarminRecht } from "./garminWeg";

const AUTHORIZE_URL = "https://connect.garmin.com/oauth2Confirm";
const TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
export const GARMIN_API = "https://apis.garmin.com";

/** Ist der offizielle Zugang eingerichtet? Ohne ihn bleibt alles wie bisher. */
export function garminOffiziellBereit(): boolean {
  return Boolean(process.env.GARMIN_CLIENT_ID?.trim() && process.env.GARMIN_CLIENT_SECRET?.trim());
}

/** Eine Absage von Garmin, mit dem Statuscode: daran haengt, was danach richtig ist. */
export class GarminApiFehler extends Error {
  readonly status: number;
  /** Pause in Millisekunden aus Retry-After, falls Garmin eine nennt. */
  readonly pauseMs: number | undefined;
  constructor(text: string, status: number, pauseMs?: number) {
    super(text);
    this.name = "GarminApiFehler";
    this.status = status;
    this.pauseMs = pauseMs;
  }
}

/** Das Erneuerungs-Token gilt nicht mehr — nur neu verbinden hilft. */
export class GarminZugangBeendet extends GarminApiFehler {}

function rueckadresse(): string {
  return `${publicAppUrl()}/api/connections/garmin/callback`;
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function garminAuthorizeUrl(state: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GARMIN_CLIENT_ID?.trim() ?? "",
    response_type: "code",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    redirect_uri: rueckadresse(),
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export type GarminTokenAntwort = {
  access_token: string;
  refresh_token: string;
  /** Sekunden. */
  expires_in: number;
};

function pauseAus(res: Response): number | undefined {
  const sek = Number(res.headers.get("retry-after"));
  return Number.isFinite(sek) && sek > 0 ? sek * 1000 : undefined;
}

/**
 * Der Token-Endpunkt. Client-ID und Geheimnis gehen im Rumpf mit; lehnt Garmin
 * das mit 401 ab, einmal mit denselben Werten im Basic-Kopf — Garmin nennt
 * beide Formen, und eine falsche Anmeldung verbraucht weder Code noch Token.
 *
 * Der Rumpf einer Absage kommt NIE in eine Meldung oder ein Log: er kann
 * Bestandteile der Anfrage zurueckgeben. Nur der kurze Fehlercode wird gelesen.
 */
async function tokenAnfrage(felder: Record<string, string>): Promise<GarminTokenAntwort> {
  const id = process.env.GARMIN_CLIENT_ID?.trim() ?? "";
  const geheimnis = process.env.GARMIN_CLIENT_SECRET?.trim() ?? "";
  const kopf = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  let res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: kopf,
    body: new URLSearchParams({ ...felder, client_id: id, client_secret: geheimnis }),
  });
  if (res.status === 401) {
    res = await tokenFetch(TOKEN_URL, {
      method: "POST",
      headers: { ...kopf, Authorization: `Basic ${Buffer.from(`${id}:${geheimnis}`).toString("base64")}` },
      body: new URLSearchParams(felder),
    });
  }
  const antwort = (await res.json().catch(() => null)) as (Partial<GarminTokenAntwort> & { error?: unknown }) | null;
  if (!res.ok) {
    const code = typeof antwort?.error === "string" && /^[a-z_]{1,40}$/.test(antwort.error) ? antwort.error : null;
    const text = `Garmin-Token abgelehnt: ${res.status}${code ? ` (${code})` : ""}`;
    // invalid_client ist UNSER Fehler (falsches Geheimnis), nicht der des
    // Athleten: ihn dafuer neu verbinden zu lassen, hilft niemandem.
    const beendet = felder.grant_type === "refresh_token" && (res.status === 400 || res.status === 401) && code !== "invalid_client";
    if (beendet) throw new GarminZugangBeendet(text, res.status);
    throw new GarminApiFehler(text, res.status, pauseAus(res));
  }
  if (!antwort?.access_token || !antwort.refresh_token) {
    throw new GarminApiFehler("Garmin-Token: Antwort ohne Token.", res.status);
  }
  const sek = Number(antwort.expires_in);
  return {
    access_token: antwort.access_token,
    refresh_token: antwort.refresh_token,
    expires_in: Number.isFinite(sek) && sek > 0 ? sek : 86_400,
  };
}

export async function exchangeGarminCode(code: string, codeVerifier: string): Promise<GarminTokenAntwort> {
  return tokenAnfrage({
    grant_type: "authorization_code",
    code,
    code_verifier: codeVerifier,
    redirect_uri: rueckadresse(),
  });
}

export async function refreshGarminToken(refreshToken: string): Promise<GarminTokenAntwort> {
  return tokenAnfrage({ grant_type: "refresh_token", refresh_token: refreshToken });
}

/** Ein Aufruf gegen apis.garmin.com. Wirft GarminApiFehler bei jeder Absage. */
export async function garminApi(token: string, methode: string, pfad: string, rumpf?: unknown): Promise<Response> {
  const res = await anbieterFetch(`${GARMIN_API}${pfad}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(rumpf === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(rumpf === undefined ? {} : { body: JSON.stringify(rumpf) }),
  });
  if (!res.ok) {
    const grund = await kurzerGrund(res);
    throw new GarminApiFehler(`Garmin ${methode} ${pfad.split("?")[0]}: ${res.status}${grund ? ` — ${grund}` : ""}`, res.status, pauseAus(res));
  }
  return res;
}

/** Garmins Begruendung auf eine Zeile gekuerzt — sie steht spaeter an der Einheit. */
export async function kurzerGrund(res: Response): Promise<string | null> {
  const text = await res.text().catch(() => "");
  if (!text) return null;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    const m = j.errorMessage ?? j.message ?? j.error;
    if (typeof m === "string" && m.trim()) return m.trim().slice(0, 200);
  } catch {
    // Kein JSON: eine HTML-Fehlerseite sagt niemandem etwas.
  }
  return null;
}

/** Garmins Nutzer-ID — die Kennung, unter der jeder Push ankommt. */
export async function holeGarminNutzerId(token: string): Promise<string> {
  const j = (await (await garminApi(token, "GET", "/partner-gateway/rest/user/id")).json()) as { userId?: unknown };
  if (typeof j?.userId !== "string" || !j.userId.trim()) throw new Error("Garmin nannte keine Nutzer-ID.");
  return j.userId.trim();
}

/**
 * Welche Freigaben der Athlet erteilt hat. Garmin zeigt sie beim Verbinden als
 * einzelne Schalter — wer "Trainings importieren" ausschaltet, ist verbunden,
 * bekommt aber nichts auf die Uhr.
 */
export async function holeGarminRechte(token: string): Promise<GarminRecht[]> {
  const j = (await (await garminApi(token, "GET", "/partner-gateway/rest/user/permissions")).json()) as unknown;
  // Belegt ist {"permissions":[…]}; eine nackte Liste kostet nichts mitzulesen.
  const liste = Array.isArray(j) ? j : (j as { permissions?: unknown } | null)?.permissions;
  if (!Array.isArray(liste)) throw new Error("Garmin nannte keine Freigaben.");
  return liste.filter((x): x is GarminRecht => typeof x === "string");
}

/** Den Athleten bei Garmin abmelden. Schon abgemeldet (401/403/404) gilt als erledigt. */
export async function meldeNutzerAb(token: string): Promise<void> {
  try {
    await garminApi(token, "DELETE", "/partner-gateway/rest/user/registration");
  } catch (err) {
    if (err instanceof GarminApiFehler && [401, 403, 404].includes(err.status)) return;
    throw err;
  }
}

/**
 * Was sich fuer die Vergangenheit anfordern laesst, das Wichtigste zuerst.
 * "activities" bringt BEIDES: die Zusammenfassungen und die Aufzeichnungsdateien
 * (activityFiles). pulseOx und respiration heissen in den Pushes anders.
 *
 * Mit Absicht nicht dabei: die Viertelstunden (epochs). Die Summen des Tages
 * stehen in dailies, und wann er im letzten Monat Treppen stieg, fragt niemand.
 */
export const VERLAUF_ARTEN = [
  "activities",
  "sleeps",
  "dailies",
  "hrv",
  "stressDetails",
  "userMetrics",
  "bodyComps",
  "bloodPressures",
  "nutrition",
  "skinTemp",
  "pulseOx",
  "respiration",
  "breathingVariations",
  "hydration",
  "healthSnapshot",
] as const;
export type VerlaufArt = (typeof VERLAUF_ARTEN)[number];

/**
 * Ist der Verlauf dieser Art freigegeben? Er braucht ZWEI Freigaben: die der Art
 * und die fuer zurueckliegende Daten. Die zweite haengt an unserem Zugang bei
 * Garmin, nicht am Athleten — am 22.12.2026 fehlte sie, und jede Anfrage kam
 * mit 412 zurueck.
 */
export function darfVerlauf(rechte: readonly GarminRecht[], art: VerlaufArt): boolean {
  return rechte.includes("HISTORICAL_DATA_EXPORT") && rechte.includes(art === "activities" ? "ACTIVITY_EXPORT" : "HEALTH_EXPORT");
}

/**
 * Vergangene Daten anfordern. Garmin nimmt den Auftrag nur an (202); die Daten
 * kommen danach als gewoehnliche Pushes, Minuten bis Stunden spaeter.
 *
 * "schon": derselbe Zeitraum wurde bereits angefordert (409). Kein Fehler — die
 * Daten sind unterwegs oder laengst da.
 */
export async function fordereVerlaufAn(token: string, art: VerlaufArt, vonSek: number, bisSek: number): Promise<"angenommen" | "schon"> {
  const q = new URLSearchParams({
    summaryStartTimeInSeconds: String(Math.floor(vonSek)),
    summaryEndTimeInSeconds: String(Math.floor(bisSek)),
  });
  try {
    await garminApi(token, "GET", `/wellness-api/rest/backfill/${art}?${q}`);
    return "angenommen";
  } catch (err) {
    if (err instanceof GarminApiFehler && err.status === 409) return "schon";
    throw err;
  }
}
