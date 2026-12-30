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
import { healthkitSamples, type GarminActivityDetail, type Naehrstoffe, type PerformanceSettings, type TagesDetail, type WorkoutVerlauf } from "@/db/schema";
import { getAthleteProfile, setActivityGarminDetail, upsertActivities, upsertDailyNutrition, upsertHealthMetrics } from "@/lib/repo";
import { shiftIsoDate } from "@/lib/time";
import { EREIGNIS_NAMEN, HK_TYPEN, NAEHRSTOFF_SCHLUESSEL, SYMPTOM_NAMEN, herkunftsName, hkTyp, type HkAbbildung } from "./typen";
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
  /** Nur fuer Korrelationen (Blutdruck: die Bestandteile in metadata.objekte). */
  metadata?: Record<string, unknown> | null;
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
    metadata: s.metadata,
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

/** Abbildungen, die NICHT ueber die Tagesprojektion laufen. */
const NICHT_TAGES: ReadonlySet<HkAbbildung> = new Set<HkAbbildung>(["workout", "einheit", "stammdaten", "zyklusMarker"]);
const ABBILDUNG_VON_TYP: ReadonlyMap<string, HkAbbildung> = new Map(
  HK_TYPEN.filter((t) => t.abbildung && !NICHT_TAGES.has(t.abbildung)).map((t) => [t.id, t.abbildung as HkAbbildung]),
);
/** Typen, deren Zeilen in Tageswerte muenden — die Ladeliste fuer abbildeTage. */
export const TAGES_TYPEN: readonly string[] = [...ABBILDUNG_VON_TYP.keys()];

/** Schlaf: Samples, die vor dieser lokalen Stunde enden, gehoeren zur Nacht des Tages. */
const NACHT_ENDE_STUNDE = 14;
/** Schlaf: ab dieser lokalen Stunde gehoert ein Sample zur Nacht des FOLGENDEN Tages. */
const NACHT_BEGINN_STUNDE = 18;

/**
 * Zu welcher Nacht gehoert ein Schlaf-Sample? Zum Tag des AUFWACHENS.
 *
 * Bis zum 18.09.2026 galt schlicht das lokale Enddatum. Das schneidet jede
 * Nacht an Mitternacht ab: wer um 22:30 einschlaeft, verliert anderthalb
 * Stunden. Die Samples davor enden am Vortag, und dort verwarf sie der
 * Nickerchen-Filter — sie landeten also NIRGENDS. An Robins Naechten
 * gemessen (Health-App gegen gespeicherten Wert): 6h46 zu 5h28 am 17.09.,
 * 6h19 zu 5h17 am 15.09., 6h19 zu 5h56 am 18.09.; schlief er erst nach
 * Mitternacht ein (12./14./16.09.), stimmte der Wert auf die Minute.
 *
 * Die Grenze bei 18:00 ist dieselbe, die Apples Health-App fuer ihren
 * "Schlaftag" zieht. Wer davor einschlaeft (Schichtarbeit), faellt weiter
 * heraus, ebenso ein Nickerchen zwischen 14:00 und 18:00 — das ist gewollt,
 * es ist keine Nacht.
 *
 * Der Folgetag entsteht ueber Datums-Arithmetik (shiftIsoDate), nicht ueber
 * "+24 h auf den Zeitpunkt". Beim festen Geraete-Offset ist das heute
 * dasselbe; es bleibt richtig, falls hier je eine echte Zeitzone steht.
 */
function schlafNacht(endAt: Date, tzOffsetMin: number): string | null {
  const stunde = lokaleStunde(endAt, tzOffsetMin);
  if (stunde >= NACHT_BEGINN_STUNDE) return shiftIsoDate(lokalesDatum(endAt, tzOffsetMin), 1);
  if (stunde < NACHT_ENDE_STUNDE) return lokalesDatum(endAt, tzOffsetMin);
  return null;
}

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
  /** Aktive Kalorien des Tages (Apples Bewegen-Ring), groesste Quelle. */
  activeKcal: number | null;
  /** Apples Trainingsminuten, groesste Quelle. */
  exerciseMin: number | null;
  /** Koerperfett in %, direkt gemessen oder aus Magermasse und Gewicht. */
  bodyFatPct: number | null;
  tagesDetail: TagesDetail | null;
  menstrualFlow: string | null;
  origin: string | null;
};
export type TagesBilanz = {
  date: string;
  quelle: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  /** Alle weiteren Naehrwerte der App (NAEHRSTOFF_SCHLUESSEL); null ohne. */
  naehrstoffe: Naehrstoffe | null;
};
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

// ── Tageswerte ohne eigene Spalte (health_metrics.tages_detail) ────────────
//
// Je Typ: Schluessel im jsonb und die Verdichtung ueber den Tag. "letzter"
// fuer Messungen, bei denen der juengste Wert zaehlt (Temperatur, Taille),
// "mittel" fuer Kennzahlen, die Apple ohnehin ueber den Tag mittelt,
// "summe" fuer Zaehler (je Quelle, groesste gewinnt — wie Schritte).
const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";
type DetailArt = "letzter" | "mittel" | "summe";
export const DETAIL_SCHLUESSEL: Readonly<Record<string, { key: keyof TagesDetail; art: DetailArt }>> = {
  [Q + "WalkingHeartRateAverage"]: { key: "gehpuls", art: "mittel" },
  [Q + "HeartRateRecoveryOneMinute"]: { key: "pulsErholung1Min", art: "mittel" },
  [Q + "AtrialFibrillationBurden"]: { key: "vorhofflimmernPct", art: "letzter" },
  [Q + "PeripheralPerfusionIndex"]: { key: "perfusionsindexPct", art: "mittel" },
  [Q + "BloodGlucose"]: { key: "blutzuckerMgDl", art: "letzter" },
  [Q + "BodyTemperature"]: { key: "koerpertempC", art: "letzter" },
  [Q + "WaistCircumference"]: { key: "tailleCm", art: "letzter" },
  [Q + "SixMinuteWalkTestDistance"]: { key: "sechsMinGehtestM", art: "letzter" },
  [Q + "AppleWalkingSteadiness"]: { key: "gehstabilitaetPct", art: "letzter" },
  [Q + "NumberOfTimesFallen"]: { key: "stuerze", art: "summe" },
  [Q + "InhalerUsage"]: { key: "inhalator", art: "summe" },
  [Q + "BloodAlcoholContent"]: { key: "alkoholPromille", art: "letzter" },
  [Q + "WalkingSpeed"]: { key: "gehgeschwindigkeitMs", art: "mittel" },
  [Q + "TimeInDaylight"]: { key: "tageslichtMin", art: "summe" },
};

/** Nachkommastellen je Schluessel; alles andere ganzzahlig. */
const DETAIL_STELLEN: Partial<Record<keyof TagesDetail, number>> = {
  koerpertempC: 1,
  gehgeschwindigkeitMs: 2,
  alkoholPromille: 2,
  vorhofflimmernPct: 1,
  perfusionsindexPct: 1,
};

/** HealthKits Prozent-Einheit liefert Anteile (0.97) — beides annehmen. */
function prozent(v: number): number {
  return v <= 1 ? v * 100 : v;
}

/** Rohwert -> Wert im Schluessel, in der Einheit, die der Schluessel im Namen traegt. */
export function detailWert(type: string, value: number, unit: string | null): number | null {
  const u = (unit ?? "").toLowerCase();
  switch (type) {
    case Q + "BodyTemperature":
      return u === "degf" ? ((value - 32) * 5) / 9 : value;
    case Q + "BloodGlucose":
      return u === "mmol/l" || u === "mmol<180.1558800000541/l>" ? value * 18.0182 : value;
    case Q + "WaistCircumference":
      return u === "m" ? value * 100 : u === "in" ? value * 2.54 : value;
    case Q + "AppleWalkingSteadiness":
    case Q + "AtrialFibrillationBurden":
    case Q + "PeripheralPerfusionIndex":
      return prozent(value);
    case Q + "BloodAlcoholContent":
      // HealthKit fuehrt BAC als Anteil (0.0005 = 0.05 %); Promille = Anteil x 1000.
      return value <= 1 ? value * 1000 : value * 10;
    case Q + "SixMinuteWalkTestDistance":
      return u === "km" ? value * 1000 : value;
    case Q + "WalkingSpeed":
      return u === "km/h" ? value / 3.6 : value;
    case Q + "TimeInDaylight":
      return u === "hr" || u === "h" ? value * 60 : u === "s" ? value / 60 : value;
    default:
      return value;
  }
}

/**
 * Apples Symptom-Skalen -> eine Stufe 1..4 (1 vorhanden, 2 leicht, 3 mittel,
 * 4 stark) oder null fuer "nicht vorhanden".
 *
 * HKCategoryValueSeverity: 0 unspecified (vorhanden, Staerke unbekannt),
 * 1 notPresent, 2 mild, 3 moderate, 4 severe. Zwei Typen nutzen stattdessen
 * HKCategoryValuePresence (0 nicht, 1 vorhanden), einer HKCategoryValue-
 * AppetiteChanges (0 unspecified, 1 noChange, 2 decreased, 3 increased).
 */
export function symptomStufe(type: string, categoryValue: number | null): { name: string; stufe: number } | null {
  const name = SYMPTOM_NAMEN[type];
  if (!name || categoryValue == null) return null;
  if (type === C + "MoodChanges" || type === C + "SleepChanges") return categoryValue === 1 ? { name, stufe: 1 } : null;
  if (type === C + "AppetiteChanges") {
    if (categoryValue === 2) return { name: "Appetit verringert", stufe: 2 };
    if (categoryValue === 3) return { name: "Appetit gesteigert", stufe: 2 };
    return categoryValue === 0 ? { name: "Appetit veraendert", stufe: 1 } : null;
  }
  switch (categoryValue) {
    case 0:
      return { name, stufe: 1 };
    case 2:
      return { name, stufe: 2 };
    case 3:
      return { name, stufe: 3 };
    case 4:
      return { name, stufe: 4 };
    default:
      return null;
  }
}

export { STUFE_TEXT } from "./typen";

function lokaleUhrzeit(d: Date, tzOffsetMin: number): string {
  return new Date(d.getTime() + tzOffsetMin * 60_000).toISOString().slice(11, 16);
}

/**
 * Aus allen Tresor-Zeilen die Tageswerte fuer genau die angefragten Tage.
 *
 * Schlaf gehoert zum Tag, an dem er ENDET (vor 14 Uhr Ortszeit — spaeter ist
 * ein Nickerchen, das bleibt im Tresor, zaehlt aber nicht als Nacht). Bei
 * mehreren schreibenden Apps (Watch UND Oura) gewinnt je Nacht die mit der
 * laengsten Schlafzeit — zwei Quellen zu addieren ergaebe eine 16-Stunden-
 * Nacht. Schritte, aktive Kalorien, Trainingsminuten: je Tag die Quelle mit
 * der groessten Summe, nie die Summe ueber Quellen (iPhone + Watch zaehlen
 * dieselben Schritte).
 */
export function projiziereTage(zeilen: TresorZeile[], tzOffsetMin: number, tage: ReadonlySet<string>): Projektion {
  type Sammler = {
    schlaf: Map<string, TresorZeile[]>;
    rhr: TresorZeile[];
    hrv: TresorZeile[];
    vo2: TresorZeile[];
    gewicht: TresorZeile[];
    fett: TresorZeile[];
    lean: TresorZeile[];
    schritte: Map<string, number>;
    aktiv: Map<string, number>;
    exercise: Map<string, number>;
    atmung: TresorZeile[];
    spo2: TresorZeile[];
    handgelenk: TresorZeile[];
    atemst: TresorZeile[];
    fluss: TresorZeile[];
    /** Skalare Tageswerte je Typ. */
    detail: Map<string, TresorZeile[]>;
    blutdruckKorr: TresorZeile[];
    stehstunden: number;
    achtsamkeitMin: number;
    ereignisse: string[];
    symptome: Map<string, number>;
    naehr: Map<string, Record<string, number>>;
  };
  const proTag = new Map<string, Sammler>();
  const hole = (date: string): Sammler => {
    let s = proTag.get(date);
    if (!s) {
      s = {
        schlaf: new Map(),
        rhr: [],
        hrv: [],
        vo2: [],
        gewicht: [],
        fett: [],
        lean: [],
        schritte: new Map(),
        aktiv: new Map(),
        exercise: new Map(),
        atmung: [],
        spo2: [],
        handgelenk: [],
        atemst: [],
        fluss: [],
        detail: new Map(),
        blutdruckKorr: [],
        stehstunden: 0,
        achtsamkeitMin: 0,
        ereignisse: [],
        symptome: new Map(),
        naehr: new Map(),
      };
      proTag.set(date, s);
    }
    return s;
  };
  const summiere = (m: Map<string, number>, q: string, v: number) => m.set(q, (m.get(q) ?? 0) + v);

  for (const z of zeilen) {
    const ab = ABBILDUNG_VON_TYP.get(z.type);
    if (!ab) continue;
    if (ab === "sleep") {
      if (z.categoryValue == null) continue;
      // Alle Schlaf-Samples nach derselben Regel — auch awake und inBed.
      // Frueher galt der Filter nur fuer ASLEEP, womit ein Wach-Sample vom
      // Abend in der Nacht davor landete.
      const date = schlafNacht(z.endAt, tzOffsetMin);
      // Ein Abend-Sample zeigt auf den FOLGETAG, und der steht nie in `tage`,
      // solange er nicht angebrochen ist (betroffeneTage meldet das lokale
      // Enddatum). Es faellt hier also heraus und wird am Morgen mitgerechnet:
      // abbildeTage laedt einen Tag Rand, und die Abbildung laeuft ohnehin aus
      // dem Tresor. So entsteht nie eine Zeile fuer einen Tag, der noch gar
      // nicht da ist — die waere im Kontext die neueste und wuerde dem Coach
      // "0.4 h geschlafen" vorlegen.
      if (!date || !tage.has(date)) continue;
      const s = hole(date);
      const q = quelle(z);
      s.schlaf.set(q, [...(s.schlaf.get(q) ?? []), z]);
      continue;
    }
    // Symptome und Ereignisse gehoeren zum Tag ihres BEGINNS (ein
    // Symptom-Eintrag kann ueber Mitternacht laufen); alles andere zum Ende.
    const date = lokalesDatum(ab === "symptom" || ab === "ereignis" ? z.startAt : z.endAt, tzOffsetMin);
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
      case "bodyFat":
        if (z.value != null) s.fett.push(z);
        break;
      case "leanMass":
        if (z.value != null) s.lean.push(z);
        break;
      case "steps":
        if (z.value != null) summiere(s.schritte, quelle(z), z.value);
        break;
      case "activeKcal":
        if (z.value != null) summiere(s.aktiv, quelle(z), (z.unit ?? "").toLowerCase() === "kj" ? z.value / 4.184 : z.value);
        break;
      case "exerciseMin":
        if (z.value != null) summiere(s.exercise, quelle(z), (z.unit ?? "").toLowerCase() === "s" ? z.value / 60 : z.value);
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
      case "atemstoerungen":
        if (z.value != null) s.atemst.push(z);
        break;
      case "menstrualFlow":
        s.fluss.push(z);
        break;
      case "detail": {
        if (z.type === "HKCorrelationTypeIdentifierBloodPressure") {
          s.blutdruckKorr.push(z);
          break;
        }
        if (z.type === C + "AppleStandHour") {
          // HKCategoryValueAppleStandHour: 0 stood, 1 idle.
          if (z.categoryValue === 0) s.stehstunden++;
          break;
        }
        if (z.type === C + "MindfulSession") {
          s.achtsamkeitMin += (z.endAt.getTime() - z.startAt.getTime()) / 60_000;
          break;
        }
        if (z.value == null) break;
        s.detail.set(z.type, [...(s.detail.get(z.type) ?? []), z]);
        break;
      }
      case "ereignis": {
        const name = EREIGNIS_NAMEN[z.type];
        if (name) s.ereignisse.push(`${name} ${lokaleUhrzeit(z.startAt, tzOffsetMin)}`);
        break;
      }
      case "symptom": {
        const st = symptomStufe(z.type, z.categoryValue);
        if (st) s.symptome.set(st.name, Math.max(s.symptome.get(st.name) ?? 0, st.stufe));
        break;
      }
      case "calories":
      case "carbs":
      case "protein":
      case "fat":
      case "naehrstoff": {
        if (z.value == null) break;
        const q = quelle(z);
        const n = s.naehr.get(q) ?? { calories: 0, carbs: 0, protein: 0, fat: 0 };
        if (ab === "naehrstoff") {
          const key = NAEHRSTOFF_SCHLUESSEL[z.type];
          if (!key) break;
          const wert = key === "wasserMl" && (z.unit ?? "").toLowerCase() === "l" ? z.value * 1000 : z.value;
          n[key] = (n[key] ?? 0) + wert;
        } else {
          n[ab] += z.value;
        }
        s.naehr.set(q, n);
        break;
      }
    }
  }

  const tageOut: TagesWerte[] = [];
  const bilanzen: TagesBilanz[] = [];
  const groesste = (m: Map<string, number>): number | null => {
    let best: number | null = null;
    for (const v of m.values()) if (best == null || v > best) best = v;
    return best;
  };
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
    const spo2 = mittel(s.spo2.map((x) => prozent(x.value!)));
    if (spo2 != null) detail.spo2Prozent = runde(spo2, 1);
    const hand = letzter(s.handgelenk);
    if (hand) detail.handgelenkTempC = runde((hand.unit ?? "").toLowerCase() === "degf" ? ((hand.value! - 32) * 5) / 9 : hand.value, 2);
    const atemst = letzter(s.atemst);
    if (atemst) detail.atemstoerungen = Math.round(atemst.value!);

    const steps = groesste(s.schritte);
    const gewicht = letzter(s.gewicht);
    const gewichtKg = gewicht ? (gewicht.unit?.toLowerCase() === "lb" ? gewicht.value! * 0.45359237 : gewicht.value) : null;
    // Koerperfett: gemessen, sonst aus Magermasse und Gewicht desselben Tages.
    const fett = letzter(s.fett);
    let bodyFatPct: number | null = fett ? runde(prozent(fett.value!), 1) : null;
    if (bodyFatPct == null && gewichtKg != null && gewichtKg > 0) {
      const lean = letzter(s.lean);
      const leanKg = lean ? (lean.unit?.toLowerCase() === "lb" ? lean.value! * 0.45359237 : lean.value!) : null;
      if (leanKg != null && leanKg > 0 && leanKg < gewichtKg) bodyFatPct = runde((1 - leanKg / gewichtKg) * 100, 1);
    }
    const fluss = letzter(s.fluss);
    if (!origin) {
      const erst = s.rhr[0] ?? s.hrv[0] ?? s.gewicht[0] ?? null;
      origin = erst ? herkunftsName(erst.sourceBundle, erst.sourceName) : null;
    }

    // ── tages_detail ─────────────────────────────────────────────────────
    const td: TagesDetail = {};
    for (const [type, liste] of s.detail) {
      const spec = DETAIL_SCHLUESSEL[type];
      if (!spec) continue;
      const werte = liste.map((x) => detailWert(type, x.value!, x.unit)).filter((v): v is number => v != null && Number.isFinite(v));
      if (werte.length === 0) continue;
      let wert: number | null = null;
      if (spec.art === "letzter") wert = detailWert(type, letzter(liste)!.value!, letzter(liste)!.unit);
      else if (spec.art === "mittel") wert = mittel(werte);
      else {
        const jeQuelle = new Map<string, number>();
        for (const x of liste) summiere(jeQuelle, quelle(x), detailWert(type, x.value!, x.unit) ?? 0);
        wert = groesste(jeQuelle);
      }
      if (wert == null) continue;
      (td as Record<string, unknown>)[spec.key] = runde(wert, DETAIL_STELLEN[spec.key] ?? 0);
    }
    // Blutdruck: Korrelation zuerst (ein Messvorgang), sonst die zwei letzten Einzelwerte.
    const korr = letzter(s.blutdruckKorr);
    const objekte = Array.isArray(korr?.metadata?.objekte) ? (korr!.metadata!.objekte as { type?: string; value?: number | null }[]) : [];
    const sysK = objekte.find((o) => String(o.type ?? "").endsWith("BloodPressureSystolic"))?.value;
    const diaK = objekte.find((o) => String(o.type ?? "").endsWith("BloodPressureDiastolic"))?.value;
    const sysE = letzter(s.detail.get(Q + "BloodPressureSystolic") ?? [])?.value;
    const diaE = letzter(s.detail.get(Q + "BloodPressureDiastolic") ?? [])?.value;
    const sys = sysK ?? sysE ?? null;
    const dia = diaK ?? diaE ?? null;
    if (sys != null && dia != null && sys > dia && sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160) td.blutdruck = { sys: Math.round(sys), dia: Math.round(dia) };
    if (s.stehstunden > 0) td.stehstunden = s.stehstunden;
    if (s.achtsamkeitMin > 0) td.achtsamkeitMin = Math.round(s.achtsamkeitMin);
    if (s.ereignisse.length > 0) td.ereignisse = [...new Set(s.ereignisse)].sort();
    if (s.symptome.size > 0) td.symptome = Object.fromEntries([...s.symptome.entries()].sort(([a], [b]) => a.localeCompare(b)));
    const tagesDetail = Object.keys(td).length > 0 ? td : null;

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
      activeKcal: runde(groesste(s.aktiv), 0),
      exerciseMin: runde(groesste(s.exercise), 0),
      bodyFatPct,
      tagesDetail,
      menstrualFlow: fluss ? flussText(fluss.categoryValue) : null,
      origin,
    };
    const hatWert = [
      werte.sleepHours,
      werte.sleepDetail,
      werte.restingHr,
      werte.hrv,
      werte.weightKg,
      werte.steps,
      werte.vo2max,
      werte.activeKcal,
      werte.exerciseMin,
      werte.bodyFatPct,
      werte.tagesDetail,
      werte.menstrualFlow,
    ].some((v) => v != null);
    if (hatWert) tageOut.push(werte);

    // Ernaehrung: je Tag EINE App, die mit den meisten Kalorien — zwei
    // Tagebuch-Apps zu addieren zaehlte jede Mahlzeit doppelt. Wasser darf
    // aus einer ANDEREN App kommen (Trink-Apps fuehren keine Kalorien):
    // je Tag die Quelle mit der groessten Wassermenge.
    let beste: { q: string; n: Record<string, number> } | null = null;
    for (const [q, n] of s.naehr) if (!beste || n.calories > beste.n.calories) beste = { q, n };
    if (beste && (beste.n.calories > 0 || beste.n.carbs > 0 || beste.n.protein > 0 || beste.n.fat > 0)) {
      const app = herkunftsName(beste.q || null) ?? "Apple Health";
      const { calories, carbs, protein, fat, ...rest } = beste.n;
      const naehrstoffe: Naehrstoffe = {};
      for (const [k, v] of Object.entries(rest)) if (v > 0) naehrstoffe[k] = Math.round(v * 10) / 10;
      let wasser = 0;
      for (const n of s.naehr.values()) if ((n.wasserMl ?? 0) > wasser) wasser = n.wasserMl;
      if (wasser > 0) naehrstoffe.wasserMl = Math.round(wasser);
      bilanzen.push({
        date,
        quelle: app,
        calories: Math.round(calories),
        carbs: Math.round(carbs),
        protein: Math.round(protein),
        fat: Math.round(fat),
        naehrstoffe: Object.keys(naehrstoffe).length > 0 ? naehrstoffe : null,
      });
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
  golf: "Golf",
  "21": "Golf",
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
  // Mit dem Lift hinauf zaehlt nicht zum Trainingsumfang (lib/pistentag.ts): der Unterschied muss im Typ stehen.
  downhillskiing: "Ski alpin",
  "61": "Ski alpin",
  snowboarding: "Snowboard",
  "67": "Snowboard",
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
      metadata: healthkitSamples.metadata,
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
        activeKcal: t.activeKcal,
        exerciseMin: t.exerciseMin,
        bodyFatPct: t.bodyFatPct,
        tagesDetail: t.tagesDetail,
        menstrualFlow: t.menstrualFlow,
        origin: t.origin,
      })),
    );
    verworfen.push(...v.map((x) => `${x.feld}=${x.wert} (erwartet ${x.grenze})`));
  }
  for (const b of p.bilanzen) {
    const { start, end } = tagesgrenzen(b.date, tzOffsetMin);
    await upsertDailyNutrition(userId, b.quelle, start, end, { calories: b.calories, carbs: b.carbs, protein: b.protein, fat: b.fat }, b.naehrstoffe);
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
