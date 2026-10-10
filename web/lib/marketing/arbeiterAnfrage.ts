// Die gemeinsame Huelle der Routen unter /api/marketing/arbeiter/:
// Schluessel, Drossel, Fehler als JSON.
//
// Bewusst nur Web-Request/Response, kein next/server: so rufen die Tests die
// Routen direkt auf (tests/marketingArbeiter.test.mjs), statt ihre Pruefung
// nachzubauen.
//
// Zwei Zaehler. Je IP jeder Versuch — ein Erfolg setzt ihn zurueck (dasselbe
// Muster wie der Login): wer rät, ist nach 20 Fehlversuchen 30 Minuten
// draussen, die eigene Routine mit ihren bis zu 80 Aufrufen je Lauf nie. Und
// je Schluessel eine weite Grenze gegen eine Routine, die sich im Kreis dreht.

import { limitZuruecksetzen, pruefeUndZaehle, ipAus, retryAfter, type LimitRegel } from "../rateLimit";
import { ArbeiterFehler, pruefeSchluessel } from "./arbeiter";

export const ARBEITER_IP_REGEL: LimitRegel = { maxVersuche: 20, fensterMinuten: 10, sperreMinuten: 30 };
export const ARBEITER_REGEL: LimitRegel = { maxVersuche: 300, fensterMinuten: 10, sperreMinuten: 10 };
/** Groesster JSON-Rumpf (ein Artikel in Markdown hat 10-30 KB). */
export const MAX_JSON_BYTES = 256 * 1024;

const json = (status: number, daten: unknown, kopf: Record<string, string> = {}) =>
  new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...kopf } });

/** Liest den JSON-Rumpf mit Groessengrenze — ein Objekt, sonst 400. */
export async function leseJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES) throw new ArbeiterFehler(413, `Höchstens ${MAX_JSON_BYTES / 1024} KB.`);
  try {
    const v = JSON.parse(text || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // unten
  }
  throw new ArbeiterFehler(400, "Der Rumpf muss ein JSON-Objekt sein.");
}

export async function arbeiterAnfrage(req: Request, f: () => Promise<unknown>): Promise<Response> {
  const ip = ipAus(req);
  const versuch = await pruefeUndZaehle("marketing-arbeiter-ip", ip, ARBEITER_IP_REGEL, "sperren");
  if (!versuch.erlaubt) return json(429, { fehler: "Zu viele Versuche." }, retryAfter(versuch.sperreSekunden));
  if (!(await pruefeSchluessel(req.headers.get("authorization")).catch(() => false))) {
    return json(401, { fehler: "Kein gültiger Schlüssel (Authorization: Bearer …). Erzeugen auf /admin/marketing/einstellungen." });
  }
  await limitZuruecksetzen("marketing-arbeiter-ip", ip).catch(() => null);
  const grenze = await pruefeUndZaehle("marketing-arbeiter", "schluessel", ARBEITER_REGEL);
  if (!grenze.erlaubt) return json(429, { fehler: "Zu viele Aufrufe — die Routine dreht sich im Kreis?" }, retryAfter(grenze.sperreSekunden));
  try {
    return json(200, await f());
  } catch (err) {
    if (err instanceof ArbeiterFehler) return json(err.status, { fehler: err.message });
    console.error("[Marketing] Arbeiter-Anfrage fehlgeschlagen:", err);
    return json(500, { fehler: "Interner Fehler — im Protokoll der App nachsehen." });
  }
}
