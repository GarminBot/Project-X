// Werte, die zu EINER Einheit gehoeren, aber als eigene HealthKit-Samples
// kommen — an die Apple-Einheit haengen.
//
// ── WELCHE ─────────────────────────────────────────────────────────────────
//
//   WorkoutEffortScore            die vom Athleten in Fitness EINGEGEBENE
//                                 Anstrengung 1-10 (iOS 18) — das ist ein RPE,
//                                 und es landet wie Garmins directWorkoutRpe in
//                                 activities.rpe, wenn dort noch nichts steht
//   EstimatedWorkoutEffortScore   Apples SCHAETZUNG derselben Skala — bewusst
//                                 NICHT in rpe (das ist die Selbstauskunft, 5.3),
//                                 sondern als anstrengungGeschaetzt ins Detail
//   RunningGroundContactTime      Laufdynamik: Bodenkontakt (ms),
//   RunningVerticalOscillation    vertikale Bewegung (cm),
//   RunningStrideLength           Schrittlaenge (m) — je Einheit als Mittel
//
// ── WARUM NICHT IM WORKOUT-BATCH ───────────────────────────────────────────
//
// Die App liest Typ fuer Typ mit eigenen Ankern. Das Workout und seine
// Anstrengung kommen deshalb in der Regel in VERSCHIEDENEN Stuecken oder
// Laeufen an — mal zuerst die Einheit, mal zuerst der Wert. Beide Richtungen
// muessen greifen: kommt eine Einheit, werden vorhandene Werte im Tresor
// gesucht; kommt ein Wert, wird die vorhandene Einheit gesucht. Rechnen tut
// beides dieselbe Funktion, aus dem TRESOR (idempotent, wie abbildeTage).
//
// Zeitfenster: Apples Anstrengungs-Samples tragen das Workout-Intervall,
// Laufdynamik faellt in die Einheit. Zwei Minuten Rand fangen Rundungen.

import type { GarminActivityDetail } from "@/db/schema";
import { getAppleActivitiesFuerTage, setActivityGarminDetail } from "@/lib/repo";
import type { SyncSample } from "./batch";
import { samplesImFenster, type SampleZeile } from "./lesen";
import { lokalesDatum } from "./abbildung";

const Q = "HKQuantityTypeIdentifier";
export const EFFORT_TYP = Q + "WorkoutEffortScore";
export const EFFORT_GESCHAETZT_TYP = Q + "EstimatedWorkoutEffortScore";
export const EINHEIT_TYPEN: readonly string[] = [
  EFFORT_TYP,
  EFFORT_GESCHAETZT_TYP,
  Q + "RunningGroundContactTime",
  Q + "RunningVerticalOscillation",
  Q + "RunningStrideLength",
];
const RAND_MS = 2 * 60_000;

export type EinheitFenster = { externalId: string; start: Date; end: Date };

/** Ortszeit-Stempel "YYYY-MM-DD HH:MM:SS" + Geraete-Offset -> UTC-Fenster. */
export function fensterAus(a: { externalId: string | null; startedAt: string | null; durationMin: number }, tzOffsetMin: number): EinheitFenster | null {
  if (!a.externalId || !a.startedAt) return null;
  const m = a.startedAt.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const lokal = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  const start = new Date(lokal - tzOffsetMin * 60_000);
  return { externalId: a.externalId, start, end: new Date(start.getTime() + Math.max(1, a.durationMin) * 60_000) };
}

export type Verknuepfung = {
  rpe: number | null;
  detail: Partial<GarminActivityDetail>;
};

function mittel(v: number[]): number | null {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function inMs(value: number, unit: string | null): number {
  const u = (unit ?? "ms").toLowerCase();
  return u === "s" ? value * 1000 : value;
}
function inCm(value: number, unit: string | null): number {
  const u = (unit ?? "cm").toLowerCase();
  return u === "m" ? value * 100 : u === "mm" ? value / 10 : u === "in" ? value * 2.54 : value;
}
function inM(value: number, unit: string | null): number {
  const u = (unit ?? "m").toLowerCase();
  return u === "cm" ? value / 100 : u === "ft" ? value * 0.3048 : u === "in" ? value * 0.0254 : value;
}

/**
 * Aus den Samples eines Fensters die Werte fuer diese Einheit. Rein.
 *
 * Anstrengung: der SPAETESTE Wert gewinnt — der Athlet kann seine Angabe in
 * Fitness aendern, und Apple legt dann ein neues Sample an.
 */
export function verknuepfeWerte(samples: (Pick<SampleZeile, "startAt" | "endAt" | "value" | "unit"> & { type: string })[]): Verknuepfung {
  const detail: Partial<GarminActivityDetail> = {};
  let rpe: number | null = null;
  let rpeZeit = -Infinity;
  let geschaetzt: number | null = null;
  let geschaetztZeit = -Infinity;
  const gct: number[] = [];
  const vo: number[] = [];
  const stride: number[] = [];
  for (const s of samples) {
    if (s.value == null || !Number.isFinite(s.value)) continue;
    const t = s.endAt.getTime();
    switch (s.type) {
      case EFFORT_TYP:
        if (s.value >= 1 && s.value <= 10 && t >= rpeZeit) {
          rpe = Math.round(s.value);
          rpeZeit = t;
        }
        break;
      case EFFORT_GESCHAETZT_TYP:
        if (s.value >= 1 && s.value <= 10 && t >= geschaetztZeit) {
          geschaetzt = Math.round(s.value * 10) / 10;
          geschaetztZeit = t;
        }
        break;
      case Q + "RunningGroundContactTime": {
        const v = inMs(s.value, s.unit);
        if (v >= 100 && v <= 600) gct.push(v);
        break;
      }
      case Q + "RunningVerticalOscillation": {
        const v = inCm(s.value, s.unit);
        if (v >= 2 && v <= 25) vo.push(v);
        break;
      }
      case Q + "RunningStrideLength": {
        const v = inM(s.value, s.unit);
        if (v >= 0.3 && v <= 3) stride.push(v);
        break;
      }
    }
  }
  if (geschaetzt != null) detail.anstrengungGeschaetzt = geschaetzt;
  const g = mittel(gct);
  if (g != null) detail.bodenkontaktMs = Math.round(g);
  const o = mittel(vo);
  if (o != null) detail.vertikaleBewegungCm = Math.round(o * 10) / 10;
  const st = mittel(stride);
  if (st != null) detail.schrittlaengeM = Math.round(st * 100) / 100;
  return { rpe, detail };
}

/**
 * Welche Einheiten dieser Batch beruehrt: die enthaltenen Workouts und alle
 * Apple-Einheiten, in deren Fenster ein Sample der EINHEIT_TYPEN faellt.
 */
export async function ergaenzeEinheitenAusTresor(userId: string, samples: SyncSample[], tzOffsetMin: number): Promise<number> {
  const relevant = samples.filter((s) => EINHEIT_TYPEN.includes(s.type));
  const workoutIds = new Set(samples.filter((s) => s.workout).map((s) => `hk-${s.uuid}`));
  if (relevant.length === 0 && workoutIds.size === 0) return 0;

  const tage = new Set<string>();
  for (const s of relevant) {
    tage.add(lokalesDatum(s.start, tzOffsetMin));
    // Ein Sample um Mitternacht gehoert vielleicht zur Einheit des Vortags.
    tage.add(lokalesDatum(new Date(s.start.getTime() - 86_400_000), tzOffsetMin));
  }
  for (const s of samples) if (s.workout) tage.add(lokalesDatum(s.start, tzOffsetMin));

  const kandidaten = await getAppleActivitiesFuerTage(userId, [...tage]);
  let geschrieben = 0;
  for (const a of kandidaten) {
    const f = fensterAus(a, tzOffsetMin);
    if (!f) continue;
    const trifft =
      workoutIds.has(f.externalId) ||
      relevant.some((s) => s.start.getTime() >= f.start.getTime() - RAND_MS && s.start.getTime() <= f.end.getTime() + RAND_MS);
    if (!trifft) continue;
    const zeilen = await samplesImFenster(userId, EINHEIT_TYPEN, new Date(f.start.getTime() - RAND_MS), new Date(f.end.getTime() + RAND_MS));
    if (zeilen.length === 0) continue;
    const v = verknuepfeWerte(zeilen);
    if (v.rpe == null && Object.keys(v.detail).length === 0) continue;
    // Bestehendes Detail behalten, neue Felder darueberlegen — nie ersetzen:
    // Runden und Zonen aus dem Verlauf stehen schon drin.
    const alt = (a.garminDetail ?? { quelle: "Apple Health" }) as GarminActivityDetail;
    const neu: GarminActivityDetail = { ...alt, ...v.detail };
    const ok = await setActivityGarminDetail(userId, f.externalId, neu, {
      erledigt: true,
      source: "Apple Health",
      ...(v.rpe != null ? { selbst: { rpe: v.rpe, gefuehl: null } } : {}),
    });
    if (ok) geschrieben++;
  }
  return geschrieben;
}
