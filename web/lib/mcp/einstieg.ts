// Ein Konto fuer KI-Apps: der kurze Weg (17.11.2026, Fynn: „wenn jemand ein
// konto für mcp erstellt und auf dem handy oder anderem gerät email bestätigt,
// muss er alle schritte machen wie für ein normales konto. anstatt nur uhr oder
// so...“).
//
// Wer sich ueber «Connect» in einer KI-App registriert oder ueber den Knopf auf
// sniixx.com/mcp (/api/mcp/einstieg), hat dabei das Cookie des Auftrags
// (lib/mcp/auftragCookie.ts). Das lebt nur in diesem Browser: wer den
// Bestaetigungslink auf dem Handy oeffnet, hat es dort nicht. Deshalb merkt
// sich die Registrierung das Konto in der Datenbank, als Zeile in mcp_konten
// noch ohne Probezeit. Die Probezeit fuer KI-Apps beginnt weiterhin erst mit
// der ersten Zustimmung (starteMcpProbe).
//
// Ein Konto mit dieser Zeile, das die Einrichtung des Coachs NIE abgeschlossen
// hat (setup_completed_at leer), gehoert auf /ki: Einwilligung, Uhr verbinden,
// in der KI-App verbinden. Die zehn Schritte der Einrichtung bleiben
// freiwillig, und erst mit ihnen beginnt die Probezeit des Coachs. Wer die
// Einrichtung einmal abgeschlossen hat, geht wie bisher in die Einrichtung,
// auch nach «Von vorne beginnen».
import { db } from "@/db";
import { mcpKonten } from "@/db/schema";
import { MCP_AUFTRAG_COOKIE, MCP_AUFTRAG_COOKIE_SEKUNDEN, MCP_EINSTIEG_WERT } from "./auftragCookie";
import { leseMcpKonto } from "./kontoRepo";

export type ZielOhneEinrichtung = "/ki" | "/einrichten";

/** Wohin ein Konto gehoert, solange die Einrichtung des Coachs nicht abgeschlossen ist. */
export function zielOhneEinrichtungAus(p: { setupCompletedAt: Date | string | null | undefined; kontoFuerKiApps: boolean }): ZielOhneEinrichtung {
  return p.kontoFuerKiApps && !p.setupCompletedAt ? "/ki" : "/einrichten";
}

/**
 * Die Weiche fuer Dashboard, /plan, /coach, /analytics und /ernaehrung, wenn
 * die Einrichtung fehlt. Hatte das Konto die Einrichtung schon einmal
 * abgeschlossen, fragt sie die Datenbank gar nicht erst.
 */
export async function zielOhneEinrichtung(userId: string, profile: { setupCompletedAt: Date | string | null }): Promise<ZielOhneEinrichtung> {
  if (profile.setupCompletedAt) return "/einrichten";
  return zielOhneEinrichtungAus({ setupCompletedAt: null, kontoFuerKiApps: (await leseMcpKonto(userId)) != null });
}

/** Kam die Anfrage ueber eine KI-App (Auftrag einer App oder der Einstieg von sniixx.com/mcp)? */
export function kommtUeberKiApp(cookieWert: string | null | undefined): boolean {
  return Boolean(cookieWert && cookieWert.trim());
}

/**
 * Liest das Cookie des Auftrags aus der laufenden Anfrage (Registrierung per
 * E-Mail oder mit Google). Ausserhalb einer Anfrage (Test) gibt es keins.
 */
export async function registrierungUeberKiApp(): Promise<boolean> {
  try {
    const { cookies } = await import("next/headers");
    return kommtUeberKiApp((await cookies()).get(MCP_AUFTRAG_COOKIE)?.value);
  } catch {
    return false;
  }
}

/**
 * Merkt das Konto als Konto fuer KI-Apps: eine Zeile in mcp_konten ohne
 * Probezeit. Steht schon eine, bleibt sie, wie sie ist. Wirft nie: an dieser
 * Markierung darf keine Registrierung scheitern, ohne sie geht es eben in die
 * Einrichtung wie bisher.
 */
export async function merkeKontoFuerKiApps(userId: string): Promise<void> {
  try {
    await db.insert(mcpKonten).values({ userId }).onConflictDoNothing();
  } catch (err) {
    console.error("[MCP] Konto fuer KI-Apps nicht gemerkt:", err instanceof Error ? err.message : err);
  }
}

/** Wie lang eine Weiterleitung hoechstens an Parametern mitnimmt (Kampagne, Code eines Flyers). */
const MAX_PARAMETER_ZEICHEN = 1_500;

/**
 * Die Antwort des Einstiegs von sniixx.com/mcp. Mit Sitzung geht es gleich auf
 * /ki. Ohne Sitzung setzt sie das Cookie des Auftrags mit dem Einstiegs-Wert
 * (30 Minuten) und schickt zur Registrierung; die Parameter der Website
 * (Kampagne, Code eines Flyers) gehen mit, das Ziel bleibt immer /login.
 */
export function einstiegsAntwort(p: { angemeldet: boolean; basis: string; suche: string; sicher: boolean }): Response {
  const basis = p.basis.replace(/\/+$/, "");
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (p.angemeldet) {
    headers.set("Location", `${basis}/ki`);
    return new Response(null, { status: 303, headers });
  }
  const ziel = new URL(`${basis}/login`);
  ziel.searchParams.set("neu", "1");
  const mit = new URLSearchParams(p.suche.length <= MAX_PARAMETER_ZEICHEN ? p.suche : "");
  for (const [name, wert] of mit) if (name !== "neu") ziel.searchParams.append(name, wert);
  headers.set("Location", ziel.toString());
  headers.append(
    "Set-Cookie",
    `${MCP_AUFTRAG_COOKIE}=${encodeURIComponent(MCP_EINSTIEG_WERT)}; Path=/; Max-Age=${MCP_AUFTRAG_COOKIE_SEKUNDEN}; HttpOnly; SameSite=Lax${p.sicher ? "; Secure" : ""}`,
  );
  return new Response(null, { status: 303, headers });
}
