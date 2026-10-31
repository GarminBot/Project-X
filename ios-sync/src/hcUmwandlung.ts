// Health-Connect-Datensaetze → Wire hc1 (hcWire.ts). Reine Funktionen, ohne
// React Native und ohne die Bibliothek — pruefbar mit node:test
// (tests/hcUmwandlung.test.mjs). hc.ts liest, diese Datei uebersetzt.
//
// Die Formen hier sind die LESE-Ergebnisse von react-native-health-connect
// 4.1.3 (lib/typescript, results.types): Gewicht als `weight.inKilograms`,
// Distanz als `distance.inMeters`, Leistung als `power.inWatts`, Zeiten als
// ISO-Zeichenketten, Zonen als `{ totalSeconds }`. Nur, was wir lesen, steht
// als Typ da — eine Abweichung der Bibliothek faellt im Test mit echten
// Beispieldaten auf, nicht erst auf dem Telefon.
//
// Zwei Zuordnungen kommen NICHT aus der Bibliothek:
//   - Sportarten: die Zahl → Name liefert hc.ts aus ExerciseType der
//     Bibliothek (ein Verzeichnis, eine Quelle); hier wird sie nur benutzt.
//   - Schlafstufen: SleepStageType der Bibliothek endet bei REM (6); Health
//     Connect kennt aber auch 7 = wach im Bett (STAGE_TYPE_AWAKE_IN_BED). Die
//     Tabelle steht deshalb hier, mit allen acht Werten.

import type { HcMessart, HcStufe, HcWireMessung, HcWireNacht, HcWireTag } from "./hcWire";
import type { HcRohEinheit } from "./hcLauf";
import { verlaufAus } from "./umwandlung";
import type { WireVerlauf } from "./wire";

export type Metadaten = {
  id?: string;
  dataOrigin?: string;
  lastModifiedTime?: string;
  device?: { manufacturer?: string; model?: string; type?: number };
};
type Zone = { totalSeconds?: number } | undefined;

export type RohEinheit = {
  startTime: string;
  endTime: string;
  startZoneOffset?: Zone;
  exerciseType: number;
  title?: string;
  segments?: { startTime: string; endTime: string; segmentType: number }[];
  metadata?: Metadaten;
};
export type RohNacht = {
  startTime: string;
  endTime: string;
  endZoneOffset?: Zone;
  stages?: { startTime: string; endTime: string; stage: number }[];
  metadata?: Metadaten;
};
export type RohMessung = { time: string; zoneOffset?: Zone; metadata?: Metadaten } & Record<string, unknown>;
export type RohPulsSerie = { samples?: { time: string; beatsPerMinute: number }[] };
export type RohLeistungSerie = { samples?: { time: string; power?: { inWatts?: number } }[] };
export type RohDistanz = { startTime: string; endTime: string; distance?: { inMeters?: number } };
export type RohTagesGruppe = { startTime: string; result?: Record<string, unknown> & { dataOrigins?: string[] } };

/** Health Connect: SleepSessionRecord.STAGE_TYPE_* (0-7). */
export const SCHLAFSTUFEN: Readonly<Record<number, HcStufe>> = {
  0: "UNKNOWN",
  1: "AWAKE",
  2: "SLEEPING",
  3: "OUT_OF_BED",
  4: "LIGHT",
  5: "DEEP",
  6: "REM",
  7: "AWAKE_IN_BED",
};

/** ExerciseSegmentType.PAUSE und REST der Bibliothek (constants.ts) — Zeit, die nicht Bewegung ist. */
export const PAUSEN_SEGMENTE: readonly number[] = [39, 44];

export function offsetMin(z: Zone): number | null {
  const s = z?.totalSeconds;
  return typeof s === "number" && Number.isFinite(s) ? Math.round(s / 60) : null;
}

function geraet(m: Metadaten | undefined): string | null {
  const t = [m?.device?.manufacturer, m?.device?.model].filter((x) => typeof x === "string" && x.trim()).join(" ").trim();
  return t || null;
}

function gueltigeZeit(s: string | undefined): string | null {
  if (typeof s !== "string") return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Eine Einheit — oder null, wenn ihr eine Kennung oder eine Zeit fehlt (dann ist sie nicht adressierbar). */
export function einheitAus(r: RohEinheit, sportNamen: Readonly<Record<number, string>>): HcRohEinheit | null {
  const id = r.metadata?.id;
  const start = gueltigeZeit(r.startTime);
  const ende = gueltigeZeit(r.endTime);
  if (!id || !start || !ende) return null;
  const spanneSek = (Date.parse(ende) - Date.parse(start)) / 1000;
  const pausen = (r.segments ?? [])
    .filter((s) => PAUSEN_SEGMENTE.includes(s.segmentType))
    .reduce((a, s) => a + Math.max(0, (Date.parse(s.endTime) - Date.parse(s.startTime)) / 1000), 0);
  const aktiv = pausen > 0 && pausen < spanneSek ? spanneSek - pausen : null;
  return {
    id,
    herkunft: r.metadata?.dataOrigin ?? null,
    geraet: geraet(r.metadata),
    start,
    ende,
    startOffsetMin: offsetMin(r.startZoneOffset),
    typ: sportNamen[r.exerciseType] ?? "OTHER_WORKOUT",
    titel: r.title?.trim() || null,
    aktivSek: aktiv != null ? Math.round(aktiv) : null,
    // Ohne Aenderungszeit faellt die Einheit bei jedem Lauf ganz — teurer,
    // aber nie falsch.
    geaendert: r.metadata?.lastModifiedTime ?? "",
  };
}

export function nachtAus(r: RohNacht): HcWireNacht | null {
  const id = r.metadata?.id;
  const start = gueltigeZeit(r.startTime);
  const ende = gueltigeZeit(r.endTime);
  if (!id || !start || !ende) return null;
  const phasen = (r.stages ?? [])
    .map((s) => ({ start: gueltigeZeit(s.startTime), ende: gueltigeZeit(s.endTime), stufe: SCHLAFSTUFEN[s.stage] ?? ("UNKNOWN" as HcStufe) }))
    .filter((p): p is { start: string; ende: string; stufe: HcStufe } => p.start !== null && p.ende !== null);
  return { id, herkunft: r.metadata?.dataOrigin ?? null, geraet: geraet(r.metadata), start, ende, endeOffsetMin: offsetMin(r.endZoneOffset), phasen };
}

/** Woher der Messwert einer Art kommt (Feld im Lese-Ergebnis der Bibliothek). */
const WERT: Readonly<Record<Exclude<HcMessart, "spo2" | "atemfrequenz">, (r: RohMessung) => unknown>> = {
  ruhepuls: (r) => r.beatsPerMinute,
  hrv_rmssd: (r) => r.heartRateVariabilityMillis,
  gewicht: (r) => (r.weight as { inKilograms?: number } | undefined)?.inKilograms,
  koerperfett: (r) => r.percentage,
  vo2max: (r) => r.vo2MillilitersPerMinuteKilogram,
};

export function messungAus(art: Exclude<HcMessart, "spo2" | "atemfrequenz">, r: RohMessung): HcWireMessung | null {
  const id = r.metadata?.id;
  const zeit = gueltigeZeit(r.time);
  const wert = WERT[art](r);
  if (!id || !zeit || typeof wert !== "number" || !Number.isFinite(wert)) return null;
  return { id, herkunft: r.metadata?.dataOrigin ?? null, geraet: geraet(r.metadata), art, zeit, offsetMin: offsetMin(r.zoneOffset), wert };
}

/**
 * SpO2 und Atmung als EIN Wert je Nacht: manche Uhren schreiben sie
 * minuetlich (Tausende Datensaetze in 30 Tagen), der Server braucht nur den
 * Mittelwert der Nacht. Kennung = Nacht + Art, Zeit = Mitte der Nacht, damit
 * der Server ihn derselben Nacht zuordnet (lib/healthConnect/abbildung.ts).
 */
export function nachtMittel(art: "spo2" | "atemfrequenz", daten: RohMessung[], naechte: HcWireNacht[]): HcWireMessung[] {
  const out: HcWireMessung[] = [];
  for (const n of naechte) {
    const von = Date.parse(n.start);
    const bis = Date.parse(n.ende);
    const werte = daten
      .filter((r) => {
        const t = Date.parse(r.time);
        return Number.isFinite(t) && t >= von && t <= bis;
      })
      .map((r) => (art === "spo2" ? r.percentage : r.rate))
      .filter((w): w is number => typeof w === "number" && Number.isFinite(w));
    if (werte.length === 0) continue;
    const mittel = werte.reduce((a, b) => a + b, 0) / werte.length;
    out.push({
      id: `${n.id}:${art}`.slice(0, 64),
      herkunft: n.herkunft,
      geraet: n.geraet,
      art,
      zeit: new Date((von + bis) / 2).toISOString(),
      offsetMin: n.endeOffsetMin,
      wert: Math.round(mittel * 10) / 10,
    });
  }
  return out;
}

/**
 * Der Verlauf einer Einheit in 5-Sekunden-Scheiben — dieselbe Form und
 * dieselben Reihennamen wie auf dem iPhone (umwandlung.ts verlaufAus), damit
 * der Server ihn mit derselben Funktion zu Runden und Zonen rechnet.
 */
export function verlaufAusSerien(
  start: string,
  ende: string,
  s: { puls?: RohPulsSerie[]; leistung?: RohLeistungSerie[]; distanz?: RohDistanz[] },
): WireVerlauf | null {
  const reihen: Record<string, { at: Date; wert: number; summe?: boolean }[]> = {};
  const puls = (s.puls ?? []).flatMap((r) => r.samples ?? []).map((p) => ({ at: new Date(p.time), wert: p.beatsPerMinute }));
  if (puls.length > 0) reihen.heartRate = puls.filter((p) => Number.isFinite(p.wert) && !Number.isNaN(p.at.getTime()));
  const leistung = (s.leistung ?? [])
    .flatMap((r) => r.samples ?? [])
    .map((p) => ({ at: new Date(p.time), wert: p.power?.inWatts ?? NaN }))
    .filter((p) => Number.isFinite(p.wert) && !Number.isNaN(p.at.getTime()));
  if (leistung.length > 0) reihen.power = leistung;
  // Distanz kommt als Intervalle; sie zaehlt in der Scheibe ihrer Mitte
  // (Summe je Scheibe, wie auf dem iPhone).
  const distanz = (s.distanz ?? [])
    .map((d) => ({ at: new Date((Date.parse(d.startTime) + Date.parse(d.endTime)) / 2), wert: d.distance?.inMeters ?? NaN, summe: true }))
    .filter((p) => Number.isFinite(p.wert) && !Number.isNaN(p.at.getTime()));
  if (distanz.length > 0) reihen.distance = distanz;
  if (Object.keys(reihen).length === 0) return null;
  return verlaufAus(new Date(start), new Date(ende), reihen);
}

/**
 * Tageszaehler aus den Gruppen von aggregateGroupByPeriod. Die Bibliothek
 * gibt startTime als LocalDateTime zurueck ("2026-10-24T00:00"), also in der
 * Ortszeit des Telefons — das Datum sind die ersten zehn Zeichen.
 */
export function tageAus(schritte: RohTagesGruppe[], kcal: RohTagesGruppe[]): HcWireTag[] {
  const tage = new Map<string, HcWireTag>();
  const tagVon = (g: RohTagesGruppe): HcWireTag | null => {
    const datum = typeof g.startTime === "string" ? g.startTime.slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return null;
    const t = tage.get(datum) ?? { datum, schritte: null, aktivKcal: null, herkunft: [] };
    tage.set(datum, t);
    for (const o of g.result?.dataOrigins ?? []) if (!t.herkunft.includes(o)) t.herkunft.push(o);
    return t;
  };
  for (const g of schritte) {
    const t = tagVon(g);
    const n = g.result?.COUNT_TOTAL;
    if (t && typeof n === "number" && Number.isFinite(n)) t.schritte = Math.round(n);
  }
  for (const g of kcal) {
    const t = tagVon(g);
    const e = (g.result?.ACTIVE_CALORIES_TOTAL as { inKilocalories?: number } | undefined)?.inKilocalories;
    if (t && typeof e === "number" && Number.isFinite(e)) t.aktivKcal = Math.round(e);
  }
  return [...tage.values()].sort((a, b) => a.datum.localeCompare(b.datum)).map((t) => ({ ...t, herkunft: t.herkunft.slice(0, 10) }));
}
