// Strava-Segmente einer Einheit auswerten.
//
// WARUM: Nach einem Lauf sagt "12 km in 62 Min bei Puls 142" nichts darüber,
// ob der Athlet in Form ist — Streckenprofil, Wind und Länge unterscheiden
// sich jedes Mal. Ein Segment schaltet genau das aus: derselbe Abschnitt,
// dieselbe Steigung, verglichen mit den eigenen früheren Versuchen. Eine
// persönliche Bestzeit auf einem bekannten Anstieg ist damit ein Formsignal,
// das aus keiner anderen Zahl hervorgeht.
//
// EIN ABRUF PRO EINHEIT, EINMALIG. Die Werte ändern sich nach dem Training
// nicht mehr — dieselbe Überlegung wie bei lib/garminActivityDetail.ts.
// Stravas Leselimit ist eng (siehe LIMIT-Kommentar unten), deshalb sequenziell
// und mit hartem Deckel pro Durchlauf.
//
// KEINE NEUE BERECHTIGUNG NÖTIG: `segment_efforts` kommt aus der normalen
// Aktivitäts-Detailansicht, sobald `include_all_efforts=true` gesetzt ist.
// Der bestehende Scope `activity:read_all` (lib/strava.ts) deckt das ab.

import type { StravaSegmentErgebnis } from "@/db/schema";
import { anbieterFetch } from "./anbieterFetch";
import { protokolliereLimit } from "./strava";

// Strava deckelt Lesezugriffe deutlich enger als Schreibzugriffe. Der Abruf
// hier kommt zusätzlich zum normalen Aktivitäts-Sync, deshalb ein knapper
// Deckel pro Durchlauf: im Normalbetrieb fällt höchstens eine neue Einheit an,
// und ein Rückstau nach einem Ausfall soll das Kontingent nicht leerräumen.
export const MAX_SEGMENT_ABRUFE_PRO_LAUF = 3;

/** Wie viele Segmente höchstens gespeichert werden. Ein Stadtlauf kann 40 kreuzen. */
const MAX_SEGMENTE = 12;

/**
 * Kürzer als das ist kein Segment, das eine Aussage trägt — die Zeit darauf
 * wird von Ampeln, Kurven und der GPS-Ungenauigkeit dominiert.
 */
const MIN_SEGMENT_METER = 300;

type RohEffort = {
  name?: string;
  elapsed_time?: number;
  moving_time?: number;
  distance?: number;
  average_heartrate?: number;
  average_watts?: number;
  pr_rank?: number | null;
  segment?: {
    name?: string;
    distance?: number;
    average_grade?: number;
    total_elevation_gain?: number;
    elevation_high?: number;
    elevation_low?: number;
    athlete_pr_effort?: { effort_count?: number } | null;
  } | null;
  achievements?: { type_id?: number; rank?: number }[] | null;
};

export class StravaSegmentError extends Error {}

/**
 * Segmente einer Aktivität holen und auf das Verwertbare eindampfen.
 *
 * Wirft nur bei einem echten Zugriffsproblem (Token abgelaufen, Rate-Limit) —
 * eine Einheit ohne Segmente ist der Normalfall und ergibt eine leere Liste.
 */
export async function fetchStravaSegments(accessToken: string, activityId: string): Promise<StravaSegmentErgebnis[]> {
  const res = await anbieterFetch(
    `https://www.strava.com/api/v3/activities/${activityId}?include_all_efforts=true`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  await protokolliereLimit(res, "Segmente");
  if (res.status === 429) throw new StravaSegmentError("Strava-Limit erreicht — später erneut.");
  if (res.status === 404) return [];
  if (!res.ok) throw new StravaSegmentError(`Strava-Segmentabruf fehlgeschlagen: ${res.status}`);

  const daten = (await res.json()) as { segment_efforts?: RohEffort[] };
  const roh = Array.isArray(daten.segment_efforts) ? daten.segment_efforts : [];

  const zahl = (v: unknown, min: number, max: number): number | undefined =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
  /** Wie zahl(), aber ganzzahlig — Strava liefert den Puls mit Nachkommastelle. */
  const ganz = (v: unknown, min: number, max: number): number | undefined => {
    const n = zahl(v, min, max);
    return n == null ? undefined : Math.round(n);
  };

  const gemappt: StravaSegmentErgebnis[] = [];
  for (const e of roh) {
    const meter = e.distance ?? e.segment?.distance;
    // elapsed_time ist die Zeit AUF dem Segment und die Grösse, die Strava
    // selbst für den Vergleich benutzt — moving_time wäre eine andere und
    // würde die Bestzeit-Angabe unvergleichbar machen.
    const sek = e.elapsed_time ?? e.moving_time;
    if (typeof meter !== "number" || typeof sek !== "number" || meter < MIN_SEGMENT_METER || sek <= 0) continue;
    const name = (e.segment?.name ?? e.name ?? "").trim();
    if (!name) continue;

    gemappt.push({
      name,
      sekunden: Math.round(sek),
      distanzM: Math.round(meter),
      // Steigung in Prozent, kann negativ sein (Gefälle).
      steigungProzent: zahl(e.segment?.average_grade, -30, 30),
      hoehenmeter: ganz(e.segment?.total_elevation_gain, 0, 3000),
      puls: ganz(e.average_heartrate, 60, 250),
      // 0 Watt heisst bei Strava "kein Wert", nicht "nicht getreten".
      watt: ganz(e.average_watts, 1, 2500),
      // pr_rank ist null, wenn der Versuch nicht unter den eigenen Top 3 war.
      prRang: ganz(e.pr_rank ?? undefined, 1, 3),
      versuche: ganz(e.segment?.athlete_pr_effort?.effort_count, 1, 100_000),
    });
  }

  // AUSWAHL, nicht Vollständigkeit: den Coach interessiert nicht jedes
  // gekreuzte Segment, sondern wo etwas Bemerkenswertes passiert ist.
  // Reihenfolge: persönliche Ränge zuerst, dann die längsten Abschnitte.
  gemappt.sort((a, b) => {
    const ra = a.prRang ?? 99;
    const rb = b.prRang ?? 99;
    if (ra !== rb) return ra - rb;
    return b.distanzM - a.distanzM;
  });
  return gemappt.slice(0, MAX_SEGMENTE);
}

function zeit(sek: number): string {
  const m = Math.floor(sek / 60);
  const s = Math.round(sek % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}

/**
 * Segmente für den Coach-Kontext — eine kompakte Zeile, keine Tabelle.
 *
 * Gerendert wird nur, was eine Aussage trägt: persönliche Ränge und relevante
 * Anstiege. Ein Segment ohne Rang und ohne Steigung ist für die Beurteilung
 * einer Einheit belanglos und kostet nur Tokens.
 */
export function renderSegmente(segmente: StravaSegmentErgebnis[] | null | undefined, herkunft?: string): string {
  if (!segmente?.length) return "";
  const bemerkenswert = segmente.filter((s) => s.prRang != null || (s.steigungProzent ?? 0) >= 3);
  if (bemerkenswert.length === 0) return "";

  const teile = bemerkenswert.slice(0, 4).map((s) => {
    const rang =
      s.prRang === 1
        ? " — persönliche Bestzeit"
        : s.prRang === 2
          ? " — zweitbeste Zeit"
          : s.prRang === 3
            ? " — drittbeste Zeit"
            : "";
    const steig = s.steigungProzent != null && s.steigungProzent >= 3 ? `, ${s.steigungProzent.toFixed(1)}%` : "";
    const km = (s.distanzM / 1000).toFixed(2);
    return `${s.name} (${km} km${steig}): ${zeit(s.sekunden)}${s.puls ? `, ${s.puls} bpm` : ""}${rang}`;
  });
  // Die Einordnung des Rangs MUSS dabeistehen: er ist eine Momentaufnahme vom
  // Upload-Zeitpunkt, kein Live-Rang (siehe StravaSegmentErgebnis in schema.ts).
  const woher = herkunft ? ` aus der Einheit ${herkunft}` : "";
  return `- Segment-Vergleiche${woher} (gleiche Abschnitte wie frueher): ${teile.join(" | ")} (Rang jeweils gegen die eigenen früheren Versuche, Stand Upload)`;
}
