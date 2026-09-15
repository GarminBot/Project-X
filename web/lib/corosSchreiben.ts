// Geplante Einheiten bei COROS anlegen und loeschen — die Training-Plan-API
// (Abschnitte 6.2 und 6.3 der Referenz V2.1.1).
//
// Bewusst neben lib/coros.ts statt darin: das Modul dort ist der SYNC (lesen),
// wird von lib/sync.ts bei jedem Durchlauf geladen und hat mit dem Schreiben
// nichts zu tun. Dasselbe Muster wie lib/wahooSchreiben.ts.
//
// ── DER EINZEL-PUSH IST NEU (V2.1.1, 23.05.2026) ───────────────────────────
//
// Bis V2.1.0 gab es nur den Listen-Push (6.1): ein Zeitraum, bis zu 30
// Einheiten, und COROS ERSETZT den ganzen Zeitraum — was nicht in der Liste
// steht, faellt weg und kommt als deletedIds zurueck. Fuer unseren Ablauf
// (eine Einheit je Lauf, reserviert, mit Kennung) waere das ein Fremdkoerper.
// 6.3 nimmt EINE Einheit und "can be used to create or update a training
// workout": ein Upsert ueber unsere eigene Id. Damit entfaellt das
// "erst raeumen, dann anlegen" der anderen Ziele — die Id ist aus der
// geplanten Einheit abgeleitet, ein zweiter Push trifft denselben Eintrag.
//
// ── FORM ───────────────────────────────────────────────────────────────────
//
// application/x-www-form-urlencoded mit token, openId und `data` = das
// Workout als JSON-ZEICHENKETTE (6.3.3: "A JSON string containing a single
// Workout"). URLSearchParams kodiert den Wert — ein JSON mit `&` oder `+`
// im Titel wuerde ein roh verketteter Rumpf zerreissen.
//
// Loeschen (6.2) nimmt `workoutIds` als JSON-Array-Zeichenkette ("[100013,
// 100014]") und antwortet mit successIdList/failIdList. Geloescht werden nur
// Einheiten "that have not been executed in today's and future dates" — eine
// vergangene ist also NICHT loeschbar, und das ist kein Fehler unsererseits.

import { anbieterFetch, apiUrl } from "./anbieterFetch";
import { corosApiBase, corosFehler, type CorosZugang } from "./coros";

export class CorosSchreibFehler extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly gedrosselt: boolean;
  constructor(message: string, status: number, code: string | null = null, gedrosselt = false) {
    super(message);
    this.name = "CorosSchreibFehler";
    this.status = status;
    this.code = code;
    this.gedrosselt = gedrosselt;
  }
}

type Antwort = { result?: string; message?: string; data?: unknown };

async function form(zugang: CorosZugang, pfad: string, felder: Record<string, string>): Promise<Antwort> {
  const res = await anbieterFetch(apiUrl(corosApiBase(), pfad), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ token: zugang.token, openId: zugang.openId, ...felder }),
  });
  if (res.status === 429) throw new CorosSchreibFehler("COROS bremst gerade (zu viele Anfragen).", 429, null, true);
  if (res.status === 401 || res.status === 403) {
    throw new CorosSchreibFehler("COROS-Zugriff abgelaufen oder widerrufen — bitte neu verbinden.", res.status);
  }
  if (!res.ok) {
    const t = (await res.text().catch(() => "")).slice(0, 200);
    throw new CorosSchreibFehler(`COROS antwortete HTTP ${res.status}${t ? `: ${t}` : ""}`, res.status);
  }
  let a: Antwort;
  try {
    a = (await res.json()) as Antwort;
  } catch {
    throw new CorosSchreibFehler("COROS hat keine lesbare Antwort geliefert.", res.status);
  }
  const code = typeof a.result === "string" ? a.result : null;
  if (code && code !== "0000") {
    const f = corosFehler(code, a.message ?? null, res.status);
    // 5028 ist der Push-spezifische Code: "the data push failed".
    const text = code === "5028" ? `COROS hat die Einheit nicht angenommen (5028${a.message ? `: ${a.message}` : ""}).` : f.message;
    throw new CorosSchreibFehler(text, f.status, code);
  }
  return a;
}

/** 6.3 — anlegen oder aktualisieren. Das JSON kommt fertig aus lib/uhr/corosPlan.ts. */
export async function pusheCorosWorkout(zugang: CorosZugang, workout: object): Promise<void> {
  await form(zugang, "/coros/tp/workout/push", { data: JSON.stringify(workout) });
}

export type LoeschErgebnis = { erfolg: string[]; fehl: string[] };

/** 6.2 — loeschen. Liefert, was COROS geloescht hat und was nicht. */
export async function loescheCorosWorkouts(zugang: CorosZugang, ids: string[]): Promise<LoeschErgebnis> {
  if (ids.length === 0) return { erfolg: [], fehl: [] };
  // Als Zahlen im Array, wie das Beispiel der Referenz: [20002,100000,...].
  const a = await form(zugang, "/coros/tp/workout/deleteById", { workoutIds: `[${ids.map((i) => Number(i)).join(",")}]` });
  const d = (a.data ?? {}) as { successIdList?: unknown[]; failIdList?: unknown[] };
  return {
    erfolg: (d.successIdList ?? []).map(String),
    fehl: (d.failIdList ?? []).map(String),
  };
}
