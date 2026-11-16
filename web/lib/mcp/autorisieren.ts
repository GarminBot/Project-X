// Der Autorisierungs-Endpunkt des MCP (authorization_endpoint):
// /api/mcp/oauth/autorisieren — eine ROUTE, keine Seite.
//
// ── WARUM KEINE SEITE ───────────────────────────────────────────────────────
//
// Eine Seite streamt (app/loading.tsx umschliesst jede), und ein redirect()
// darin wird dann im Browser per Skript ausgefuehrt — mit Status 200 statt
// einer HTTP-Umleitung (gemessen am 16.11.2026 auf dem Dev-Server). OAuth
// verlangt echte Umleitungen: zur App zurueck mit dem Fehler, zur Anmeldung,
// zur Einwilligung. Die Zustimmung selbst steht danach auf /mcp/verbinden.
//
// Jede Anfrage legt das Cookie mit dem Auftrag (lib/mcp/auftragCookie.ts) —
// auch mit Sitzung: verlangt die Seite danach den zweiten Faktor, fuehrt der
// Weg ueber /login?schritt=code und das Dashboard, und das Cookie bringt den
// Athleten zurueck. /api/mcp/entscheid und /api/mcp/weiter loeschen es.

import { MCP_AUFTRAG_COOKIE, MCP_AUFTRAG_COOKIE_SEKUNDEN, auftragAus } from "./auftragCookie";
import { VERBINDEN_PFAD, autorisierungAus, mcpAdressen, pruefeAutorisierung, rueckwegMit } from "./oauth";
import { holeClient, mcpTabellenFehlen } from "./oauthRepo";

export type AutorisierungsAbhaengigkeiten = {
  basis: string;
  /** Die angemeldete Person — oder null. */
  sitzung: () => Promise<{ sub: string } | null>;
  /** Hat sie der Verarbeitung ihrer Gesundheitsdaten zugestimmt (/einwilligung)? */
  eingewilligt: (userId: string) => Promise<boolean>;
  sicher: boolean;
};

export function auftragCookieKopf(auftrag: string, sicher: boolean, maxAge = MCP_AUFTRAG_COOKIE_SEKUNDEN): string {
  return `${MCP_AUFTRAG_COOKIE}=${encodeURIComponent(auftrag)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${sicher ? "; Secure" : ""}`;
}

export function auftragLoeschenKopf(sicher: boolean): string {
  return auftragCookieKopf("", sicher, 0);
}

function umleiten(ziel: string, cookie?: string): Response {
  const headers = new Headers({ Location: ziel, "Cache-Control": "no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export async function autorisierungsAntwort(req: Request, d: AutorisierungsAbhaengigkeiten): Promise<Response> {
  const url = new URL(req.url);
  const a = mcpAdressen(d.basis);
  const roh = autorisierungAus(url.searchParams);
  const seite = `${d.basis.replace(/\/+$/, "")}${VERBINDEN_PFAD}`;

  let client: Awaited<ReturnType<typeof holeClient>> = null;
  try {
    client = await holeClient(roh.client_id);
  } catch (err) {
    if (!mcpTabellenFehlen(err)) throw err;
  }
  const e = pruefeAutorisierung(roh, client, a.ressource);
  // Client oder Rueckweg falsch: NIE zur App umleiten (offener Redirect) —
  // die Seite sagt, was nicht stimmt.
  if (e.art === "fehlerseite") return umleiten(`${seite}?${url.searchParams.toString()}`);
  if (e.art === "zurueck") {
    return new Response(null, {
      status: 302,
      headers: { Location: rueckwegMit(e.redirectUri, { error: e.fehler, error_description: e.beschreibung, state: e.state, iss: a.issuer }), "Cache-Control": "no-store" },
    });
  }
  const auftrag = auftragAus(url.searchParams);
  if (!auftrag) return umleiten(`${seite}?${url.searchParams.toString()}`);
  const cookie = auftragCookieKopf(auftrag, d.sicher);
  const person = await d.sitzung();
  if (!person) return umleiten(`${d.basis}/login`, cookie);
  if (!(await d.eingewilligt(person.sub))) return umleiten(`${d.basis}/einwilligung?weiter=${encodeURIComponent("/api/mcp/weiter")}`, cookie);
  return umleiten(`${seite}?${auftrag}`, cookie);
}
