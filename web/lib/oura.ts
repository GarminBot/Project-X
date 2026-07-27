// Oura Ring API v2 (OAuth 2.0) — https://cloud.ouraring.com/docs
// App anlegen: https://cloud.ouraring.com/oauth/applications (Redirect-URI unten).
//
// WICHTIG: Wie lib/garmin.ts und lib/whoop.ts nach bestem Wissen implementiert,
// aber UNGETESTET — kein eigener Oura-Entwickler-Zugang vorhanden. Vor
// produktivem Einsatz Endpunkte/Feldnamen gegen die aktuelle Oura-API-Doku
// prüfen.

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

const AUTHORIZE_URL = "https://cloud.ouraring.com/oauth/authorize";
const TOKEN_URL = "https://api.ouraring.com/oauth/token";
const API_BASE = "https://api.ouraring.com/v2";

import { todayIsoZurich } from "./time";

export function ouraAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.OURA_CLIENT_ID ?? "",
    redirect_uri: `${appUrl()}/api/connections/oura/callback`,
    response_type: "code",
    scope: "daily heartrate",
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type OuraTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Sekunden
};

export async function exchangeOuraCode(code: string): Promise<OuraTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.OURA_CLIENT_ID ?? "",
      client_secret: process.env.OURA_CLIENT_SECRET ?? "",
      code,
      redirect_uri: `${appUrl()}/api/connections/oura/callback`,
    }),
  });
  if (!res.ok) throw new Error(`Oura-Token-Austausch fehlgeschlagen: ${res.status}`);
  return res.json();
}

export async function refreshOuraToken(refreshToken: string): Promise<OuraTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.OURA_CLIENT_ID ?? "",
      client_secret: process.env.OURA_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) throw new Error(`Oura-Token-Refresh fehlgeschlagen: ${res.status}`);
  return res.json();
}

type OuraReadinessDay = { day: string; score?: number };
type OuraSleepDoc = { day: string; total_sleep_duration?: number; average_hrv?: number; average_heart_rate?: number; lowest_heart_rate?: number };

async function ouraGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Oura-Abruf fehlgeschlagen (${path}): ${res.status}`);
  return res.json();
}

export async function fetchOuraDailyMetrics(accessToken: string, sinceIso: string) {
  // Zurich statt UTC: sonst fragt der Sync zwischen Mitternacht und 02 Uhr
  // Sommerzeit den Vortag als Endedatum ab und laesst den heutigen Tag aus.
  const todayIso = todayIsoZurich();
  const [readiness, sleep] = await Promise.all([
    ouraGet<{ data: OuraReadinessDay[] }>(`/usercollection/daily_readiness?start_date=${sinceIso}&end_date=${todayIso}`, accessToken),
    ouraGet<{ data: OuraSleepDoc[] }>(`/usercollection/sleep?start_date=${sinceIso}&end_date=${todayIso}`, accessToken),
  ]);

  const sleepByDate = new Map(sleep.data.map((s) => [s.day, s]));

  return (readiness.data ?? []).map((r) => {
    const s = sleepByDate.get(r.day);
    return {
      date: r.day,
      sleepHours: s?.total_sleep_duration != null ? Math.round((s.total_sleep_duration / 3600) * 10) / 10 : null,
      restingHr: s?.lowest_heart_rate != null ? Math.round(s.lowest_heart_rate) : s?.average_heart_rate != null ? Math.round(s.average_heart_rate) : null,
      hrv: s?.average_hrv ?? null,
      bodyBattery: r.score ?? null,
    };
  });
}
