// OAuth 2.1 fuer den MCP — die REINEN Regeln, ohne Datenbank und ohne Next.
//
// ── WARUM EIN EIGENER AUTORISIERUNGS-SERVER ─────────────────────────────────
//
// Claude, ChatGPT und Co. melden sich bei einem MCP-Server per OAuth an
// (Spezifikation 2025-11-25, "Authorization"): der Athlet sieht unsere
// Anmeldung und eine Zustimmungsseite, die KI-App bekommt ein Token, das nur
// fuer diesen Server gilt. Supabase haette einen OAuth-Server mitgebracht —
// aber als Beta, nur im Dashboard einzuschalten und lokal nicht pruefbar, und
// die Zustimmungsseite haetten wir ohnehin selbst gebaut. Hier liegt alles,
// was sich ohne Datenbank sagen laesst; lib/mcp/oauthRepo.ts schreibt.
//
// ── WAS GILT (gegen die Spezifikation und Anthropics Connector-Doku) ────────
//
//   - Metadaten nach RFC 9728 (geschuetzte Ressource) und RFC 8414 (Server),
//     PKCE nur S256, Registrierung nach RFC 7591. Client-ID-Metadaten-
//     Dokumente (CIMD) bieten wir noch NICHT an: Claude nimmt sie nur, wenn
//     die Metadaten sie ankuendigen, und faellt sonst auf die Registrierung
//     zurueck. Ein halb fertiges CIMD waere schlimmer als keins — Claude
//     wuerde es waehlen und nicht mehr zurueckfallen.
//   - Ein 401 traegt `resource_metadata` und `scope` (Claude ignoriert den
//     Kopf auf einer 200). Ein Token gilt nur fuer UNSERE MCP-Adresse
//     (RFC 8707) und nie fuer etwas anderes.
//   - Rueckwege werden exakt verglichen. Ausnahme Loopback (localhost,
//     127.0.0.1, [::1]): dort ohne Port, denn Claude Code waehlt den Port je
//     Sitzung (RFC 8252, 7.3; Anthropic verlangt dasselbe fuer localhost).
//   - Erneuerungs-Tokens werden bei jedem Gebrauch gewechselt (OAuth 2.1 fuer
//     oeffentliche Clients). Kommt ein gewechseltes zurueck, ist es entweder
//     ein Wettlauf zweier gleichzeitiger Erneuerungen (innert zwei Minuten,
//     dann nur `invalid_grant`) oder ein Diebstahl — dann faellt die ganze
//     Verbindung.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Die zwei Rechte. Wie bei athletedata: lesen immer, schreiben auf Wunsch. */
export const MCP_SCOPES = ["mcp:read", "mcp:write"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];
export const LESEN: McpScope = "mcp:read";
export const SCHREIBEN: McpScope = "mcp:write";

/** Ein Autorisierungscode gilt 10 Minuten (wie bei Supabase und den meisten Servern). */
export const CODE_GUELTIG_MS = 10 * 60_000;
/** Ein Zugangs-Token gilt eine Stunde — kurz, weil es bei jedem Aufruf mitgeht (Spezifikation: "short-lived"). */
export const ZUGANG_GUELTIG_S = 3600;
/** Ein Erneuerungs-Token gilt 90 Tage ab seiner Ausgabe; jeder Gebrauch gibt ein neues aus. */
export const ERNEUERUNG_GUELTIG_TAGE = 90;
/**
 * So lange nach dem Wechsel gilt ein zurueckkommendes altes Erneuerungs-Token
 * als Wettlauf, nicht als Diebstahl. Zwei gleichzeitige Erneuerungen derselben
 * App sind normal (zwei Gespraeche, ein Neustart) — dafuer die Verbindung zu
 * kappen, hiesse, den Athleten grundlos abzumelden.
 */
export const WIEDERVERWENDUNG_KULANZ_MS = 2 * 60_000;

/** Hoechstens so viele Rueckwege je registrierter App. */
export const MAX_RUECKWEGE = 10;
/** Laengster Rueckweg, den wir annehmen. */
export const MAX_RUECKWEG_ZEICHEN = 2_000;

// ── Adressen ─────────────────────────────────────────────────────────────────

export type McpAdressen = {
  /** Der Autorisierungs-Server — die App selbst, ohne Pfad. */
  issuer: string;
  /** Die MCP-Adresse, die der Athlet in Claude eintraegt. Das Token gilt NUR dafuer. */
  ressource: string;
  /** RFC 9728 mit Pfad (die Spezifikation probiert diese zuerst). */
  schutzMetadaten: string;
  /** RFC 8414 — der Issuer hat keinen Pfad, also ohne Einschub. */
  serverMetadaten: string;
  /** Der authorization_endpoint — eine Route, die auf die Zustimmungsseite (VERBINDEN_PFAD) weiterleitet. */
  autorisieren: string;
  token: string;
  registrieren: string;
  widerrufen: string;
  /** Wo ein Mensch nachliest, was der MCP kann. */
  doku: string;
};

/** Pfad des MCP-Endpunkts in der App. */
export const MCP_PFAD = "/mcp";
/** Pfad der Zustimmungsseite. */
export const VERBINDEN_PFAD = "/mcp/verbinden";
/** Die oeffentliche Beschreibung auf der Website. */
export const MCP_DOKU_URL = "https://sniixx.com/mcp";

export function mcpAdressen(basis: string): McpAdressen {
  const b = basis.replace(/\/+$/, "");
  return {
    issuer: b,
    ressource: `${b}${MCP_PFAD}`,
    schutzMetadaten: `${b}/.well-known/oauth-protected-resource${MCP_PFAD}`,
    serverMetadaten: `${b}/.well-known/oauth-authorization-server`,
    autorisieren: `${b}/api/mcp/oauth/autorisieren`,
    token: `${b}/api/mcp/oauth/token`,
    registrieren: `${b}/api/mcp/oauth/register`,
    widerrufen: `${b}/api/mcp/oauth/revoke`,
    doku: MCP_DOKU_URL,
  };
}

/** RFC 9728: was die geschuetzte Ressource ueber sich sagt. */
export function schutzMetadaten(a: McpAdressen) {
  return {
    resource: a.ressource,
    authorization_servers: [a.issuer],
    scopes_supported: [...MCP_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Sniixx",
    resource_documentation: a.doku,
  };
}

/**
 * RFC 8414: was der Autorisierungs-Server kann.
 *
 * `client_id_metadata_document_supported` fehlt mit Absicht (siehe Kopf).
 * `none` steht bei den Client-Verfahren, weil Claude sich als oeffentlicher
 * Client registriert. `authorization_response_iss_parameter_supported`: wir
 * schicken `iss` mit dem Code zurueck (RFC 9207) — ein Client kann damit eine
 * Verwechslung zweier Server erkennen.
 */
export function serverMetadaten(a: McpAdressen) {
  return {
    issuer: a.issuer,
    authorization_endpoint: a.autorisieren,
    token_endpoint: a.token,
    registration_endpoint: a.registrieren,
    revocation_endpoint: a.widerrufen,
    scopes_supported: [...MCP_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    service_documentation: a.doku,
  };
}

/**
 * Der WWW-Authenticate-Kopf einer Ablehnung (RFC 6750, 3; Spezifikation:
 * resource_metadata und scope). Ohne `error` heisst es "melde dich an", mit
 * `invalid_token` "dein Token gilt nicht", mit `insufficient_scope` "dafuer
 * fehlt das Recht".
 */
export function wwwAuthenticate(
  a: McpAdressen,
  opts: { fehler?: "invalid_token" | "insufficient_scope"; beschreibung?: string; scope?: readonly string[] } = {},
): string {
  const teile = [`resource_metadata="${a.schutzMetadaten}"`, `scope="${(opts.scope ?? MCP_SCOPES).join(" ")}"`];
  if (opts.fehler) teile.push(`error="${opts.fehler}"`);
  // In einem quoted-string sind " und \ nicht erlaubt (RFC 7230), und eine
  // Fehlerbeschreibung soll nur ASCII tragen (RFC 6749, 5.2).
  if (opts.beschreibung) teile.push(`error_description="${opts.beschreibung.replace(/[^\x20-\x21\x23-\x5B\x5D-\x7E]/g, "")}"`);
  return `Bearer ${teile.join(", ")}`;
}

// ── CORS ─────────────────────────────────────────────────────────────────────
//
// Fuer die Metadaten, die Registrierung, den Token-Endpunkt und den MCP selbst.
// `*` ist hier richtig und kein Leck: keiner dieser Endpunkte liest ein
// Cookie, alle verlangen ein Token im Kopf (oder geben nur Oeffentliches
// heraus). Browser-Clients wie der MCP Inspector brauchen es, Claude und
// ChatGPT rufen vom Server aus und brauchen es nicht.
export const CORS_KOEPFE: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

/** Ein Token geht nie in einen Zwischenspeicher (RFC 6749, 5.1). */
export const KEIN_SPEICHER: Record<string, string> = { "Cache-Control": "no-store", Pragma: "no-cache" };

export function corsVorabantwort(): Response {
  return new Response(null, { status: 204, headers: CORS_KOEPFE });
}

/** JSON mit CORS — fuer Metadaten und Antworten der OAuth-Endpunkte. */
export function jsonAntwort(daten: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_KOEPFE, ...extra },
  });
}

/** Ein OAuth-Fehler (RFC 6749, 5.2): `error` und eine kurze Beschreibung, nie ein Stack. */
export function oauthFehler(status: number, fehler: string, beschreibung?: string, extra: Record<string, string> = {}): Response {
  return jsonAntwort(beschreibung ? { error: fehler, error_description: beschreibung } : { error: fehler }, status, { ...KEIN_SPEICHER, ...extra });
}

// ── Geheimnisse ──────────────────────────────────────────────────────────────

/**
 * Ein neues Geheimnis: 32 Zufallsbytes, base64url. Das Praefix sagt beim
 * Lesen eines Logs oder einer Support-Anfrage sofort, was es ist — und macht
 * ein versehentlich geteiltes Token fuer Secret-Scanner erkennbar.
 */
export function neuesGeheimnis(praefix: "sxa_" | "sxr_" | "sxc_" | "sxs_"): string {
  return praefix + randomBytes(32).toString("base64url");
}

/** Eine neue client_id — eindeutig, nicht geheim. */
export function neueClientId(): string {
  return "sxk_" + randomBytes(16).toString("base64url");
}

/** Wie Zugangsmittel gespeichert werden: nur ihr SHA-256. */
export function hashe(wert: string): string {
  return createHash("sha256").update(wert, "utf8").digest("hex");
}

/** Gleichheit in konstanter Zeit — fuer Client-Geheimnisse. */
export function gleich(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

// ── PKCE (RFC 7636, nur S256) ────────────────────────────────────────────────

/** Ein S256-Challenge ist base64url(SHA-256) — genau 43 Zeichen. */
export function challengeGueltig(c: string | null | undefined): boolean {
  return typeof c === "string" && /^[A-Za-z0-9_-]{43}$/.test(c);
}

/** Passt der Verifier zum Challenge? Der Verifier hat 43–128 Zeichen aus dem erlaubten Satz (RFC 7636, 4.1). */
export function pkceStimmt(verifier: string | null | undefined, challenge: string): boolean {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return gleich(createHash("sha256").update(verifier, "ascii").digest("base64url"), challenge);
}

// ── Rechte ───────────────────────────────────────────────────────────────────

/**
 * Welche Rechte aus einer Anfrage folgen.
 *
 * Unbekannte Rechte werden uebergangen, nicht abgelehnt (RFC 6749, 3.3 erlaubt
 * das): ChatGPT und andere fragen gern "openid profile offline_access" mit.
 * Bleibt nichts Bekanntes uebrig, gilt beides — die Zustimmungsseite zeigt,
 * was erteilt wird, und der Athlet kann das Schreiben dort abwaehlen.
 * Schreiben ohne Lesen gibt es nicht: wer aendert, muss sehen, was er aendert.
 */
export function leseScope(roh: string | null | undefined): McpScope[] {
  const bekannt = new Set<McpScope>();
  for (const s of (roh ?? "").split(/\s+/)) {
    if ((MCP_SCOPES as readonly string[]).includes(s)) bekannt.add(s as McpScope);
  }
  if (bekannt.size === 0) return [...MCP_SCOPES];
  if (bekannt.has(SCHREIBEN)) bekannt.add(LESEN);
  return MCP_SCOPES.filter((s) => bekannt.has(s));
}

export function scopeText(scopes: readonly string[]): string {
  return MCP_SCOPES.filter((s) => scopes.includes(s)).join(" ");
}

export function scopeListe(text: string | null | undefined): McpScope[] {
  return MCP_SCOPES.filter((s) => (text ?? "").split(/\s+/).includes(s));
}

// ── Rueckwege (redirect_uri) ─────────────────────────────────────────────────

/** Schemata, die nie ein Rueckweg sind: sie fuehren Code aus oder lesen lokal. */
const VERBOTENE_SCHEMATA = new Set(["javascript:", "data:", "file:", "vbscript:", "about:", "blob:", "filesystem:", "ws:", "wss:", "ftp:", "mailto:", "tel:", "sms:"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function istLoopback(u: URL): boolean {
  return LOOPBACK.has(u.hostname.toLowerCase());
}

/**
 * Ist das als Rueckweg zulaessig?
 *
 * https immer; http nur auf Loopback (Claude Code, MCP Inspector); ein
 * eigenes Schema einer App (cursor://, com.example.app:/) auch, weil native
 * Clients sonst nicht verbinden koennen — genau daran scheiterte Supabases
 * OAuth-Server bei Cursor. Kein Fragment (RFC 6749, 3.1.2).
 */
export function pruefeRueckweg(roh: unknown): { ok: true; uri: string } | { ok: false; grund: string } {
  if (typeof roh !== "string" || !roh.trim()) return { ok: false, grund: "Rueckweg fehlt" };
  const uri = roh.trim();
  if (uri.length > MAX_RUECKWEG_ZEICHEN) return { ok: false, grund: "Rueckweg zu lang" };
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return { ok: false, grund: "Rueckweg ist keine absolute Adresse" };
  }
  if (u.hash || uri.includes("#")) return { ok: false, grund: "Rueckweg mit Fragment" };
  if (u.username || u.password) return { ok: false, grund: "Rueckweg mit Zugangsdaten" };
  const schema = u.protocol.toLowerCase();
  if (VERBOTENE_SCHEMATA.has(schema)) return { ok: false, grund: `Schema ${schema} ist kein Rueckweg` };
  if (schema === "https:") return u.hostname ? { ok: true, uri } : { ok: false, grund: "Rueckweg ohne Host" };
  if (schema === "http:") return istLoopback(u) ? { ok: true, uri } : { ok: false, grund: "http nur fuer localhost" };
  // Eigenes Schema einer App: mindestens drei Zeichen, nur was RFC 3986 erlaubt.
  if (!/^[a-z][a-z0-9+.-]{2,}:$/.test(schema)) return { ok: false, grund: "Schema nicht zulaessig" };
  return { ok: true, uri };
}

/**
 * Passt der angefragte Rueckweg zu einem registrierten?
 *
 * Exakt, Zeichen fuer Zeichen (Spezifikation: "MUST validate exact redirect
 * URIs"). Einzige Ausnahme: auf Loopback zaehlt der Port nicht — Schema, Host,
 * Pfad und Query muessen trotzdem gleich sein.
 */
export function rueckwegPasst(registriert: readonly string[], angefragt: string): boolean {
  if (registriert.includes(angefragt)) return true;
  let a: URL;
  try {
    a = new URL(angefragt);
  } catch {
    return false;
  }
  if (a.protocol !== "http:" && a.protocol !== "https:") return false;
  if (!istLoopback(a)) return false;
  return registriert.some((r) => {
    try {
      const u = new URL(r);
      return (
        u.protocol === a.protocol &&
        istLoopback(u) &&
        u.hostname.toLowerCase() === a.hostname.toLowerCase() &&
        u.pathname === a.pathname &&
        u.search === a.search
      );
    } catch {
      return false;
    }
  });
}

/** Wohin der Rueckweg fuehrt — fuer die Zustimmungsseite (Spezifikation: "MUST clearly display the redirect URI hostname"). */
export function rueckwegZiel(uri: string): { art: "web" | "lokal" | "app"; anzeige: string } {
  try {
    const u = new URL(uri);
    if (u.protocol === "https:") return { art: "web", anzeige: u.hostname };
    if (u.protocol === "http:") return { art: "lokal", anzeige: `${u.hostname} (dieser Computer)` };
    return { art: "app", anzeige: `${u.protocol}//${u.hostname || ""}`.replace(/\/\/$/, "") };
  } catch {
    return { art: "app", anzeige: uri.slice(0, 60) };
  }
}

/** Haengt Werte an einen Rueckweg an, ohne seine eigene Query zu verlieren. */
export function rueckwegMit(uri: string, werte: Record<string, string | null | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(werte)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

// ── Ressource (RFC 8707) ─────────────────────────────────────────────────────

/** Schema und Host klein, ohne Schraegstrich am Ende — so vergleichen wir (Spezifikation: "SHOULD accept uppercase"). */
export function normalisiereRessource(roh: string): string | null {
  try {
    const u = new URL(roh.trim());
    if (u.hash) return null;
    const pfad = u.pathname.replace(/\/+$/, "");
    return `${u.protocol.toLowerCase()}//${u.host.toLowerCase()}${pfad}${u.search}`;
  } catch {
    return null;
  }
}

export function ressourcePasst(angefragt: string | null | undefined, unsere: string): boolean {
  if (angefragt == null || angefragt === "") return true;
  return normalisiereRessource(angefragt) === normalisiereRessource(unsere);
}

// ── Registrierung (RFC 7591) ─────────────────────────────────────────────────

export type AuthMethode = "none" | "client_secret_post" | "client_secret_basic";

export type RegistrierungsAntrag = {
  name: string;
  redirectUris: string[];
  authMethode: AuthMethode;
  clientUri: string | null;
  softwareId: string | null;
  softwareVersion: string | null;
};

/** Steuerzeichen raus, Leerraum zusammen, gekuerzt — ein Name steht auf der Zustimmungsseite. */
export function saubererText(roh: unknown, max: number): string | null {
  if (typeof roh !== "string") return null;
  const t = roh.replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

export function pruefeRegistrierung(
  body: unknown,
): { ok: true; antrag: RegistrierungsAntrag } | { ok: false; fehler: "invalid_redirect_uri" | "invalid_client_metadata"; beschreibung: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, fehler: "invalid_client_metadata", beschreibung: "Erwartet ein JSON-Objekt." };
  }
  const b = body as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) {
    return { ok: false, fehler: "invalid_redirect_uri", beschreibung: "redirect_uris fehlt." };
  }
  if (uris.length > MAX_RUECKWEGE) {
    return { ok: false, fehler: "invalid_redirect_uri", beschreibung: `Hoechstens ${MAX_RUECKWEGE} redirect_uris.` };
  }
  const geprueft: string[] = [];
  for (const u of uris) {
    const r = pruefeRueckweg(u);
    if (!r.ok) return { ok: false, fehler: "invalid_redirect_uri", beschreibung: r.grund };
    if (!geprueft.includes(r.uri)) geprueft.push(r.uri);
  }
  const methodeRoh = b.token_endpoint_auth_method;
  // RFC 7591, 2: ohne Angabe gilt client_secret_basic — dann bekommt die App
  // ein Geheimnis. Claude schickt ausdruecklich "none".
  const authMethode: AuthMethode =
    methodeRoh == null ? "client_secret_basic" : methodeRoh === "none" || methodeRoh === "client_secret_post" || methodeRoh === "client_secret_basic" ? methodeRoh : ("x" as AuthMethode);
  if ((authMethode as string) === "x") {
    return { ok: false, fehler: "invalid_client_metadata", beschreibung: "token_endpoint_auth_method nicht unterstuetzt." };
  }
  const grants = b.grant_types;
  if (grants != null && (!Array.isArray(grants) || !grants.includes("authorization_code"))) {
    return { ok: false, fehler: "invalid_client_metadata", beschreibung: "grant_types muss authorization_code enthalten." };
  }
  const responses = b.response_types;
  if (responses != null && (!Array.isArray(responses) || !responses.includes("code"))) {
    return { ok: false, fehler: "invalid_client_metadata", beschreibung: "response_types muss code enthalten." };
  }
  let clientUri: string | null = null;
  if (typeof b.client_uri === "string") {
    try {
      const u = new URL(b.client_uri);
      if (u.protocol === "https:") clientUri = u.toString().slice(0, 500);
    } catch {
      // Unbrauchbar — ohne sie weiter, sie ist nur Anzeige.
    }
  }
  return {
    ok: true,
    antrag: {
      name: saubererText(b.client_name, 200) ?? "Unbenannte App",
      redirectUris: geprueft,
      authMethode,
      clientUri,
      softwareId: saubererText(b.software_id, 200),
      softwareVersion: saubererText(b.software_version, 100),
    },
  };
}

// ── Die Autorisierungs-Anfrage ───────────────────────────────────────────────

export type AutorisierungsRoh = {
  response_type?: string | null;
  client_id?: string | null;
  redirect_uri?: string | null;
  code_challenge?: string | null;
  code_challenge_method?: string | null;
  state?: string | null;
  scope?: string | null;
  resource?: string | null;
};

export const AUTORISIERUNGS_FELDER = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

export function autorisierungAus(quelle: { get(name: string): string | null }): AutorisierungsRoh {
  const roh: AutorisierungsRoh = {};
  for (const f of AUTORISIERUNGS_FELDER) roh[f] = quelle.get(f);
  return roh;
}

export type GepruefteAutorisierung = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scopes: McpScope[];
  resource: string;
};

export type AutorisierungsEntscheid =
  | { art: "ok"; anfrage: GepruefteAutorisierung }
  /** Client oder Rueckweg stimmen nicht — NIE umleiten, sonst waere jeder Rueckweg ein offener Redirect. */
  | { art: "fehlerseite"; grund: string }
  /** Der Rueckweg ist geprueft, etwas anderes fehlt: zurueck zur App mit dem Fehler (RFC 6749, 4.1.2.1). */
  | { art: "zurueck"; redirectUri: string; fehler: string; beschreibung: string; state: string | null };

/** Wie lang ein `state` sein darf — er geht unveraendert zurueck. */
export const MAX_STATE_ZEICHEN = 1_000;

export function pruefeAutorisierung(
  roh: AutorisierungsRoh,
  client: { redirectUris: readonly string[] } | null,
  ressource: string,
): AutorisierungsEntscheid {
  if (!roh.client_id) return { art: "fehlerseite", grund: "Die App hat sich nicht ausgewiesen (client_id fehlt)." };
  if (!client) return { art: "fehlerseite", grund: "Diese App ist bei Sniixx nicht registriert. Starte die Verbindung in der App neu." };
  let redirectUri: string;
  if (roh.redirect_uri) {
    if (!rueckwegPasst(client.redirectUris, roh.redirect_uri)) {
      return { art: "fehlerseite", grund: "Der Rueckweg dieser Anfrage gehoert nicht zu der App, die sich angemeldet hat." };
    }
    redirectUri = roh.redirect_uri;
  } else if (client.redirectUris.length === 1) {
    redirectUri = client.redirectUris[0];
  } else {
    return { art: "fehlerseite", grund: "Der Rueckweg fehlt in der Anfrage." };
  }
  const state = roh.state && roh.state.length <= MAX_STATE_ZEICHEN ? roh.state : null;
  const zurueck = (fehler: string, beschreibung: string): AutorisierungsEntscheid => ({ art: "zurueck", redirectUri, fehler, beschreibung, state });
  if (roh.state && roh.state.length > MAX_STATE_ZEICHEN) return zurueck("invalid_request", "state zu lang");
  if (roh.response_type !== "code") return zurueck("unsupported_response_type", "Nur response_type=code.");
  if (!roh.code_challenge) return zurueck("invalid_request", "PKCE ist Pflicht (code_challenge fehlt).");
  if ((roh.code_challenge_method ?? "plain") !== "S256") return zurueck("invalid_request", "Nur code_challenge_method=S256.");
  if (!challengeGueltig(roh.code_challenge)) return zurueck("invalid_request", "code_challenge ist kein S256-Wert.");
  if (!ressourcePasst(roh.resource, ressource)) return zurueck("invalid_target", "Dieser Server vergibt nur Tokens fuer seine eigene MCP-Adresse.");
  return {
    art: "ok",
    anfrage: { clientId: roh.client_id, redirectUri, codeChallenge: roh.code_challenge, state, scopes: leseScope(roh.scope), resource: ressource },
  };
}

// ── Anfragen an den Token-Endpunkt lesen ─────────────────────────────────────

/**
 * Der Rumpf eines OAuth-Endpunkts als Feldliste. RFC 6749 verlangt
 * application/x-www-form-urlencoded (Claude schickt genau das); JSON nehmen
 * wir zusaetzlich an, weil manche Clients es senden und die Ablehnung nur
 * eine verlorene Verbindung waere.
 */
export async function leseFelder(req: Request): Promise<Map<string, string>> {
  const art = (req.headers.get("content-type") ?? "").toLowerCase();
  const felder = new Map<string, string>();
  const text = await req.text();
  if (text.length > 20_000) return felder;
  if (art.includes("application/json")) {
    try {
      const o = JSON.parse(text);
      if (o && typeof o === "object" && !Array.isArray(o)) {
        for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (typeof v === "string") felder.set(k, v);
      }
    } catch {
      // leer lassen — der Endpunkt meldet invalid_request
    }
    return felder;
  }
  for (const [k, v] of new URLSearchParams(text)) if (!felder.has(k)) felder.set(k, v);
  return felder;
}

/**
 * Client-Zugangsdaten aus Basic-Kopf oder Rumpf (RFC 6749, 2.3.1). Im
 * Basic-Kopf sind beide Teile URL-kodiert.
 */
export function clientZugang(req: Request, felder: Map<string, string>): { clientId: string | null; secret: string | null; basic: boolean } {
  const kopf = req.headers.get("authorization") ?? "";
  const m = kopf.match(/^Basic\s+([A-Za-z0-9+/=]+)\s*$/i);
  if (m) {
    try {
      const klar = Buffer.from(m[1], "base64").toString("utf8");
      const i = klar.indexOf(":");
      if (i > 0) {
        return { clientId: decodeURIComponent(klar.slice(0, i)), secret: decodeURIComponent(klar.slice(i + 1)), basic: true };
      }
    } catch {
      // ungueltig — dann gilt der Rumpf
    }
  }
  return { clientId: felder.get("client_id") ?? null, secret: felder.get("client_secret") ?? null, basic: false };
}

/** Das Bearer-Token aus dem Kopf — nie aus der Adresse (Spezifikation: "MUST NOT be included in the URI query string"). */
export function bearerAus(req: Request): string | null {
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+([A-Za-z0-9._~+/=-]+)\s*$/i);
  return m ? m[1] : null;
}
