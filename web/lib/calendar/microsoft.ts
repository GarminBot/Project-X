// Outlook / Microsoft 365 — Microsoft Graph, reines REST + OAuth2.
//
// WAS DER BETREIBER WISSEN MUSS: Bei einem GESCHAEFTSKONTO entscheidet die
// Richtlinie des Arbeitgebers, ob ein Angestellter die Freigabe selbst erteilen
// darf. Ist Nutzerzustimmung im Tenant abgeschaltet — seit einiger Zeit der
// Standard in bestehenden Mandanten — erscheint "Genehmigung erforderlich" und
// die IT muss zustimmen. Daran kann diese App nichts aendern; es steht deshalb
// so in der Oberflaeche, statt es als Fehler aussehen zu lassen.
// Private Konten (outlook.com, hotmail.com) sind davon nicht betroffen.

import type { RohTermin } from "./normalize";
import { anbieterFetch, tokenFetch } from "../anbieterFetch";
import { tokenFehlerText } from "../oauthFehler";

export class MicrosoftCalendarError extends Error {}

const TENANT = process.env.MICROSOFT_TENANT || "common";
const AUTH = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/authorize`;
const TOKEN = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`;
const GRAPH = "https://graph.microsoft.com/v1.0";

// offline_access ist Pflicht fuer ein Refresh-Token. Calendars.Read reicht zum
// Lesen; das Schreiben braucht Calendars.ReadWrite und kommt erst dazu, wenn
// der Athlet einen Schreibkalender waehlt — kleinstmoegliches Recht zuerst.
export const MS_SCOPE_LESEN = "offline_access Calendars.Read";

export function microsoftAuthorizeUrl(state: string, redirectUri: string): string {
  const p = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: MS_SCOPE_LESEN,
    state,
    response_mode: "query",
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
    // Microsoft nennt die Ursache im Rumpf (AADSTS…) — sie hier wegzuwerfen
    // liess den Betreiber vor "fehlgeschlagen (401)" stehen, waehrend die
    // Antwort "Invalid client secret provided" enthielt. Der Helfer uebersetzt
    // die bekannten Codes und reicht sonst wenigstens die Kennung durch.
    // Der Zustimmungsfall bleibt vorn: "consent" steht auch in Rueckmeldungen
    // ohne AADSTS-Nummer, und die Handlung ist eine ganz andere.
    if (text.includes("consent") && !/AADSTS(?!65001)d+/.test(text)) {
      throw new MicrosoftCalendarError(
        "Microsoft hat die Freigabe nicht erteilt. Bei einem Geschäftskonto muss ggf. die IT-Abteilung zustimmen.",
      );
    }
    throw new MicrosoftCalendarError(tokenFehlerText("Microsoft", res.status, text));
  }
  return JSON.parse(text) as TokenAntwort;
}

export function exchangeMicrosoftCode(code: string, redirectUri: string) {
  return tokenAnfrage({
    code,
    client_id: process.env.MICROSOFT_CLIENT_ID ?? "",
    client_secret: process.env.MICROSOFT_CLIENT_SECRET ?? "",
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    scope: MS_SCOPE_LESEN,
  });
}

export function refreshMicrosoftToken(refreshToken: string) {
  return tokenAnfrage({
    refresh_token: refreshToken,
    client_id: process.env.MICROSOFT_CLIENT_ID ?? "",
    client_secret: process.env.MICROSOFT_CLIENT_SECRET ?? "",
    grant_type: "refresh_token",
    scope: MS_SCOPE_LESEN,
  });
}

async function graph(pfad: string, token: string, opts: { query?: Record<string, string>; zeitzone?: string } = {}): Promise<unknown> {
  const url = pfad.startsWith("http") ? new URL(pfad) : new URL(`${GRAPH}${pfad}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const res = await anbieterFetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      // Ohne diesen Header liefert Graph die Zeiten in UTC. Mit ihm kommen sie
      // bereits in der Zeitzone des Athleten — eine Umrechnung weniger, die
      // schiefgehen kann.
      ...(opts.zeitzone ? { Prefer: `outlook.timezone="${opts.zeitzone}"` } : {}),
    },
  });
  if (res.status === 401) throw new MicrosoftCalendarError("Microsoft-Zugang abgelaufen — bitte neu verbinden.");
  if (res.status === 403) throw new MicrosoftCalendarError("Microsoft verweigert den Zugriff (fehlende Freigabe).");
  if (!res.ok) throw new MicrosoftCalendarError(`Microsoft antwortete mit Fehler ${res.status}.`);
  return res.json();
}

export type MsKalender = { externalId: string; name: string; timezone: string | null; writable: boolean };

export async function listMicrosoftCalendars(token: string): Promise<MsKalender[]> {
  const daten = (await graph("/me/calendars", token, { query: { $top: "100" } })) as {
    value?: { id?: string; name?: string; canEdit?: boolean }[];
  };
  return (daten.value ?? [])
    .filter((k) => k.id)
    .map((k) => ({
      externalId: k.id!,
      name: (k.name || "Kalender").slice(0, 80),
      timezone: null, // Graph liefert die Zone pro Termin, nicht pro Kalender.
      writable: k.canEdit === true,
    }));
}

type MsEvent = {
  id?: string;
  subject?: string;
  location?: { displayName?: string };
  isAllDay?: boolean;
  isCancelled?: boolean;
  showAs?: string;
  start?: { dateTime?: string; timeZone?: string };
  end?: { dateTime?: string; timeZone?: string };
  organizer?: { emailAddress?: { address?: string } };
  responseStatus?: { response?: string };
};

/**
 * Termine im Fenster.
 *
 * ZWINGEND `calendarView`, nicht `/events`: nur calendarView rollt Serien aus.
 * Ueber `/events` kaeme eine woechentliche Besprechung als EIN Eintrag mit
 * einer Wiederholungsregel zurueck — und damit stuende im Kalenderblock genau
 * einmal etwas, wo in Wahrheit jede Woche etwas steht.
 */
export async function fetchMicrosoftEvents(
  token: string,
  calendarId: string,
  vonIso: string,
  bisIso: string,
  zeitzone: string,
  eigeneAdresse: string | null,
): Promise<RohTermin[]> {
  const out: RohTermin[] = [];
  let next: string | undefined;
  const MAX_SEITEN = 4;

  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const daten = (await graph(
      next ?? `/me/calendars/${encodeURIComponent(calendarId)}/calendarView`,
      token,
      next
        ? { zeitzone }
        : {
            zeitzone,
            query: {
              startDateTime: `${vonIso}T00:00:00`,
              endDateTime: `${bisIso}T23:59:59`,
              $select: "id,subject,location,start,end,isAllDay,showAs,isCancelled,organizer,responseStatus",
              $top: "250",
            },
          },
    )) as { value?: MsEvent[]; "@odata.nextLink"?: string };

    for (const e of daten.value ?? []) {
      if (!e.id || e.isCancelled) continue;
      // Abgelehnte Einladungen sind keine Verpflichtung.
      if (e.responseStatus?.response === "declined") continue;
      if (!e.start?.dateTime || !e.end?.dateTime) continue;

      // Graph liefert die Zeit OHNE Zonen-Suffix, dafuer mit timeZone-Feld.
      // Wegen des Prefer-Headers ist das die Zone des Athleten — an den
      // Zeitstempel gehaengt, damit normalize sie korrekt liest.
      const alsIso = (dt: string) => (dt.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(dt) ? dt : `${dt}Z`);

      out.push({
        externalId: e.id,
        title: e.subject ?? null,
        location: e.location?.displayName ?? null,
        // Ganztaegig meldet Graph ueber isAllDay; Start/Ende liegen dann auf
        // Mitternacht, das Ende EXKLUSIV wie bei Google — normalize begradigt.
        start: e.isAllDay ? { date: e.start.dateTime.slice(0, 10) } : { dateTime: alsIso(e.start.dateTime) },
        end: e.isAllDay ? { date: e.end.dateTime.slice(0, 10) } : { dateTime: alsIso(e.end.dateTime) },
        // busy/oof/tentative belegen die Zeit, free nicht.
        busy: e.showAs !== "free",
        vomAthleten: Boolean(
          eigeneAdresse && e.organizer?.emailAddress?.address?.toLowerCase() === eigeneAdresse.toLowerCase(),
        ),
      });
    }

    next = daten["@odata.nextLink"];
    if (!next) break;
    if (seite === MAX_SEITEN - 1) {
      console.warn(`Microsoft-Kalender ${calendarId}: Abbruch nach ${MAX_SEITEN} Seiten.`);
    }
  }
  return out;
}

/** Die eigene Mailadresse — nur damit ist "vom Athleten selbst" entscheidbar. */
export async function microsoftEigeneAdresse(token: string): Promise<string | null> {
  try {
    const me = (await graph("/me", token, { query: { $select: "mail,userPrincipalName" } })) as {
      mail?: string;
      userPrincipalName?: string;
    };
    return me.mail || me.userPrincipalName || null;
  } catch {
    // Nicht kritisch: ohne Adresse gilt kein Termin als "selbst angelegt",
    // also erscheint auch kein Titel. Der sichere Fehler.
    return null;
  }
}
