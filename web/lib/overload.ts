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
// ── EINE RECHNUNG FUER ALLE (R-128, 25.12.2026) ─────────────────────────────
// Bis dahin gab es vier Fassungen: Coach und Zustand ohne die Einheiten-Spitze, Planlauf und
// Freunde mit ihr, das Dashboard mit einer Norm aus sieben statt sechzig Tagen, und Planlauf,
// Dashboard und Analyse ohne seine Angaben am Morgen. Am selben Tag konnte der Planlauf kuerzen,
// waehrend der Coach «unauffaellig» las. Jetzt geht im Betrieb jeder ueber urteileUeberlastung
// (tests/lastpruefung.test.mjs haelt es fest).
//
// Gekuerzt wird in fester Folge: Umfang, dann Dichte, zuletzt Intensitaet. Wie viele Minuten aus
// welchen Einheiten, rechnet lib/massnahmeHorizont.ts. Ein einzelner grosser, geplanter Tag bei
// unauffaelliger Erholung kuerzt nichts (lib/grosserTag.ts).
//
// Wie überall in diesem Projekt (computeReadiness, trainingLoad): eine
// transparent dokumentierte Heuristik nach dem Referenzdokument, KEIN
// klinisches Modell und keine Diagnose.

import type { PerformanceSettings } from "@/db/schema";
import { HEALTH_CONTEXT_DAYS } from "./coach";
import { getActivities, getHealthMetrics, getPastPlannedWorkouts, getRaces } from "./repo";
import { istAthletin } from "./geschlecht";
import { istGolf } from "./lastfrei";
import { alsGewoehnlicherTag, geplanteTage, grossterTag, warGeplant, type GeplanterTag } from "./grosserTag";
import { mitFertigerNacht, type NachtStand } from "./nachtLage";
import { STARTWERTE } from "./startwerte";
import { sichtbareSchwellen } from "./thresholds";
import { shiftIsoDate } from "./time";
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
import { beschreibeSpitze, einheitenSpitzen, spitzeFuerIhn, type EinheitenSpitze } from "./gelaendeRegeln";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { wirksamesRpe } from "./rpePruefung";
import { morgenCheckSignal, type MorgenCheckTag } from "./morgenCheck";
import { angabenFuerLast } from "./morgenPruefung";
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
  /** Der Grund in seinen Worten, mit der Zahl, die auch in der App steht. Nur bei den Kriterien, die kuerzen. */
  fuerIhn?: string;
  /** HRV und Ruhepuls: faellt schon der neueste Wert allein auf? Nach einem grossen Tag zaehlt das strenger. */
  neuesterAuffaellig?: boolean;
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
  /**
   * Warum gekuerzt wird, als ganzer Satz fuer den Athleten, die Zahlen aus der App voran. Derselbe
   * Satz steht auf dem Dashboard, im Trainingsstatus und in jeder Nachricht zur Kuerzung (R-128).
   * null, solange nichts gekuerzt wird.
   */
  grund: string | null;
  /** Ein einzelner grosser, geplanter Tag erklaert die Last: nichts kuerzen. `hinweis`: heute gehoert das in die Nachricht. */
  grosserTag?: { datum: string; minuten: number; hinweis: boolean };
  /** Ist die Nacht auf heute schon da? Nur aus loadOverloadVerdict; die Lastpruefung wartet sonst (lib/lastpruefungAblauf.ts). */
  nacht?: NachtStand;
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

/** In dieser Folge stehen die Gruende im Satz: zuerst, was in der App als Zahl steht. */
const GRUND_FOLGE = ["tsb", "acwr", "hrv", "rhr", "volume", "rpe"];

/** Zwei Gruende tragen die Kuerzung, mehr liest niemand: und mit allen sechs schnitte das Protokoll den Satz ab (lib/planProtokoll.ts). */
function grundAus(signals: readonly OverloadSignal[]): string | null {
  const satz = GRUND_FOLGE.flatMap((key) => signals.find((s) => s.key === key && s.bestaetigt)?.fuerIhn ?? []).slice(0, 2).join(" und ");
  return satz ? `${satz[0].toUpperCase()}${satz.slice(1)}.` : null;
}

function meanAndStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

/** Seine Norm fuer HRV und Ruhepuls und was davon abweicht. EINE Rechnung fuer die Lastpruefung und fuer nachtGegenNorm. */
function nachtNorm(days: readonly OverloadDay[]) {
  // Baseline bewusst OHNE die zu prüfenden Tage selbst: sonst zieht ein
  // mehrtägiger Einbruch die eigene Vergleichsgrundlage mit nach unten und
  // genau der Fall, den wir erkennen wollen, fällt nicht mehr auf.
  const baseline = days.slice(CONSECUTIVE_DAYS, BASELINE_WINDOW_DAYS + CONSECUTIVE_DAYS);
  const recent = days.slice(0, CONSECUTIVE_DAYS);

  const hrvBase = meanAndStd(baseline.map((d) => d.hrv).filter((v): v is number => v != null));
  // Baseline NUR aus Tagen mit derselben Ruhepuls-Methode wie die geprueften
  // Tage — siehe OverloadDay.restingHrMethod. Als Bezug gilt die Methode des
  // neuesten geprueften Tages; ein Tag im Pruef-Fenster mit abweichender
  // Methode faellt aus den geprueften Werten und verhindert damit die
  // "2 Tage in Folge"-Bedingung, statt sie faelschlich zu erfuellen.
  const rhrBezug = recent.find((d) => d.restingHr != null)?.restingHrMethod;
  const rhrBase = meanAndStd(
    baseline
      .filter((d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, rhrBezug))
      .map((d) => d.restingHr as number),
  );
  return {
    recent,
    hrvBase,
    rhrBase,
    hrvZuTief: (v: number) => hrvBase.std > 0 && v < hrvBase.mean - HRV_SD_THRESHOLD * hrvBase.std,
    rhrZuHoch: (v: number) => rhrBase.mean > 0 && v > rhrBase.mean + RHR_BPM_THRESHOLD,
    rhrVergleichbar: (d: OverloadDay) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, rhrBezug),
  };
}

const schlafZuKurz = (stunden: number) => stunden < SLEEP_TARGET_HOURS - SLEEP_SHORTFALL_HOURS;

/**
 * Die Messwerte der neuesten Nacht (days[0]) gegen seine Norm: wie viele liegen vor, wie viele fallen
 * auf. Dieselben Grenzen wie in der Lastpruefung — hier fuer die Frage, ob eine Angabe vom Morgen zu
 * den Messwerten passt (lib/morgenPruefung.ts, R-130).
 */
export function nachtGegenNorm(days: readonly OverloadDay[]): { gemessen: number; auffaellig: number } {
  const nacht = days[0];
  if (!nacht) return { gemessen: 0, auffaellig: 0 };
  const n = nachtNorm(days);
  const urteile: boolean[] = [];
  if (nacht.hrv != null && n.hrvBase.std > 0) urteile.push(n.hrvZuTief(nacht.hrv));
  // Die Norm stammt schon aus Tagen mit derselben Methode wie diese Nacht (nachtNorm); ohne solche ist sie 0.
  if (nacht.restingHr != null && n.rhrBase.mean > 0) urteile.push(n.rhrZuHoch(nacht.restingHr));
  if (nacht.sleepHours != null) urteile.push(schlafZuKurz(nacht.sleepHours));
  return { gemessen: urteile.length, auffaellig: urteile.filter(Boolean).length };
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
  einheitenSpitze?: EinheitenSpitze | null;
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

  const { recent, hrvBase, rhrBase, hrvZuTief, rhrZuHoch, rhrVergleichbar } = nachtNorm(days);

  const hrvValues = recent.map((d) => d.hrv).filter((v): v is number => v != null);
  const hrvLow = hrvValues.length === CONSECUTIVE_DAYS && hrvValues.every(hrvZuTief);

  const rhrValues = recent.filter(rhrVergleichbar).map((d) => d.restingHr as number);
  const rhrHigh = rhrValues.length === CONSECUTIVE_DAYS && rhrValues.every(rhrZuHoch);

  const lastNightSleep = days[0]?.sleepHours ?? null;
  const sleepShort = lastNightSleep != null && schlafZuKurz(lastNightSleep);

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
      fuerIhn: `deine HRV liegt seit ${CONSECUTIVE_DAYS} Tagen unter deiner Norm (${Math.round(hrvValues[0])} statt ${Math.round(hrvBase.mean)} ms)`,
      neuesterAuffaellig: hrvValues.length > 0 && hrvZuTief(hrvValues[0]),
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
      fuerIhn: `dein Ruhepuls liegt seit ${CONSECUTIVE_DAYS} Tagen über deiner Norm (${Math.round(rhrValues[0])} statt ${Math.round(rhrBase.mean)})`,
      neuesterAuffaellig: rhrValues.length > 0 && rhrZuHoch(rhrValues[0]),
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
      fuerIhn: `deine Load Ratio liegt bei ${acwr?.toFixed(2)} (über ${ACWR_THRESHOLD} ist zu viel)`,
    },
    {
      key: "volume",
      label: `Volumensprung >${VOLUME_JUMP_PCT} % oder Einheiten-Spitze`,
      detail:
        (einheitenSpitze ? `Einheiten-Spitze (5.4.1): ${beschreibeSpitze(einheitenSpitze)}; ` : "") +
        (sprungDaten
          ? wochenSprungText(sprungDaten)
          : weeklyVolumeJumpPct != null
            ? `Woche ${weeklyVolumeJumpPct > 0 ? "+" : ""}${weeklyVolumeJumpPct} % gegen die Vorwoche`
            : "Wochensprung nicht berechenbar") +
        (kriterien.ruht ? ` (${FLAG_RUHT})` : ""),
      active: volumeJump,
      bestaetigt: volumeJump,
      fuerIhn:
        weeklyVolumeJumpPct != null && weeklyVolumeJumpPct > VOLUME_JUMP_PCT
          ? `dein Umfang liegt diese Woche ${weeklyVolumeJumpPct} % über ${sprungDaten && sprungDaten.basis > sprungDaten.vorwoche ? "dem 4-Wochen-Schnitt" : "der Vorwoche"}`
          : einheitenSpitze
            ? spitzeFuerIhn(einheitenSpitze)
            : undefined,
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
      fuerIhn: `deine Form fällt seit über ${TSB_NEGATIVE_DAYS} Tagen (heute ${Math.round(tsbSeries.at(-1) ?? 0)})`,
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
          : "nicht erfasst (die Karte unter der Morgennachricht fragt danach)",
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
      fuerIhn: `deine letzten ${RPE_TREND_SESSIONS} Einheiten fühlten sich immer härter an (${rpeTail.join(", ")})`,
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
    // Bis zum 25.12.2026 stand hier ein Auftrag: 10-20 % weniger UND die harte Einheit eine Stufe tiefer,
    // lockere unveraendert. So fiel immer zuerst die Qualitaet weg, der Umfang blieb, und in jeder
    // Nachricht kam dasselbe noch einmal dazu. Jetzt kuerzt der Code, einmal (lib/lastKuerzung.ts).
    action =
      "Die Lastpruefung nimmt dafuer selbst Last aus dem Plan, EINMAL fuer sieben Tage und in dieser Reihenfolge: zuerst " +
      "den UMFANG (lockere Einheiten werden kuerzer, dann die lange, keine faellt weg), nur wenn das nicht reicht die DICHTE " +
      "(die naechste harte Einheit ein bis zwei Tage spaeter), zuletzt die INTENSITAET (eine Wiederholung weniger). Du " +
      "aenderst deswegen am Plan NICHTS, weder im Gespraech noch beim Planen: keine Einheit streichen, keine harte " +
      "herunterstufen. Kommt er darauf zu sprechen, erklaerst du es in einem Satz: die Zahl, was kuerzer wird, was bleibt. " +
      "Will er selbst zurueckschrauben, gilt sein Wunsch; ein Ruhetag ist dann ein ECHTER, keine 20-30-Minuten-Trosteinheit (5.2).";
  } else if (injuryCriteria >= 1 || recoveryCriteria >= 1) {
    level = "beobachten";
    action =
      // Bis zum 24.12.2026 stand hier «Noch kein Grund zum Zurueckschrauben, … nicht zusaetzlich verschaerfen»: das
      // schrieb der Coach dem Athleten fast woertlich, in rund 150 Nachrichten (R-151).
      "Der Plan bleibt, wie er ist, nur haerter wird die naechste harte Einheit nicht. Kommt ein weiteres Signal dazu, " +
      "nimmt die Lastpruefung selbst Umfang heraus. Das ist eine Notiz fuer dich und kein Thema fuer ihn: solange sich " +
      "nichts aendert, schreibst du weder von der Pruefung noch davon, dass alles bleibt.";
  }

  const grund = level === "reduzieren" ? grundAus(signals) : null;
  if (grund) action += ` Die Zahl fuer ihn: «${grund}»`;
  return { level, signals, activeCount, action, hasData, nfor, grund };
}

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
  startedAt?: string | null;
  /** Mit dem Maximalpuls oben: zaehlt das RPE schon, oder fehlt seine Bestaetigung? (lib/rpePruefung.ts) */
  rpeSource?: string | null;
};

/** Was die Rechnung an einem Stichtag braucht: heute, oder ein Tag der Wochen davor. */
type Stichtag = {
  bis: string;
  /** Neuester zuerst. Tage nach `bis` zaehlen nicht. */
  tage: readonly OverloadDay[];
  tageslast: Map<string, number>;
  einheiten: readonly UeberlastEinheit[];
  zweitsignalPflicht?: boolean;
  geplant: readonly GeplanterTag[];
  /** Seine Selbstauskuenfte und die Wochen davor: nur fuer heute. */
  heute?: Pick<Parameters<typeof detectOverload>[0], "recentRpe" | "stressWerte" | "morgenTage" | "flagWochenInFolge">;
};

/**
 * «Zwei Tage in Folge» sind die letzten zwei Kalendertage, nicht die letzten zwei mit einem Wert.
 * Hat die Uhr seit einer Woche nichts geschickt, stand sonst jeden Tag dieselbe alte HRV als
 * heutiges Signal da. Wo ein Tag fehlt, steht er leer; die Norm rechnet unveraendert.
 */
function mitLuecken(tage: readonly OverloadDay[], bis: string): OverloadDay[] {
  const leer = (date: string): OverloadDay => ({ date, hrv: null, restingHr: null, sleepHours: null });
  const [neuester, davor] = tage;
  if (!neuester) return [];
  if (neuester.date < shiftIsoDate(bis, -1)) return [leer(bis), leer(shiftIsoDate(bis, -1)), ...tage];
  const gestern = shiftIsoDate(neuester.date, -1);
  return davor?.date === gestern ? [...tage] : [neuester, leer(gestern), ...tage.slice(1)];
}

const ERHOLUNGS_SIGNALE: ReadonlySet<string> = new Set(["hrv", "rhr", "sleep", "stress", "subjektiv", "rpe"]);

/** Seit dem grossen Tag gemessen und unauffaellig. Ohne Messung ist die Erholung unbekannt, nicht gut. */
function erholtSich(urteil: OverloadVerdict, tage: readonly OverloadDay[], seit: string): boolean {
  return (
    tage.some((d) => d.date >= seit && (d.hrv != null || d.restingHr != null || d.sleepHours != null)) &&
    urteil.signals.every((s) => !ERHOLUNGS_SIGNALE.has(s.key) || !(s.active || s.neuesterAuffaellig))
  );
}

/** Das Urteil an einem Stichtag, samt der Ausnahme fuer den einzelnen grossen, geplanten Tag. */
function urteilAm(s: Stichtag): OverloadVerdict {
  // Nur Tage BIS zum Stichtag — sonst urteilt die Rueckrechnung mit Wissen,
  // das es damals noch gar nicht gab, und die Baseline verschoebe sich.
  const tage = mitLuecken(s.tage.filter((d) => d.date <= s.bis), s.bis);
  const rechne = (tageslast: Map<string, number>, einheiten: readonly UeberlastEinheit[]): OverloadVerdict => {
    // "voll" ueberall: eine Formreihe muss fuer jeden Tag dasselbe bedeuten, sonst
    // urteilt die Rueckrechnung mit einer anderen Skala als die Gegenwart.
    const reihe = computeLoadSeries(tageslast, shiftIsoDate(s.bis, -7), s.bis, "voll");
    return detectOverload({
      days: tage,
      acwr: computeAcwr(tageslast, s.bis),
      // Dieselbe Bedingung an jedem Stichtag: Fitness und Daten bis dahin.
      acwrTragfaehig: acwrTragfaehigAus(tageslast, reihe.at(-1)?.ctl, s.bis),
      tsbSeries: reihe.map((d) => d.tsb),
      // Die Woche des Stichtags bis zum Stichtag, gegen ihre Vorwoche.
      wochenSprung: berechneWochenSprung([...einheiten], s.bis),
      einheitenSpitze: einheitenSpitzen(einheiten.map((a) => ({ ...a, title: a.title ?? "" })), s.bis)[0] ?? null,
      zweitsignalPflicht: s.zweitsignalPflicht,
      ...s.heute,
    });
  };

  const urteil = rechne(s.tageslast, s.einheiten);
  if (urteil.level !== "reduzieren" || urteil.nfor) return urteil;

  const tag = grossterTag(s.tageslast, s.bis);
  if (!tag || !erholtSich(urteil, tage, tag.datum)) return urteil;
  // Was den Tag gross gemacht hat: eine Runde Golf daneben traegt keine Last (R-161).
  const minuten = Math.round(s.einheiten.reduce((summe, a) => summe + (a.date === tag.datum && !istGolf(a) ? a.durationMin : 0), 0));
  if (!warGeplant(tag.datum, minuten, s.geplant)) return urteil;
  const ohneIhn = rechne(new Map(s.tageslast).set(tag.datum, tag.mittel), alsGewoehnlicherTag(s.einheiten, tag));
  if (ohneIhn.level === "reduzieren") return urteil;

  const hinweis = tag.datum >= shiftIsoDate(s.bis, -STARTWERTE.grosserTag.hinweisTage);
  return {
    ...urteil,
    level: "beobachten",
    grund: null,
    grosserTag: { datum: tag.datum, minuten, hinweis },
    action:
      `Kein Eingriff in den Plan: die hohe Last kommt von einem einzelnen Tag, der so geplant war (${tag.datum}, ${minuten} Minuten), ` +
      "und seine Erholung ist seither unauffaellig. Deswegen kuerzt, streichst und verschiebst du nichts. " +
      (hinweis
        ? `Sag ihm EINMAL in einem Satz, dass die ${minuten} Minuten noch in der Last stehen und der Plan trotzdem bleibt; steht es in deinen letzten Nachrichten schon, laesst du es weg.`
        : "Das ist eine Notiz fuer dich und kein Thema mehr fuer ihn."),
  };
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
  /**
   * Eine Woche, die nur wegen eines grossen, geplanten Tages auffiel, zaehlt nicht mit. Der Abgleich
   * reicht 14 Tage zurueck: fuer die zweite Vorwoche ist fast nichts bekannt, und dann zaehlt sie.
   */
  geplant?: readonly GeplanterTag[];
  /** Wie viele Vorwochen geprueft werden. 12.2 verlangt drei Wochen insgesamt. */
  wochen?: number;
}): number {
  const { days, dailyLoadByDate, activities, today, zweitsignalPflicht, geplant = [], wochen = NFOR_WOCHEN - 1 } = params;

  let inFolge = 0;
  for (let woche = 1; woche <= wochen; woche++) {
    const urteil = urteilAm({
      bis: shiftIsoDate(today, -7 * woche),
      tage: days,
      tageslast: dailyLoadByDate,
      einheiten: activities,
      geplant,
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
// keinen Athletenkontext bauen (app/api/cron/plan-review).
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
  /** Was der Aufrufer schon geladen hat, laedt diese Funktion nicht noch einmal. `aktivitaeten`: roh, wie geladen. */
  da: { aktivitaeten?: Awaited<ReturnType<typeof getActivities>>; races?: Rennen } = {},
): Promise<OverloadVerdict> {
  const [rohAktivitaeten, gesundheitsTage] = await Promise.all([
    da.aktivitaeten ?? getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS, undefined, sourcePriority ?? undefined),
  ]);
  lastZeilenWarnung(rohAktivitaeten.length, "loadOverloadVerdict");
  const nacht = mitFertigerNacht(gesundheitsTage, today);
  const urteil = await urteileMitPlan(
    userId,
    {
      // Dieselbe Zusammenfuehrung wie in lib/coach.ts und app/analytics/page.tsx.
      activities: mergeDuplicateActivities(rohAktivitaeten, sourcePriority ?? undefined),
      healthDays: nacht.tage,
      performanceSettings,
      today,
      sex,
    },
    da.races,
  );
  return { ...urteil, nacht: nacht.stand };
}

type Rennen = Awaited<ReturnType<typeof getRaces>>;

/**
 * Dasselbe Urteil fuer Aufrufer, die den Soll-Ist-Abgleich nicht in der Hand haben (Dashboard,
 * Analyse, Planlauf, Freunde). Ob ein grosser Tag geplant war, zaehlt nur, wenn sonst gekuerzt
 * wuerde: nur dann wird der Plan gelesen, und an allen anderen Tagen kostet es keine Abfrage.
 */
export async function urteileMitPlan(
  userId: string,
  p: Omit<Parameters<typeof urteileUeberlastung>[0], "geplant">,
  races?: Rennen,
): Promise<OverloadVerdict> {
  const ohne = urteileUeberlastung({ ...p, geplant: [] });
  if (ohne.level !== "reduzieren") return ohne;
  // Dynamisch: lib/plan.ts laedt ueber den Coach dieses Modul.
  const { getPlanAdherence } = await import("./plan");
  const [vergangen, plan, rennen] = await Promise.all([
    // startedAt ordnet am Doppeltag zu.
    getPlanAdherence(
      userId,
      p.activities.map((a) => ({ date: a.date, title: a.title ?? "", distanceKm: a.distanceKm ?? 0, durationMin: a.durationMin, startedAt: a.startedAt })),
      p.today,
    ),
    getPastPlannedWorkouts(userId, p.today, p.today),
    races ?? getRaces(userId),
  ]);
  return urteileUeberlastung({ ...p, geplant: geplanteTage({ heute: p.today, vergangen, plan, races: rennen }) });
}

/**
 * DAS Urteil, mit bereits geladenen Daten: Coach, Zustand, Dashboard, Analyse, Planlauf und Freunde
 * rechnen alle hier. Reine Rechnung, keine Abfrage.
 */
export function urteileUeberlastung(p: {
  /** Zusammengefuehrt (mergeDuplicateActivities), neueste zuerst, mit Distanz und Hoehenmetern: ohne sie gibt es keine Einheiten-Spitze. */
  activities: UeberlastEinheit[];
  /** Neuester zuerst, mit fertiger Nacht (lib/nachtLage.ts) und so vielen Tagen, wie die Norm braucht (HEALTH_CONTEXT_DAYS). */
  healthDays: (OverloadDay & { stressScore?: number | null; morgenCheck?: MorgenCheckTag["check"] })[];
  performanceSettings: PerformanceSettings | null;
  today: string;
  sex?: string | null;
  /** Was geplant war (lib/grosserTag.ts geplanteTage). Pflicht: wer es nicht weiss, geht ueber urteileMitPlan. */
  geplant: readonly GeplanterTag[];
}): OverloadVerdict {
  const { activities, healthDays, performanceSettings, today, sex, geplant } = p;
  // Eine unplausible Schwelle zaehlt nirgends: dieselbe Last wie im Kontext und auf /analytics.
  const schwellen = sichtbareSchwellen(performanceSettings);
  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) {
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + activityLoad(a, schwellen));
  }

  // getActivities liefert neueste zuerst — fuer den Trend brauchen wir sie
  // chronologisch, und nur die bewerteten Einheiten.
  // Eine Zahl, die nicht zum Puls passt, zaehlt erst nach seiner Bestaetigung (R-130), eine zu Golf nie (R-161).
  // Bis `today`: dasselbe Urteil laesst sich auch fuer einen Tag davor rechnen (lib/massnahmeHorizont.ts nurGefragt).
  const recentRpe = activities
    .filter((a) => a.date <= today && !istGolf(a))
    .map((a) => wirksamesRpe(a, performanceSettings))
    .filter((r): r is number => r != null)
    .slice(0, RPE_TREND_SESSIONS)
    .reverse();

  // RF-01.3: bei Athletinnen loesen HRV und Ruhepuls allein kein Downgrade
  // aus — in der Lutealphase sinkt die HRV systematisch um 3-9 % und der
  // Ruhepuls steigt um rund 3 %, auf die eigene Baseline normalisiert fast
  // eine ganze Standardabweichung. Die Schwelle hier liegt bei 1.5 SD.
  //
  // Solange keine phasenspezifische Baseline existiert (RF-01.1+2, eigene
  // Phase mit Torbedingung), gilt das fuer JEDE Athletin — unabhaengig
  // davon, ob sie Zyklusdaten teilt. Das schliesst die Luecke in die
  // vorsichtige Richtung. Sobald die Baseline steht, kommt hier eine
  // zweite Bedingung dazu.
  const zweitsignalPflicht = istAthletin(sex);
  // Seine eigenen Angaben: nur die der letzten Tage, und keine, deren Bestaetigung aussteht (R-130).
  const angaben = angabenFuerLast(healthDays, today);
  return urteilAm({
    bis: today,
    tage: healthDays,
    tageslast: dailyLoadByDate,
    einheiten: activities,
    zweitsignalPflicht,
    geplant,
    heute: {
      recentRpe,
      // 5.2: viertes Signal, kommt ausschliesslich vom Athleten selbst.
      stressWerte: angaben.map((a) => a.stress),
      // 5.8 / R-59: die subjektiven Morgen-Items, neuester Tag zuerst.
      morgenTage: angaben,
      // 12.2: ohne die Vorwochen ist NFOR nicht von einer normalen Blockwoche
      // zu unterscheiden. Rueckwirkend gerechnet, siehe flagWochenRueckblick.
      flagWochenInFolge: flagWochenRueckblick({ days: healthDays, dailyLoadByDate, activities, today, zweitsignalPflicht, geplant }),
    },
  });
}
