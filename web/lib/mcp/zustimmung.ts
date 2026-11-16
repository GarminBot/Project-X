// Der Entscheid auf /mcp/verbinden: erlauben oder ablehnen.
//
// Das Formular schickt die ganze OAuth-Anfrage als versteckte Felder zurueck.
// Sie wird hier ein ZWEITES Mal geprueft, gegen die Datenbank — was aus dem
// Browser kommt, kann veraendert sein. Erst danach gibt es einen Code, und er
// geht nur an einen Rueckweg, den die App registriert hat.

import { publicAppUrl } from "../appUrl";
import { SCHREIBEN, autorisierungAus, mcpAdressen, pruefeAutorisierung, rueckwegMit } from "./oauth";
import { holeClient, legeCodeAn } from "./oauthRepo";
import { starteMcpProbe } from "./kontoRepo";

export type ZustimmungsErgebnis = { art: "umleiten"; ziel: string } | { art: "fehler"; text: string };

export async function entscheideZustimmung(p: {
  userId: string;
  felder: { get(name: string): string | null };
  erlauben: boolean;
  /** Hat der Athlet "Einträge ändern" angehakt gelassen? */
  schreiben: boolean;
}): Promise<ZustimmungsErgebnis> {
  const a = mcpAdressen(publicAppUrl());
  const roh = autorisierungAus(p.felder);
  const client = await holeClient(roh.client_id);
  const e = pruefeAutorisierung(roh, client, a.ressource);
  if (e.art === "fehlerseite") return { art: "fehler", text: e.grund };
  if (e.art === "zurueck") {
    return { art: "umleiten", ziel: rueckwegMit(e.redirectUri, { error: e.fehler, error_description: e.beschreibung, state: e.state, iss: a.issuer }) };
  }
  const { anfrage } = e;
  if (!p.erlauben) {
    return { art: "umleiten", ziel: rueckwegMit(anfrage.redirectUri, { error: "access_denied", error_description: "Der Athlet hat abgelehnt.", state: anfrage.state, iss: a.issuer }) };
  }
  const scopes = p.schreiben ? anfrage.scopes : anfrage.scopes.filter((s) => s !== SCHREIBEN);
  const code = await legeCodeAn({
    clientId: anfrage.clientId,
    userId: p.userId,
    redirectUri: anfrage.redirectUri,
    codeChallenge: anfrage.codeChallenge,
    scopes,
    resource: anfrage.resource,
  });
  // Die MCP-Probezeit beginnt mit der ersten Zustimmung (lib/mcp/zugang.ts).
  // Scheitert das, verbindet der Athlet trotzdem — die Lage "neu" laesst die
  // Werkzeuge laufen, und der naechste Aufruf startet die Probezeit.
  try {
    await starteMcpProbe(p.userId);
  } catch (err) {
    console.error("[MCP] Probezeit nicht gestartet:", err instanceof Error ? err.message : err);
  }
  return { art: "umleiten", ziel: rueckwegMit(anfrage.redirectUri, { code, state: anfrage.state, iss: a.issuer }) };
}

/**
 * Kommt das Formular von unserer eigenen Seite? (Schutz gegen ein fremdes
 * Formular, das den Klick erschleicht.) Die Sitzungs-Cookies sind ohnehin
 * SameSite=Lax und gehen bei einem fremden POST nicht mit; das hier ist die
 * zweite Wand. Ohne Origin-Kopf zaehlt Sec-Fetch-Site.
 */
export function vonUnsererSeite(req: Request): boolean {
  const origin = req.headers.get("origin");
  const erlaubt = new Set<string>();
  try {
    erlaubt.add(new URL(publicAppUrl()).origin);
  } catch {
    // ohne APP_URL bleibt nur der eigene Host
  }
  try {
    erlaubt.add(new URL(req.url).origin);
  } catch {
    // unlesbar — dann nur APP_URL
  }
  if (origin) return erlaubt.has(origin);
  return req.headers.get("sec-fetch-site") === "same-origin";
}
