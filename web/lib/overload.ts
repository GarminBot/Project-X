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
import { istAthletin } from "./geschlecht";
import { gleicheRhrMethode } from "./restingHrMethod";
import {
  activityLoad,
  computeAcwr,
  computeLoadSeries,
  LAST_ZEILEN,
  lastZeilenWarnung,
  wochenSprung as berechneWochenSprung,
  wochenSprungText,
  type LoadActivity,
  type WochenSprung,
} from "./trainingLoad";
import { beschreibeSpitze, einheitenSpitzen } from "./gelaendeRegeln";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { wirksamesRpe } from "./rpePruefung";
import { morgenCheckSignal, type MorgenCheckTag } from "./morgenCheck";
import { ACWR_NICHT_TRAGFAEHIG, ACWR_THRESHOLD, acwrTragfaehigAus, FLAG_RUHT, injuryKriterien, TSB_NEGATIVE_DAYS, VOLUME_JUMP_PCT } from "./injuryKriterien";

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
  /**
   * Zaehlt dieses Signal fuer Verdikt und Tages-Gate?
   *
   * Normalfall: identisch zu `active`. Auseinander gehen die beiden nur bei
   * RF-01.3 — siehe zweitsignalPflicht unten. Die ANZEIGE liest weiter
   * `active` (der Messwert ist ja auffaellig), die WIRKUNG liest
   * `bestaetigt`.
   *
   * Warum ein Feld am Signal und nicht zwei Eingriffe bei den Verbrauchern:
   * Verdikt (lib/overload.ts) und Gate (lib/coach.ts -> lib/gating.ts) lesen
   * heute dieselbe Groesse an drei Stellen. Zwei getrennte Aenderungen
   * koennten auseinanderlaufen — dann liest die Athletin "HRV stark unter der
   * Norm", waehrend das Gate nichts tut, oder umgekehrt.
   */
  bestaetigt: boolean;
};

export type OverloadVerdict = {
  level: "ok" | "beobachten" | "reduzieren";
  signals: OverloadSignal[];
  activeCount: number;
  // Konkrete Handlungsanweisung nach 5.2/5.4/5.5 — bewusst als fertiger Satz,
  // damit im Prompt nichts mehr interpretiert werden muss.
  action: string | null;
  hasData: boolean;
  /**
   * NFOR-Verdacht nach Abschnitt 12.2 — Non-Functional Overreaching.
   *
   * Das Dokument unterscheidet drei Stufen: FOR (geplant, Teil der
   * Blockwoche), NFOR (ungeplant, Wochen bis Monate) und OTS. Die Engine
   * darf nur die mittlere Stufe erkennen: "Flag tritt 3+ Wochen in Folge
   * auf, trotz Reduktion keine Erholung der KPIs". OTS wird ausdruecklich
   * NIE selbst diagnostiziert — dasselbe Vorsichtsprinzip wie beim
   * RED-S-Screening.
   *
   * Das ist gleichzeitig einer der ZWEI Trigger, die laut 16.1 ueberhaupt
   * eine lockere Z1/Z2-Einheit reduzieren duerfen (lib/gating.ts).
   */
  nfor: boolean;
};

const BASELINE_WINDOW_DAYS = 60;
const HRV_SD_THRESHOLD = 1.5; // 5.2: HRV < Baseline − 1,5 SD
const RHR_BPM_THRESHOLD = 5; // 5.2: Ruhepuls > Baseline + 5 bpm
const CONSECUTIVE_DAYS = 2; // 5.2: jeweils "2 Tage in Folge"
const SLEEP_SHORTFALL_HOURS = 1.5; // 5.2: "deutlich unter Norm"
const SLEEP_TARGET_HOURS = 8;
// Die drei Kriterien des Injury-Risk-Flags stehen in lib/injuryKriterien.ts — dort
// liest sie auch die Fundamentphase (lib/fundament.ts), je Woche ihres Fensters.
// 5.2: "RPE-Trend steigt bei gleicher Zone/Pace | über 3 Einheiten".
// Gleiche Zone/Pace lässt sich nicht zuverlässig prüfen, deshalb bewusst
// streng: drei aufeinanderfolgende bewertete Einheiten, keine davon leichter
// als die vorige, und insgesamt mindestens 2 Punkte höher. Ein Ausreisser
// allein löst damit nichts aus.
// 5.2: Stress-Score >= 7 an 2 aufeinanderfolgenden Tagen.
const STRESS_SCHWELLE = 7;
// 12.2: NFOR gilt ab drei Wochen in Folge mit aktivem Injury-Risk-Flag.
const NFOR_WOCHEN = 3;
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
  /**
   * Der Wochensprung samt seinen Wochen (lib/trainingLoad.ts, Montag bis
   * Sonntag). Sticht weeklyVolumeJumpPct: wer echte Einheiten hat, gibt
   * diesen, damit Zahl und Satz aus derselben Rechnung kommen.
   */
  wochenSprung?: WochenSprung | null;
  /** Nur die Zahl — fuer Tests, die die Regel ohne Einheiten pruefen. */
  weeklyVolumeJumpPct?: number | null;
  /** RPE der zuletzt bewerteten Einheiten, chronologisch (neueste zuletzt). */
  recentRpe?: number[];
  /**
   * Subjektiver Stress 1-10 der letzten Tage, neuester zuerst (5.2).
   *
   * Das Dokument nennt ihn als eigenes, VIERTES Signal: ">=7 an 2
   * aufeinanderfolgenden Tagen -> HIT abschwaechen, auch wenn HRV/RHR
   * unauffaellig sind — mentaler Stress schlaegt nicht immer sofort auf HRV
   * durch." Vorher war Stress im Code ueberhaupt kein Steuersignal.
   */
  stressWerte?: (number | null)[];
  /**
   * Die subjektiven Morgen-Items (R-59 / 5.8), neuester Tag zuerst.
   *
   * Das Dokument ist hier ausdruecklich: "die uebrigen Items fliessen als
   * Zusatzsignale in die Mehrsignal-Logik (5.2) ein — KEIN neuer eigener
   * Gate-Mechanismus, derselbe Hebel." Sie werden deshalb ein weiteres
   * Erholungs-Kriterium neben Schlaf, Stress und RPE-Trend, und sonst
   * nichts. Der Stress aus derselben Abfrage laeuft nicht hier durch,
   * sondern ueber stressWerte — er hat seine eigene Spalte.
   */
  morgenTage?: MorgenCheckTag[];
  /**
   * Wie oft das Injury-Risk-Flag in den VORANGEGANGENEN Wochen schon aktiv
   * war (12.2). Ohne diese Historie laesst sich NFOR nicht von einer
   * normalen Blockwoche unterscheiden.
   */
  flagWochenInFolge?: number;
  /**
   * RF-01.3: HRV und Ruhepuls allein loesen KEIN Downgrade aus — es braucht
   * ein zweites Signal aus Schlaf, Stress oder RPE-Trend.
   *
   * ── WARUM DAS EIN KORREKTHEITSFEHLER IST, KEIN KOMFORTFEATURE ────────────
   *
   * Bei natuerlich menstruierenden Athletinnen sinkt die HRV in der
   * Lutealphase systematisch um 3-9 % und der Ruhepuls steigt um rund 3 %
   * (Living Systematic Review, Sports Medicine 2026). Auf die individuelle
   * Baseline normalisiert ist das fast eine ganze Standardabweichung — und
   * die Schwelle hier liegt bei 1.5 SD. Ohne diese Regel erzeugt die
   * Downgrade-Logik in JEDER zweiten Zyklushaelfte Fehlalarme.
   *
   * ── WARUM DAS ZWEITSIGNAL NICHT AUS HRV+RHR KOMMEN DARF ──────────────────
   *
   * Die naheliegende Lesart waere "eines bestaetigt das andere". Genau das
   * waere keine Absicherung: HRV runter UND Ruhepuls hoch IST das
   * Lutealmuster. Das Zweitsignal muss deshalb aus einer anderen Achse
   * kommen — Schlaf, Stress oder RPE-Trend, so wie RF-01.3 sie aufzaehlt.
   *
   * ── WANN GESETZT ────────────────────────────────────────────────────────
   *
   * Solange fuer diese Athletin keine belastbare phasenspezifische Baseline
   * vorliegt — unabhaengig vom Grund (kein Tracking, oder Tracking mit noch
   * zu duenner Historie). Das schliesst die Luecke in die vorsichtige
   * Richtung. Fuer alle uebrigen Athleten bleibt der Wert false, und dann ist
   * `bestaetigt` ueberall gleich `active` — bitweise dasselbe Verhalten wie
   * vorher.
   */
  zweitsignalPflicht?: boolean;
  /**
   * 5.4.1 (R-81, Entscheid vom 24.09.2026): eine Einheit der letzten 7 Tage
   * ueber ihrer Spitzengrenze — Distanz (R-81), Aufstieg (R-69a) oder Abstieg
   * (R-72c), beschrieben von lib/gelaendeRegeln.ts. Sie erfuellt Kriterium 1
   * wie der Wochensprung: in der groessten Kohorte (Frandsen et al. 2025) hing
   * die Einzeleinheit mit Verletzungen zusammen, das Wochenverhaeltnis nicht.
   */
  einheitenSpitze?: string | null;
  /**
   * Traegt die Load Ratio (lib/injuryKriterien.ts acwrTragfaehigAus)? Bei tiefer
   * Grundlast oder weniger als sechs Wochen Daten ist ein hoher Quotient ein
   * Rechenartefakt: kein Kriterium, kein Grund fuer eine Entlastung. Ohne Angabe zaehlt
   * sie wie bisher (Tests der Regel ohne Lastreihe); jeder Aufrufer im Betrieb gibt es mit.
   */
  acwrTragfaehig?: boolean;
}): OverloadVerdict {
  const {
    days,
    acwr,
    tsbSeries,
    wochenSprung: sprungDaten,
    recentRpe = [],
    stressWerte = [],
    morgenTage = [],
    flagWochenInFolge = 0,
    zweitsignalPflicht = false,
    einheitenSpitze = null,
    acwrTragfaehig,
  } = params;
  const weeklyVolumeJumpPct = sprungDaten !== undefined ? (sprungDaten?.prozent ?? null) : (params.weeklyVolumeJumpPct ?? null);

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

  // 5.4, drittes Kriterium: TSB FAELLT seit mehr als 5 Tagen — nicht "ist
  // negativ".
  //
  // DIE KORREKTUR: Frueher stand hier `tail.every((v) => v < 0)`. Negatives
  // TSB ist im Aufbau aber der ERWARTETE Zustand (5.1/16.1) — das Kriterium
  // war damit bei jedem Athleten in einer Aufbauphase dauerhaft aktiv und
  // trug nichts zur Unterscheidung bei. Das Dokument sagt in 5.4 ausdruecklich
  // "TSB FAELLT seit > 5 Tagen kontinuierlich (Trend, nicht Absolutwert –
  // siehe 5.1)". Ein Athlet, dessen Form von -30 auf -20 steigt, erfuellt es
  // jetzt korrekt NICHT mehr.
  const kriterien = injuryKriterien({ acwr, tsbSeries, wochenSprungPct: weeklyVolumeJumpPct ?? null, einheitenSpitze: Boolean(einheitenSpitze), acwrTragfaehig });
  const { tsbLongNegative, acwrHigh, volumeJump } = kriterien;

  // 5.2, viertes Signal: subjektiver Stress >= 7 an zwei Tagen in Folge.
  const stressTage = stressWerte.slice(0, CONSECUTIVE_DAYS).filter((v): v is number => v != null);
  const stressHoch = stressTage.length === CONSECUTIVE_DAYS && stressTage.every((v) => v >= STRESS_SCHWELLE);

  // 5.8 / R-59: Muedigkeit, Muskelkater und Motivation aus der
  // Morgenabfrage. Die Wiederholungs-Logik liegt in lib/morgenCheck.ts,
  // weil dort auch die gegenlaeufigen Skalen aufgeloest werden.
  const subjektiv = morgenCheckSignal(morgenTage);
  const subjektivAuffaellig = subjektiv.items.length > 0;

  // 5.2/5.4: steigender Session-RPE bei gleichbleibendem Pensum. Laut
  // Dokument die einzige validierte Belastungsmetrik ohne Wearable und für
  // Einsteiger die primäre Steuergrösse — im Code stand das an zwei Stellen
  // als Behauptung, gerechnet hat es nie jemand.
  const rpeTail = recentRpe.slice(-RPE_TREND_SESSIONS);
  const rpeRising =
    rpeTail.length === RPE_TREND_SESSIONS &&
    rpeTail.every((v, i) => i === 0 || v >= rpeTail[i - 1]) &&
    rpeTail[rpeTail.length - 1] - rpeTail[0] >= RPE_TREND_RISE;

  // RF-01.3 — das Zweitsignal. Bewusst NUR aus Schlaf, Stress und RPE: die
  // Kombination HRV runter + Ruhepuls hoch IST das Lutealmuster und taugt
  // deshalb nicht zur gegenseitigen Bestaetigung (siehe zweitsignalPflicht).
  const zweitsignal = sleepShort || stressHoch || rpeRising;
  const hrvWirkt = zweitsignalPflicht ? hrvLow && zweitsignal : hrvLow;
  const rhrWirkt = zweitsignalPflicht ? rhrHigh && zweitsignal : rhrHigh;
  // Der Vorbehalt gehoert an den Text, nicht nur in die Logik: sonst liest
  // die Athletin "HRV unter Baseline" und sieht keine Wirkung, ohne dass
  // irgendwo stuende warum.
  const vorbehalt = " — allein noch kein Downgrade-Grund, dafuer braeuchte es Schlaf, Stress oder RPE-Trend dazu";

  const signals: OverloadSignal[] = [
    {
      key: "hrv",
      label: "HRV unter Baseline",
      detail: hrvLow
        ? `seit ${CONSECUTIVE_DAYS} Tagen >${HRV_SD_THRESHOLD} SD unter Baseline ${Math.round(hrvBase.mean)} ms${hrvWirkt ? "" : vorbehalt}`
        : hrvBase.std > 0 && hrvValues.length > 0
          ? `unauffällig (Baseline ${Math.round(hrvBase.mean)} ms)`
          : "keine ausreichenden HRV-Daten",
      active: hrvLow,
      bestaetigt: hrvWirkt,
    },
    {
      key: "rhr",
      label: "Ruhepuls erhöht",
      detail: rhrHigh
        ? `seit ${CONSECUTIVE_DAYS} Tagen >${RHR_BPM_THRESHOLD} bpm über Baseline ${Math.round(rhrBase.mean)}${rhrWirkt ? "" : vorbehalt}`
        : rhrBase.mean > 0 && rhrValues.length > 0
          ? `unauffällig (Baseline ${Math.round(rhrBase.mean)} bpm)`
          : "keine ausreichenden Ruhepuls-Daten",
      active: rhrHigh,
      bestaetigt: rhrWirkt,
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
      bestaetigt: sleepShort,
    },
    {
      key: "acwr",
      label: `Load Ratio >${ACWR_THRESHOLD}`,
      detail: acwr != null ? `ACWR ${acwr}${acwrTragfaehig === false ? ` (${ACWR_NICHT_TRAGFAEHIG})` : ""}` : "nicht berechenbar",
      active: acwrHigh,
      bestaetigt: acwrHigh,
    },
    {
      key: "volume",
      label: `Volumensprung >${VOLUME_JUMP_PCT} % oder Einheiten-Spitze`,
      detail:
        (einheitenSpitze ? `Einheiten-Spitze (5.4.1): ${einheitenSpitze}; ` : "") +
        (sprungDaten
          ? wochenSprungText(sprungDaten)
          : weeklyVolumeJumpPct != null
            ? `Woche ${weeklyVolumeJumpPct > 0 ? "+" : ""}${weeklyVolumeJumpPct} % gegen die Vorwoche`
            : "Wochensprung nicht berechenbar") +
        (kriterien.ruht ? ` (${FLAG_RUHT})` : ""),
      active: volumeJump,
      bestaetigt: volumeJump,
    },
    {
      key: "tsb",
      label: `Form faellt seit >${TSB_NEGATIVE_DAYS} Tagen`,
      detail: (tsbLongNegative
        ? `faellt kontinuierlich, aktuell ${tsbSeries[tsbSeries.length - 1]}`
        : tsbSeries.length > 0
          ? `TSB aktuell ${tsbSeries[tsbSeries.length - 1]}`
          : "nicht berechenbar") + (kriterien.ruht ? ` (${FLAG_RUHT})` : ""),
      active: tsbLongNegative,
      bestaetigt: tsbLongNegative,
    },
    {
      key: "stress",
      label: "Subjektiver Stress hoch",
      detail: stressHoch
        ? `seit ${CONSECUTIVE_DAYS} Tagen >=${STRESS_SCHWELLE}/10`
        : stressTage.length > 0
          ? `zuletzt ${stressTage[0]}/10`
          : "nicht erfasst",
      active: stressHoch,
      bestaetigt: stressHoch,
    },
    {
      key: "subjektiv",
      label: "Eigene Einschätzung am Morgen",
      detail: subjektivAuffaellig
        ? subjektiv.text
        : morgenTage.some((m) => m.check)
          ? "unauffällig"
          : "nicht erfasst (frag ihn im Morgengruss nach Müdigkeit, Muskelkater, Stress und Motivation, je 1-5)",
      active: subjektivAuffaellig,
      bestaetigt: subjektivAuffaellig,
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
      bestaetigt: rpeRising,
    },
  ];

  const hasData = days.length > 0 || tsbSeries.length > 0 || recentRpe.length > 0;
  const activeCount = signals.filter((s) => s.active).length;

  // 5.4: Bei 2 von 3 Injury-Risk-Kriterien (Volumensprung, dauerhaft negative
  // Form, Load Ratio) folgt eine Volumenreduktion von 10-20 % — unabhängig
  // davon, ob laut Zyklus gerade eine LIT- oder HIT-Woche ansteht.
  const injuryCriteria = kriterien.anzahl;
  // 5.2: HRV + Ruhepuls zusammen sind das starke Signal; einzeln ist es ein
  // Hinweis (Ruhepuls reagiert laut Dokument spät und unsensibel). Der
  // steigende RPE-Trend gehört in dieselbe subjektive Gruppe — laut Dokument
  // für Athleten ohne Wearable sogar die primäre Steuergrösse, also gerade
  // dann wichtig, wenn HRV und Ruhepuls gar nicht vorliegen.
  // Stress gehoert in dieselbe subjektive Gruppe: das Dokument stellt ihn in
  // 5.2 gleichrangig neben HRV, Ruhepuls und Schlaf und begruendet das damit,
  // dass "mentaler Stress nicht immer sofort auf HRV durchschlaegt".
  // hrvWirkt/rhrWirkt statt hrvLow/rhrHigh: sonst liefe eine Athletin ohne
  // phasenspezifische Baseline in jeder Lutealphase aus HRV allein auf
  // "beobachten" — recoveryCriteria >= 1 reicht dafuer.
  // Die Morgen-Items gehoeren in dieselbe subjektive Gruppe wie Stress und
  // RPE — Saw et al. 2016 (BJSM) zeigt, dass subjektive Selbstauskuenfte
  // Trainingsveraenderungen teils konsistenter abbilden als objektive Marker.
  const recoveryCriteria = [hrvWirkt, rhrWirkt, sleepShort, rpeRising, stressHoch, subjektivAuffaellig].filter(Boolean).length;

  let level: OverloadVerdict["level"] = "ok";
  let action: string | null = null;

  // 5.2 nennt für den steigenden RPE-Trend ausdrücklich eine Massnahme
  // ("Woche als LIT+ statt HIT umklassifizieren") — zusammen mit einem
  // objektiven Signal ist das dieselbe Konsequenz wie HRV+Ruhepuls.
  const flagAktiv = injuryCriteria >= 2 || (hrvWirkt && rhrWirkt) || (rpeRising && injuryCriteria >= 1);
  // 12.2: NFOR ist die ESKALATION, nicht die erste Stufe. Ein einzelnes Flag
  // ist "im Rahmen von FOR voellig normal, besonders in/nach der Blockwoche"
  // — erst drei Wochen in Folge trotz Reduktion rechtfertigen die staerkere
  // Reaktion und den Hinweis auf sportmedizinischen Rat.
  const nfor = flagAktiv && flagWochenInFolge + 1 >= NFOR_WOCHEN;

  if (nfor) {
    level = "reduzieren";
    action =
      "OVERREACHING-VERDACHT: das Warnsignal steht die dritte Woche in Folge, trotz Reduktion. Jetzt KEINE blosse " +
      "10-20-%-Kuerzung mehr, sondern eine vollstaendige Entlastungswoche — auch lockere Einheiten deutlich " +
      "zuruecknehmen oder aussetzen. Sprich den Athleten darauf an und empfiehl ihm, sportmedizinischen Rat " +
      "einzuholen. Stell KEINE Diagnose und nenne das Wort Uebertrainingssyndrom nicht — das kann nur eine " +
      "Fachperson feststellen.";
  } else if (flagAktiv) {
    level = "reduzieren";
    action =
      "Volumen der laufenden Woche um 10-20 % reduzieren und die naechste harte Einheit innerhalb der Reichweite " +
      "(Zeile darunter) eine Stufe herunterstufen " +
      "(HIT -> Schwelle, Schwelle -> LIT). NICHT ersatzlos streichen, sondern verschieben oder durch eine lockere " +
      "Einheit ersetzen - das Ziel des Zyklus bleibt bestehen. Lockere Grundlageneinheiten bleiben unveraendert " +
      "(Abschnitt 16.1). Wird ein Ruhetag noetig, dann ein ECHTER — keine 20-30-Minuten-Trosteinheit (5.2). " +
      "Passe den Plan entsprechend an und sag dem Athleten in einem Satz, warum.";
  } else if (injuryCriteria >= 1 || recoveryCriteria >= 1) {
    level = "beobachten";
    action =
      // Bis zum 24.12.2026 stand hier «Noch kein Grund zum Zurueckschrauben, … nicht zusaetzlich verschaerfen»: das
      // schrieb der Coach dem Athleten fast woertlich, in rund 150 Nachrichten (R-151).
      "Der Plan bleibt, wie er ist, nur haerter wird die naechste harte Einheit nicht. Kommt morgen ein weiteres Signal " +
      "dazu, stuf sie eine Stufe herunter. Das ist eine Notiz fuer dich und kein Thema fuer ihn: solange sich nichts " +
      "aendert, schreibst du weder von der Pruefung noch davon, dass alles bleibt.";
  }

  return { level, signals, activeCount, action, hasData, nfor };
}

/**
 * Wie viele der VORANGEGANGENEN Wochen das Injury-Risk-Flag schon aktiv war
 * (Abschnitt 12.2).
 *
 * BEWUSST RUECKWIRKEND GERECHNET STATT PERSISTIERT. Ein gespeicherter
 * Wochenzaehler waere der naheliegende Weg, hat aber drei Nachteile, die in
 * diesem Projekt alle schon einmal zugeschlagen haben:
 *
 *   1. Er braeuchte drei Wochen Anlauf. Fuer jeden bestehenden Athleten waere
 *      NFOR bis dahin strukturell unerreichbar — genau bei denen, die schon
 *      lange trainieren und damit am ehesten betroffen sind.
 *   2. Er kann haengenbleiben. `athlete_profiles.mesocycle_week` stand bei
 *      jedem Nutzer dauerhaft auf 1, weil niemand sie fortschrieb; derselbe
 *      Fehler waere hier nicht sichtbar, sondern wuerde still eine Warnung
 *      unterdruecken.
 *   3. Er waere eine zweite Wahrheit neben den Daten, aus denen er stammt.
 *
 * Die Daten fuer die Rueckrechnung liegen ohnehin vor: 60 Tage
 * Gesundheitswerte und 200 Aktivitaeten. Damit ist der Zaehler jederzeit
 * reproduzierbar und kann per Konstruktion nicht driften.
 *
 * Geprueft werden die Anker heute-7 und heute-14 (also die beiden Vorwochen).
 * Zusammen mit dem heutigen Urteil ergibt das die drei Wochen aus 12.2.
 */
/**
 * Eine Einheit, wie das Verletzungsflag sie liest: die Last (LoadActivity) und
 * fuer 5.4.1 Distanz, Hoehenmeter, Abstieg und Spur — alles optional, wer nur
 * Last hat, bekommt keine Einheiten-Spitze.
 */
export type UeberlastEinheit = LoadActivity & {
  distanceKm?: number | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  garminDetail?: { hoehenmeter?: number; hoehenmeterAb?: number; maxHr?: number } | null;
  routeStartZielM?: number | null;
  hatSpur?: boolean | null;
  /** Mit dem Maximalpuls oben: zaehlt das RPE schon, oder fehlt seine Bestaetigung? (lib/rpePruefung.ts) */
  rpeSource?: string | null;
};

/** 5.4.1: die juengste Einheiten-Spitze der 7 Tage bis `bis`, als Satz — oder null. */
function spitzeBis(activities: readonly UeberlastEinheit[], bis: string): string | null {
  const s = einheitenSpitzen(
    activities.map((a) => ({ ...a, title: a.title ?? "" })),
    bis,
  );
  return s.length ? beschreibeSpitze(s[0]) : null;
}

export function flagWochenRueckblick(params: {
  /** Gesundheitstage, neuester zuerst — dieselbe Liste wie fuer detectOverload. */
  days: OverloadDay[];
  /** Tageslast pro Datum (bereits entdoppelt). */
  dailyLoadByDate: Map<string, number>;
  /**
   * Alle Aktivitaeten, fuer den Wochenvolumen-Sprung.
   *
   * Braucht seit der Vereinheitlichung `type`: der Sprung wird
   * muskuloskelettal gewichtet (Rad 60 %, Schwimmen 42 %), und dafuer muss die
   * Sportart bekannt sein.
   */
  activities: UeberlastEinheit[];
  today: string;
  /** RF-01.3: bei Athletinnen brauchen HRV und Ruhepuls ein Zweitsignal. */
  zweitsignalPflicht?: boolean;
  /** Wie viele Vorwochen geprueft werden. 12.2 verlangt drei Wochen insgesamt. */
  wochen?: number;
}): number {
  const { days, dailyLoadByDate, activities, today, zweitsignalPflicht, wochen = NFOR_WOCHEN - 1 } = params;
  const tagVersatz = (iso: string, tage: number): string => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + tage);
    return d.toISOString().slice(0, 10);
  };

  let inFolge = 0;
  for (let woche = 1; woche <= wochen; woche++) {
    const anker = tagVersatz(today, -7 * woche);

    // Nur Tage BIS zum Anker — sonst urteilt die Rueckrechnung mit Wissen,
    // das es damals noch gar nicht gab, und die Baseline verschoebe sich.
    const tageBisAnker = days.filter((d) => d.date <= anker);
    // "voll" auch hier: eine Formreihe muss ueberall dasselbe bedeuten, sonst
    // urteilt die Rueckrechnung mit einer anderen Skala als die Gegenwart. Das
    // Ende bleibt der Anker, es fliesst also weiterhin kein Wissen aus der
    // Zukunft ein.
    const reiheBisAnker = computeLoadSeries(dailyLoadByDate, tagVersatz(anker, -7), anker, "voll");
    const tsbBisAnker = reiheBisAnker.map((d) => d.tsb);

    const urteil = detectOverload({
      days: tageBisAnker,
      acwr: computeAcwr(dailyLoadByDate, anker),
      // Dieselbe Bedingung wie heute, am Anker gerechnet: Fitness und Daten bis dahin.
      acwrTragfaehig: acwrTragfaehigAus(dailyLoadByDate, reiheBisAnker.at(-1)?.ctl, anker),
      tsbSeries: tsbBisAnker,
      // Die Woche des Ankers bis zum Anker, gegen ihre Vorwoche — derselbe
      // Wochentag wie heute, also dieselbe angeschnittene Woche.
      wochenSprung: berechneWochenSprung(activities, anker),
      einheitenSpitze: spitzeBis(activities, anker),
      // RF-01.3 GILT AUCH RUECKWIRKEND — und hier haerter als in der Gegenwart.
      //
      // Ohne diesen Durchgriff entsteht die NFOR-Eskalation bei einer Athletin
      // aus genau dem Muster, das RF-01 als ERWARTBAR beschreibt: HRV faellt in
      // der Lutealphase um 3-9 %, der Ruhepuls steigt um rund 3 %. Beides
      // zusammen ergibt "reduzieren", Woche fuer Woche — und drei solche Wochen
      // in Folge sind der Weg in den Fachverweis.
      //
      // Dass RPE und Stress hier bewusst fehlen (siehe oben), macht die Sache
      // strenger, nicht kaputt: als Zweitsignal bleibt der Schlaf, der in
      // `days` steht. Eine Athletin, deren Schlaf in Ordnung ist, kann damit
      // allein ueber HRV und Ruhepuls keine Eskalation mehr ausloesen. Genau
      // das ist der Zweck.
      zweitsignalPflicht,
      // RPE und Stress bleiben hier bewusst weg: beide sind zeitpunktbezogene
      // Selbstauskuenfte, die wir rueckwirkend nicht sauber dem richtigen Tag
      // zuordnen koennen. Die Rueckrechnung ist damit eher zu vorsichtig als
      // zu alarmistisch — die richtige Richtung fuer eine Warnung, die zum
      // Arztbesuch raet.
    });

    // "reduzieren" ohne nfor ist genau der Zustand "Flag aktiv" — nfor kann in
    // diesem Aufruf nicht entstehen, weil flagWochenInFolge hier 0 ist.
    if (urteil.level !== "reduzieren") break;
    inFolge++;
  }
  return inFolge;
}

// Dieselbe Pruefung, aber mit eigener Datenbeschaffung — fuer Aufrufer, die
// keinen Athletenkontext bauen (app/api/cron/plan-review). buildAthleteContext
// nutzt weiterhin detectOverload direkt, weil es die Daten ohnehin schon hat.
//
// ── DUPLIKATE MUESSEN ZUSAMMEN, SONST ZAEHLT ALLES DOPPELT ────────────────
//
// Diese Funktion war die einzige von vier Stellen, die die Aktivitaeten ROH
// nahm. Laedt Garmin dieselbe Einheit automatisch zu Strava hoch, stehen
// zwei Zeilen in der Datenbank — und die Last wurde zweimal gezaehlt.
//
// An den echten Produktionsdaten gemessen (20.08.), TSB roh gegen
// zusammengefuehrt:
//
//   erich    -41.5 statt -20.8   (177 Zeilen -> 113)   LOESTE FALSCH AUS
//   noe      -90.4 statt -44.1   (173 -> 117)
//   fynn     -18.8 statt  -8.3   (101 ->  52)
//   auktion   -1.9 statt   2.4   (200 -> 104)
//
// Bei erich kippt das die -30-Schwelle: die Ueberlastungs-Pruefung im
// plan-review-Cron meldete eine Erschoepfung, die es nicht gab, und der
// Coach haette daraufhin sein Training zurueckgenommen.
export async function loadOverloadVerdict(
  userId: string,
  performanceSettings: PerformanceSettings | null,
  today: string,
  sourcePriority: string[] | null | undefined,
  /**
   * Geschlecht des Athleten, fuer RF-01.3.
   *
   * Als Parameter und nicht selbst geladen: der einzige Aufrufer
   * (app/api/cron/plan-review) hat das Profil ohnehin in der Hand, und eine
   * zusaetzliche Abfrage in einem Cron-Lauf mit knappem Zeitbudget waere
   * Verschwendung. Fehlt der Wert, gilt das bisherige Verhalten — RF-16
   * verbietet, aus einem fehlenden Geschlecht etwas abzuleiten.
   */
  sex?: string | null,
): Promise<OverloadVerdict> {
  const [rohAktivitaeten, healthDays] = await Promise.all([
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
  ]);
  lastZeilenWarnung(rohAktivitaeten.length, "loadOverloadVerdict");
  return urteileUeberlastung({
    // Dieselbe Zusammenfuehrung wie in lib/coach.ts und app/analytics/page.tsx.
    activities: mergeDuplicateActivities(rohAktivitaeten, sourcePriority ?? undefined),
    healthDays,
    performanceSettings,
    today,
    sex,
  });
}

/**
 * Dasselbe Urteil, aber mit BEREITS GELADENEN Daten.
 *
 * Herausgeloest, weil das Dashboard Aktivitaeten und Gesundheitsdaten ohnehin
 * in der Hand hat: loadOverloadVerdict haette sie ein zweites Mal geholt, auf
 * der meistbesuchten Seite der App. Reine Rechnung, keine Abfrage — und EINE
 * Aufloesung fuer beide Aufrufer statt zweier, die auseinanderlaufen koennen.
 */
export function urteileUeberlastung(p: {
  activities: UeberlastEinheit[];
  healthDays: {
    date: string;
    hrv: number | null;
    restingHr: number | null;
    restingHrMethod?: string | null;
    sleepHours: number | null;
    stressScore?: number | null;
  }[];
  performanceSettings: PerformanceSettings | null;
  today: string;
  sex?: string | null;
}): OverloadVerdict {
  const { activities, healthDays, performanceSettings, today, sex } = p;
  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) {
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + activityLoad(a, performanceSettings));
  }
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 7);
  const loadSeries = computeLoadSeries(dailyLoadByDate, from.toISOString().slice(0, 10), today, "voll");

  // getActivities liefert neueste zuerst — fuer den Trend brauchen wir sie
  // chronologisch, und nur die bewerteten Einheiten.
  // Eine Zahl, die nicht zum Puls passt, zaehlt erst nach seiner Bestaetigung (R-130).
  const recentRpe = activities
    .map((a) => wirksamesRpe(a, performanceSettings))
    .filter((r): r is number => r != null)
    .slice(0, RPE_TREND_SESSIONS)
    .reverse();

  const overloadTage = healthDays.map((h) => ({
    date: h.date,
    hrv: h.hrv,
    restingHr: h.restingHr,
    restingHrMethod: h.restingHrMethod,
    sleepHours: h.sleepHours,
  }));
  const zweitsignalPflicht = istAthletin(sex);
  return detectOverload({
    days: overloadTage,
    acwr: computeAcwr(dailyLoadByDate, today),
    acwrTragfaehig: acwrTragfaehigAus(dailyLoadByDate, loadSeries.at(-1)?.ctl, today),
    tsbSeries: loadSeries.map((d) => d.tsb),
    wochenSprung: berechneWochenSprung(activities, today),
    einheitenSpitze: spitzeBis(activities, today),
    recentRpe,
    stressWerte: healthDays.map((h) => h.stressScore ?? null),
    zweitsignalPflicht,
    flagWochenInFolge: flagWochenRueckblick({
      days: overloadTage,
      dailyLoadByDate,
      activities,
      today,
      zweitsignalPflicht,
    }),
  });
}
