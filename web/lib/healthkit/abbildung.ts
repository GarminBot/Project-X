// Abbildung: aus dem Tresor (healthkit_samples) in die Tabellen, die Dashboard,
// Engines und Coach heute lesen — health_metrics, activities, meals.
//
// ── WARUM AUS DEM TRESOR UND NICHT AUS DEM BATCH ────────────────────────────
//
// Ein Batch ist ein AUSSCHNITT. Kommt die Nacht in zwei Uploads (die App wird
// beim ersten Entsperren geweckt, spaeter nochmal), enthielte der zweite Batch
// nur einen Teil der Schlafphasen — und ein Tageswert, der aus dem Batch
// gerechnet wird, ueberschriebe den vollstaendigen Wert des ersten mit einem
// kleineren. Dasselbe bei Schritten. Deshalb: der Batch bestimmt nur, WELCHE
// Tage neu zu rechnen sind; gerechnet wird aus ALLEN Zeilen dieser Tage im
// Tresor. Das ist idempotent, und Loeschungen laufen ueber denselben Weg.
//
// Der reine Teil (projiziereTage, projiziereWorkout) ist ohne Datenbank
// testbar (tests/healthkitAbbildung.test.mjs); die zwei abbilde*-Funktionen
// darunter holen und schreiben.

import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { healthkitSamples, type GarminActivityDetail, type PerformanceSettings, type WorkoutVerlauf } from "@/db/schema";
import { getAthleteProfile, setActivityGarminDetail, upsertActivities, upsertDailyNutrition, upsertHealthMetrics } from "@/lib/repo";
import { HK_TYPEN, herkunftsName, hkTyp, type HkAbbildung } from "./typen";
import type { SyncSample } from "./batch";
import { setzeWorkoutVerlauf } from "./tresor";
import { detailAusVerlauf } from "./workoutDetail";

const TAG_MS = 86_400_000;

/** Minimale Zeile, wie sie aus dem Tresor kommt — und wie ein Batch-Sample sie liefert. */
export type TresorZeile = {
  hkUuid: string;
  type: string;
  startAt: Date;
  endAt: Date;
  value: number | null;
  unit: string | null;
  categoryValue: number | null;
  sourceBundle: string | null;
  sourceName: string | null;
};

export function alsTresorZeile(s: SyncSample): TresorZeile {
  return {
    hkUuid: s.uuid,
    type: s.type,
    startAt: s.start,
    endAt: s.end,
    value: s.value,
    unit: s.unit,
    categoryValue: s.categoryValue,
    sourceBundle: s.sourceBundle,
    sourceName: s.sourceName,
  };
}

/** ISO-Datum des Zeitpunkts in der Zeitzone des Geraets. */
export function lokalesDatum(d: Date, tzOffsetMin: number): string {
  return new Date(d.getTime() + tzOffsetMin * 60_000).toISOString().slice(0, 10);
}
function lokaleStunde(d: Date, tzOffsetMin: number): number {
  return new Date(d.getTime() + tzOffsetMin * 60_000).getUTCHours();
}
/** "YYYY-MM-DD HH:MM:SS" in Ortszeit — dieselbe Form wie Garmins startTimeLocal. */
export function lokalerStempel(d: Date, tzOffsetMin: number): string {
  return new Date(d.getTime() + tzOffsetMin * 60_000).toISOString().slice(0, 19).replace("T", " ");
}
/** UTC-Grenzen eines lokalen Kalendertags. */
export function tagesgrenzen(date: string, tzOffsetMin: number): { start: Date; end: Date } {
  const [j, m, t] = date.split("-").map(Number);
  const start = new Date(Date.UTC(j, m - 1, t) - tzOffsetMin * 60_000);
  return { start, end: new Date(start.getTime() + TAG_MS) };
}

const ABBILDUNG_VON_TYP: ReadonlyMap<string, HkAbbildung> = new Map(
  HK_TYPEN.filter((t) => t.abbildung && t.abbildung !== "workout").map((t) => [t.id, t.abbildung as HkAbbildung]),
);
/** Typen, deren Zeilen in Tageswerte muenden — die Ladeliste fuer abbildeTage. */
export const TAGES_TYPEN: readonly string[] = [...ABBILDUNG_VON_TYP.keys()];

/** Schlaf: Samples, die vor dieser lokalen Stunde enden, gehoeren zur Nacht des Tages. */
const NACHT_ENDE_STUNDE = 14;

// HKCategoryValueSleepAnalysis
const SCHLAF = { inBed: 0, asleepUnspecified: 1, awake: 2, asleepCore: 3, asleepDeep: 4, asleepREM: 5 } as const;
const ASLEEP = new Set<number>([SCHLAF.asleepUnspecified, SCHLAF.asleepCore, SCHLAF.asleepDeep, SCHLAF.asleepREM]);

function runde(v: number | null | undefined, stellen: number): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const f = 10 ** stellen;
  return Math.round(v * f) / f;
}
function mittel(v: number[]): number | null {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function letzter<T extends { endAt: Date }>(v: T[]): T | null {
  return v.length ? v.reduce((a, b) => (b.endAt > a.endAt ? b : a)) : null;
}
function quelle(z: TresorZeile): string {
  return z.sourceBundle ?? z.sourceName ?? "";
}

export type TagesWerte = {
  date: string;
  sleepHours: number | null;
  sleepEndAt: Date | null;
  sleepDetail: Record<string, unknown> | null;
  restingHr: number | null;
  hrv: number | null;
  weightKg: number | null;
  steps: number | null;
  vo2max: number | null;
  menstrualFlow: string | null;
  origin: string | null;
};
export type TagesBilanz = { date: string; quelle: string; calories: number; carbs: number; protein: number; fat: number };
export type Projektion = { tage: TagesWerte[]; bilanzen: TagesBilanz[] };

/** HKCategoryValueMenstrualFlow / VaginalBleeding: dieselben Rohwerte 1..5. */
export function flussText(v: number | null): string | null {
  switch (v) {
    case 1:
      return "unbekannt";
    case 2:
      return "leicht";
    case 3:
      return "mittel";
    case 4:
      return "stark";
    case 5:
      return "keine";
    default:
      return null;
  }
}

/**
 * Aus allen Tresor-Zeilen die Tageswerte fuer genau die angefragten Tage.
 *
 * Schlaf gehoert zum Tag, an dem er ENDET (vor 14 Uhr Ortszeit — spaeter ist
 * ein Nickerchen, das bleibt im Tresor, zaehlt aber nicht als Nacht). Bei
 * mehreren schreibenden Apps (Watch UND Oura) gewinnt je Nacht die mit der
 * laengsten Schlafzeit — zwei Quellen zu addieren ergaebe eine 16-Stunden-
 * Nacht. Schritte: je Tag die Quelle mit der groessten Summe, nie die Summe
 * ueber Quellen (iPhone + Watch zaehlen dieselben Schritte).
 */
export function projiziereTage(zeilen: TresorZeile[], tzOffsetMin: number, tage: ReadonlySet<string>): Projektion {
  type Sammler = {
    schlaf: Map<string, TresorZeile[]>;
    rhr: TresorZeile[];
    hrv: TresorZeile[];
    vo2: TresorZeile[];
    gewicht: TresorZeile[];
    schritte: Map<string, number>;
    atmung: TresorZeile[];
    spo2: TresorZeile[];
    handgelenk: TresorZeile[];
    fluss: TresorZeile[];
    naehr: Map<string, { calories: number; carbs: number; protein: number; fat: number }>;
  };
  const proTag = new Map<string, Sammler>();
  const hole = (date: string): Sammler => {
    let s = proTag.get(date);
    if (!s) {
      s = { schlaf: new Map(), rhr: [], hrv: [], vo2: [], gewicht: [], schritte: new Map(), atmung: [], spo2: [], handgelenk: [], fluss: [], naehr: new Map() };
      proTag.set(date, s);
    }
    return s;
  };

  for (const z of zeilen) {
    const ab = ABBILDUNG_VON_TYP.get(z.type);
    if (!ab) continue;
    if (ab === "sleep") {
      if (z.categoryValue == null) continue;
      if (lokaleStunde(z.endAt, tzOffsetMin) >= NACHT_ENDE_STUNDE && ASLEEP.has(z.categoryValue)) continue;
      const date = lokalesDatum(z.endAt, tzOffsetMin);
      if (!tage.has(date)) continue;
      const s = hole(date);
      const q = quelle(z);
      s.schlaf.set(q, [...(s.schlaf.get(q) ?? []), z]);
      continue;
    }
    const date = lokalesDatum(z.endAt, tzOffsetMin);
    if (!tage.has(date)) continue;
    const s = hole(date);
    switch (ab) {
      case "restingHr":
        if (z.value != null) s.rhr.push(z);
        break;
      case "hrv":
        if (z.value != null) s.hrv.push(z);
        break;
      case "vo2max":
        if (z.value != null) s.vo2.push(z);
        break;
      case "weight":
        if (z.value != null) s.gewicht.push(z);
        break;
      case "steps":
        if (z.value != null) s.schritte.set(quelle(z), (s.schritte.get(quelle(z)) ?? 0) + z.value);
        break;
      case "atmung":
        if (z.value != null) s.atmung.push(z);
        break;
      case "spo2":
        if (z.value != null) s.spo2.push(z);
        break;
      case "wristTemp":
        if (z.value != null) s.handgelenk.push(z);
        break;
      case "menstrualFlow":
        s.fluss.push(z);
        break;
      case "calories":
      case "carbs":
      case "protein":
      case "fat": {
        if (z.value == null) break;
        const q = quelle(z);
        const n = s.naehr.get(q) ?? { calories: 0, carbs: 0, protein: 0, fat: 0 };
        n[ab] += z.value;
        s.naehr.set(q, n);
        break;
      }
    }
  }

  const tageOut: TagesWerte[] = [];
  const bilanzen: TagesBilanz[] = [];
  for (const [date, s] of [...proTag.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    // Schlaf: die Quelle mit der laengsten Schlafzeit.
    let nacht: { zeilen: TresorZeile[]; asleepSek: number } | null = null;
    for (const z of s.schlaf.values()) {
      const asleepSek = z.filter((x) => ASLEEP.has(x.categoryValue!)).reduce((a, x) => a + (x.endAt.getTime() - x.startAt.getTime()) / 1000, 0);
      if (asleepSek > 0 && (!nacht || asleepSek > nacht.asleepSek)) nacht = { zeilen: z, asleepSek };
    }
    let sleepHours: number | null = null;
    let sleepEndAt: Date | null = null;
    const detail: Record<string, unknown> = {};
    let origin: string | null = null;
    if (nacht) {
      sleepHours = runde(nacht.asleepSek / 3600, 2);
      const asleep = nacht.zeilen.filter((x) => ASLEEP.has(x.categoryValue!));
      const von = Math.min(...asleep.map((x) => x.startAt.getTime()));
      const bis = Math.max(...asleep.map((x) => x.endAt.getTime()));
      sleepEndAt = new Date(bis);
      const min = (wert: number) => Math.round(asleep.filter((x) => x.categoryValue === wert).reduce((a, x) => a + (x.endAt.getTime() - x.startAt.getTime()) / 60_000, 0));
      const tief = min(SCHLAF.asleepDeep);
      const rem = min(SCHLAF.asleepREM);
      const leicht = min(SCHLAF.asleepCore) + min(SCHLAF.asleepUnspecified);
      const wach = Math.round(
        nacht.zeilen
          .filter((x) => x.categoryValue === SCHLAF.awake && x.endAt.getTime() > von && x.startAt.getTime() < bis)
          .reduce((a, x) => a + (x.endAt.getTime() - x.startAt.getTime()) / 60_000, 0),
      );
      // Nur echte Phasen ablegen — eine Uhr, die nur "asleep" kennt, liefert
      // sonst "Leicht 480 Min" und taeuscht eine Phasenmessung vor.
      if (tief + rem > 0) Object.assign(detail, { tiefMin: tief, remMin: rem, leichtMin: leicht, wachMin: wach });
      origin = herkunftsName(nacht.zeilen[0].sourceBundle, nacht.zeilen[0].sourceName);
    }
    const atmung = mittel(s.atmung.map((x) => x.value!));
    if (atmung != null) detail.atmungProMin = runde(atmung, 1);
    const spo2 = mittel(s.spo2.map((x) => (x.value! <= 1 ? x.value! * 100 : x.value!)));
    if (spo2 != null) detail.spo2Prozent = runde(spo2, 1);
    const hand = letzter(s.handgelenk);
    if (hand) detail.handgelenkTempC = runde(hand.value, 2);

    let steps: number | null = null;
    for (const v of s.schritte.values()) if (steps == null || v > steps) steps = v;
    const gewicht = letzter(s.gewicht);
    const gewichtKg = gewicht ? (gewicht.unit?.toLowerCase() === "lb" ? gewicht.value! * 0.45359237 : gewicht.value) : null;
    const fluss = letzter(s.fluss);
    if (!origin) {
      const erst = s.rhr[0] ?? s.hrv[0] ?? s.gewicht[0] ?? null;
      origin = erst ? herkunftsName(erst.sourceBundle, erst.sourceName) : null;
    }

    const werte: TagesWerte = {
      date,
      sleepHours,
      sleepEndAt,
      sleepDetail: Object.keys(detail).length ? detail : null,
      restingHr: runde(mittel(s.rhr.map((x) => x.value!)), 0),
      hrv: runde(mittel(s.hrv.map((x) => x.value!)), 1),
      weightKg: runde(gewichtKg, 1),
      steps: runde(steps, 0),
      vo2max: runde(letzter(s.vo2)?.value ?? null, 1),
      menstrualFlow: fluss ? flussText(fluss.categoryValue) : null,
      origin,
    };
    const hatWert = [werte.sleepHours, werte.sleepDetail, werte.restingHr, werte.hrv, werte.weightKg, werte.steps, werte.vo2max, werte.menstrualFlow].some((v) => v != null);
    if (hatWert) tageOut.push(werte);

    // Ernaehrung: je Tag EINE App, die mit den meisten Kalorien — zwei
    // Tagebuch-Apps zu addieren zaehlte jede Mahlzeit doppelt.
    let beste: { q: string; n: { calories: number; carbs: number; protein: number; fat: number } } | null = null;
    for (const [q, n] of s.naehr) if (!beste || n.calories > beste.n.calories) beste = { q, n };
    if (beste && (beste.n.calories > 0 || beste.n.carbs > 0 || beste.n.protein > 0 || beste.n.fat > 0)) {
      const app = herkunftsName(beste.q || null) ?? "Apple Health";
      bilanzen.push({ date, quelle: app, calories: Math.round(beste.n.calories), carbs: Math.round(beste.n.carbs), protein: Math.round(beste.n.protein), fat: Math.round(beste.n.fat) });
    }
  }
  return { tage: tageOut, bilanzen };
}

// ── Workouts ────────────────────────────────────────────────────────────────

/** HKWorkoutActivityType → unsere Typen (dieselben Woerter wie lib/strava.ts). */
const WORKOUT_TYP: Record<string, string> = {
  running: "Lauf",
  "37": "Lauf",
  trackandfield: "Lauf",
  "49": "Lauf",
  cycling: "Rad",
  "13": "Rad",
  handcycling: "Rad",
  "74": "Rad",
  swimming: "Schwimmen",
  "46": "Schwimmen",
  swimbikerun: "Triathlon",
  "82": "Triathlon",
  walking: "Gehen",
  "52": "Gehen",
  hiking: "Wandern",
  "24": "Wandern",
  traditionalstrengthtraining: "Kraft",
  "50": "Kraft",
  functionalstrengthtraining: "Kraft",
  "20": "Kraft",
  coretraining: "Kraft",
  "59": "Kraft",
  highintensityintervaltraining: "HIIT",
  "63": "HIIT",
  crosstraining: "Kraft",
  "11": "Kraft",
  yoga: "Yoga",
  "57": "Yoga",
  pilates: "Pilates",
  "66": "Pilates",
  flexibility: "Mobilität",
  "62": "Mobilität",
  cooldown: "Mobilität",
  "80": "Mobilität",
  soccer: "Fussball",
  "41": "Fussball",
  rowing: "Rudern",
  "35": "Rudern",
  elliptical: "Crosstrainer",
  "16": "Crosstrainer",
  stairclimbing: "Treppe",
  "44": "Treppe",
  stairs: "Treppe",
  "68": "Treppe",
  crosscountryskiing: "Ski",
  "60": "Ski",
  downhillskiing: "Ski",
  "61": "Ski",
  snowboarding: "Ski",
  "67": "Ski",
  martialarts: "Kampfsport",
  "28": "Kampfsport",
  kickboxing: "Kampfsport",
  "65": "Kampfsport",
  boxing: "Kampfsport",
  "8": "Kampfsport",
  tennis: "Tennis",
  "48": "Tennis",
  basketball: "Basketball",
  "6": "Basketball",
  mixedcardio: "Cardio",
  "73": "Cardio",
  mixedmetaboliccardiotraining: "Cardio",
  "30": "Cardio",
  jumprope: "Cardio",
  "64": "Cardio",
  other: "Training",
  "3000": "Training",
};

export function workoutTyp(activityType: string | number): string {
  const k = String(activityType).toLowerCase().replace(/^hkworkoutactivitytype/, "").replace(/[^a-z0-9]/g, "");
  return WORKOUT_TYP[k] ?? "Training";
}

export type Einheit = {
  externalId: string;
  date: string;
  startedAt: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  maxWatts: number | null;
  deviceWatts: boolean | null;
  /**
   * Apples totalEnergyBurned — AKTIVE Kalorien, ohne den Grundumsatzanteil
   * der Trainingszeit (anders als Garmin, das die Gesamtkalorien meldet).
   * Landet in activities.calories; der Tagesbedarf (lib/tdee.ts) erfaehrt
   * ueber die Quelle "Apple Health", dass er den Grundumsatz NICHT nochmals
   * abziehen darf.
   */
  calories: number | null;
  /** Die Detailansicht — dieselbe Struktur wie bei Garmin (db/schema.ts `quelle`). */
  detail: GarminActivityDetail | null;
  source: "Apple Health";
  verlauf: WorkoutVerlauf | null;
};

export function externalIdFuer(hkUuid: string): string {
  return `hk-${hkUuid}`;
}

/** Plausibler Maximalpuls — sonst null; 300 bpm ist ein Sensorfehler, kein Wert. */
function plausiblerPuls(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v >= 30 && v <= 230 ? Math.round(v) : null;
}

export function projiziereWorkout(s: SyncSample, tzOffsetMin: number, settings: PerformanceSettings | null = null): Einheit | null {
  const w = s.workout;
  if (!w) return null;
  const typ = workoutTyp(w.activityType);
  const distanceKm = w.distanceM != null && w.distanceM > 0 ? runde(w.distanceM / 1000, 2)! : 0;
  const durationMin = Math.max(1, Math.round(w.durationSec / 60));
  const avgHr = plausiblerPuls(w.avgHr);
  // Fremde App im Titel nur, wenn das Workout NICHT von Apple selbst stammt:
  // "Lauf (Garmin)" sagt etwas, "Lauf (Apple Watch)" nur, dass die Uhr eine
  // Uhr ist.
  const vonApple = (s.sourceBundle ?? "").toLowerCase().startsWith("com.apple.");
  const herkunft = vonApple ? null : herkunftsName(s.sourceBundle, s.sourceName);

  // Was der Verlauf hergibt: Runden, Zonen-Minuten, Trittfrequenz, NP.
  const ausVerlauf = detailAusVerlauf(w.verlauf, { type: typ, settings });
  const maxHr = plausiblerPuls(w.maxHr) ?? ausVerlauf.maxHr;
  const kalorien = w.energyKcal != null && w.energyKcal > 0 ? Math.round(w.energyKcal) : null;
  const hoehenmeter = w.elevationM != null && w.elevationM >= 0 ? Math.round(w.elevationM) : null;
  const detail: GarminActivityDetail = {
    quelle: "Apple Health",
    ...ausVerlauf.detail,
    ...(maxHr != null ? { maxHr } : {}),
    ...(kalorien != null ? { kalorien } : {}),
    ...(hoehenmeter != null ? { hoehenmeter } : {}),
    startZeit: s.start.toISOString(),
  };
  const avgWatts = w.avgPower != null && w.avgPower > 0 ? Math.round(w.avgPower) : null;
  return {
    externalId: externalIdFuer(s.uuid),
    date: lokalesDatum(s.start, tzOffsetMin),
    startedAt: lokalerStempel(s.start, tzOffsetMin),
    title: w.name?.trim() || (herkunft && herkunft !== "Apple Health" ? `${typ} (${herkunft})` : typ),
    type: typ,
    distanceKm,
    durationMin,
    avgHr,
    avgPaceMinPerKm: distanceKm > 0 ? runde(durationMin / distanceKm, 2) : null,
    avgWatts,
    normalizedWatts: w.normalizedPower != null ? Math.round(w.normalizedPower) : ausVerlauf.normalizedWatts,
    maxWatts: ausVerlauf.maxWatts,
    // Apple fuehrt Leistung nur mit echtem Sensor (Watch ab Series 6 misst
    // Laufleistung selbst, Rad ueber gekoppelte Messer) — ein Schaetzwert wie
    // bei Strava existiert nicht.
    deviceWatts: avgWatts != null ? true : null,
    calories: kalorien,
    detail,
    source: "Apple Health",
    verlauf: w.verlauf,
  };
}

// ── Schreiben ───────────────────────────────────────────────────────────────

/** Tageswerte fuer diese lokalen Tage aus dem Tresor neu rechnen und ablegen. */
export async function abbildeTage(userId: string, tage: ReadonlySet<string>, tzOffsetMin: number): Promise<{ tage: number; bilanzen: number; verworfen: string[] }> {
  if (tage.size === 0) return { tage: 0, bilanzen: 0, verworfen: [] };
  const sortiert = [...tage].sort();
  // Ein Tag Rand auf beiden Seiten: die Nacht beginnt am Vortag, und ein
  // Sample kann durch den Offset in den Nachbartag rutschen.
  const von = new Date(tagesgrenzen(sortiert[0], tzOffsetMin).start.getTime() - TAG_MS);
  const bis = new Date(tagesgrenzen(sortiert[sortiert.length - 1], tzOffsetMin).end.getTime() + TAG_MS);
  const zeilen = await db
    .select({
      hkUuid: healthkitSamples.hkUuid,
      type: healthkitSamples.type,
      startAt: healthkitSamples.startAt,
      endAt: healthkitSamples.endAt,
      value: healthkitSamples.value,
      unit: healthkitSamples.unit,
      categoryValue: healthkitSamples.categoryValue,
      sourceBundle: healthkitSamples.sourceBundle,
      sourceName: healthkitSamples.sourceName,
    })
    .from(healthkitSamples)
    .where(
      and(
        eq(healthkitSamples.userId, userId),
        inArray(healthkitSamples.type, [...TAGES_TYPEN]),
        gte(healthkitSamples.endAt, von),
        lt(healthkitSamples.endAt, bis),
        sql`${healthkitSamples.skipReason} is null`,
      ),
    );
  const p = projiziereTage(zeilen, tzOffsetMin, tage);
  const verworfen: string[] = [];
  if (p.tage.length > 0) {
    const v = await upsertHealthMetrics(
      userId,
      "Apple Health",
      p.tage.map((t) => ({
        date: t.date,
        sleepHours: t.sleepHours,
        sleepEndAt: t.sleepEndAt,
        sleepDetail: t.sleepDetail,
        restingHr: t.restingHr,
        hrv: t.hrv,
        weightKg: t.weightKg,
        steps: t.steps,
        vo2max: t.vo2max,
        menstrualFlow: t.menstrualFlow,
        origin: t.origin,
      })),
    );
    verworfen.push(...v.map((x) => `${x.feld}=${x.wert} (erwartet ${x.grenze})`));
  }
  for (const b of p.bilanzen) {
    const { start, end } = tagesgrenzen(b.date, tzOffsetMin);
    await upsertDailyNutrition(userId, b.quelle, start, end, { calories: b.calories, carbs: b.carbs, protein: b.protein, fat: b.fat });
  }
  return { tage: p.tage.length, bilanzen: p.bilanzen.length, verworfen };
}

export async function abbildeWorkouts(userId: string, samples: SyncSample[], tzOffsetMin: number): Promise<number> {
  if (!samples.some((s) => s.workout)) return 0;
  // Die Zonen-Grenzen des Athleten — einmal je Batch, nicht je Einheit.
  const settings = (await getAthleteProfile(userId))?.performanceSettings ?? null;
  const einheiten = samples.map((s) => projiziereWorkout(s, tzOffsetMin, settings)).filter((e): e is Einheit => e !== null);
  if (einheiten.length === 0) return 0;
  await upsertActivities(
    userId,
    einheiten.map(({ verlauf: _v, detail: _d, ...e }) => {
      void _v;
      void _d;
      return e;
    }),
  );
  for (const e of einheiten) {
    if (e.verlauf) await setzeWorkoutVerlauf(userId, e.externalId, e.verlauf);
    // Die Detailansicht wie bei Garmin — `erledigt`, damit kein Abrufpfad je
    // versucht, sie nachzuholen (die Apple-Kennung ist ohnehin keine
    // Garmin-ID, siehe garminAktivitaetsId).
    if (e.detail) await setActivityGarminDetail(userId, e.externalId, e.detail, { erledigt: true, source: "Apple Health" });
  }
  return einheiten.length;
}

/** Fuer welche lokalen Tage ein Sample die Tageswerte beruehrt (Schlaf: Tag des Endes). */
export function betroffeneTage(zeilen: Pick<TresorZeile, "type" | "endAt">[], tzOffsetMin: number): Set<string> {
  const out = new Set<string>();
  for (const z of zeilen) {
    if (!ABBILDUNG_VON_TYP.has(z.type)) continue;
    out.add(lokalesDatum(z.endAt, tzOffsetMin));
  }
  return out;
}

export function istWorkoutTyp(type: string): boolean {
  return hkTyp(type)?.familie === "workout";
}
