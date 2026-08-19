// Garmin Connect Developer Program — OAuth 2.0 mit PKCE.
//
// WICHTIG: Diese Datei ist vollständig implementiert, aber UNGETESTET — der
// Zugang erfordert eine von Garmin genehmigte Bewerbung
// (https://developer.garmin.com/gc-developer-program/), die ich nicht
// stellvertretend abschliessen kann. Die Endpunkt-URLs unten entsprechen dem
// Stand von Garmins OAuth2/PKCE-Migration; bei Freigabe unbedingt gegen die
// dann im Garmin-Entwicklerportal angezeigte aktuelle Dokumentation prüfen,
// bevor produktiv genutzt wird — Garmin kann Endpunkte ändern.

import { randomBytes, createHash } from "node:crypto";
import { anbieterFetch, tokenFetch } from "./anbieterFetch";

const AUTHORIZE_URL = "https://connect.garmin.com/oauth2Confirm";
const TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
const API_BASE = "https://apis.garmin.com";

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function garminAuthorizeUrl(state: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GARMIN_CLIENT_ID ?? "",
    response_type: "code",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    redirect_uri: `${appUrl()}/api/connections/garmin/callback`,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type GarminTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Sekunden
  token_type: string;
};

export async function exchangeGarminCode(code: string, codeVerifier: string): Promise<GarminTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.GARMIN_CLIENT_ID ?? "",
      client_secret: process.env.GARMIN_CLIENT_SECRET ?? "",
      code,
      code_verifier: codeVerifier,
      redirect_uri: `${appUrl()}/api/connections/garmin/callback`,
    }),
  });
  if (!res.ok) throw new Error(`Garmin-Token-Austausch fehlgeschlagen: ${res.status}`);
  return res.json();
}

export async function refreshGarminToken(refreshToken: string): Promise<GarminTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.GARMIN_CLIENT_ID ?? "",
      client_secret: process.env.GARMIN_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) throw new Error(`Garmin-Token-Refresh fehlgeschlagen: ${res.status}`);
  return res.json();
}

// Health-API-Beispielabruf (Schlaf/HRV/Ruhepuls) — Endpunkt-Pfad bei Freigabe
// gegen Garmins Health API Dokumentation verifizieren.
export async function fetchGarminDailySummaries(accessToken: string, uploadStartTimeInSeconds: number) {
  const res = await anbieterFetch(
    `${API_BASE}/wellness-api/rest/dailies?uploadStartTimeInSeconds=${uploadStartTimeInSeconds}&uploadEndTimeInSeconds=${Math.floor(Date.now() / 1000)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`Garmin-Wellness-Abruf fehlgeschlagen: ${res.status}`);
  return res.json();
}
