// WHOOP API v1 (OAuth 2.0) — https://developer.whoop.com
// App anlegen: https://developer-dashboard.whoop.com (Redirect-URI unten).
//
// WICHTIG: Wie lib/garmin.ts ist diese Datei nach bestem Wissen implementiert,
// aber UNGETESTET — ich habe keinen eigenen WHOOP-Entwickler-Zugang. Vor
// produktivem Einsatz die Endpunkt-URLs und Feldnamen gegen die aktuelle
// WHOOP-API-Dokumentation prüfen.

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

const AUTHORIZE_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v1";

export function whoopAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.WHOOP_CLIENT_ID ?? "",
    redirect_uri: `${appUrl()}/api/connections/whoop/callback`,
    response_type: "code",
    scope: "offline read:recovery read:sleep read:cycles read:profile",
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type WhoopTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Sekunden
};

export async function exchangeWhoopCode(code: string): Promise<WhoopTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.WHOOP_CLIENT_ID ?? "",
      client_secret: process.env.WHOOP_CLIENT_SECRET ?? "",
      code,
      redirect_uri: `${appUrl()}/api/connections/whoop/callback`,
    }),
  });
  if (!res.ok) throw new Error(`WHOOP-Token-Austausch fehlgeschlagen: ${res.status}`);
  return res.json();
}

export async function refreshWhoopToken(refreshToken: string): Promise<WhoopTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.WHOOP_CLIENT_ID ?? "",
      client_secret: process.env.WHOOP_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      scope: "offline read:recovery read:sleep read:cycles read:profile",
    }),
  });
  if (!res.ok) throw new Error(`WHOOP-Token-Refresh fehlgeschlagen: ${res.status}`);
  return res.json();
}

type WhoopRecoveryRecord = {
  created_at: string; // ISO-Zeitstempel
  score?: { recovery_score?: number; hrv_rmssd_milli?: number; resting_heart_rate?: number };
};

type WhoopSleepRecord = {
  start: string; // ISO
  score?: { stage_summary?: { total_in_bed_time_milli?: number }; sleep_performance_percentage?: number };
};

async function whoopGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`WHOOP-Abruf fehlgeschlagen (${path}): ${res.status}`);
  return res.json();
}

// Kombiniert Recovery (HRV, Ruhepuls, Recovery-Score als Body-Battery-Analog)
// und Schlafdauer zu denselben Tages-Zeilen wie Garmin/Oura, damit
// lib/repo.ts upsertHealthMetrics() das einheitlich speichern kann.
export async function fetchWhoopDailyMetrics(accessToken: string, sinceIso: string) {
  const [recovery, sleep] = await Promise.all([
    whoopGet<{ records: WhoopRecoveryRecord[] }>(`/recovery?start=${sinceIso}T00:00:00.000Z&limit=25`, accessToken),
    whoopGet<{ records: WhoopSleepRecord[] }>(`/activity/sleep?start=${sinceIso}T00:00:00.000Z&limit=25`, accessToken),
  ]);

  const sleepByDate = new Map<string, number>();
  for (const s of sleep.records ?? []) {
    const date = s.start?.slice(0, 10);
    const ms = s.score?.stage_summary?.total_in_bed_time_milli;
    if (date && ms) sleepByDate.set(date, Math.round((ms / 3_600_000) * 10) / 10);
  }

  return (recovery.records ?? [])
    .map((r) => {
      const date = r.created_at?.slice(0, 10);
      if (!date) return null;
      return {
        date,
        sleepHours: sleepByDate.get(date) ?? null,
        restingHr: r.score?.resting_heart_rate ? Math.round(r.score.resting_heart_rate) : null,
        hrv: r.score?.hrv_rmssd_milli ?? null,
        bodyBattery: r.score?.recovery_score != null ? Math.round(r.score.recovery_score) : null,
      };
    })
    .filter((r): r is { date: string; sleepHours: number | null; restingHr: number | null; hrv: number | null; bodyBattery: number | null } => r !== null);
}
