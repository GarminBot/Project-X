// Das Cookie, das eine MCP-Anmeldung ueber Login und Einwilligung hinweg
// festhaelt.
//
// Claude oeffnet /ki/verbinden mit der ganzen OAuth-Anfrage in der Adresse.
// Wer dort nicht angemeldet ist, geht ueber /login (vielleicht mit Google,
// vielleicht mit dem zweiten Faktor) und /einwilligung — eine Query ueberlebt
// das nicht, ein Cookie schon. Dasselbe Muster wie die Trainingspartner-
// Einladung (lib/partnerEinladungCookie.ts): gesetzt von
// /api/mcp/oauth/autorisieren, eingeloest von /api/mcp/weiter, das Dashboard und die
// Einrichtung schicken dorthin, solange es steht.
//
// Es traegt nur die OAuth-Parameter (welche App, wohin zurueck, PKCE-Challenge,
// state) — keine Personendaten, kein Geheimnis: ohne den Verifier der App ist
// die Challenge wertlos. Ohne Importe, damit Seiten, Routen und Test denselben
// Namen benutzen.

export const MCP_AUFTRAG_COOKIE = "sx_mcp_auftrag";

/** 30 Minuten — Registrierung samt Bestaetigungsmail passt hinein, ein vergessener Tab nicht mehr. */
export const MCP_AUFTRAG_COOKIE_SEKUNDEN = 30 * 60;

/**
 * Der Wert ohne Auftrag einer App: der Knopf auf sniixx.com/mcp
 * (/api/mcp/einstieg). auftragAus liest ihn nicht als Auftrag, also schickt
 * /api/mcp/weiter auf /ki; die Registrierung merkt sich daran ein Konto fuer
 * KI-Apps (lib/mcp/einstieg.ts).
 */
export const MCP_EINSTIEG_WERT = "einstieg=ki";

/** Laenger wird eine echte Anfrage nicht; ein Cookie darf 4 KB haben. */
export const MAX_AUFTRAG_ZEICHEN = 3_500;

const FELDER = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;

/**
 * Nur die bekannten Felder, jedes hoechstens einmal, in fester Reihenfolge —
 * als Query, die man wieder an /ki/verbinden haengen kann. Zu lang oder ohne
 * client_id: null.
 */
export function auftragAus(quelle: { get(name: string): string | null }): string | null {
  const teile: string[] = [];
  for (const f of FELDER) {
    const w = quelle.get(f);
    if (w != null && w !== "") teile.push(`${f}=${encodeURIComponent(w)}`);
  }
  if (!quelle.get("client_id")) return null;
  const q = teile.join("&");
  return q.length <= MAX_AUFTRAG_ZEICHEN ? q : null;
}
