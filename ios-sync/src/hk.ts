// Der HealthKit-Adapter — die einzige Datei, die @kingstinct/react-native-healthkit
// importiert. Sie liest die paar Felder, die umwandlung.ts braucht, und
// meldet Fehler als Wert statt als Ausnahme: ein Typ, der scheitert, kostet
// einen Typ, nie den Lauf.
//
// Eigenheiten der Bibliothek (14.x, Nitro), die hier abgefangen werden:
//   - Anker sind base64-Strings; ein Anker von einem ANDEREN Geraet (Backup)
//     laesst die Abfrage werfen -> einmal ohne Anker wiederholen.
//   - Einheiten: der Server nennt je Typ die erwartete (typeUnits). Lehnt
//     HealthKit die Einheit ab, wird ohne Einheit abgefragt — die Bibliothek
//     nimmt dann die bevorzugte des Geraets, und das Sample traegt sie mit.
//   - Metadaten sind AnyMap (Nitro): einmal durch JSON drehen (umwandlung.ts).

import {
  getBiologicalSex,
  getBloodType,
  getDateOfBirth,
  getFitzpatrickSkinType,
  getWheelchairUse,
  isHealthDataAvailable,
  isProtectedDataAvailable,
  queryCategorySamplesWithAnchor,
  queryCorrelationSamplesWithAnchor,
  queryQuantitySamplesWithAnchor,
  queryWorkoutSamplesWithAnchor,
  requestAuthorization,
} from "@kingstinct/react-native-healthkit";
import type { Abfrage, HkAdapter } from "./lauf";
import { verlaufAus, wireAusCategory, wireAusQuantity, wireAusWorkout, type QuelleEinfach } from "./umwandlung";
import type { WireSample, WireVerlauf } from "./wire";

// Die Bibliothek tippt Identifier als Union-Literale; unsere Typen kommen als
// Strings vom Server. An dieser einen Grenze wird gecastet — dahinter ist
// alles wieder typisiert.
type Id = never;

/* eslint-disable @typescript-eslint/no-explicit-any */

function datum(v: unknown): Date {
  if (v instanceof Date) return v;
  const d = new Date(v as string | number);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

function quelleAus(s: any): QuelleEinfach {
  const src = s?.sourceRevision?.source;
  if (!src) return null;
  return { name: String(src.name ?? ""), bundleIdentifier: String(src.bundleIdentifier ?? "") };
}

function geraetAus(s: any): string | null {
  const n = s?.device?.name;
  return typeof n === "string" && n ? n : null;
}

function metaAus(s: any): Record<string, unknown> | null {
  const m = s?.metadata;
  if (!m || typeof m !== "object") return null;
  try {
    // AnyMap kann toJSON haben; sonst ist es ein normales Objekt.
    return typeof m.toJSON === "function" ? m.toJSON() : { ...m };
  } catch {
    return null;
  }
}

function fehlerText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.slice(0, 160);
}

function istAnkerFehler(e: unknown): boolean {
  return /anchor/i.test(fehlerText(e));
}

/** In Meter, wenn die Einheit bekannt ist; sonst der Wert, wie er kam. */
function inMeter(q: { quantity: number; unit?: string } | null | undefined): number | null {
  if (!q || !Number.isFinite(q.quantity)) return null;
  const u = (q.unit ?? "m").toLowerCase();
  if (u === "km") return q.quantity * 1000;
  if (u === "cm") return q.quantity / 100;
  if (u === "mi") return q.quantity * 1609.344;
  if (u === "yd") return q.quantity * 0.9144;
  if (u === "ft") return q.quantity * 0.3048;
  return q.quantity;
}

function inKcal(q: { quantity: number; unit?: string } | null | undefined): number | null {
  if (!q || !Number.isFinite(q.quantity)) return null;
  const u = (q.unit ?? "kcal").toLowerCase();
  if (u === "kj") return q.quantity / 4.184;
  if (u === "j") return q.quantity / 4184;
  if (u === "cal") return q.quantity / 1000;
  return q.quantity;
}

function inSekunden(q: { quantity: number; unit?: string } | null | undefined, start: Date, end: Date): number {
  if (q && Number.isFinite(q.quantity)) {
    const u = (q.unit ?? "s").toLowerCase();
    if (u === "min") return q.quantity * 60;
    if (u === "hr" || u === "h") return q.quantity * 3600;
    if (u === "ms") return q.quantity / 1000;
    return q.quantity;
  }
  return Math.max(0, (end.getTime() - start.getTime()) / 1000);
}

/** HKElevationAscended kommt als {quantity, unit}, als "120 m" oder gar nicht. */
function hoehenmeterAus(meta: Record<string, unknown> | null): number | null {
  const v = meta?.HKElevationAscended;
  if (v && typeof v === "object" && "quantity" in (v as any)) return inMeter(v as any);
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const m = v.match(/([\d.]+)\s*(m|km|cm|ft)?/i);
    if (m) return inMeter({ quantity: Number(m[1]), unit: m[2] ?? "m" });
  }
  return null;
}

const HR = "HKQuantityTypeIdentifierHeartRate";

/**
 * Welche Reihen ein Verlauf bekommt, haengt an der Sportart — acht Abfragen
 * je Workout waeren beim Erst-Sync ueber Hunderte Einheiten zu langsam.
 * Puls immer; Laufen zusaetzlich Leistung/Tempo/Distanz, Rad Leistung/
 * Trittfrequenz/Tempo/Distanz.
 */
function verlaufReihen(activityType: number): { name: string; type: string; unit: string; summe?: boolean }[] {
  const puls = { name: "heartRate", type: HR, unit: "count/min" };
  // HKWorkoutActivityType: 37 running, 52 walking, 24 hiking, 13 cycling
  if (activityType === 37 || activityType === 52 || activityType === 24) {
    return [
      puls,
      { name: "power", type: "HKQuantityTypeIdentifierRunningPower", unit: "W" },
      { name: "speed", type: "HKQuantityTypeIdentifierRunningSpeed", unit: "m/s" },
      { name: "distance", type: "HKQuantityTypeIdentifierDistanceWalkingRunning", unit: "m", summe: true },
    ];
  }
  if (activityType === 13) {
    return [
      puls,
      { name: "power", type: "HKQuantityTypeIdentifierCyclingPower", unit: "W" },
      { name: "cadence", type: "HKQuantityTypeIdentifierCyclingCadence", unit: "count/min" },
      { name: "speed", type: "HKQuantityTypeIdentifierCyclingSpeed", unit: "m/s" },
      { name: "distance", type: "HKQuantityTypeIdentifierDistanceCycling", unit: "m", summe: true },
    ];
  }
  return [puls];
}

async function quantityRoh(type: string, opts: Record<string, unknown>): Promise<{ samples: any[]; deletedSamples: any[]; newAnchor: string }> {
  return (await queryQuantitySamplesWithAnchor(type as Id, opts as any)) as any;
}

/** Abfrage mit Einheit; lehnt HealthKit sie ab, ohne Einheit wiederholen. */
async function quantityMitEinheit(type: string, opts: Record<string, unknown>, unit: string | null) {
  if (unit) {
    try {
      return await quantityRoh(type, { ...opts, unit });
    } catch (e) {
      if (istAnkerFehler(e)) throw e;
      // Einheit unpassend (z.B. "count" fuer einen Zeit-Typ) — ohne weiter.
    }
  }
  return quantityRoh(type, opts);
}

/** Wiederholt eine Abfrage einmal ohne Anker, wenn der Anker das Problem ist. */
async function mitAnkerRueckfall<T>(anker: string | null, fn: (anker: string | null) => Promise<T>): Promise<T> {
  try {
    return await fn(anker);
  } catch (e) {
    if (anker && istAnkerFehler(e)) return fn(null);
    throw e;
  }
}

async function verlaufFuer(w: any, start: Date, end: Date, activityType: number): Promise<WireVerlauf | null> {
  const reihen: Record<string, { at: Date; wert: number; summe?: boolean }[]> = {};
  for (const r of verlaufReihen(activityType)) {
    try {
      const res = await quantityMitEinheit(r.type, { limit: 20_000, filter: { workout: w } }, r.unit);
      const punkte = (res.samples ?? []).map((s: any) => ({ at: datum(s.startDate), wert: Number(s.quantity), summe: r.summe }));
      if (punkte.length > 0) reihen[r.name] = punkte;
    } catch {
      // Reihe fehlt, Workout bleibt.
    }
  }
  return verlaufAus(start, end, reihen);
}

async function statistik(w: any, type: string, unit: string): Promise<{ avg: number | null; max: number | null }> {
  try {
    const s = await w.getStatistic(type, unit);
    const avg = s?.averageQuantity?.quantity;
    const max = s?.maximumQuantity?.quantity;
    return { avg: Number.isFinite(avg) ? avg : null, max: Number.isFinite(max) ? max : null };
  } catch {
    return { avg: null, max: null };
  }
}

async function workoutZuWire(w: any): Promise<WireSample | null> {
  const start = datum(w.startDate);
  const end = datum(w.endDate);
  const activityType = Number(w.workoutActivityType);
  const meta = metaAus(w);
  const puls = await statistik(w, HR, "count/min");
  const powerType = activityType === 13 ? "HKQuantityTypeIdentifierCyclingPower" : "HKQuantityTypeIdentifierRunningPower";
  const power = await statistik(w, powerType, "W");
  const verlauf = await verlaufFuer(w, start, end, activityType);
  return wireAusWorkout({
    uuid: String(w.uuid),
    workoutActivityType: activityType,
    startDate: start,
    endDate: end,
    durationSec: inSekunden(w.duration, start, end),
    totalDistanceM: inMeter(w.totalDistance),
    totalEnergyKcal: inKcal(w.totalEnergyBurned),
    source: quelleAus(w),
    deviceName: geraetAus(w),
    metadata: meta,
    avgHr: puls.avg,
    maxHr: puls.max,
    avgPower: power.avg,
    elevationM: hoehenmeterAus(meta),
    verlauf,
  });
}

const SEX = ["nicht gesetzt", "weiblich", "maennlich", "andere"];
const BLUT = ["nicht gesetzt", "A+", "A-", "B+", "B-", "AB+", "AB-", "0+", "0-"];

function merkmal(type: string, value: number | null, wert: string | null): WireSample | null {
  if (value == null && !wert) return null;
  const now = new Date().toISOString();
  return { uuid: `char:${type.replace("HKCharacteristicTypeIdentifier", "")}`, type, start: now, end: now, value, metadata: wert ? { wert } : null };
}

export const hkAdapter: HkAdapter = {
  verfuegbar() {
    try {
      return isHealthDataAvailable();
    } catch {
      return false;
    }
  },

  // UIApplication.isProtectedDataAvailable — false bei gesperrtem iPhone.
  // Im Zweifel lesbar: lieber einmal vergeblich lesen als einen echten Lauf
  // als gesperrt ausgeben.
  lesbar() {
    try {
      return isProtectedDataAvailable();
    } catch {
      return true;
    }
  },

  async freigabe(types) {
    try {
      return await requestAuthorization({ toRead: types as unknown as Id[] });
    } catch {
      return false;
    }
  },

  async quantity(type, anker, limit, unit, seit): Promise<Abfrage> {
    try {
      // Erst-Sync-Fenster: HealthKits eigener Datumsfilter (filter.date.startDate),
      // damit die alten Zeilen gar nicht erst ueber die Bruecke kommen.
      const filter = seit ? { filter: { date: { startDate: seit } } } : {};
      const res = await mitAnkerRueckfall(anker, (a) => quantityMitEinheit(type, { limit, ...(a ? { anchor: a } : {}), ...filter }, unit));
      const samples: WireSample[] = [];
      for (const s of res.samples ?? []) {
        const w = wireAusQuantity({
          uuid: String(s.uuid),
          quantityType: type,
          startDate: datum(s.startDate),
          endDate: datum(s.endDate),
          quantity: Number(s.quantity),
          unit: String(s.unit ?? unit ?? ""),
          source: quelleAus(s),
          deviceName: geraetAus(s),
          metadata: metaAus(s),
        });
        if (w) samples.push(w);
      }
      return { samples, deleted: (res.deletedSamples ?? []).map((d: any) => String(d.uuid)), anker: res.newAnchor ?? null };
    } catch (e) {
      return { samples: [], deleted: [], anker: null, fehler: fehlerText(e) };
    }
  },

  async category(type, anker, limit): Promise<Abfrage> {
    try {
      const res: any = await mitAnkerRueckfall(anker, (a) => queryCategorySamplesWithAnchor(type as Id, { limit, ...(a ? { anchor: a } : {}) } as any));
      const samples: WireSample[] = [];
      for (const s of res.samples ?? []) {
        const w = wireAusCategory({
          uuid: String(s.uuid),
          categoryType: type,
          startDate: datum(s.startDate),
          endDate: datum(s.endDate),
          value: Number(s.value),
          source: quelleAus(s),
          deviceName: geraetAus(s),
          metadata: metaAus(s),
        });
        if (w) samples.push(w);
      }
      return { samples, deleted: (res.deletedSamples ?? []).map((d: any) => String(d.uuid)), anker: res.newAnchor ?? null };
    } catch (e) {
      return { samples: [], deleted: [], anker: null, fehler: fehlerText(e) };
    }
  },

  async correlation(type, anker, limit): Promise<Abfrage> {
    try {
      const res: any = await mitAnkerRueckfall(anker, (a) => queryCorrelationSamplesWithAnchor(type as Id, { limit, ...(a ? { anchor: a } : {}) } as any));
      const samples: WireSample[] = [];
      for (const c of res.correlations ?? []) {
        // Die Bestandteile (z.B. systolisch/diastolisch) als Liste in den
        // Metadaten — der Server legt Korrelationen mit value null ab und
        // liest die Teile von dort (batch.ts, Familie correlation).
        const objekte = (c.objects ?? []).map((o: any) => ({
          type: String(o.quantityType ?? o.categoryType ?? ""),
          value: Number.isFinite(Number(o.quantity)) ? Number(o.quantity) : Number.isFinite(Number(o.value)) ? Number(o.value) : null,
          unit: typeof o.unit === "string" ? o.unit : null,
        }));
        samples.push({
          uuid: String(c.uuid),
          type,
          start: datum(c.startDate).toISOString(),
          end: datum(c.endDate).toISOString(),
          value: null,
          sourceBundle: quelleAus(c)?.bundleIdentifier ?? null,
          sourceName: quelleAus(c)?.name ?? null,
          device: geraetAus(c),
          metadata: { ...(metaAus(c) ?? {}), objekte },
        });
      }
      return { samples, deleted: (res.deletedSamples ?? []).map((d: any) => String(d.uuid)), anker: res.newAnchor ?? null };
    } catch (e) {
      return { samples: [], deleted: [], anker: null, fehler: fehlerText(e) };
    }
  },

  async workouts(anker, limit): Promise<Abfrage> {
    try {
      const res: any = await mitAnkerRueckfall(anker, (a) => queryWorkoutSamplesWithAnchor({ limit, ...(a ? { anchor: a } : {}) } as any));
      const samples: WireSample[] = [];
      for (const w of res.workouts ?? []) {
        const s = await workoutZuWire(w);
        if (s) samples.push(s);
      }
      return { samples, deleted: (res.deletedSamples ?? []).map((d: any) => String(d.uuid)), anker: res.newAnchor ?? null };
    } catch (e) {
      return { samples: [], deleted: [], anker: null, fehler: fehlerText(e) };
    }
  },

  async merkmale(types): Promise<WireSample[]> {
    const out: WireSample[] = [];
    for (const t of types) {
      try {
        let s: WireSample | null = null;
        if (t.endsWith("DateOfBirth")) {
          const d = await (getDateOfBirth as any)();
          const dt = d ? datum(d) : null;
          s = merkmal(t, null, dt && dt.getTime() > 0 ? dt.toISOString().slice(0, 10) : null);
        } else if (t.endsWith("BiologicalSex")) {
          const v = Number(await (getBiologicalSex as any)());
          s = merkmal(t, Number.isFinite(v) ? v : null, SEX[v] ?? null);
        } else if (t.endsWith("BloodType")) {
          const v = Number(await (getBloodType as any)());
          s = merkmal(t, Number.isFinite(v) ? v : null, BLUT[v] ?? null);
        } else if (t.endsWith("FitzpatrickSkinType")) {
          const v = Number(await (getFitzpatrickSkinType as any)());
          s = merkmal(t, Number.isFinite(v) ? v : null, null);
        } else if (t.endsWith("WheelchairUse")) {
          const v = Number(await (getWheelchairUse as any)());
          s = merkmal(t, Number.isFinite(v) ? v : null, null);
        }
        if (s) out.push(s);
      } catch {
        // Merkmal nicht freigegeben oder nicht gesetzt — kein Sample.
      }
    }
    return out;
  },
};
