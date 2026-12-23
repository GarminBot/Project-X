// Das MCP-Protokoll (Spezifikation 2025-11-25) — rein, ohne HTTP und Datenbank.
//
// ── ZUSTANDSLOS ─────────────────────────────────────────────────────────────
//
// Jede Anfrage ist ein einzelner JSON-RPC-Aufruf, die Antwort ein einzelnes
// JSON-Objekt. Keine Sitzung (MCP-Session-Id), kein SSE-Strom: Sniixx schickt
// der App nie von sich aus etwas, und auf Vercel lebt keine Verbindung ueber
// eine Invocation hinaus (CLAUDE.md, Regel 6). Die Spezifikation erlaubt genau
// das: "return Content-Type: application/json, to return one JSON object".
//
// ── VON HAND, NICHT MIT DEM SDK ─────────────────────────────────────────────
//
// Das TypeScript-SDK bringt einen Transport fuer Node-Streams und eine eigene
// zod-Version mit. Was wir brauchen, sind vier Methoden: initialize, ping,
// tools/list, tools/call. Das ist hier ganz zu lesen und mit dem Test-Runner
// des Projekts zu pruefen, ohne Abhaengigkeit, die bei jedem SDK-Update
// mitwandert.

/** Neueste zuerst. Fragt die App eine unbekannte an, antworten wir mit der neuesten (Lebenszyklus, "Version Negotiation"). */
export const PROTOKOLL_VERSIONEN = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const NEUESTE_VERSION = PROTOKOLL_VERSIONEN[0];

export const SERVER_INFO = {
  name: "sniixx",
  title: "Sniixx",
  version: "1.0.0",
  websiteUrl: "https://sniixx.com/mcp",
};

/**
 * Was die KI-App ueber Sniixx wissen muss, bevor sie ein Werkzeug ruft. Kurz —
 * es steht in jedem Gespraech, in dem Sniixx verbunden ist.
 */
export const ANLEITUNG = [
  "Sniixx hält Trainingsplan, Trainingseinheiten, Gesundheitswerte und Wettkämpfe dieses Athleten (Ausdauer- und Fitness-Sport).",
  "Fragen zum Plan beantwortest du nur aus get_training_plan, nie aus dem Gedächtnis oder einem hochgeladenen Dokument.",
  "Erst die gespeicherten Daten (get_activities, get_health_metrics, get_training_load); live abrufen (get_live_garmin_data und die anderen Live-Werkzeuge) nur, was dort fehlt.",
  "Änderungen am Plan gehen über edit_planned_workouts. Die Antwort enthält den neuen Stand und die Hinweise der Plan-Prüfung — gib sie weiter, statt eine Änderung zu behaupten, die nicht durchging.",
  "Daten, die nur von Strava kommen, liefert Sniixx nicht.",
  "Steht bei Werten Garmin als Quelle, nennst du sie mit, samt Gerät, wenn es dabeisteht.",
  "Du ersetzt keine ärztliche Abklärung: bei Fieber, Brustschmerz, Ohnmacht oder einer Verletzung rätst du zum Arzt.",
  "Antworte in der Sprache des Athleten; auf Deutsch schreibst du ss statt ß.",
].join(" ");

export const FEHLER = {
  PARSE: -32700,
  UNGUELTIG: -32600,
  METHODE: -32601,
  PARAMETER: -32602,
  INTERN: -32603,
} as const;

export type JsonRpcId = string | number;

export type Eingang =
  | { art: "anfrage"; id: JsonRpcId; method: string; params: unknown }
  | { art: "notiz"; method: string }
  | { art: "antwort" }
  | { art: "ungueltig"; id: JsonRpcId | null; grund: string };

function istId(x: unknown): x is JsonRpcId {
  return typeof x === "string" || (typeof x === "number" && Number.isFinite(x));
}

/** Was fuer eine Nachricht ist das? (Basis, "Messages") */
export function klassifiziere(body: unknown): Eingang {
  if (Array.isArray(body)) return { art: "ungueltig", id: null, grund: "Batches gibt es seit 2025-06-18 nicht mehr — eine Nachricht je Anfrage." };
  if (!body || typeof body !== "object") return { art: "ungueltig", id: null, grund: "Erwartet ein JSON-RPC-Objekt." };
  const m = body as Record<string, unknown>;
  const id = istId(m.id) ? m.id : null;
  if (m.jsonrpc !== "2.0") return { art: "ungueltig", id, grund: 'jsonrpc muss "2.0" sein.' };
  if (typeof m.method === "string") {
    if (m.id === undefined) return { art: "notiz", method: m.method };
    if (!istId(m.id)) return { art: "ungueltig", id: null, grund: "id muss Text oder Zahl sein." };
    return { art: "anfrage", id: m.id, method: m.method, params: m.params };
  }
  if (("result" in m || "error" in m) && m.id !== undefined) return { art: "antwort" };
  return { art: "ungueltig", id, grund: "Weder Anfrage noch Notiz noch Antwort." };
}

export function fehlerAntwort(id: JsonRpcId | null, code: number, message: string) {
  return { jsonrpc: "2.0" as const, id, error: { code, message } };
}

export function ergebnis(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0" as const, id, result };
}

/** Lebenszyklus: die angefragte Version, wenn wir sie koennen — sonst die neueste. */
export function verhandleVersion(angefragt: unknown): string {
  return typeof angefragt === "string" && (PROTOKOLL_VERSIONEN as readonly string[]).includes(angefragt) ? angefragt : NEUESTE_VERSION;
}

export function versionBekannt(v: string): boolean {
  return (PROTOKOLL_VERSIONEN as readonly string[]).includes(v);
}

export type WerkzeugAufruf = { text: string; fehler: boolean };

export type ProtokollKontext = {
  /** Die Definitionen fuer tools/list — schon nach Recht und Verbindungen gefiltert. */
  definitionen: () => Promise<object[]>;
  /**
   * Ein Werkzeug ausfuehren. null = gibt es fuer diese Verbindung nicht
   * (unbekannt, Recht fehlt, App nicht verbunden) — das wird ein JSON-RPC-
   * Fehler -32602, wie die Spezifikation es fuer unbekannte Werkzeuge zeigt.
   */
  rufe: (name: string, args: Record<string, unknown>) => Promise<WerkzeugAufruf | null>;
};

/** Beantwortet eine Anfrage. Wirft nie — ein Fehler wird zur JSON-RPC-Fehlerantwort. */
export async function beantworte(a: { id: JsonRpcId; method: string; params: unknown }, k: ProtokollKontext) {
  const params = a.params && typeof a.params === "object" && !Array.isArray(a.params) ? (a.params as Record<string, unknown>) : {};
  try {
    switch (a.method) {
      case "initialize":
        return ergebnis(a.id, {
          protocolVersion: verhandleVersion(params.protocolVersion),
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: ANLEITUNG,
        });
      case "ping":
        return ergebnis(a.id, {});
      case "tools/list":
        return ergebnis(a.id, { tools: await k.definitionen() });
      case "tools/call": {
        const name = params.name;
        if (typeof name !== "string" || !name) return fehlerAntwort(a.id, FEHLER.PARAMETER, "name fehlt.");
        const roh = params.arguments ?? {};
        if (!roh || typeof roh !== "object" || Array.isArray(roh)) return fehlerAntwort(a.id, FEHLER.PARAMETER, "arguments muss ein Objekt sein.");
        const r = await k.rufe(name, roh as Record<string, unknown>);
        if (!r) return fehlerAntwort(a.id, FEHLER.PARAMETER, `Unknown tool: ${name}`);
        return ergebnis(a.id, { content: [{ type: "text", text: r.text }], isError: r.fehler });
      }
      default:
        return fehlerAntwort(a.id, FEHLER.METHODE, `Methode nicht unterstützt: ${a.method}`);
    }
  } catch (err) {
    console.error(`[MCP] ${a.method} fehlgeschlagen:`, err);
    return fehlerAntwort(a.id, FEHLER.INTERN, "Interner Fehler.");
  }
}

/** So lang darf ein Werkzeug-Ergebnis werden (Claude Code kappt bei rund 25'000 Tokens). */
export const MAX_ERGEBNIS_ZEICHEN = 60_000;

export function kappe(text: string): string {
  if (text.length <= MAX_ERGEBNIS_ZEICHEN) return text;
  return `${text.slice(0, MAX_ERGEBNIS_ZEICHEN)}\n… (gekürzt — wähle einen kürzeren Zeitraum)`;
}
