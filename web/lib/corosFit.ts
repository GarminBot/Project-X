// Die .fit-Datei einer COROS-Einheit lesen — Puls, Runden, Zonen, Leistung.
//
// ── WARUM ES DIESES MODUL BRAUCHT ──────────────────────────────────────────
//
// COROS' Trainingsliste (4.2) traegt KEINEN Puls. Ohne ihn rechnet die
// Trainingslast mit dem pauschalen Ersatzfaktor, die Post-Workout-Nachricht
// kennt keine Intensitaet, und /analytics zeigt keine Zonen. Die Referenz
// sagt selbst, wo das alles liegt: "COROS prefers partners to support
// detailed workout file in .fit format" (5.1). Die Datei ist der Weg.
//
// Gelesen wird mit Garmins eigenem Decoder (@garmin/fitsdk) — derselbe, gegen
// den tests/uhrFitDatei.test.mjs unsere geschriebenen Workouts prueft. Aus
// den Sekundenwerten entsteht dann DIESELBE Detailansicht wie bei Garmin und
// Apple Health (GarminActivityDetail, lib/healthkit/workoutDetail.ts), damit
// Post-Workout-Bericht, Execution-Engine und /analytics ohne Sonderfall lesen.
//
// ── ZWEI FIT-EIGENHEITEN, die sonst falsche Zahlen ergeben ─────────────────
//
// 1. `distance` im record ist KUMULIERT (Meter seit Start). Unser Verlauf
//    will Meter je Sekunde — also die Differenz zum Vorgaenger.
// 2. `cadence` ist zu Fuss HALB: FIT zaehlt Umdrehungen je Minute (ein
//    Bein), die Uhr zeigt Schritte je Minute. 85 in der Datei sind 170 auf
//    dem Display, beim Wandern 55 sind 110. Beim Rad stimmt die Zahl so.
//
// ── SSRF ───────────────────────────────────────────────────────────────────
//
// Die Adresse kommt aus COROS' Antwort, also von aussen. Geladen wird nur
// von *.coros.com ueber https — sonst waere ein manipulierter Rumpf (der Push
// ist nur ueber ein geteiltes Geheimnis gesichert) ein Abruf gegen beliebige
// interne Adressen. Dazu eine Groessengrenze: ein FIT-Ultramarathon hat ein
// paar Megabyte, mehr nicht.

import type { GarminActivityDetail, GarminRunde, PerformanceSettings, WorkoutVerlauf } from "@/db/schema";
import { anbieterFetch } from "./anbieterFetch";
import { COROS_SOURCE, CorosApiError, fetchCorosFitUrl, type CorosActivity, type CorosZugang } from "./coros";
import { nurEchteArten, rundeDazu, rundeMehr, werteDerEinheit, zusatzReihen, type FitNachrichten } from "./fitWerte";
// detailAusVerlauf ist rein (keine Datenbank) — dieselbe Rechnung wie fuer Apple Health.
import { detailAusVerlauf } from "./healthkit/workoutDetail";
import { hmBereich } from "./hoehenmeter";

/** So lange gilt ein Messwert hoechstens, bis der naechste kommt. */
const MAX_LUECKE_SEK = 120;
/** Groesser wird keine Trainingsdatei — darueber ist etwas anderes im Spiel. */
export const FIT_MAX_BYTES = 25 * 1024 * 1024;
/**
 * Wie viele Runden hoechstens. Bis zum 24.12.2026 waren es 60, und bei der ersten Einheit ueber den
 * offiziellen Garmin-Weg fehlte die dritte Serie: 3x13x 30/15 Sekunden sind 82 Runden.
 */
const MAX_RUNDEN = 200;
/** Darunter (m/s) steht man: 1 m in 15 Sekunden ist kein Tempo von 250 min/km. Wie leseRunden in lib/garminActivityDetail.ts. */
const TEMPO_AB_MPS = 0.5;

export class CorosFitError extends Error {
  readonly gedrosselt: boolean;
  constructor(message: string, gedrosselt = false) {
    super(message);
    this.name = "CorosFitError";
    this.gedrosselt = gedrosselt;
  }
}

/** Nur COROS' eigene Ablage. */
export function istErlaubteFitAdresse(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "coros.com" || u.hostname.endsWith(".coros.com"));
  } catch {
    return false;
  }
}

export async function ladeFit(url: string): Promise<Uint8Array> {
  if (!istErlaubteFitAdresse(url)) throw new CorosFitError("Die .fit-Adresse zeigt nicht auf coros.com — nicht geladen.");
  const res = await anbieterFetch(url);
  if (res.status === 429) throw new CorosFitError("COROS bremst gerade beim Dateiabruf.", true);
  if (!res.ok) throw new CorosFitError(`.fit-Datei nicht ladbar (HTTP ${res.status}).`);
  const laenge = Number(res.headers.get("content-length") ?? 0);
  if (laenge > FIT_MAX_BYTES) throw new CorosFitError(`.fit-Datei zu gross (${Math.round(laenge / 1024 / 1024)} MB).`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > FIT_MAX_BYTES) throw new CorosFitError(".fit-Datei zu gross.");
  return buf;
}

// ── Lesen ───────────────────────────────────────────────────────────────────

type Mesg = Record<string, unknown>;

function n(obj: Mesg | undefined, k: string): number | null {
  const v = obj?.[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function datum(obj: Mesg | undefined, k: string): Date | null {
  const v = obj?.[k];
  if (v instanceof Date && Number.isFinite(v.getTime())) return v;
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v);
  return null;
}
/** Der Wert, wenn er im offenen Intervall (min, max) liegt — sonst null. */
function plausibel(v: number | null, min: number, max: number): number | null {
  return v != null && v > min && v < max ? v : null;
}
function runde(v: number | null, stellen: number): number | null {
  if (v == null) return null;
  const f = 10 ** stellen;
  return Math.round(v * f) / f;
}

export type FitDetail = {
  detail: GarminActivityDetail;
  avgHr: number | null;
  watt: { avg: number | null; norm: number | null; max: number | null };
  /** Kadenz in Schritten bzw. Umdrehungen je Minute, wie die Uhr sie zeigt. */
  cadence: number | null;
  /** Die Aufzeichnung selbst, je Sekunde ein Wert (lib/garminFit.ts speichert sie). */
  verlauf: WorkoutVerlauf | null;
};

/**
 * Aus den Nachrichten einer FIT-Datei die Detailansicht bauen. Rein; die
 * Nachrichten kommen vom Decoder (tests bauen sie mit Garmins Encoder).
 */
export function detailAusFitNachrichten(
  messages: FitNachrichten,
  p: { type: string; settings: PerformanceSettings | null | undefined },
): FitDetail {
  const session = messages.sessionMesgs?.[0];
  const records = messages.recordMesgs ?? [];
  const laps = messages.lapMesgs ?? [];
  const zuFuss = hmBereich(p.type) === "fuss";

  // ── Verlauf auf ein 1-Sekunden-Raster ─────────────────────────────────────
  //
  // Viele Uhren schreiben nur, wenn sich etwas aendert, also alle paar Sekunden
  // einen Punkt. Alles dahinter zaehlt aber Sekunden MIT Wert: aus einer Stunde
  // in Zone 2 wurde so eine Viertelstunde. Ein Wert gilt deshalb, bis der
  // naechste kommt, und der Weg verteilt sich auf die Sekunden dazwischen —
  // nur nicht ueber eine Pause hinweg, und die steht in der Datei.
  let verlauf: WorkoutVerlauf | null = null;
  const start = records.length ? datum(records[0], "timestamp") : null;
  if (start && records.length > 1) {
    const idx = (r: Mesg) => {
      const t = datum(r, "timestamp");
      return t ? Math.round((t.getTime() - start.getTime()) / 1000) : -1;
    };
    const letzte = idx(records[records.length - 1]);
    // Ein Verlauf laenger als 30 Stunden ist keiner mehr, sondern eine kaputte Zeitachse.
    if (letzte > 0 && letzte < 30 * 3600) {
      const len = letzte + 1;
      const hr: (number | null)[] = new Array(len).fill(null);
      const power: (number | null)[] = new Array(len).fill(null);
      const cad: (number | null)[] = new Array(len).fill(null);
      const dist: (number | null)[] = new Array(len).fill(null);
      const alt: (number | null)[] = new Array(len).fill(null);
      // Wo die Uhr stand. Ein Start verraet die Pause auch, wenn nach dem Stopp noch ein Punkt kam.
      const halte = (messages.eventMesgs ?? []).flatMap((e) => {
        if (e.event !== "timer" || typeof e.eventType !== "string") return [];
        return e.eventType.startsWith("stop") ? [idx(e)] : e.eventType === "start" ? [idx(e) - 1] : [];
      });
      // Nennt die Datei weder Start noch Stopp, verraet nur die Laenge der Luecke eine Pause.
      const abstaende = records.slice(1).map((r, k) => idx(r) - idx(records[k])).sort((a, b) => a - b);
      const maxLuecke = halte.length > 0 ? MAX_LUECKE_SEK : Math.min(MAX_LUECKE_SEK, Math.max(10, 3 * abstaende[abstaende.length >> 1]));
      let vorher: number | null = null;
      let vorherDist: number | null = null;
      let hatHr = false;
      let hatPower = false;
      let hatCad = false;
      let hatDist = false;
      let hatAlt = false;
      for (const r of records) {
        const i = idx(r);
        if (i < 0 || i >= len) continue;
        const von: number = vorher ?? i;
        const verbunden = i - von > 1 && i - von <= maxLuecke && !halte.some((h) => h >= von && h < i);
        if (verbunden) for (const reihe of [hr, power, cad, alt]) reihe.fill(reihe[von], von + 1, i);
        const h = n(r, "heartRate");
        if (h != null && h > 0) {
          hr[i] = h;
          hatHr = true;
        }
        const w = n(r, "power");
        if (w != null && w >= 0) {
          power[i] = w;
          hatPower = true;
        }
        const c = n(r, "cadence");
        if (c != null && c > 0) {
          cad[i] = zuFuss ? c * 2 + (n(r, "fractionalCadence") ?? 0) * 2 : c;
          hatCad = true;
        }
        const d = n(r, "distance");
        if (d != null && d >= 0) {
          if (vorherDist == null) dist[i] = 0;
          else if (d >= vorherDist) {
            const ab = verbunden ? von + 1 : i;
            for (let j = ab; j <= i; j++) dist[j] = runde((dist[j] ?? 0) + (d - vorherDist) / (i - ab + 1), 2);
          }
          vorherDist = d;
          hatDist = true;
        }
        const m = plausibel(n(r, "enhancedAltitude") ?? n(r, "altitude"), -450, 9000);
        if (m != null) {
          alt[i] = runde(m, 1);
          hatAlt = true;
        }
        vorher = Math.max(von, i);
      }
      const reihen: Record<string, (number | null)[]> = {};
      if (hatHr) reihen.heartRate = hr;
      if (hatPower) reihen.power = power;
      if (hatCad) reihen.cadence = cad;
      if (hatDist) reihen.distance = dist;
      if (hatAlt) reihen.altitude = alt;
      const zusatz = zusatzReihen(records, start.getTime(), len, p.type);
      if (Object.keys(reihen).length > 0) verlauf = { schrittSek: 1, startAt: start.toISOString(), reihen, ...(zusatz ? { zusatz } : {}) };
    }
  }

  // Die Detailansicht aus dem Verlauf — dieselbe Rechnung wie fuer Apple Health.
  const ausVerlauf = detailAusVerlauf(verlauf, p);

  // ── Session gewinnt bei den Summen ────────────────────────────────────────
  const detail: GarminActivityDetail = { quelle: COROS_SOURCE, ...ausVerlauf.detail, ...werteDerEinheit(messages, p.type) };
  // Plausibel ODER Rueckfall: ein unplausibler Session-Wert (999) darf den
  // Verlauf nicht mit verwerfen — sonst faellt der Wert ganz weg, obwohl die
  // Aufzeichnung ihn traegt.
  const maxHr = plausibel(n(session, "maxHeartRate"), 20, 250) ?? ausVerlauf.maxHr;
  if (maxHr != null && maxHr > 20 && maxHr < 250) detail.maxHr = Math.round(maxHr);
  const kcal = n(session, "totalCalories");
  if (kcal != null && kcal > 0) detail.kalorien = Math.round(kcal);
  const hm = n(session, "totalAscent");
  if (hm != null && hm >= 0) detail.hoehenmeter = Math.round(hm);
  const hmAb = n(session, "totalDescent");
  if (hmAb != null && hmAb >= 0) detail.hoehenmeterAb = Math.round(hmAb);
  const sStart = datum(session, "startTime") ?? start;
  if (sStart) detail.startZeit = sStart.toISOString();

  // Runden: die echten Laps der Uhr, sonst die gerechneten aus dem Verlauf.
  const echteRunden = laps
    .flatMap((l) => {
      const sek = n(l, "totalTimerTime") ?? n(l, "totalElapsedTime");
      if (sek == null || sek <= 0) return [];
      const r: GarminRunde = { sekunden: Math.round(sek), ...rundeDazu(l, p.type) };
      const m = n(l, "totalDistance");
      if (m != null && m > 0) {
        r.distanzM = Math.round(m);
        if (m / sek > TEMPO_AB_MPS) r.paceMinProKm = runde(sek / 60 / (m / 1000), 2) ?? undefined;
      }
      const puls = n(l, "avgHeartRate");
      if (puls != null && puls > 0) r.puls = Math.round(puls);
      const watt = plausibel(n(l, "avgPower"), 0, 3000);
      if (watt != null) r.watt = Math.round(watt);
      return [{ r, mehr: rundeMehr(l, p.type, messages.lengthMesgs) }];
    })
    .slice(0, MAX_RUNDEN);
  if (echteRunden.length >= 2) {
    detail.runden = nurEchteArten(echteRunden.map((x) => x.r));
    if (echteRunden.some((x) => Object.keys(x.mehr).length > 0)) detail.rundenMehr = echteRunden.map((x) => x.mehr);
  }

  const avgCad = n(session, "avgCadence");
  const cadence =
    avgCad != null && avgCad > 0
      ? Math.round(zuFuss ? avgCad * 2 + (n(session, "avgFractionalCadence") ?? 0) * 2 : avgCad)
      : (ausVerlauf.detail.trittfrequenz ?? null);
  if (cadence != null && cadence > 0 && cadence < 300) detail.trittfrequenz = cadence;

  const avgHr = n(session, "avgHeartRate");
  const avgW = n(session, "avgPower");
  const maxW = plausibel(n(session, "maxPower"), 0, 5000) ?? ausVerlauf.maxWatts;
  const normW = plausibel(n(session, "normalizedPower"), 0, 3000) ?? ausVerlauf.normalizedWatts;

  return {
    detail,
    avgHr: avgHr != null && avgHr > 20 && avgHr < 250 ? Math.round(avgHr) : null,
    watt: {
      avg: avgW != null && avgW > 0 && avgW < 3000 ? Math.round(avgW) : null,
      norm: normW != null && normW > 0 && normW < 3000 ? Math.round(normW) : null,
      max: maxW != null && maxW > 0 && maxW < 5000 ? Math.round(maxW) : null,
    },
    cadence,
    verlauf,
  };
}

/** Bytes -> Detail. Wirft bei allem, was keine FIT-Datei ist. */
export async function detailAusFit(bytes: Uint8Array, p: { type: string; settings: PerformanceSettings | null | undefined }): Promise<FitDetail> {
  const { Decoder, Stream } = await import("@garmin/fitsdk");
  const stream = Stream.fromByteArray(bytes);
  if (!Decoder.isFIT(stream)) throw new CorosFitError("Die geladene Datei ist keine FIT-Datei.");
  const decoder = new Decoder(stream);
  const { messages, errors } = decoder.read({
    applyScaleAndOffset: true,
    expandSubFields: true,
    expandComponents: true,
    convertTypesToStrings: true,
    convertDateTimesToDates: true,
    includeUnknownData: false,
    mergeHeartRates: true,
  });
  if ((!messages.sessionMesgs || messages.sessionMesgs.length === 0) && (!messages.recordMesgs || messages.recordMesgs.length === 0)) {
    throw new CorosFitError(`FIT-Datei ohne Session und ohne Aufzeichnung${errors?.length ? ` (${errors.length} Decoder-Fehler)` : ""}.`);
  }
  return detailAusFitNachrichten(messages as FitNachrichten, p);
}

// ── Im Sync ─────────────────────────────────────────────────────────────────

export type DetailLauf = { angesehen: number; gelesen: number; gedrosselt: boolean };

/**
 * Fuer die uebergebenen Zeilen ohne Detail die FIT-Datei holen und ablegen.
 *
 * Ein Fehlschlag MARKIERT die Einheit als erledigt (ohne Detail) — dieselbe
 * Regel wie beim Garmin-Detail (lib/repo.ts getActivitiesOhneDetail): sonst
 * kaeme eine dauerhaft kaputte Datei in jeden folgenden Durchlauf zurueck und
 * verbrauchte das kleine Kontingent je Lauf fuer alle anderen. Ausnahme ist
 * ein 429: dann ist nichts kaputt, nur gebremst — abbrechen, nicht markieren.
 */
export async function verarbeiteCorosDetails(
  userId: string,
  zugang: CorosZugang,
  zeilen: { externalId: string | null; type: string }[],
  ausListe: CorosActivity[],
  settings: PerformanceSettings | null | undefined,
): Promise<DetailLauf> {
  const { setActivityGarminDetail } = await import("./repo");
  const nachId = new Map(ausListe.map((a) => [a.externalId, a]));
  const r: DetailLauf = { angesehen: 0, gelesen: 0, gedrosselt: false };

  for (const z of zeilen) {
    if (!z.externalId) continue;
    r.angesehen += 1;
    const a = nachId.get(z.externalId);
    try {
      // Multisport traegt die Datei je Teil, nicht am Elternteil — ohne
      // Zusammenfuehrung waere jedes Detail falsch. Erledigt ohne Detail.
      if (a && (a.type === "Triathlon" || a.type === "Multisport")) {
        await setActivityGarminDetail(userId, z.externalId, null, { erledigt: true, source: COROS_SOURCE });
        continue;
      }
      let url = a?.fitUrl ?? null;
      if (!url && a) url = await fetchCorosFitUrl(zugang, a);
      if (!url) {
        await setActivityGarminDetail(userId, z.externalId, null, { erledigt: true, source: COROS_SOURCE });
        continue;
      }
      const bytes = await ladeFit(url);
      const d = await detailAusFit(bytes, { type: z.type, settings });
      if (a?.cadence != null && d.detail.trittfrequenz == null) d.detail.trittfrequenz = a.cadence;
      await setActivityGarminDetail(userId, z.externalId, d.detail, {
        erledigt: true,
        avgHr: d.avgHr,
        watt: d.watt,
        source: COROS_SOURCE,
      });
      r.gelesen += 1;
    } catch (err) {
      const gedrosselt = (err instanceof CorosFitError && err.gedrosselt) || (err instanceof CorosApiError && err.gedrosselt);
      if (gedrosselt) {
        r.gedrosselt = true;
        break;
      }
      console.warn(`[coros] FIT-Detail fuer ${z.externalId} nicht lesbar:`, err instanceof Error ? err.message : err);
      await setActivityGarminDetail(userId, z.externalId, null, { erledigt: true, source: COROS_SOURCE });
    }
  }
  return r;
}
