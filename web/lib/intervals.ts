// Intervals.icu — der einzige Weg auf ein Geraet, der heute WEDER ein
// Partnerprogramm NOCH eine Freigabe braucht.
//
// Der Athlet erzeugt in seinen Intervals-Einstellungen einen API-Schluessel und
// traegt ihn bei uns ein. Kein OAuth-Antrag, keine Pruefung durch den
// Anbieter, keine Firma. Und Intervals reicht geplante Einheiten an Garmin,
// Wahoo, COROS, Suunto und Zwift weiter — damit erreicht dieser eine Adapter
// Geraete, fuer die es sonst gar keinen Weg gaebe (COROS und Suunto verlangen
// Partnerstatus, Polar hat ueberhaupt keine Schreib-API).
//
// ── WAS DER ATHLET IN INTERVALS EINSTELLEN MUSS ────────────────────────────
//
// Ohne diese zwei Dinge kommt bei uns alles gut an und auf der Uhr NICHTS —
// die schlimmste Sorte Fehler, weil sie wie Erfolg aussieht:
//
//  1. „Upload planned workouts" muss fuer das Geraet angehakt sein (Intervals
//     /settings). Wir lesen das beim Verbinden aus und sagen es ihm.
//  2. Die Schwellenwerte muessen in Intervals gesetzt sein. Fehlt dort die
//     Schwellenpace, laesst Intervals beim Garmin-Export die Tempo-Vorgaben
//     WEG und die Schritte landen als „No Target" auf der Uhr.
//     (forum.intervals.icu/t/…/130706, vom Moderator als beabsichtigt bestaetigt)
//
// ── GRENZEN, DIE AUS DER DOKUMENTATION BELEGT SIND ─────────────────────────
//
//  - Geraete bekommen nur die naechsten SIEBEN Tage. „Only the next 7 days of
//    planned workouts are uploaded to Garmin (and other integrations)."
//    (David, Betreiber, 2025-04-22). Der Rest rutscht nach.
//  - Ratengrenzen: 5000 Aufrufe/Tag, 2500 je 15 Minuten, 10/Sekunde je IP.
//    Bei Ueberschreitung 429 mit `Retry-After`.
//  - Cloudflare weist Anfragen ohne browseraehnlichen User-Agent teils ab —
//    deshalb setzen wir einen eigenen.

import { anbieterFetch, apiUrl } from "./anbieterFetch";

const API_BASE = "https://intervals.icu";
/** Ohne eigenen User-Agent kann Cloudflare die Anfrage abweisen (Betreiber-Hinweis). */
const USER_AGENT = "Sniixx-AI-Coach/1.0 (+https://sniixx.com)";

/**
 * „0" steht fuer den Athleten, dem der Schluessel gehoert. Erspart einen
 * Abruf und macht eine falsch gespeicherte Athleten-Kennung unmoeglich.
 * (David: „you can use '0' for the athlete id … This will use the athlete for
 * the API key or bearer token used to make the call.")
 */
const ICH = "0";

export class IntervalsFehler extends Error {
  // Felder ausdruecklich statt als Konstruktor-Parameter: der Test-Runner
  // laeuft im Strip-Modus von Node, der Parameter-Eigenschaften nicht kennt
  // (ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX). Eine Fehlerklasse, die sich nicht
  // testen laesst, ist die falsche Stelle zum Sparen.
  status: number;
  gedrosselt: boolean;
  constructor(message: string, status: number, gedrosselt = false) {
    super(message);
    this.status = status;
    this.gedrosselt = gedrosselt;
  }
}

function kopf(apiKey: string): HeadersInit {
  // HTTP Basic, Benutzername woertlich "API_KEY", Passwort der Schluessel.
  const basic = Buffer.from(`API_KEY:${apiKey}`).toString("base64");
  return {
    authorization: `Basic ${basic}`,
    "user-agent": USER_AGENT,
    accept: "application/json",
  };
}

async function ruf<T>(apiKey: string, pfad: string, init: RequestInit = {}): Promise<T> {
  const res = await anbieterFetch(apiUrl(API_BASE, pfad), {
    ...init,
    headers: { ...kopf(apiKey), ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  if (res.status === 429) {
    const warte = res.headers.get("retry-after");
    throw new IntervalsFehler(
      `Intervals.icu bremst gerade${warte ? ` (erneut in ${warte}s)` : ""}.`,
      429,
      true,
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new IntervalsFehler(
      "Intervals.icu hat den API-Schlüssel abgelehnt. Erzeuge in deinen Intervals-Einstellungen einen neuen und trage ihn erneut ein.",
      res.status,
    );
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 200);
    throw new IntervalsFehler(`Intervals.icu antwortete ${res.status}${text ? `: ${text}` : ""}`, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Wohin Intervals geplante Einheiten weiterreicht — genau die Schalter, ohne
 * die auf der Uhr nichts ankommt.
 */
export type IntervalsWeitergabe = {
  garmin: boolean;
  wahoo: boolean;
  coros: boolean;
  suunto: boolean;
  zwift: boolean;
  // Zepp (Amazfit) und Huawei stehen in der Spezifikation mit demselben
  // Schalter. Ohne sie bekam ein Amazfit-Athlet „kein Gerät eingestellt“
  // angezeigt, obwohl Intervals seine Uhr beliefert.
  zepp: boolean;
  huawei: boolean;
};

export type IntervalsAthlet = {
  id: string;
  name: string | null;
  weitergabe: IntervalsWeitergabe;
  /** Welche Ziele wirken: fehlt der Wert in Intervals, faellt die Vorgabe dort still weg. */
  hatSchwellenpace: boolean;
  hatFtp: boolean;
  hatLthr: boolean;
};

function ja(v: unknown): boolean {
  return v === true;
}

/**
 * Prueft den Schluessel und liest in EINEM Abruf mit, was der Athlet in
 * Intervals eingestellt hat. Beides zusammen, weil beides beim Verbinden
 * gebraucht wird — und weil ein zweiter Abruf nur eine weitere Stelle waere,
 * an der etwas schiefgehen kann.
 */
export async function pruefeIntervalsSchluessel(apiKey: string): Promise<IntervalsAthlet> {
  const a = await ruf<Record<string, unknown>>(apiKey, `/api/v1/athlete/${ICH}`);
  const einstellungen = Array.isArray(a.sportSettings) ? (a.sportSettings as Record<string, unknown>[]) : [];
  const irgendwo = (feld: string) => einstellungen.some((s) => typeof s[feld] === "number" && (s[feld] as number) > 0);
  return {
    id: typeof a.id === "string" ? a.id : String(a.id ?? ""),
    name: typeof a.name === "string" ? a.name : null,
    weitergabe: {
      garmin: ja(a.icu_garmin_upload_workouts),
      wahoo: ja(a.wahoo_upload_workouts),
      coros: ja(a.coros_upload_workouts),
      suunto: ja(a.suunto_upload_workouts),
      zwift: ja(a.zwift_upload_workouts),
      zepp: ja(a.zepp_upload_workouts),
      huawei: ja(a.huawei_upload_workouts),
    },
    hatSchwellenpace: irgendwo("threshold_pace"),
    hatFtp: irgendwo("ftp"),
    hatLthr: irgendwo("lthr"),
  };
}

export type IntervalsEvent = {
  category: "WORKOUT";
  type: string;
  /** Lokale Zeit OHNE Zonenangabe, z.B. "2026-09-12T17:00:00". */
  start_date_local: string;
  name: string;
  description: string;
  external_id: string;
  /** Wonach die Uhr steuern soll, wenn mehrere Vorgaben moeglich waeren. */
  target?: "AUTO" | "POWER" | "HR" | "PACE";
};

/**
 * Legt eine Einheit an.
 *
 * `upsert=true` gleicht ueber `external_id` ab. `upsertOnUid` und
 * `updatePlanApplied` stehen in der Spezifikation als Pflichtfelder, waehrend
 * jedes belegte Beispiel ohne sie auskommt — deshalb ausdruecklich mitgegeben
 * statt sich auf eine Vorgabe zu verlassen, die es vielleicht nicht gibt.
 */
export async function legeIntervalsEventAn(
  apiKey: string,
  event: IntervalsEvent,
): Promise<{ id: string | null; schritte: number | null }> {
  const antwort = await ruf<{ id?: number | string; workout_doc?: { steps?: unknown } | null }[]>(
    apiKey,
    `/api/v1/athlete/${ICH}/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false`,
    { method: "POST", body: JSON.stringify([event]) },
  );
  const erstes = Array.isArray(antwort) ? antwort[0] : undefined;
  const id = erstes?.id;
  // Wie viele Schritte Intervals aus dem Text GELESEN hat. Intervals baut
  // `workout_doc` selbst aus `description`; steht dort nichts, ist der Text
  // als Notiz angekommen und die Uhr bekommt eine Einheit ohne Schritte —
  // von hier aus sonst unsichtbar. null heisst: die Antwort sagt es nicht.
  const steps = erstes?.workout_doc?.steps;
  return { id: id == null ? null : String(id), schritte: Array.isArray(steps) ? steps.length : null };
}

/**
 * Loescht einen Eintrag — ueber die Event-Nummer von Intervals, wo wir sie
 * kennen.
 *
 * Ueber `external_id` zu loeschen gilt laut Spezifikation nur fuer Events,
 * die „created by the calling OAuth application" sind. Wir rufen mit dem
 * API-Schluessel des Athleten, nicht als OAuth-App — ob Intervals die eigene
 * Kennung dann trotzdem zuordnet, steht nirgends. Ueber die Nummer gibt es
 * diese Einschraenkung nicht. Schickt man beides, nimmt Intervals die
 * `external_id`; deshalb geht immer nur EINES mit. Die eigene Kennung bleibt
 * der Rueckfall fuer den einen Fall, in dem wir die Nummer nie gesehen haben
 * (die Antwort beim Anlegen ging verloren).
 *
 * „Events that do not exist are ignored" — ein bereits verschwundener Eintrag
 * ist also kein Fehler, sondern genau der gewuenschte Zustand.
 */
export async function loescheIntervalsEvent(
  apiKey: string,
  wen: { eventId?: string | null; externeId?: string | null },
): Promise<void> {
  const nummer = wen.eventId && /^\d+$/.test(wen.eventId) ? Number(wen.eventId) : null;
  const ziel = nummer != null ? { id: nummer } : wen.externeId ? { external_id: wen.externeId } : null;
  if (!ziel) return;
  await ruf(apiKey, `/api/v1/athlete/${ICH}/events/bulk-delete`, {
    method: "PUT",
    body: JSON.stringify([ziel]),
  });
}
