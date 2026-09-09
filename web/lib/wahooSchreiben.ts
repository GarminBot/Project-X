// Geplante Einheiten bei Wahoo anlegen — der Schreib-Teil der Cloud API.
//
// Bewusst neben lib/wahoo.ts statt darin: das Modul dort ist der SYNC (lesen),
// wird von lib/sync.ts bei jedem Durchlauf geladen und hat mit dem Schreiben
// nichts zu tun. Was nur der Push braucht, gehoert nicht in den Lesepfad.
//
// ── WAHOO IST ZWEISTUFIG, UND DAS IST KEINE UMSTAENDLICHKEIT ───────────────
//
// Wahoo trennt den PLAN (die Schrittfolge, liegt in der Bibliothek des
// Athleten) vom WORKOUT (der Termin, verweist auf einen Plan). Woertlich:
// „A user should only have a single copy of a plan that can then be referenced
// by multiple workout instances. As a result creating a planned workout is a
// two-step process."  (cloud-api.wahooligan.com)
//
// Fuer uns heisst das: zwei Aufrufe je Einheit und ZWEI Kennungen, die beide
// gespeichert werden muessen — es gibt KEINEN Upsert ueber `external_id`. Die
// Doku empfiehlt das Feld nur als Praxis gegen Duplikate; wiederfinden laesst
// sich ein Plan ausschliesslich ueber `GET /v1/plans?external_id=…`.
//
// ── DIE FALLE, DIE WAHOOS EIGENES BEISPIEL HAT ────────────────────────────
//
// Die Plan-Datei geht als Data-URI mit Base64 in einem FORMULARFELD mit. Base64
// enthaelt `+` und `=` — beides Trennzeichen in
// application/x-www-form-urlencoded. Wahoos Beispiel benutzt schlichtes `-d`
// und wuerde mit echten Daten eine zerstoerte Datei senden. Deshalb hier
// URLSearchParams, das jeden Wert kodiert.
//
// ── WAS DER ATHLET DAVON SIEHT ────────────────────────────────────────────
//
// „In order for a plan to be displayed in the ELEMNT app and bike
// computer/RIVAL, the plan must be attached to a workout that is scheduled for
// the current day through six days from the current day." Also heute plus
// sechs Tage. Weiter im Voraus anzulegen ist erlaubt und sichtbar wird es
// nicht — deshalb pusht der Adapter genau dieses Fenster.

import { anbieterFetch, apiUrl } from "./anbieterFetch";

const API_BASE = "https://api.wahooligan.com";

export class WahooSchreibFehler extends Error {
  status: number;
  gedrosselt: boolean;
  constructor(message: string, status: number, gedrosselt = false) {
    super(message);
    this.status = status;
    this.gedrosselt = gedrosselt;
  }
}

async function form<T>(token: string, pfad: string, felder: Record<string, string>, methode = "POST"): Promise<T> {
  // URLSearchParams kodiert jeden Wert — genau das, was Wahoos Beispiel fehlt.
  const body = new URLSearchParams(felder);
  return ruf<T>(token, pfad, { method: methode, body, headers: { "content-type": "application/x-www-form-urlencoded" } });
}

async function ruf<T>(token: string, pfad: string, init: RequestInit = {}): Promise<T> {
  const res = await anbieterFetch(apiUrl(API_BASE, pfad), {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init.headers ?? {}) },
  });
  if (res.status === 429) {
    const warte = res.headers.get("x-ratelimit-reset");
    throw new WahooSchreibFehler(`Wahoo bremst gerade${warte ? ` (erneut in ${warte}s)` : ""}.`, 429, true);
  }
  if (res.status === 401) {
    throw new WahooSchreibFehler("Wahoo-Zugriff abgelaufen oder widerrufen — bitte neu verbinden.", 401);
  }
  if (res.status === 403) {
    // Der wahrscheinlichste Fall: die Verbindung stammt aus der Zeit vor den
    // Schreib-Scopes. Ein Token traegt die Rechte, die beim Erteilen galten.
    throw new WahooSchreibFehler(
      "Wahoo verweigert das Schreiben. Trenne die Verbindung einmal und verbinde neu — dann fragen wir die Schreibrechte mit ab.",
      403,
    );
  }
  // 404 beim Loeschen heisst „gibt es nicht mehr" und ist der gewuenschte Zustand.
  if (res.status === 404) return undefined as T;
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 200);
    throw new WahooSchreibFehler(`Wahoo antwortete ${res.status}${text ? `: ${text}` : ""}`, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => undefined)) as T;
}

/**
 * Die Schrittfolge in die Bibliothek des Athleten legen.
 *
 * `provider_updated_at` ist Pflicht und dient Wahoo dazu, eine aeltere Fassung
 * zu erkennen — wir setzen den Zeitpunkt des Hochladens.
 */
export async function ladeWahooPlanHoch(
  token: string,
  plan: { json: string; externalId: string; dateiname?: string },
): Promise<string> {
  const b64 = Buffer.from(plan.json, "utf8").toString("base64");
  const antwort = await form<{ id?: number | string }>(token, "/v1/plans", {
    "plan[file]": `data:application/json;base64,${b64}`,
    "plan[filename]": plan.dateiname ?? "plan.json",
    "plan[external_id]": plan.externalId,
    "plan[provider_updated_at]": new Date().toISOString(),
  });
  const id = antwort?.id;
  if (id == null) throw new WahooSchreibFehler("Wahoo hat den Plan angenommen, aber keine Kennung zurueckgegeben.", 200);
  return String(id);
}

/**
 * Den Termin anlegen und mit dem Plan verknuepfen.
 *
 * `starts` UND `day_code` gehen beide mit. `starts` ist laut Parametertabelle
 * Pflicht, `day_code` ist Wahoos eigener Weg fuer „ein Datum ohne behauptete
 * Uhrzeit" — und weil unser Plan meist nur den Tag kennt, ist der zweite die
 * ehrlichere Angabe. Beide zusammen sind belegt zulaessig; welcher gewinnt,
 * ist nicht dokumentiert.
 */
export async function terminiereWahooWorkout(
  token: string,
  w: { name: string; kennung: string; typId: number; startsUtc: string; dayCode: number; minuten: number; planId: string },
): Promise<string> {
  const antwort = await form<{ id?: number | string }>(token, "/v1/workouts", {
    "workout[name]": w.name.slice(0, 200),
    "workout[workout_token]": w.kennung,
    "workout[workout_type_id]": String(w.typId),
    "workout[starts]": w.startsUtc,
    "workout[day_code]": String(w.dayCode),
    "workout[minutes]": String(Math.max(1, Math.round(w.minuten))),
    "workout[plan_id]": w.planId,
  });
  const id = antwort?.id;
  if (id == null) throw new WahooSchreibFehler("Wahoo hat den Termin angenommen, aber keine Kennung zurueckgegeben.", 200);
  return String(id);
}

/**
 * Termin und Plan entfernen — in dieser Reihenfolge.
 *
 * Wahoo loest die Verknuepfung beim Loeschen eines Plans nur auf, statt den
 * Termin mitzunehmen: „Workouts that are associated with a plan will not be
 * deleted, but the workouts will lose their association with the plan." Ein
 * Plan ohne Termin ist unsichtbar, ein Termin ohne Plan bleibt als leerer
 * Eintrag im Kalender stehen. Also zuerst der Termin.
 */
export async function loescheWahooWorkout(token: string, id: string): Promise<void> {
  await ruf(token, `/v1/workouts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function loescheWahooPlan(token: string, id: string): Promise<void> {
  await ruf(token, `/v1/plans/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * Verstrichene Tage seit dem 01.01.2020.
 *
 * WAHOOS BESCHREIBUNG WIDERSPRICHT WAHOOS EIGENEN BEISPIELEN, und die
 * Beispiele gewinnen. Der Text sagt: „how many days it has been since January
 * 1st 2020 (daycode of 1)" — daraus laese man 01.01.2020 = 1 und mit +1
 * weiter. Die zwei durchgerechneten Beispiele daneben sagen etwas anderes:
 *
 *   01.01.2021 → 366   (verstrichene Tage; mit +1 waeren es 367)
 *   12.09.2024 → 1716  (verstrichene Tage; mit +1 waeren es 1717)
 *
 * Beide gehen genau dann auf, wenn NICHT addiert wird. Zwei durchgerechnete
 * Zahlen sind belastbarer als ein Klammerzusatz — also ohne +1. Praktisch
 * folgenlos waere der Unterschied nicht: ein Tag daneben heisst, die Einheit
 * steht am falschen Tag im Kalender.
 *
 * Reine Datums-Arithmetik ueber Date.UTC, damit keine Zeitzone hineinspielt.
 */
export function wahooDayCode(isoDatum: string): number {
  const [j, m, t] = isoDatum.split("-").map(Number);
  return Math.round((Date.UTC(j, m - 1, t) - Date.UTC(2020, 0, 1)) / 86_400_000);
}
