// HealthKit-Samples (so, wie @kingstinct/react-native-healthkit sie liefert)
// in das Wire-Format des Servers bringen.
//
// Bewusst mit EIGENEN, schmalen Eingabetypen statt den Bibliothekstypen:
// die Bibliothek liefert Nitro-HybridObjects (SourceProxy, WorkoutProxy),
// die sich nicht in node:test laden lassen. hk.ts liest daraus die paar
// Felder, die hier gebraucht werden — und diese Datei bleibt pruefbar.
//
// Was hier NICHT passiert: rechnen. Stundenwerte, Tageswerte, Entdopplung
// iPhone/Watch — alles auf dem Server (AUFTRAG-IOS-SYNC-APP.md 2.1). Die App
// ist ein Transportweg.

import type { WireSample, WireVerlauf, WireWorkout } from "./wire";

export type QuelleEinfach = { name: string; bundleIdentifier: string } | null | undefined;

export type QuantityEinfach = {
  uuid: string;
  quantityType: string;
  startDate: Date;
  endDate: Date;
  quantity: number;
  unit: string;
  source: QuelleEinfach;
  deviceName?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type CategoryEinfach = {
  uuid: string;
  categoryType: string;
  startDate: Date;
  endDate: Date;
  value: number;
  source: QuelleEinfach;
  deviceName?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type WorkoutEinfach = {
  uuid: string;
  workoutActivityType: number;
  startDate: Date;
  endDate: Date;
  /** Sekunden. */
  durationSec: number;
  totalDistanceM: number | null;
  totalEnergyKcal: number | null;
  source: QuelleEinfach;
  deviceName?: string | null;
  metadata?: Record<string, unknown> | null;
  /** Aus getStatistic("HKQuantityTypeIdentifierHeartRate") — average/max. */
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number | null;
  elevationM: number | null;
  verlauf: WireVerlauf | null;
};

/**
 * Metadaten sind AnyMap aus Nitro — beim Serialisieren koennen Dates und
 * verschachtelte Objekte drin sein. Einmal durch JSON drehen und alles
 * verwerfen, was sich nicht darstellen laesst; der Server deckelt ohnehin bei
 * 4000 Zeichen. Lieber ein Sample ohne Metadaten als kein Sample.
 */
export function metadatenSicher(m: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!m) return null;
  try {
    const s = JSON.stringify(m);
    if (!s || s === "{}") return null;
    return JSON.parse(s.length > 3900 ? JSON.stringify({ gekuerzt: true }) : s);
  } catch {
    return null;
  }
}

function quelle(s: QuelleEinfach): { sourceBundle: string | null; sourceName: string | null } {
  return { sourceBundle: s?.bundleIdentifier ?? null, sourceName: s?.name ?? null };
}

export function wireAusQuantity(s: QuantityEinfach): WireSample | null {
  if (!Number.isFinite(s.quantity)) return null;
  return {
    uuid: s.uuid,
    type: s.quantityType,
    start: s.startDate.toISOString(),
    end: s.endDate.toISOString(),
    value: s.quantity,
    unit: s.unit,
    ...quelle(s.source),
    device: s.deviceName ?? null,
    metadata: metadatenSicher(s.metadata),
  };
}

export function wireAusCategory(s: CategoryEinfach): WireSample | null {
  if (!Number.isInteger(s.value)) return null;
  return {
    uuid: s.uuid,
    type: s.categoryType,
    start: s.startDate.toISOString(),
    end: s.endDate.toISOString(),
    categoryValue: s.value,
    ...quelle(s.source),
    device: s.deviceName ?? null,
    metadata: metadatenSicher(s.metadata),
  };
}

export function wireAusWorkout(w: WorkoutEinfach): WireSample | null {
  if (!(w.durationSec > 0)) return null;
  const workout: WireWorkout = {
    activityType: w.workoutActivityType,
    name: typeof w.metadata?.HKWorkoutBrandName === "string" ? (w.metadata.HKWorkoutBrandName as string) : null,
    durationSec: Math.round(w.durationSec),
    distanceM: w.totalDistanceM != null && w.totalDistanceM > 0 ? Math.round(w.totalDistanceM) : null,
    energyKcal: w.totalEnergyKcal != null && w.totalEnergyKcal > 0 ? Math.round(w.totalEnergyKcal) : null,
    avgHr: w.avgHr != null && w.avgHr > 0 ? Math.round(w.avgHr) : null,
    maxHr: w.maxHr != null && w.maxHr > 0 ? Math.round(w.maxHr) : null,
    avgPower: w.avgPower != null && w.avgPower > 0 ? Math.round(w.avgPower) : null,
    normalizedPower: null,
    elevationM: w.elevationM != null && w.elevationM > 0 ? Math.round(w.elevationM) : null,
    verlauf: w.verlauf,
  };
  return {
    uuid: w.uuid,
    type: "HKWorkoutTypeIdentifier",
    start: w.startDate.toISOString(),
    end: w.endDate.toISOString(),
    ...quelle(w.source),
    device: w.deviceName ?? null,
    metadata: metadatenSicher(w.metadata),
    workout,
  };
}

/**
 * Verlauf aus Samples im Workout-Zeitraum: je Zeitscheibe der Mittelwert
 * (Puls, Leistung, Trittfrequenz) bzw. die Summe (Distanz). Fehlt in einer
 * Scheibe alles, steht null — der Server unterscheidet "keine Messung" von
 * "null Watt".
 */
export function verlaufAus(
  start: Date,
  end: Date,
  reihen: Record<string, { at: Date; wert: number; summe?: boolean }[]>,
  schrittSek = 5,
): WireVerlauf | null {
  const dauer = (end.getTime() - start.getTime()) / 1000;
  if (!(dauer > 0)) return null;
  const n = Math.min(Math.ceil(dauer / schrittSek), 20_000);
  const out: Record<string, (number | null)[]> = {};
  let hatWerte = false;
  for (const [name, punkte] of Object.entries(reihen)) {
    if (punkte.length === 0) continue;
    const summen = new Array<number>(n).fill(0);
    const zaehler = new Array<number>(n).fill(0);
    const istSumme = punkte[0]?.summe === true;
    for (const p of punkte) {
      const i = Math.floor((p.at.getTime() - start.getTime()) / 1000 / schrittSek);
      if (i < 0 || i >= n || !Number.isFinite(p.wert)) continue;
      summen[i] += p.wert;
      zaehler[i]++;
    }
    out[name] = summen.map((s, i) => (zaehler[i] === 0 ? null : istSumme ? Math.round(s * 100) / 100 : Math.round((s / zaehler[i]) * 10) / 10));
    hatWerte = true;
  }
  return hatWerte ? { schrittSek, startAt: start.toISOString(), reihen: out } : null;
}
