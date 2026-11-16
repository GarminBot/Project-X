// Der MCP-Endpunkt (app/mcp/route.ts) — HTTP, Anmeldung, Zugang, Drossel.
//
// Reihenfolge je POST:
//   1. Origin pruefen (Spezifikation, "Security Warning": MUST validate).
//   2. Bearer-Token pruefen — sonst 401 mit WWW-Authenticate, das startet
//      bei Claude die Anmeldung.
//   3. Nachricht lesen; Notizen und Antworten bekommen 202 ohne Rumpf.
//   4. Anfrage beantworten. Nur tools/call kostet: Drossel, Zugang (Abo,
//      Probezeit), Recht (403 insufficient_scope), dann das Werkzeug.

import { publicAppUrl } from "../appUrl";
import { MCP_REGEL, pruefeUndZaehle } from "../rateLimit";
import { getVerbundeneApps } from "../repo";
import { CORS_KOEPFE, KEIN_SPEICHER, SCHREIBEN, bearerAus, corsVorabantwort, mcpAdressen, wwwAuthenticate } from "./oauth";
import { mcpTabellenFehlen, merkeNutzung, pruefeZugangstoken, type McpZugangsToken } from "./oauthRepo";
import { beantworte, fehlerAntwort, FEHLER, kappe, klassifiziere, versionBekannt, type WerkzeugAufruf } from "./protokoll";
import { alsMcpDefinition, fuerFremdeKi, mcpWerkzeuge, sichtbareWerkzeuge, type McpWerkzeug } from "./werkzeuge";
import { ladeMcpZugang, mcpErlaubt, mcpSperrtext } from "./zugang";
import { starteMcpProbe } from "./kontoRepo";

/** Groesster Rumpf, den wir lesen: eine Werkzeug-Anfrage ist klein. */
export const MAX_RUMPF_BYTES = 1_000_000;

function json(daten: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(daten), { status, headers: { "Content-Type": "application/json", ...CORS_KOEPFE, ...KEIN_SPEICHER, ...extra } });
}

/**
 * Ist der Origin-Kopf zulaessig? Ein Browser schickt ihn, ein Server (Claude,
 * ChatGPT) meist nicht. DNS-Rebinding betrifft lokale Server; bei uns traegt
 * jede Anfrage ein Token im Kopf, das kein Browser von selbst mitschickt. Wir
 * lehnen deshalb nur ab, was kein echter Ursprung ist: "null" (Sandbox,
 * file://) und alles ausser https — ausser localhost fuer Entwicklerwerkzeuge
 * wie den MCP Inspector.
 */
export function originZulaessig(origin: string | null): boolean {
  if (origin == null) return true;
  try {
    const u = new URL(origin);
    if (u.origin !== origin) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

export type EndpunktAbhaengigkeiten = {
  basis?: string;
  werkzeuge?: () => McpWerkzeug[];
  verbundeneApps?: (userId: string) => Promise<Set<string>>;
  jetzt?: () => Date;
};

export async function mcpAntwort(req: Request, deps: EndpunktAbhaengigkeiten = {}): Promise<Response> {
  if (req.method === "OPTIONS") return corsVorabantwort();
  if (req.method !== "POST") {
    // Kein SSE-Strom an dieser Adresse (Spezifikation: GET -> 405), keine Sitzungen (DELETE -> 405).
    return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS", ...CORS_KOEPFE } });
  }
  const a = mcpAdressen(deps.basis ?? publicAppUrl());
  if (!originZulaessig(req.headers.get("origin"))) {
    return json(fehlerAntwort(null, FEHLER.UNGUELTIG, "Origin nicht zulässig."), 403);
  }

  // ── Anmeldung ──────────────────────────────────────────────────────────
  const token = bearerAus(req);
  let zugang: McpZugangsToken | null = null;
  try {
    zugang = token ? await pruefeZugangstoken(token, a.ressource, deps.jetzt?.()) : null;
  } catch (err) {
    if (mcpTabellenFehlen(err)) return json(fehlerAntwort(null, FEHLER.INTERN, "Sniixx für KI-Apps wird gerade eingerichtet."), 503, { "Retry-After": "600" });
    console.error("[MCP] Token-Pruefung fehlgeschlagen:", err);
    return json(fehlerAntwort(null, FEHLER.INTERN, "Interner Fehler."), 500);
  }
  if (!zugang) {
    return json(fehlerAntwort(null, FEHLER.UNGUELTIG, token ? "Das Token gilt nicht (mehr)." : "Anmeldung nötig."), 401, {
      "WWW-Authenticate": wwwAuthenticate(a, token ? { fehler: "invalid_token", beschreibung: "Token unbekannt, abgelaufen oder widerrufen" } : {}),
    });
  }

  // ── Nachricht ──────────────────────────────────────────────────────────
  const version = req.headers.get("mcp-protocol-version");
  if (version && !versionBekannt(version)) {
    return json(fehlerAntwort(null, FEHLER.UNGUELTIG, `Protokollversion ${version} nicht unterstützt.`), 400);
  }
  const laenge = Number(req.headers.get("content-length") ?? "0");
  if (laenge > MAX_RUMPF_BYTES) return json(fehlerAntwort(null, FEHLER.UNGUELTIG, "Anfrage zu gross."), 413);
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_RUMPF_BYTES) return json(fehlerAntwort(null, FEHLER.UNGUELTIG, "Anfrage zu gross."), 413);
    body = JSON.parse(text);
  } catch {
    return json(fehlerAntwort(null, FEHLER.PARSE, "Kein gültiges JSON."), 400);
  }
  const e = klassifiziere(body);
  if (e.art === "ungueltig") return json(fehlerAntwort(e.id, FEHLER.UNGUELTIG, e.grund), 400);
  if (e.art === "notiz" || e.art === "antwort") return new Response(null, { status: 202, headers: CORS_KOEPFE });

  // ── Werkzeuge dieser Verbindung ────────────────────────────────────────
  const alle = (deps.werkzeuge ?? mcpWerkzeuge)();
  let verbunden: Set<string> | null = null;
  const sichtbar = async () => {
    if (!verbunden) {
      try {
        verbunden = await (deps.verbundeneApps ?? getVerbundeneApps)(zugang!.userId);
      } catch (err) {
        // Im Zweifel alle zeigen — wie coachTools: eines zu viel ist harmlos.
        console.error("[MCP] Verbindungen nicht lesbar:", err);
        verbunden = null;
      }
    }
    return sichtbareWerkzeuge(alle, zugang!.scopes, verbunden);
  };

  // Ein Werkzeug, das es gibt, fuer das aber das Schreibrecht fehlt: 403 mit
  // insufficient_scope, damit die App die Zustimmung erweitern kann
  // (Spezifikation, "Scope Challenge Handling").
  if (e.method === "tools/call") {
    const p = (e.params ?? {}) as Record<string, unknown>;
    const w = alle.find((x) => x.name === p.name);
    if (w && w.scope === SCHREIBEN && !zugang.scopes.includes(SCHREIBEN)) {
      return json(fehlerAntwort(e.id, FEHLER.UNGUELTIG, "Für dieses Werkzeug fehlt das Recht, Einträge zu ändern."), 403, {
        "WWW-Authenticate": wwwAuthenticate(a, { fehler: "insufficient_scope", beschreibung: "Schreibrecht noetig", scope: ["mcp:read", "mcp:write"] }),
      });
    }
  }

  const antwort = await beantworte(e, {
    definitionen: async () => (await sichtbar()).map(alsMcpDefinition),
    rufe: async (name, args): Promise<WerkzeugAufruf | null> => {
      const w = (await sichtbar()).find((x) => x.name === name);
      if (!w) return null;
      return rufeWerkzeug(w, zugang!, args, a.issuer);
    },
  });
  return json(antwort);
}

/** Ein Werkzeug fuer dieses Konto — mit Drossel, Zugang und Protokollzeile. */
async function rufeWerkzeug(w: McpWerkzeug, z: McpZugangsToken, args: Record<string, unknown>, appUrl: string): Promise<WerkzeugAufruf> {
  const limit = await pruefeUndZaehle("mcp", z.userId, MCP_REGEL);
  if (!limit.erlaubt) {
    return { text: `Zu viele Aufrufe in kurzer Zeit. In ${Math.max(1, Math.ceil(limit.sperreSekunden / 60))} Min geht es weiter.`, fehler: true };
  }
  const lage = await ladeMcpZugang(z.userId);
  if (!mcpErlaubt(lage)) return { text: mcpSperrtext(lage, appUrl), fehler: true };
  if (lage.status === "neu") {
    // Verbunden ohne Probezeit (z.B. vor der Migration): sie beginnt jetzt.
    await starteMcpProbe(z.userId).catch((err) => console.error("[MCP] Probezeit nicht gestartet:", err instanceof Error ? err.message : err));
  }
  const start = Date.now();
  let text: string;
  let fehler = false;
  try {
    text = await w.ausfuehren(z.userId, args);
  } catch (err) {
    console.error(`[MCP] Werkzeug ${w.name} fehlgeschlagen:`, err);
    text = `${w.title}: das hat gerade nicht geklappt. Versuch es gleich noch einmal.`;
    fehler = true;
  }
  void merkeNutzung(z.verbindungId);
  // Keine Daten ins Log — nur wer, was, wie lange.
  console.log(`[mcp] ${z.userId.slice(0, 8)} ${z.clientName.slice(0, 30)} ${w.name} ${Date.now() - start}ms${fehler ? " fehler" : ""}`);
  return { text: kappe(fuerFremdeKi(text)), fehler };
}
