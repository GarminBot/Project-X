// Die OAuth-Endpunkte des MCP als Funktionen von Request nach Response.
//
// Die Routen unter app/ rufen nur diese Funktionen — so laufen die Tests
// gegen genau den Code, der in Produktion antwortet, ohne Next-Server.

import { publicAppUrl } from "../appUrl";
import { MCP_REGISTRIERUNG_REGEL, MCP_TOKEN_REGEL, ipAus, pruefeUndZaehle } from "../rateLimit";
import {
  KEIN_SPEICHER,
  clientZugang,
  jsonAntwort,
  leseFelder,
  mcpAdressen,
  oauthFehler,
  pruefeRegistrierung,
  schutzMetadaten,
  scopeText,
  serverMetadaten,
  MCP_SCOPES,
} from "./oauth";
import { clientDarf, erneuere, holeClient, loeseCodeEin, mcpTabellenFehlen, registriereClient, widerrufeToken } from "./oauthRepo";

/** Die Adressen aus APP_URL — dieselbe Quelle wie jeder andere Link der App. */
export function adressen() {
  return mcpAdressen(publicAppUrl());
}

/** RFC 9728 — oeffentlich, eine Stunde zwischenspeicherbar. */
export function schutzMetadatenAntwort(): Response {
  return jsonAntwort(schutzMetadaten(adressen()), 200, { "Cache-Control": "public, max-age=3600" });
}

/** RFC 8414 — oeffentlich, eine Stunde zwischenspeicherbar. */
export function serverMetadatenAntwort(): Response {
  return jsonAntwort(serverMetadaten(adressen()), 200, { "Cache-Control": "public, max-age=3600" });
}

function ausfall(err: unknown, wo: string): Response {
  // Fehlt die Migration, sagen wir es ehrlich — als 503, nicht als 500, damit
  // die App es spaeter erneut versucht.
  if (mcpTabellenFehlen(err)) {
    console.error(`[MCP] ${wo}: Tabellen fehlen (Migration 0121 nicht angewendet).`);
    return oauthFehler(503, "temporarily_unavailable", "Der MCP wird gerade eingerichtet.");
  }
  console.error(`[MCP] ${wo} fehlgeschlagen:`, err);
  return oauthFehler(500, "server_error", "Interner Fehler.");
}

/** RFC 7591: eine KI-App registriert sich. */
export async function registrierungsAntwort(req: Request): Promise<Response> {
  const limit = await pruefeUndZaehle("mcp-registrierung", ipAus(req), MCP_REGISTRIERUNG_REGEL);
  if (!limit.erlaubt) return oauthFehler(429, "slow_down", "Zu viele Registrierungen.", { "Retry-After": String(limit.sperreSekunden) });
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 20_000) return oauthFehler(400, "invalid_client_metadata", "Anfrage zu gross.");
    body = JSON.parse(text);
  } catch {
    return oauthFehler(400, "invalid_client_metadata", "Erwartet JSON.");
  }
  const g = pruefeRegistrierung(body);
  if (!g.ok) return oauthFehler(400, g.fehler, g.beschreibung);
  try {
    const r = await registriereClient(g.antrag);
    return jsonAntwort(
      {
        client_id: r.clientId,
        client_id_issued_at: Math.floor(r.ausgestelltAm.getTime() / 1000),
        ...(r.secret ? { client_secret: r.secret, client_secret_expires_at: 0 } : {}),
        client_name: g.antrag.name,
        redirect_uris: g.antrag.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: g.antrag.authMethode,
        scope: MCP_SCOPES.join(" "),
        ...(g.antrag.clientUri ? { client_uri: g.antrag.clientUri } : {}),
      },
      201,
      KEIN_SPEICHER,
    );
  } catch (err) {
    return ausfall(err, "Registrierung");
  }
}

/** Der Token-Endpunkt: Code einloesen oder Erneuerungs-Token wechseln. */
export async function tokenAntwort(req: Request): Promise<Response> {
  const felder = await leseFelder(req);
  const zugang = clientZugang(req, felder);
  const grant = felder.get("grant_type");
  if (!zugang.clientId) {
    return oauthFehler(401, "invalid_client", "client_id fehlt.", zugang.basic ? { "WWW-Authenticate": 'Basic realm="sniixx"' } : {});
  }
  const limit = await pruefeUndZaehle("mcp-token", zugang.clientId, MCP_TOKEN_REGEL);
  if (!limit.erlaubt) return oauthFehler(429, "slow_down", "Zu viele Anfragen.", { "Retry-After": String(limit.sperreSekunden) });
  try {
    const client = await holeClient(zugang.clientId);
    if (!client || !clientDarf(client, zugang.secret)) {
      return oauthFehler(401, "invalid_client", "Unbekannte App oder falsches Geheimnis.", zugang.basic ? { "WWW-Authenticate": 'Basic realm="sniixx"' } : {});
    }
    if (grant === "authorization_code") {
      const code = felder.get("code");
      if (!code) return oauthFehler(400, "invalid_request", "code fehlt.");
      const r = await loeseCodeEin({
        code,
        clientId: client.clientId,
        redirectUri: felder.get("redirect_uri") ?? null,
        codeVerifier: felder.get("code_verifier") ?? null,
        resource: felder.get("resource") ?? null,
      });
      return r.ok ? tokenErfolg(r.tokens, r.scope) : oauthFehler(400, r.fehler, r.beschreibung);
    }
    if (grant === "refresh_token") {
      const refreshToken = felder.get("refresh_token");
      if (!refreshToken) return oauthFehler(400, "invalid_request", "refresh_token fehlt.");
      const r = await erneuere({ refreshToken, clientId: client.clientId, scope: felder.get("scope") ?? null, resource: felder.get("resource") ?? null });
      return r.ok ? tokenErfolg(r.tokens, r.scope) : oauthFehler(400, r.fehler, r.beschreibung);
    }
    return oauthFehler(400, "unsupported_grant_type", "Nur authorization_code und refresh_token.");
  } catch (err) {
    return ausfall(err, "Token");
  }
}

function tokenErfolg(t: { accessToken: string; refreshToken: string; expiresIn: number }, scope: string): Response {
  return jsonAntwort(
    { access_token: t.accessToken, token_type: "Bearer", expires_in: t.expiresIn, refresh_token: t.refreshToken, scope: scopeText(scope.split(" ")) },
    200,
    KEIN_SPEICHER,
  );
}

/** RFC 7009: immer 200, ausser die App weist sich falsch aus. */
export async function widerrufsAntwort(req: Request): Promise<Response> {
  const felder = await leseFelder(req);
  const zugang = clientZugang(req, felder);
  const token = felder.get("token");
  if (!token) return oauthFehler(400, "invalid_request", "token fehlt.");
  try {
    if (zugang.clientId) {
      const client = await holeClient(zugang.clientId);
      if (!client || !clientDarf(client, zugang.secret)) return oauthFehler(401, "invalid_client", "Unbekannte App oder falsches Geheimnis.");
    }
    await widerrufeToken(token, zugang.clientId);
    return new Response(null, { status: 200, headers: { ...KEIN_SPEICHER, "Access-Control-Allow-Origin": "*" } });
  } catch (err) {
    return ausfall(err, "Widerruf");
  }
}
