// Überlastungs-Erkennung — Abschnitt 5 des Referenzdokuments, in Code.
//
// WARUM IN CODE UND NICHT NUR IM PROMPT: Der Coach bekam die Schwellenwerte
// aus Abschnitt 5 zwar seit Kurzem im Volltext mit, musste sie aber selbst
// aus den Rohdaten anwenden — und tat es nicht zuverlässig. Live beobachtet:
// nach 58 km Rad und einer Form (TSB) von −58 empfahl er unverändert den
// geplanten Longrun. Ein Prüfschritt, der nur stattfindet, wenn das Modell
// gerade daran denkt, ist kein Prüfschritt. Hier wird er berechnet und als
// fertiges Urteil in den Kontext gegeben — das Modell kann ihn übersehen,
// aber nicht mehr übersehen, DASS es ihn gibt.
//
// Umgesetzt sind 5.2 (Recovery-Trigger: HRV, Ruhepuls, Schlaf) und 5.4
// (Injury-Risk-Flag: 2-von-3-Regel → 10–20 % Volumenreduktion), inklusive der
// in 5.6 empfohlenen Übernahme der Load-Ratio-Schwelle > 1,5.
//
// Wie überall in diesem Projekt (computeReadiness, trainingLoad): eine
// transparent dokumentierte Heuristik nach dem Referenzdokument, KEIN
// klinisches Modell und keine Diagnose.

import type { PerformanceSettings } from "@/db/schema";
import { HEALTH_CONTEXT_DAYS } from "./coach";
import { getActivities, getHealthMetrics } from "./repo";
import { gleicheRhrMethode } from "./restingHrMethod";
import { activityLoad, computeAcwr, computeLoadSeries } from "./trainingLoad";

export type OverloadDay = {
  date: string;
  hrv: number | null;
  restingHr: number | null;
  /**
   * Wie dieser Ruhepuls zustande kam (lib/restingHrMethod.ts).
   *
   * Das 5.2-Kriterium verlangt ZWEI Tage in Folge ueber Baseline + 5 bpm.
   * Solange in der Reihe nur der jeweils neueste Tag Garmins eigenen Wert
   * trug und alle uebrigen unsere 4-6 bpm zu tiefe Naeherung, war dieses
   * Signal strukturell tot: zwei Tage in Folge konnten die hoeher messende
   * Methode gar nicht gemeinsam tragen. Mit der Methoden-Angabe vergleicht
   * die Baseline nur noch Gleiches mit Gleichem — ein echter Anstieg loest
   * damit aus, ein blosser Methodenwechsel nicht.
   */
  restingHrMethod?: string | null;
  sleepHours: number | null;
};

export type OverloadSignal = {
  key: string;
  label: string;
  detail: string;
  active: boolean;
};

export type OverloadVerdict = {
  level: "ok" | "beobachten" | "reduzieren";
  signals: OverloadSignal[];
  activeCount: number;
  // Konkrete Handlungsanweisung nach 5.2/5.4/5.5 — bewusst als fertiger Satz,
  // damit im Prompt nichts mehr interpretiert werden muss.
  action: string | null;
  hasData: boolean;
};

const BASELINE_WINDOW_DAYS = 60;
const HRV_SD_THRESHOLD = 1.5; // 5.2: HRV < Baseline − 1,5 SD
const RHR_BPM_THRESHOLD = 5; // 5.2: Ruhepuls > Baseline + 5 bpm
const CONSECUTIVE_DAYS = 2; // 5.2: jeweils "2 Tage in Folge"
const SLEEP_SHORTFALL_HOURS = 1.5; // 5.2: "deutlich unter Norm"
const SLEEP_TARGET_HOURS = 8;
const ACWR_THRESHOLD = 1.5; // 5.6: Load Ratio > 1,5
const VOLUME_JUMP_PCT = 10; // 5.4: Wochenvolumen-Sprung > 10 %
const TSB_NEGATIVE_DAYS = 5; // 5.4: TSB seit > 5 Tagen negativ
// 5.2: "RPE-Trend steigt bei gleicher Zone/Pace | über 3 Einheiten".
// Gleiche Zone/Pace lässt sich nicht zuverlässig prüfen, deshalb bewusst
// streng: drei aufeinanderfolgende bewertete Einheiten, keine davon leichter
// als die vorige, und insgesamt mindestens 2 Punkte höher. Ein Ausreisser
// allein löst damit nichts aus.
const RPE_TREND_SESSIONS = 3;
const RPE_TREND_RISE = 2;

function meanAndStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

/**
 * days: neuester Tag zuerst (wie getHealthMetrics liefert).
 * tsbSeries: chronologisch, letzter Eintrag = heute.
 */
export function detectOverload(params: {
  days: OverloadDay[];
  acwr: number | null;
  tsbSeries: number[];
  weeklyVolumeJumpPct: number | null;
  /** RPE der zuletzt bewerteten Einheiten, chronologisch (neueste zuletzt). */
  recentRpe?: number[];
}): OverloadVerdict {
  const { days, acwr, tsbSeries, weeklyVolumeJumpPct, recentRpe = [] } = params;

  // Baseline bewusst OHNE die zu prüfenden Tage selbst: sonst zieht ein
  // mehrtägiger Einbruch die eigene Vergleichsgrundlage mit nach unten und
  // genau der Fall, den wir erkennen wollen, fällt nicht mehr auf.
  const baseline = days.slice(CONSECUTIVE_DAYS, BASELINE_WINDOW_DAYS + CONSECUTIVE_DAYS);
  const recent = days.slice(0, CONSECUTIVE_DAYS);

  const hrvBase = meanAndStd(baseline.map((d) => d.hrv).filter((v): v is number => v != null));
  // Baseline NUR aus Tagen mit derselben Ruhepuls-Methode wie die geprueften
  // Tage — siehe OverloadDay.restingHrMethod. Als Bezug gilt die Methode des
  // neuesten geprueften Tages; ein Tag im Pruef-Fenster mit abweichender
  // Methode faellt unten aus `rhrValues` und verhindert damit die
  // "2 Tage in Folge"-Bedingung, statt sie faelschlich zu erfuellen.
  const rhrBezug = recent.find((d) => d.restingHr != null)?.restingHrMethod;
  const rhrBase = meanAndStd(
    baseline
      .filter((d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, rhrBezug))
      .map((d) => d.restingHr as number),
  );

  const hrvValues = recent.map((d) => d.hrv).filter((v): v is number => v != null);
  const hrvLow =
    hrvBase.std > 0 &&
    hrvValues.length === CONSECUTIVE_DAYS &&
    hrvValues.every((v) => v < hrvBase.mean - HRV_SD_THRESHOLD * hrvBase.std);

  const rhrValues = recent
    .filter((d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, rhrBezug))
    .map((d) => d.restingHr as number);
  const rhrHigh =
    rhrBase.mean > 0 &&
    rhrValues.length === CONSECUTIVE_DAYS &&
    rhrValues.every((v) => v > rhrBase.mean + RHR_BPM_THRESHOLD);

  const lastNightSleep = days[0]?.sleepHours ?? null;
  const sleepShort = lastNightSleep != null && lastNightSleep < SLEEP_TARGET_HOURS - SLEEP_SHORTFALL_HOURS;

  // 5.4, drittes Kriterium: TSB seit mehr als 5 Tagen durchgehend negativ.
  const tail = tsbSeries.slice(-(TSB_NEGATIVE_DAYS + 1));
  const tsbLongNegative = tail.length === TSB_NEGATIVE_DAYS + 1 && tail.every((v) => v < 0);

  const acwrHigh = acwr != null && acwr > ACWR_THRESHOLD;
  const volumeJump = weeklyVolumeJumpPct != null && weeklyVolumeJumpPct > VOLUME_JUMP_PCT;

  // 5.2/5.4: steigender Session-RPE bei gleichbleibendem Pensum. Laut
  // Dokument die einzige validierte Belastungsmetrik ohne Wearable und für
  // Einsteiger die primäre Steuergrösse — im Code stand das an zwei Stellen
  // als Behauptung, gerechnet hat es nie jemand.
  const rpeTail = recentRpe.slice(-RPE_TREND_SESSIONS);
  const rpeRising =
    rpeTail.length === RPE_TREND_SESSIONS &&
    rpeTail.every((v, i) => i === 0 || v >= rpeTail[i - 1]) &&
    rpeTail[rpeTail.length - 1] - rpeTail[0] >= RPE_TREND_RISE;

  const signals: OverloadSignal[] = [
    {
      key: "hrv",
      label: "HRV unter Baseline",
      detail: hrvLow
        ? `seit ${CONSECUTIVE_DAYS} Tagen >${HRV_SD_THRESHOLD} SD unter Baseline ${Math.round(hrvBase.mean)} ms`
        : hrvBase.std > 0 && hrvValues.length > 0
          ? `unauffällig (Baseline ${Math.round(hrvBase.mean)} ms)`
          : "keine ausreichenden HRV-Daten",
      active: hrvLow,
    },
    {
      key: "rhr",
      label: "Ruhepuls erhöht",
      detail: rhrHigh
        ? `seit ${CONSECUTIVE_DAYS} Tagen >${RHR_BPM_THRESHOLD} bpm über Baseline ${Math.round(rhrBase.mean)}`
        : rhrBase.mean > 0 && rhrValues.length > 0
          ? `unauffällig (Baseline ${Math.round(rhrBase.mean)} bpm)`
          : "keine ausreichenden Ruhepuls-Daten",
      active: rhrHigh,
    },
    {
      key: "sleep",
      label: "Schlaf unter Norm",
      detail: sleepShort
        ? `${lastNightSleep} h statt ${SLEEP_TARGET_HOURS}`
        : lastNightSleep != null
          ? `letzte Nacht ${lastNightSleep} h`
          : "keine Schlafdaten",
      active: sleepShort,
    },
    {
      key: "acwr",
      label: `Load Ratio >${ACWR_THRESHOLD}`,
      detail: acwr != null ? `ACWR ${acwr}` : "nicht berechenbar",
      active: acwrHigh,
    },
    {
      key: "volume",
      label: `Volumensprung >${VOLUME_JUMP_PCT} %`,
      detail:
        weeklyVolumeJumpPct != null
          ? `${weeklyVolumeJumpPct > 0 ? "+" : ""}${weeklyVolumeJumpPct} % vs Vorwoche`
          : "nicht berechenbar",
      active: volumeJump,
    },
    {
      key: "tsb",
      label: `Form >${TSB_NEGATIVE_DAYS} Tage negativ`,
      detail: tsbLongNegative
        ? `durchgehend <0, aktuell ${tsbSeries[tsbSeries.length - 1]}`
        : tsbSeries.length > 0
          ? `TSB aktuell ${tsbSeries[tsbSeries.length - 1]}`
          : "nicht berechenbar",
      active: tsbLongNegative,
    },
    {
      key: "rpe",
      label: `RPE steigt über ${RPE_TREND_SESSIONS} Einheiten`,
      detail: rpeRising
        ? `RPE ${rpeTail.join("→")} bei gleichem Pensum`
        : rpeTail.length > 0
          ? `RPE zuletzt ${rpeTail.join(" → ")}`
          : "keine RPE-Angaben (frag den Athleten nach dem Empfinden, dann zählt es hier mit)",
      active: rpeRising,
    },
  ];

  const hasData = days.length > 0 || tsbSeries.length > 0 || recentRpe.length > 0;
  const activeCount = signals.filter((s) => s.active).length;

  // 5.4: Bei 2 von 3 Injury-Risk-Kriterien (Volumensprung, dauerhaft negative
  // Form, Load Ratio) folgt eine Volumenreduktion von 10-20 % — unabhängig
  // davon, ob laut Zyklus gerade eine LIT- oder HIT-Woche ansteht.
  const injuryCriteria = [volumeJump, tsbLongNegative, acwrHigh].filter(Boolean).length;
  // 5.2: HRV + Ruhepuls zusammen sind das starke Signal; einzeln ist es ein
  // Hinweis (Ruhepuls reagiert laut Dokument spät und unsensibel). Der
  // steigende RPE-Trend gehört in dieselbe subjektive Gruppe — laut Dokument
  // für Athleten ohne Wearable sogar die primäre Steuergrösse, also gerade
  // dann wichtig, wenn HRV und Ruhepuls gar nicht vorliegen.
  const recoveryCriteria = [hrvLow, rhrHigh, sleepShort, rpeRising].filter(Boolean).length;

  let level: OverloadVerdict["level"] = "ok";
  let action: string | null = null;

  // 5.2 nennt für den steigenden RPE-Trend ausdrücklich eine Massnahme
  // ("Woche als LIT+ statt HIT umklassifizieren") — zusammen mit einem
  // objektiven Signal ist das dieselbe Konsequenz wie HRV+Ruhepuls.
  if (injuryCriteria >= 2 || (hrvLow && rhrHigh) || (rpeRising && injuryCriteria >= 1)) {
    level = "reduzieren";
    action =
      "Volumen der laufenden Woche um 10-20 % reduzieren und die naechste harte Einheit eine Stufe herunterstufen " +
      "(HIT -> Schwelle, Schwelle -> LIT). NICHT ersatzlos streichen, sondern verschieben oder durch eine lockere " +
      "Einheit ersetzen - das Ziel des Zyklus bleibt bestehen. Passe den Plan entsprechend an und sag dem Athleten " +
      "in einem Satz, warum.";
  } else if (injuryCriteria >= 1 || recoveryCriteria >= 1) {
    level = "beobachten";
    action =
      "Noch kein Grund zum Zurueckschrauben, aber die naechste harte Einheit nicht zusaetzlich verschaerfen. Wenn " +
      "morgen ein weiteres Signal dazukommt, die Einheit eine Stufe herunterstufen.";
  }

  return { level, signals, activeCount, action, hasData };
}

// Dieselbe Pruefung, aber mit eigener Datenbeschaffung — fuer Aufrufer, die
// keinen Athletenkontext bauen (app/api/cron/plan-review). buildAthleteContext
// nutzt weiterhin detectOverload direkt, weil es die Daten ohnehin schon hat.
export async function loadOverloadVerdict(
  userId: string,
  performanceSettings: PerformanceSettings | null,
  today: string,
): Promise<OverloadVerdict> {
  const [activities, healthDays] = await Promise.all([
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
  ]);

  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) {
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + activityLoad(a, performanceSettings));
  }
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 7);
  const loadSeries = computeLoadSeries(dailyLoadByDate, from.toISOString().slice(0, 10), today);

  let thisWeek = 0;
  let prevWeek = 0;
  for (const a of activities) {
    const diff = Math.round(
      (new Date(`${today}T00:00:00Z`).getTime() - new Date(`${a.date}T00:00:00Z`).getTime()) / 86_400_000,
    );
    if (diff >= 0 && diff <= 6) thisWeek += a.durationMin;
    else if (diff >= 7 && diff <= 13) prevWeek += a.durationMin;
  }

  // getActivities liefert neueste zuerst — für den Trend brauchen wir sie
  // chronologisch, und nur die bewerteten Einheiten.
  const recentRpe = activities
    .filter((a) => a.rpe != null)
    .slice(0, RPE_TREND_SESSIONS)
    .reverse()
    .map((a) => a.rpe as number);

  return detectOverload({
    days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours })),
    acwr: computeAcwr(dailyLoadByDate, today),
    tsbSeries: loadSeries.map((d) => d.tsb),
    weeklyVolumeJumpPct: prevWeek > 0 ? Math.round(((thisWeek - prevWeek) / prevWeek) * 100) : null,
    recentRpe,
  });
}
