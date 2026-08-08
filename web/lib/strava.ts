// Strava OAuth + Aktivitäten-Sync (API v3, https://developers.strava.com).
// App anlegen: https://www.strava.com/settings/api — Callback-Domain muss
// APP_URL entsprechen (lokal: localhost).

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

export function stravaAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID ?? "",
    redirect_uri: `${appUrl()}/api/connections/strava/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: "read,activity:read_all",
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

export async function exchangeStravaCode(code: string): Promise<StravaTokenResponse> {
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Strava-Token-Austausch fehlgeschlagen: ${res.status}`);
  return res.json();
}

export async function refreshStravaToken(refreshToken: string): Promise<StravaTokenResponse> {
  const res = await fetch("https://www.strava.com/oauth/token", {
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
  average_heartrate?: number;
};

const TYPE_MAP: Record<string, string> = {
  Run: "Lauf",
  TrailRun: "Lauf",
  Ride: "Rad",
  VirtualRide: "Rad",
  MountainBikeRide: "Rad",
  WeightTraining: "Kraft",
  Workout: "Kraft",
};

// Strava deckelt eine Seite auf 200; 100 ist der uebliche, ressourcenschonende
// Wert. Der Rueckblick betraegt 90 Tage — wer haeufig trainiert, hat darin
// deutlich mehr als eine Seite.
const SEITENGROESSE = 100;
// Sicherheitsnetz gegen eine Endlosschleife, falls Strava wider Erwarten immer
// volle Seiten liefert. 20 Seiten = 2000 Einheiten in 90 Tagen, unerreichbar.
const MAX_SEITEN = 20;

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
    const res = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?after=${afterUnix}&per_page=${SEITENGROESSE}&page=${seite}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw new Error(`Strava-Aktivitäten-Abruf fehlgeschlagen: ${res.status}`);
    const teil = (await res.json()) as StravaActivity[];
    raw.push(...teil);
    // Eine nicht volle Seite ist die letzte.
    if (teil.length < SEITENGROESSE) break;
    if (seite === MAX_SEITEN) {
      console.warn(`Strava: Abbruch nach ${MAX_SEITEN} Seiten (${raw.length} Einheiten) — Rest wird nicht geholt.`);
    }
  }

  return raw.map((a) => {
    const distanceKm = a.distance / 1000;
    const durationMin = a.moving_time / 60;
    return {
      externalId: String(a.id),
      date: a.start_date_local.slice(0, 10),
      title: a.name,
      type: TYPE_MAP[a.type] ?? "Sonstiges",
      distanceKm: Math.round(distanceKm * 100) / 100,
      durationMin: Math.round(durationMin),
      avgHr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
      avgPaceMinPerKm: distanceKm > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : null,
      source: "Strava" as const,
    };
  });
}
