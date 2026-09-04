// Der Batch, den die Sync-App schickt — Form pruefen, bevor irgendetwas
// geschrieben wird. Reine Funktion, ohne Datenbank, damit sie ohne Server
// testbar ist (tests/healthkitBatch.test.mjs).
//
// Format v1 (AUFTRAG-IOS-SYNC-APP.md 3.2):
//   { app: {version, build?, ios?}, device: {tzOffsetMin, model?, name?},
//     trigger?: string, samples: [...], deleted: [uuid...], protokoll?: [...] }
//
// Die Regel fuer Fehler: ein KAPUTTES SAMPLE faellt einzeln aus dem Batch
// (mit Grund in der Antwort), ein kaputter Batch faellt als Ganzes. Sonst
// wuerde ein einziger unbekannter Typ — ein neues iOS bringt regelmaessig
// welche — die ganze Lieferung blockieren, und die App kaeme nie weiter,
// weil sie ihren Anker erst nach der Bestaetigung fortschreibt.

import { hkTyp, type HkFamilie } from "./typen";
import type { WorkoutVerlauf } from "@/db/schema";

/** Obergrenzen, damit ein einzelner Batch weder Speicher noch Zeitbudget sprengt. */
export const BATCH_GRENZEN = {
  samples: 5000,
  deleted: 5000,
  protokoll: 50,
  metadataZeichen: 4000,
  verlaufPunkte: 20000,
  uuidZeichen: 64,
} as const;

export type SyncWorkout = {
  /** HKWorkoutActivityType als Zahl oder Name ("running", 37). */
  activityType: string | number;
  name: string | null;
  durationSec: number;
  distanceM: number | null;
  energyKcal: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number | null;
  normalizedPower: number | null;
  elevationM: number | null;
  verlauf: WorkoutVerlauf | null;
};

export type SyncSample = {
  uuid: string;
  type: string;
  familie: HkFamilie;
  start: Date;
  end: Date;
  value: number | null;
  unit: string | null;
  categoryValue: number | null;
  sourceBundle: string | null;
  sourceName: string | null;
  device: string | null;
  metadata: Record<string, unknown> | null;
  workout: SyncWorkout | null;
};

export type ProtokollEintrag = {
  at: string;
  trigger: string;
  dauerMs: number | null;
  samples: number | null;
  ergebnis: string;
};

export type SyncBatch = {
  app: { version: string; build: string | null; ios: string | null };
  device: { tzOffsetMin: number; model: string | null; name: string | null };
  trigger: string;
  samples: SyncSample[];
  deleted: string[];
  protokoll: ProtokollEintrag[];
};

export type Abgelehnt = { uuid: string; grund: string };

export type BatchErgebnis = { ok: true; batch: SyncBatch; abgelehnt: Abgelehnt[] } | { ok: false; fehler: string };

function istObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function text(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}
function zahl(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
function zeit(v: unknown): Date | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    // Sekunden oder Millisekunden seit 1970 — Apple liefert Sekunden.
    const ms = v < 1e11 ? v * 1000 : v;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const UUID_ZEICHEN = /^[A-Za-z0-9._:-]+$/;

function verlaufAus(v: unknown): { verlauf: WorkoutVerlauf | null; fehler?: string } {
  if (v == null) return { verlauf: null };
  if (!istObj(v)) return { verlauf: null, fehler: "verlauf ist kein Objekt" };
  const schrittSek = zahl(v.schrittSek);
  const startAt = zeit(v.startAt);
  if (!schrittSek || schrittSek <= 0 || !startAt) return { verlauf: null, fehler: "verlauf ohne schrittSek/startAt" };
  if (!istObj(v.reihen)) return { verlauf: null, fehler: "verlauf ohne reihen" };
  const reihen: Record<string, (number | null)[]> = {};
  let punkte = 0;
  for (const [name, werte] of Object.entries(v.reihen)) {
    if (!Array.isArray(werte)) continue;
    const r = werte.map((w) => (typeof w === "number" && Number.isFinite(w) ? w : null));
    punkte += r.length;
    if (punkte > BATCH_GRENZEN.verlaufPunkte) return { verlauf: null, fehler: `verlauf ueber ${BATCH_GRENZEN.verlaufPunkte} Punkte` };
    reihen[name.slice(0, 40)] = r;
  }
  return { verlauf: { schrittSek, startAt: startAt.toISOString(), reihen } };
}

function workoutAus(v: unknown): { workout: SyncWorkout | null; fehler?: string } {
  if (!istObj(v)) return { workout: null, fehler: "workout fehlt" };
  const activityType = typeof v.activityType === "number" ? v.activityType : text(v.activityType, 80);
  if (activityType == null) return { workout: null, fehler: "workout ohne activityType" };
  const durationSec = zahl(v.durationSec);
  if (durationSec == null || durationSec <= 0 || durationSec > 24 * 3600) return { workout: null, fehler: "workout ohne plausible Dauer" };
  const { verlauf, fehler } = verlaufAus(v.verlauf);
  if (fehler) return { workout: null, fehler };
  return {
    workout: {
      activityType,
      name: text(v.name, 120),
      durationSec,
      distanceM: zahl(v.distanceM),
      energyKcal: zahl(v.energyKcal),
      avgHr: zahl(v.avgHr),
      maxHr: zahl(v.maxHr),
      avgPower: zahl(v.avgPower),
      normalizedPower: zahl(v.normalizedPower),
      elevationM: zahl(v.elevationM),
      verlauf,
    },
  };
}

function sampleAus(roh: unknown): { sample: SyncSample } | { uuid: string; grund: string } {
  if (!istObj(roh)) return { uuid: "?", grund: "kein Objekt" };
  const uuid = text(roh.uuid, BATCH_GRENZEN.uuidZeichen);
  if (!uuid || !UUID_ZEICHEN.test(uuid)) return { uuid: String(roh.uuid ?? "?").slice(0, 64), grund: "uuid fehlt oder unzulaessig" };
  const type = text(roh.type, 120);
  if (!type) return { uuid, grund: "type fehlt" };
  const typ = hkTyp(type);
  if (!typ) return { uuid, grund: `unbekannter Typ ${type}` };
  const start = zeit(roh.start);
  const end = zeit(roh.end) ?? start;
  if (!start || !end) return { uuid, grund: "start/end unlesbar" };
  if (end.getTime() < start.getTime()) return { uuid, grund: "end vor start" };
  if (end.getTime() - start.getTime() > 14 * 24 * 3600 * 1000) return { uuid, grund: "Zeitraum ueber 14 Tage" };

  let metadata: Record<string, unknown> | null = null;
  if (istObj(roh.metadata)) {
    const s = JSON.stringify(roh.metadata);
    metadata = s.length <= BATCH_GRENZEN.metadataZeichen ? roh.metadata : { gekuerzt: true };
  }

  const basis = {
    uuid,
    type,
    familie: typ.familie,
    start,
    end,
    value: null as number | null,
    unit: text(roh.unit, 40),
    categoryValue: null as number | null,
    sourceBundle: text(roh.sourceBundle, 160),
    sourceName: text(roh.sourceName, 120),
    device: text(roh.device, 120),
    metadata,
    workout: null as SyncWorkout | null,
  };

  if (typ.familie === "quantity") {
    const value = zahl(roh.value);
    if (value == null) return { uuid, grund: "quantity ohne value" };
    return { sample: { ...basis, value } };
  }
  if (typ.familie === "category") {
    const cv = zahl(roh.categoryValue ?? roh.value);
    if (cv == null || !Number.isInteger(cv)) return { uuid, grund: "category ohne ganzzahligen categoryValue" };
    return { sample: { ...basis, categoryValue: cv } };
  }
  if (typ.familie === "workout") {
    const { workout, fehler } = workoutAus(roh.workout);
    if (!workout) return { uuid, grund: fehler ?? "workout unlesbar" };
    return { sample: { ...basis, workout } };
  }
  if (typ.familie === "characteristic") {
    // Wert steht als Text oder Zahl in value/metadata — beides erlaubt.
    const value = zahl(roh.value);
    const meta = metadata ?? (typeof roh.value === "string" ? { wert: roh.value.slice(0, 80) } : null);
    return { sample: { ...basis, value, metadata: meta } };
  }
  // correlation: Bestandteile stehen in metadata (z.B. Blutdruck systolic/diastolic).
  return { sample: { ...basis, value: zahl(roh.value) } };
}

export function parseSyncBatch(body: unknown): BatchErgebnis {
  if (!istObj(body)) return { ok: false, fehler: "Rumpf ist kein JSON-Objekt." };
  const app = istObj(body.app) ? body.app : {};
  const device = istObj(body.device) ? body.device : {};
  const version = text(app.version, 40);
  if (!version) return { ok: false, fehler: "app.version fehlt." };
  const tzOffsetMin = zahl(device.tzOffsetMin);
  if (tzOffsetMin == null || !Number.isInteger(tzOffsetMin) || Math.abs(tzOffsetMin) > 14 * 60) {
    return { ok: false, fehler: "device.tzOffsetMin fehlt oder ist unplausibel (Minuten, -840..840)." };
  }
  const samplesRoh = Array.isArray(body.samples) ? body.samples : [];
  const deletedRoh = Array.isArray(body.deleted) ? body.deleted : [];
  if (samplesRoh.length > BATCH_GRENZEN.samples) return { ok: false, fehler: `samples ueber ${BATCH_GRENZEN.samples} — Batch teilen.` };
  if (deletedRoh.length > BATCH_GRENZEN.deleted) return { ok: false, fehler: `deleted ueber ${BATCH_GRENZEN.deleted} — Batch teilen.` };

  const samples: SyncSample[] = [];
  const abgelehnt: Abgelehnt[] = [];
  const gesehen = new Set<string>();
  for (const roh of samplesRoh) {
    const r = sampleAus(roh);
    if ("sample" in r) {
      // Dieselbe UUID zweimal im selben Batch: die spaetere gewinnt, das ist
      // dasselbe Ergebnis wie zwei getrennte Uploads.
      if (gesehen.has(r.sample.uuid)) samples.splice(samples.findIndex((s) => s.uuid === r.sample.uuid), 1);
      gesehen.add(r.sample.uuid);
      samples.push(r.sample);
    } else abgelehnt.push(r);
  }

  const deleted = [...new Set(deletedRoh.map((d) => text(d, BATCH_GRENZEN.uuidZeichen)).filter((d): d is string => !!d && UUID_ZEICHEN.test(d)))];

  const protokoll: ProtokollEintrag[] = (Array.isArray(body.protokoll) ? body.protokoll : [])
    .slice(-BATCH_GRENZEN.protokoll)
    .map((e): ProtokollEintrag | null => {
      if (!istObj(e)) return null;
      const at = zeit(e.at);
      const trigger = text(e.trigger, 40);
      const ergebnis = text(e.ergebnis, 200);
      if (!at || !trigger || !ergebnis) return null;
      return { at: at.toISOString(), trigger, dauerMs: zahl(e.dauerMs), samples: zahl(e.samples), ergebnis };
    })
    .filter((e): e is ProtokollEintrag => e !== null);

  return {
    ok: true,
    batch: {
      app: { version, build: text(app.build, 40), ios: text(app.ios, 40) },
      device: { tzOffsetMin, model: text(device.model, 80), name: text(device.name, 80) },
      trigger: text(body.trigger, 40) ?? "unbekannt",
      samples,
      deleted,
      protokoll,
    },
    abgelehnt,
  };
}
