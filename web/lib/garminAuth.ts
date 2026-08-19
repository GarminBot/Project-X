// Eigenständige Reimplementierung des Garmin-SSO-Login-Handshakes für Konten
// mit aktivierter 2FA/MFA. garmin-connect-sdk deckt MFA zwar ab, aber nur
// über einen synchronen mfaCode-Callback innerhalb EINES blockierenden
// login()-Aufrufs (LoginOptions.mfaCode?: string | (() => Promise<string> |
// string)) — das passt nicht zu einer zustandslosen Web-App: zwischen
// "Passwort abschicken" und "Code eingeben" liegt ein echter Seitenwechsel
// (der Nutzer tippt den Code erst ein, nachdem er ihn z.B. per SMS/E-Mail
// bekommen hat), also zwei komplett getrennte Server-Action-Aufrufe ohne
// gemeinsamen Prozessspeicher — auf Vercel sowieso unmöglich, da jede
// Invocation ein eigener kurzlebiger Prozess ist.
//
// Direkt aus garmin-connect-sdks kompiliertem dist/index.js gelesen
// (AuthService#login/#extractTicketOrHandleMfa/#exchangeTicket — keine davon
// bzw. AuthService selbst ist vom Paket exportiert): der komplette Login ist
// technisch nur eine Folge von drei schnellen, unabhängigen HTTP-Requests:
//   1. POST .../mobile/api/login (Benutzername/Passwort) -> entweder direkt
//      ein Ticket (kein MFA) ODER ein "MFA erforderlich"-Signal + Session-
//      Cookies, die Schritt 2 braucht.
//   2. POST .../mobile/api/mfa/verifyCode (Code + dieselben Cookies) -> Ticket.
//   3. POST diauth.../oauth/token (Ticket, Client-ID-Liste durchprobiert) ->
//      die eigentlichen GarminTokens.
// Dieses Modul repliziert exakt dieselben Requests/Header/Bodies/Fehlerfälle,
// aber als zwei unabhängig aufrufbare Funktionen (startGarminLogin/
// completeGarminMfa), damit dazwischen ein echter Seitenwechsel liegen kann.
// Der Zwischenzustand (Cookies + mfaMethod) wird vom Aufrufer (garminConnect.ts)
// verschlüsselt in einem kurzlebigen Cookie zwischengelagert — das Garmin-
// Passwort selbst existiert nur innerhalb von startGarminLogin und wird
// nirgends zwischengespeichert, exakt wie beim bisherigen Nicht-MFA-Login.
//
// Undokumentiertes/unexportiertes SDK-internes Verhalten, hier von Hand
// nachgebaut — kann bei einem SDK-Update abweichen. Bei Fehlern zuerst
// node_modules/garmin-connect-sdk/dist/index.js (AuthService) gegen dieses
// Modul diffen.

import {
  GarminAuthError,
  GarminBotChallengeError,
  GarminRateLimitError,
  GarminRequestError,
  type GarminTokens,
} from "garmin-connect-sdk";
import { tokenFetch } from "./anbieterFetch";

const SSO_BASE_URL = "https://sso.garmin.com";
const DI_AUTH_BASE_URL = "https://diauth.garmin.com";
const SSO_CLIENT_ID = "GCM_IOS_DARK";
const MOBILE_SERVICE_URL = "https://mobile.integration.garmin.com/gcm/ios";
const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const DI_GRANT_TYPE = "https://connectapi.garmin.com/di-oauth2-service/oauth/grant/service_ticket";
const DI_CLIENT_IDS = [
  "GARMIN_CONNECT_MOBILE_ANDROID_DI_2025Q2",
  "GARMIN_CONNECT_MOBILE_ANDROID_DI_2024Q4",
  "GARMIN_CONNECT_MOBILE_ANDROID_DI",
  "GARMIN_CONNECT_MOBILE_IOS_DI",
];

export type GarminMfaPending = { cookies: string; mfaMethod: string };
export type GarminLoginStart = { status: "ok"; tokens: GarminTokens } | { status: "mfa_required"; pending: GarminMfaPending };

type JsonObject = Record<string, unknown>;

function firstString(payload: JsonObject, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

function objectValue(payload: JsonObject, key: string): JsonObject | undefined {
  const value = payload[key];
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

async function readJsonObject(response: Response): Promise<JsonObject> {
  try {
    const payload = await response.json();
    return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as JsonObject) : {};
  } catch {
    return {};
  }
}

async function readRequiredJsonObject(response: Response, endpoint: string): Promise<JsonObject> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new GarminRequestError({
      message: `Garmin ${endpoint} returned a non-JSON response.`,
      statusCode: response.status,
      endpoint,
      cause: error,
    });
  }
  if (payload && typeof payload === "object" && !Array.isArray(payload)) return payload as JsonObject;
  throw new GarminRequestError({
    message: `Garmin ${endpoint} returned an unexpected response payload.`,
    statusCode: response.status,
    endpoint,
  });
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const dateMs = Date.parse(value);
  if (!Number.isFinite(dateMs)) return undefined;
  return Math.max(0, dateMs - Date.now());
}

function rateLimit(response: Response, endpoint: string): GarminRateLimitError {
  return new GarminRateLimitError({
    message: "Garmin rate limit exceeded.",
    statusCode: response.status,
    endpoint,
    retryAfterMs: parseRetryAfter(response.headers.get("retry-after")),
  });
}

function botChallenge(statusCode: number, endpoint: string): GarminBotChallengeError {
  return new GarminBotChallengeError({
    message: "Garmin login was blocked by a bot challenge. Try again later or from a trusted network.",
    statusCode,
    endpoint,
  });
}

function authErrorFromLoginPayload(
  payload: JsonObject,
  statusCode?: number,
): GarminAuthError | GarminRateLimitError | GarminBotChallengeError | undefined {
  const responseStatus = objectValue(payload, "responseStatus");
  const responseType = typeof responseStatus?.type === "string" ? responseStatus.type : undefined;
  const error = objectValue(payload, "error");
  const rawErrorCode = error?.["status-code"];
  const errorCode = typeof rawErrorCode === "string" || typeof rawErrorCode === "number" ? String(rawErrorCode) : undefined;

  if (responseType === "INVALID_USERNAME_PASSWORD") {
    return new GarminAuthError({ message: "Garmin login failed. Check credentials.", statusCode, endpoint: "/mobile/api/login" });
  }
  if (responseType === "RATE_LIMITED" || errorCode === "429") {
    return new GarminRateLimitError({ message: "Garmin rate limit exceeded.", statusCode: statusCode ?? 429, endpoint: "/mobile/api/login" });
  }
  if (responseType === "CAPTCHA_REQUIRED") {
    return botChallenge(statusCode ?? 403, "/mobile/api/login");
  }
  if (responseType === "ACCOUNT_LOCKED") {
    return new GarminAuthError({
      message: "Garmin account is locked or requires action in Garmin Connect.",
      statusCode,
      endpoint: "/mobile/api/login",
    });
  }
  return undefined;
}

function cookieHeader(headers: Headers): string | undefined {
  const setCookies = headers.getSetCookie?.() ?? [];
  const cookieParts = new Set(
    setCookies.map((cookie) => cookie.split(";")[0]).filter((cookie): cookie is string => typeof cookie === "string" && cookie.length > 0),
  );
  const singleCookie = headers.get("set-cookie")?.split(";")[0];
  if (singleCookie) cookieParts.add(singleCookie);
  return cookieParts.size > 0 ? [...cookieParts].join("; ") : undefined;
}

function buildBasicAuth(clientId: string): string {
  return `Basic ${Buffer.from(`${clientId}:`).toString("base64")}`;
}

function decodeJwtPayload(token: string): Record<string, unknown> | undefined {
  try {
    const [, payload] = token.split(".");
    if (!payload) return undefined;
    const padded = payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=");
    return JSON.parse(Buffer.from(padded, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
}

function extractJwtExpiry(token: string): string | undefined {
  const payload = decodeJwtPayload(token);
  const exp = typeof payload?.exp === "number" ? payload.exp : undefined;
  return exp ? new Date(exp * 1000).toISOString() : undefined;
}

function extractClientId(token: string | undefined): string | undefined {
  if (!token) return undefined;
  const payload = decodeJwtPayload(token);
  const clientId = payload?.client_id;
  return typeof clientId === "string" && clientId.length > 0 ? clientId : undefined;
}

function normalizeTokenResponse(payload: JsonObject, existingClientId?: string): GarminTokens {
  const accessToken = payload.access_token;
  const refreshToken = payload.refresh_token;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new GarminAuthError({ message: "Garmin token response was missing required tokens." });
  }
  const now = Date.now();
  const jwtExpiresAt = extractJwtExpiry(accessToken);
  const accessExpiresIn = typeof payload.expires_in === "number" ? payload.expires_in : 3600;
  const refreshExpiresIn = typeof payload.refresh_token_expires_in === "number" ? payload.refresh_token_expires_in : undefined;
  return {
    accessToken,
    refreshToken,
    accessTokenExpiresAt: jwtExpiresAt ?? new Date(now + accessExpiresIn * 1000).toISOString(),
    refreshTokenExpiresAt: refreshExpiresIn ? new Date(now + refreshExpiresIn * 1000).toISOString() : undefined,
    tokenType: typeof payload.token_type === "string" ? payload.token_type : undefined,
    scope: typeof payload.scope === "string" ? payload.scope : undefined,
    displayName:
      typeof payload.displayName === "string" ? payload.displayName : typeof payload.display_name === "string" ? payload.display_name : undefined,
    clientId: existingClientId ?? extractClientId(accessToken) ?? DI_CLIENT_IDS[0],
  };
}

async function exchangeTicket(ticket: string): Promise<GarminTokens> {
  for (const clientId of DI_CLIENT_IDS) {
    const response = await tokenFetch(`${DI_AUTH_BASE_URL}/di-oauth2-service/oauth/token`, {
      method: "POST",
      headers: {
        authorization: buildBasicAuth(clientId),
        accept: "application/json,text/html;q=0.9,*/*;q=0.8",
        "content-type": "application/x-www-form-urlencoded",
        "cache-control": "no-cache",
      },
      body: new URLSearchParams({
        client_id: clientId,
        service_ticket: ticket,
        grant_type: DI_GRANT_TYPE,
        service_url: MOBILE_SERVICE_URL,
      }),
    });
    if (response.status === 429) throw rateLimit(response, "/di-oauth2-service/oauth/token");
    if (!response.ok) continue;
    try {
      const payload = (await response.json()) as JsonObject;
      return normalizeTokenResponse(payload, extractClientId(typeof payload.access_token === "string" ? payload.access_token : undefined) ?? clientId);
    } catch {
      continue;
    }
  }
  throw new GarminAuthError({
    message: "Garmin OAuth exchange failed for all mobile DI client ids.",
    endpoint: "/di-oauth2-service/oauth/token",
  });
}

// Schritt 1: Benutzername/Passwort. Liefert entweder direkt Tokens (Konto
// ohne 2FA — bisheriges Verhalten unverändert) oder den Zwischenzustand für
// Schritt 2 (Konto mit 2FA). Wirft eine der GarminAuthError/RateLimit/
// BotChallenge/RequestError-Varianten bei einem echten Fehlschlag.
export async function startGarminLogin(email: string, password: string): Promise<GarminLoginStart> {
  const loginUrl = new URL(`${SSO_BASE_URL}/mobile/api/login`);
  loginUrl.search = new URLSearchParams({ clientId: SSO_CLIENT_ID, locale: "en-US", service: MOBILE_SERVICE_URL }).toString();

  const loginResponse = await tokenFetch(loginUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/plain, */*",
      origin: SSO_BASE_URL,
      "user-agent": MOBILE_USER_AGENT,
    },
    body: JSON.stringify({ username: email, password, rememberMe: true, captchaToken: "" }),
  });

  if (loginResponse.status === 429) throw rateLimit(loginResponse, "/mobile/api/login");
  if (loginResponse.status === 403) throw botChallenge(loginResponse.status, "/mobile/api/login");
  if (loginResponse.status === 401) {
    throw new GarminAuthError({ message: "Garmin login failed. Check credentials.", statusCode: loginResponse.status, endpoint: "/mobile/api/login" });
  }
  if (loginResponse.status >= 500) {
    throw new GarminRequestError({ message: "Garmin login service is unavailable.", statusCode: loginResponse.status, endpoint: "/mobile/api/login" });
  }
  if (!loginResponse.ok) {
    const errorPayload = await readJsonObject(loginResponse);
    const mappedError = authErrorFromLoginPayload(errorPayload, loginResponse.status);
    if (mappedError) throw mappedError;
    throw new GarminRequestError({
      message: `Garmin request failed (${loginResponse.status} ${loginResponse.statusText}).`,
      statusCode: loginResponse.status,
      endpoint: "/mobile/api/login",
    });
  }

  const payload = await readRequiredJsonObject(loginResponse, "/mobile/api/login");
  const ticket = firstString(payload, ["serviceTicketId", "ticket", "serviceTicket", "oauth_token"]);
  if (ticket) {
    return { status: "ok", tokens: await exchangeTicket(ticket) };
  }

  const mappedError = authErrorFromLoginPayload(payload);
  if (mappedError) throw mappedError;

  const responseStatus = objectValue(payload, "responseStatus");
  const responseType = typeof responseStatus?.type === "string" ? responseStatus.type : undefined;
  const mfaRequired =
    payload.mfaRequired === true ||
    payload.mfa_required === true ||
    payload.status === "MFA_REQUIRED" ||
    payload.status === "MFA" ||
    responseType === "MFA_REQUIRED" ||
    responseType === "MFA";
  if (!mfaRequired) {
    throw new GarminAuthError({ message: "Garmin login did not return a service ticket.", endpoint: "/mobile/api/login" });
  }

  const cookies = cookieHeader(loginResponse.headers);
  if (!cookies) {
    throw new GarminAuthError({ message: "Garmin MFA challenge did not include a session cookie.", endpoint: "/mobile/api/login" });
  }
  const mfaMethod = objectValue(payload, "customerMfaInfo")?.mfaLastMethodUsed;
  return { status: "mfa_required", pending: { cookies, mfaMethod: typeof mfaMethod === "string" ? mfaMethod : "email" } };
}

// Schritt 2 (nur bei 2FA): der vom Nutzer eingegebene Code + die aus Schritt
// 1 aufbewahrten Session-Cookies. Bei Erfolg direkt weiter zu Schritt 3
// (Ticket-Tausch) — der Aufrufer bekommt fertige GarminTokens zum Speichern.
export async function completeGarminMfa(pending: GarminMfaPending, code: string): Promise<GarminTokens> {
  const mfaUrl = new URL(`${SSO_BASE_URL}/mobile/api/mfa/verifyCode`);
  mfaUrl.search = new URLSearchParams({ clientId: SSO_CLIENT_ID, locale: "en-US", service: MOBILE_SERVICE_URL }).toString();

  const response = await tokenFetch(mfaUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/plain, */*",
      origin: SSO_BASE_URL,
      "user-agent": MOBILE_USER_AGENT,
      cookie: pending.cookies,
    },
    body: JSON.stringify({
      mfaMethod: pending.mfaMethod,
      mfaVerificationCode: code,
      rememberMyBrowser: true,
      reconsentList: [],
      mfaSetup: false,
    }),
  });

  if (!response.ok) {
    throw new GarminAuthError({
      message: `Garmin MFA verification failed (${response.status}).`,
      statusCode: response.status,
      endpoint: "/mobile/api/mfa/verifyCode",
    });
  }

  const payload = await readRequiredJsonObject(response, "/mobile/api/mfa/verifyCode");
  const verifiedTicket = firstString(payload, ["serviceTicketId", "ticket", "serviceTicket", "oauth_token"]);
  if (!verifiedTicket) {
    throw new GarminAuthError({ message: "Garmin MFA did not return a ticket.", endpoint: "/mobile/api/mfa/verifyCode" });
  }
  return exchangeTicket(verifiedTicket);
}
