// Google Kalender — reines REST + OAuth2, genau wie Strava und Polar.
//
// SCOPE BEWUSST MINIMAL: `calendar.readonly` reicht fuer Kalenderliste und
// Termine. Zum Schreiben kommt spaeter `calendar.app.created` dazu — der gibt
// Zugriff NUR auf von uns angelegte Kalender. Damit kann der Coach einen
// echten Arbeitstermin technisch nicht anfassen; das ist deutlich staerker als
// ein Flag in unserer Datenbank, das man vergessen kann zu pruefen.
//
// WAS DER BETREIBER WISSEN MUSS (steht auch in DEPLOYMENT.md): Kalender-Scopes
// gelten bei Google als "sensitive". Bleibt das Projekt im Zustand *Testing*,
// laufen REFRESH-TOKENS NACH 7 TAGEN AB — kein Cron kann das heilen, jeder
// Athlet muesste woechentlich neu verbinden. Der Publishing-Status muss vor dem
// ersten Tester auf "In production" stehen.

import type { RohTermin } from "./normalize";
import { anbieterFetch, tokenFetch } from "../anbieterFetch";
import { tokenFehlerText } from "../oauthFehler";

export class GoogleCalendarError extends Error {}

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";

export const GOOGLE_SCOPE_LESEN = "https://www.googleapis.com/auth/calendar.readonly";

export function googleAuthorizeUrl(state: string, redirectUri: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE_LESEN,
    state,
    // Ohne diese beiden kommt KEIN Refresh-Token: access_type=offline fordert
    // eines an, prompt=consent erzwingt es auch bei einer erneuten Freigabe
    // (Google liefert es sonst nur beim allerersten Mal).
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  return `${AUTH}?${p.toString()}`;
}

type TokenAntwort = { access_token: string; refresh_token?: string; expires_in: number };

async function tokenAnfrage(body: Record<string, string>): Promise<TokenAntwort> {
  const res = await tokenFetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    // invalid_grant heisst fast immer: Freigabe entzogen ODER das
    // Refresh-Token ist abgelaufen, weil das Projekt noch im Testmodus steht.
    if (text.includes("invalid_grant")) {
      throw new GoogleCalendarError(
        "Google hat den Zugang abgelehnt — die Freigabe wurde entzogen oder ist abgelaufen. Bitte neu verbinden.",
      );
    }
    // Alles Uebrige mit Googles eigener Kennung statt einer nackten Zahl —
    // invalid_client (Secret falsch) sah bisher aus wie ein Serverfehler.
    throw new GoogleCalendarError(tokenFehlerText("Google", res.status, text));
  }
  return JSON.parse(text) as TokenAntwort;
}

export function exchangeGoogleCode(code: string, redirectUri: string) {
  return tokenAnfrage({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
}

export function refreshGoogleToken(refreshToken: string) {
  return tokenAnfrage({
    refresh_token: refreshToken,
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    grant_type: "refresh_token",
  });
}

async function api(pfad: string, token: string, query: Record<string, string> = {}): Promise<unknown> {
  const url = new URL(`${API}${pfad}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await anbieterFetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new GoogleCalendarError("Google-Zugang abgelaufen — bitte neu verbinden.");
  if (res.status === 403) throw new GoogleCalendarError("Google verweigert den Zugriff (Kontingent oder fehlende Freigabe).");
  if (res.status === 404) throw new GoogleCalendarError("Kalender bei Google nicht gefunden — vermutlich gelöscht.");
  if (!res.ok) throw new GoogleCalendarError(`Google antwortete mit Fehler ${res.status}.`);
  return res.json();
}

export type GoogleKalender = { externalId: string; name: string; timezone: string | null; writable: boolean };

export async function listGoogleCalendars(token: string): Promise<GoogleKalender[]> {
  const daten = (await api("/users/me/calendarList", token, { minAccessRole: "reader", maxResults: "250" })) as {
    items?: { id?: string; summary?: string; summaryOverride?: string; timeZone?: string; accessRole?: string; deleted?: boolean }[];
  };
  return (daten.items ?? [])
    .filter((k) => k.id && !k.deleted)
    .map((k) => ({
      externalId: k.id!,
      name: (k.summaryOverride || k.summary || k.id!).slice(0, 80),
      timezone: k.timeZone ?? null,
      writable: k.accessRole === "owner" || k.accessRole === "writer",
    }));
}

type GEvent = {
  id?: string;
  status?: string;
  summary?: string;
  location?: string;
  transparency?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  creator?: { self?: boolean };
  organizer?: { self?: boolean };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/**
 * Termine im Fenster.
 *
 * BEWUSST OHNE syncToken: Google lehnt Anfragen ab, die syncToken zusammen mit
 * timeMin/timeMax/orderBy tragen. Ohne Fenster liefert Google mit
 * singleEvents=true die GESAMTE expandierte Historie — ein woechentliches
 * Standup seit fuenf Jahren sind 260 Zeilen, ein Arbeitskalender kommt auf
 * zweistellig viele Seiten. Der Fensterabruf ist hier der billigere UND der
 * einzige, der ins Zeitbudget passt: typisch eine Seite pro Kalender.
 */
export async function fetchGoogleEvents(
  token: string,
  calendarId: string,
  vonIso: string,
  bisIso: string,
): Promise<RohTermin[]> {
  const out: RohTermin[] = [];
  let pageToken: string | undefined;
  const MAX_SEITEN = 4;

  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const daten = (await api(`/calendars/${encodeURIComponent(calendarId)}/events`, token, {
      timeMin: `${vonIso}T00:00:00Z`,
      timeMax: `${bisIso}T23:59:59Z`,
      singleEvents: "true", // Serientermine ausrollen — sonst kaeme die RRULE roh
      orderBy: "startTime",
      maxResults: "250",
      showDeleted: "false",
      ...(pageToken ? { pageToken } : {}),
    })) as { items?: GEvent[]; nextPageToken?: string };

    for (const e of daten.items ?? []) {
      if (!e.id || e.status === "cancelled") continue;
      // Abgesagte Einladungen sind keine Verpflichtung.
      if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
      const start = e.start?.date ? { date: e.start.date } : e.start?.dateTime ? { dateTime: e.start.dateTime } : null;
      const ende = e.end?.date ? { date: e.end.date } : e.end?.dateTime ? { dateTime: e.end.dateTime } : null;
      if (!start || !ende) continue;
      out.push({
        externalId: e.id,
        title: e.summary ?? null,
        location: e.location ?? null,
        start,
        end: ende,
        // transparency:"transparent" heisst "belegt die Zeit nicht" —
        // Geburtstage, Feiertage. Als Abwesenheit taugt das nicht.
        busy: e.transparency !== "transparent",
        vomAthleten: Boolean(e.creator?.self || e.organizer?.self),
      });
    }

    pageToken = daten.nextPageToken;
    if (!pageToken) break;
    if (seite === MAX_SEITEN - 1) {
      console.warn(`Google-Kalender ${calendarId}: Abbruch nach ${MAX_SEITEN} Seiten — Rest nicht geholt.`);
    }
  }
  return out;
}
