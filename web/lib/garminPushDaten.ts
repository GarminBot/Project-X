// Garmins Pushes in unsere Werte uebersetzen — rein, ohne Datenbank und Netz.
//
// Alles hier liest tolerant: ein fehlendes Feld heisst "kein Wert", nie ein
// Fehler. Welche Felder kommen, haengt von Uhr und Freigabe ab.
//
// Kennung und Einheiten sind dieselben wie in der Zeit des Passwort-Logins
// ("garmin-<id>"): ein Konto, das neu verbindet, behaelt seine Reihe ohne Bruch
// und ohne doppelte Einheiten.

import type { GarminActivityDetail, TagesDetail } from "@/db/schema";
import type { SchlafDetail } from "./garminSleep";
import type { GarminTag, GarminTagVerlauf } from "./garminTag";
import { RHR_DEVICE } from "./restingHrMethod";
import { zonenTeile } from "./time";

export type Eintrag = Record<string, unknown>;

export const istObj = (v: unknown): v is Eintrag => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Endliche Zahl oder null. */
export function zahl(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export const positiv = (v: unknown): number | null => {
  const n = zahl(v);
  return n != null && n > 0 ? n : null;
};
export const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const TAG = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Ortszeit als "JJJJ-MM-TT HH:MM:SS" — die Schreibweise, in der auch der alte
 * Weg die Startzeit ablegt. Garmin schickt Weltzeit und den Versatz der Uhr.
 */
export function ortszeit(sek: unknown, versatzSek: unknown): string | null {
  const s = positiv(sek);
  if (s == null) return null;
  return new Date((s + (zahl(versatzSek) ?? 0)) * 1000).toISOString().slice(0, 19).replace("T", " ");
}

const versatzZuerich = (sek: number): number => (((zonenTeile(sek * 1000, "Europe/Zurich").minuten - Math.floor(sek / 60)) % 1440) + 1440) % 1440 * 60;

/**
 * Der Versatz zu jedem Zeitpunkt einer Meldung, die nur den an ihrem Beginn
 * nennt. An den beiden Tagen der Zeitumstellung gilt ab 01:00 Weltzeit der
 * andere; ohne das laege alles danach eine Stunde daneben. Nur fuer unsere
 * Zeitzone: sonst bleibt es beim genannten Versatz.
 */
export function versatzAb(startSek: number, versatzSek: number): (sek: number) => number {
  const wechsel = Math.ceil((startSek - 3600) / 86_400) * 86_400 + 3600;
  const danach = versatzZuerich(wechsel);
  if (danach === versatzSek || versatzZuerich(startSek) !== versatzSek) return () => versatzSek;
  return (sek) => (sek >= wechsel ? danach : versatzSek);
}

// ── Aktivitaeten ────────────────────────────────────────────────────────────

export type AktivitaetsZeile = {
  externalId: string;
  date: string;
  startedAt: string | null;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  calories?: number | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  source: "Garmin";
};

/**
 * Garmins Aktivitaets-ID als Text — sie steht in jeder Meldung zu dieser Einheit.
 *
 * Bei von Hand erfassten Einheiten ist nur die summaryId zugesagt. Besteht sie
 * allein aus Ziffern, ist sie dieselbe Nummer; eine Aufzeichnung ("…-file")
 * traegt eine andere und zaehlt hier nicht.
 */
export function aktivitaetsId(e: Eintrag): string | null {
  for (const v of [e.activityId, e.summaryId]) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return String(Math.trunc(v));
    if (typeof v === "string" && /^\d+$/.test(v.trim())) return v.trim();
  }
  return null;
}

export const externeId = (id: string): string => `garmin-${id}`;

/** Garmin schreibt TRAIL_RUNNING, unsere Sportlogik liest "trail_running". */
export const typAus = (v: unknown): string => text(v)?.toLowerCase() ?? "other";

export function paceAus(meter: number | null, sek: number | null): number | null {
  if (!meter || !sek || meter <= 0 || sek <= 0) return null;
  return Math.round((sek / 60 / (meter / 1000)) * 100) / 100;
}

/**
 * Wechselzonen (Schwimmen-Rad, Rad-Lauf) sind eigene Eintraege. Als Einheit im
 * Tagebuch waeren sie Laerm, und eine Trainingslast haben sie nicht.
 */
export const istWechselzone = (typ: string): boolean => typ.includes("transition");

/** Ein Triathlon: der Eintrag ueber dem Ganzen, seine Teile kommen einzeln. */
export const istSammelEintrag = (e: Eintrag): boolean => e.isParent === true;
export const sammelIdVon = (e: Eintrag): string | null => {
  const v = e.parentSummaryId;
  const s = typeof v === "number" ? String(v) : text(v);
  return s && /^\d+$/.test(s) ? s : null;
};

export function aktivitaetAus(e: Eintrag): AktivitaetsZeile | null {
  const id = aktivitaetsId(e);
  const start = ortszeit(e.startTimeInSeconds, e.startTimeOffsetInSeconds);
  if (!id || !start) return null;
  const meter = positiv(e.distanceInMeters);
  const sek = positiv(e.durationInSeconds);
  const hf = positiv(e.averageHeartRateInBeatsPerMinute);
  const rauf = zahl(e.totalElevationGainInMeters);
  const runter = zahl(e.totalElevationLossInMeters);
  const kcal = positiv(e.activeKilocalories);
  return {
    externalId: externeId(id),
    date: start.slice(0, 10),
    startedAt: start,
    title: text(e.activityName) ?? "Garmin-Aktivität",
    type: typAus(e.activityType),
    distanceKm: meter ? Math.round((meter / 1000) * 100) / 100 : 0,
    durationMin: sek ? Math.round(sek / 60) : 0,
    avgHr: hf != null && hf > 30 && hf < 260 ? Math.round(hf) : null,
    avgPaceMinPerKm: paceAus(meter, sek),
    // Dieselbe Zahl, die spaeter in der Aufzeichnung steht: die ganzen Kalorien
    // der Einheit (lib/tdee.ts kcalOhneGrundumsatz).
    ...(kcal != null ? { calories: Math.round(kcal) } : {}),
    ...(rauf != null && rauf >= 0 && rauf <= 9000 ? { elevationGainM: Math.round(rauf) } : {}),
    ...(runter != null && runter >= 0 && runter <= 9000 ? { elevationLossM: Math.round(runter) } : {}),
    source: "Garmin",
  };
}

/** Garmins Name fuer "kein Geraet bekannt" ist keiner. */
export function geraetAus(e: Eintrag): string | null {
  const g = text(e.deviceName);
  return g && !/^unknown\b/i.test(g) ? g.slice(0, 80) : null;
}

/**
 * Was die Meldung ueber die Einheit sagt und keine eigene Spalte hat. Es steht
 * sofort da, lange bevor (oder ohne dass je) die Aufzeichnung kommt. Null, wenn
 * die Meldung nichts davon nennt.
 */
export function eckwerteAus(e: Eintrag): GarminActivityDetail | null {
  const hoechst = positiv(e.maxHeartRateInBeatsPerMinute);
  const frequenz =
    positiv(e.averageRunCadenceInStepsPerMinute) ?? positiv(e.averageBikeCadenceInRoundsPerMinute) ?? positiv(e.averageSwimCadenceInStrokesPerMinute);
  const frequenzMax = positiv(e.maxRunCadenceInStepsPerMinute) ?? positiv(e.maxBikeCadenceInRoundsPerMinute);
  const mps = positiv(e.maxSpeedInMetersPerSecond);
  const schritte = positiv(e.steps);
  const bahnen = positiv(e.numberOfActiveLengths);
  const kcal = positiv(e.activeKilocalories);
  const geraet = geraetAus(e);
  const d: GarminActivityDetail = {
    ...(geraet ? { geraet } : {}),
    ...(hoechst != null && hoechst > 30 && hoechst < 260 ? { maxHr: Math.round(hoechst) } : {}),
    ...(frequenz != null && frequenz < 300 ? { trittfrequenz: Math.round(frequenz) } : {}),
    ...(frequenzMax != null && frequenzMax <= 300 ? { frequenzMax: Math.round(frequenzMax) } : {}),
    ...(mps != null && mps > 0.3 && mps < 70 ? { bestesTempoMinProKm: Math.round((1_000_000 / 60) / mps) / 1000 } : {}),
    ...(schritte != null ? { schritte: Math.round(schritte) } : {}),
    ...(bahnen != null ? { bahnen: Math.round(bahnen) } : {}),
    ...(kcal != null ? { kalorien: Math.round(kcal) } : {}),
  };
  return Object.keys(d).length > 0 ? { ...d, nurZusammenfassung: true } : null;
}

// ── Gesundheit ──────────────────────────────────────────────────────────────

export type GesundheitsZeile = {
  date: string;
  sleepHours?: number | null;
  sleepStatus?: string | null;
  sleepDetail?: Record<string, unknown> | null;
  sleepEndAt?: Date | null;
  restingHr?: number | null;
  restingHrMethod?: string | null;
  hrv?: number | null;
  bodyBattery?: number | null;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  steps?: number | null;
  activeKcal?: number | null;
  tagesDetail?: TagesDetail | null;
  menstrualFlow?: string | null;
};

export const kalendertag = (e: Eintrag): string | null => {
  const t = text(e.calendarDate);
  return t && TAG.test(t) ? t : null;
};

const minuten = (sek: unknown): number | null => {
  const s = zahl(sek);
  return s == null || s < 0 ? null : Math.round(s / 60);
};

function mittelwert(karte: unknown, min: number, max: number): number | null {
  if (!istObj(karte)) return null;
  const werte = Object.values(karte).filter((v): v is number => typeof v === "number" && v >= min && v <= max);
  return werte.length === 0 ? null : Math.round((werte.reduce((a, b) => a + b, 0) / werte.length) * 10) / 10;
}

/** Der Tag, zu dem eine Nacht gehoert: der, an dem er aufwacht. Fehlt er in der Meldung, sagt ihn das Nachtende. */
export function nachtTag(e: Eintrag): string | null {
  const ende = kalendertag(e) ? null : nachtEnde(e);
  return kalendertag(e) ?? (ende ? (ortszeit(ende.getTime() / 1000, e.startTimeOffsetInSeconds)?.slice(0, 10) ?? null) : null);
}

/** Das Nachtende: der letzte Abschnitt der Nacht, sonst aus den Dauern gerechnet. */
export function nachtEnde(e: Eintrag): Date | null {
  let ende = 0;
  if (istObj(e.sleepLevelsMap)) {
    for (const liste of Object.values(e.sleepLevelsMap)) {
      if (!Array.isArray(liste)) continue;
      for (const a of liste) if (istObj(a)) ende = Math.max(ende, positiv(a.endTimeInSeconds) ?? 0);
    }
  }
  if (ende === 0) {
    const start = positiv(e.startTimeInSeconds);
    const dauer = positiv(e.durationInSeconds);
    if (start == null || dauer == null) return null;
    ende = start + dauer + (positiv(e.awakeDurationInSeconds) ?? 0) + (positiv(e.unmeasurableSleepInSeconds) ?? positiv(e.unmeasurableSleepDurationInSeconds) ?? 0);
  }
  return new Date(ende * 1000);
}

/**
 * Garmins Urteil ueber die Nacht in den zwei Werten, auf die lib/engines/wake.ts
 * und lib/engines/schlafGuete.ts an 90 Naechten geeicht sind.
 *
 * NICHT die offiziellen Namen durchreichen: "…_TENTATIVE" heisst dort nicht
 * "gleich kommt mehr", sondern "koennte sich noch aendern" — wer zwei
 * Garmin-Geraete besitzt, bekommt nie etwas anderes. Als
 * "vorlaeufig" gelesen, kaeme seine Morgennachricht jeden Tag erst zur
 * Notbremse. "enhanced_confirmed" ist genau dieser Zustand: gewertet, nicht
 * bestaetigt, dann entscheidet, ob die Zahl stillsteht.
 *
 * Von Hand gesetzte Zeiten (MANUAL, DEVICE, AUTO_MANUAL) korrigiert kein Geraet
 * mehr: fertig.
 */
export function schlafStatus(validation: unknown): string | null {
  const v = text(validation)?.toUpperCase();
  if (!v) return null;
  if (v.includes("FINAL") || v.includes("MANUAL") || v === "DEVICE") return "enhanced_confirmed_final";
  return "enhanced_confirmed";
}

export function schlafAus(e: Eintrag): GesundheitsZeile | null {
  const date = nachtTag(e);
  const dauer = positiv(e.durationInSeconds);
  if (!date || dauer == null) return null;
  // Ohne genug Puls (Uhr locker oder abgelegt) nennt Garmin nur Anfang und
  // Ende; die Phasenfelder stehen dann auf 0 und waeren falsche Messwerte.
  const phasen = text(e.validation)?.toUpperCase() !== "OFF_WRIST" && (positiv(e.deepSleepDurationInSeconds) != null || positiv(e.lightSleepDurationInSeconds) != null);
  const score = istObj(e.overallSleepScore) ? e.overallSleepScore : null;
  const detail: SchlafDetail = {
    tiefMin: phasen ? minuten(e.deepSleepDurationInSeconds) : null,
    leichtMin: phasen ? minuten(e.lightSleepDurationInSeconds) : null,
    remMin: phasen ? minuten(e.remSleepInSeconds) : null,
    wachMin: phasen ? minuten(e.awakeDurationInSeconds) : null,
    score: score ? positiv(score.value) : null,
    scoreLabel: score ? text(score.qualifierKey) : null,
    atmungProMin: mittelwert(e.timeOffsetSleepRespiration, 4, 40),
    spo2Prozent: mittelwert(e.timeOffsetSleepSpo2, 50, 100),
    stressSchnitt: null,
    unruhigeMomente: null,
  };
  return {
    date,
    sleepHours: Math.round((dauer / 3600) * 10) / 10,
    sleepStatus: schlafStatus(e.validation),
    sleepEndAt: nachtEnde(e),
    sleepDetail: Object.values(detail).some((v) => v != null) ? (detail as unknown as Record<string, unknown>) : null,
  };
}

export function hrvAus(e: Eintrag): GesundheitsZeile | null {
  const date = kalendertag(e);
  const hrv = positiv(e.lastNightAvg);
  return date && hrv != null ? { date, hrv } : null;
}

/** Ruhepuls: Garmins eigener, gerechneter Wert — nicht das Tagesminimum. */
export function ruhepulsAus(e: Eintrag): GesundheitsZeile | null {
  const date = kalendertag(e);
  const rhr = positiv(e.restingHeartRateInBeatsPerMinute);
  return date && rhr != null ? { date, restingHr: rhr, restingHrMethod: RHR_DEVICE } : null;
}

/** Bis zu dieser Ortszeit (Stunde, ausschliesslich) gilt ein Wert als "nach der Nacht". */
const MORGEN_BIS_STUNDE = 12;

/**
 * Der HOECHSTE Wert des Morgens: so voll ist die Batterie nach der Nacht. Die
 * Tagesform (lib/readiness.ts) meint genau das. Der letzte Wert des Tages waere am
 * Abend der leerste, der hoechste des ganzen Tages enthielte das Aufladen der
 * naechsten Nacht vor Mitternacht (Pruefer, 16.11.2026).
 */
export function bodyBatteryAus(e: Eintrag): GesundheitsZeile | null {
  const date = kalendertag(e);
  const start = positiv(e.startTimeInSeconds);
  if (!date || start == null || !istObj(e.timeOffsetBodyBatteryValues)) return null;
  const versatz = versatzAb(start, zahl(e.startTimeOffsetInSeconds) ?? 0);
  let hoechster: number | null = null;
  for (const [sek, wert] of Object.entries(e.timeOffsetBodyBatteryValues)) {
    if (typeof wert !== "number" || wert < 0 || wert > 100) continue;
    const s = Number(sek);
    if (!Number.isFinite(s)) continue;
    const ort = new Date((start + s + versatz(start + s)) * 1000);
    if (ort.toISOString().slice(0, 10) !== date || ort.getUTCHours() >= MORGEN_BIS_STUNDE) continue;
    if (hoechster == null || wert > hoechster) hoechster = wert;
  }
  return hoechster == null ? null : { date, bodyBattery: hoechster };
}

export function koerperAus(e: Eintrag): GesundheitsZeile | null {
  const zeit = ortszeit(e.measurementTimeInSeconds, e.measurementTimeOffsetInSeconds);
  if (!zeit) return null;
  const gramm = positiv(e.weightInGrams);
  const fett = positiv(e.bodyFatInPercent);
  if (gramm == null && fett == null) return null;
  return {
    date: zeit.slice(0, 10),
    ...(gramm != null ? { weightKg: Math.round(gramm / 100) / 10 } : {}),
    ...(fett != null ? { bodyFatPct: Math.round(fett * 10) / 10 } : {}),
  };
}

// ── Zyklus (nur mit eigener Einwilligung, siehe lib/garminPush.ts) ──────────

export type ZyklusMeldung = {
  /** Eingetragener Beginn der letzten Periode. Null, wenn er nur vorhergesagt ist: das ist keine Blutung. */
  beginn: string | null;
  /** Der Tag, von dem die Meldung spricht. */
  stand: string;
  schwanger: { von: string; bis: string } | null;
};

const plusTage = (datum: string, tage: number): string => new Date(Date.parse(`${datum}T00:00:00Z`) + tage * 86_400_000).toISOString().slice(0, 10);

/**
 * Aus dem Zyklus-Tagebuch in Garmin Connect nur, was der Coach fuer die
 * Energieverfuegbarkeit braucht: wann die letzte Periode begann, und ob eine
 * Schwangerschaft das Ausbleiben erklaert. Alles Weitere (fruchtbare Tage,
 * Vorhersagen, Blutzucker, Gewichtsziel) wird hier verworfen, bevor es
 * irgendwo gespeichert ist.
 */
export function zyklusAus(e: Eintrag): ZyklusMeldung | null {
  const datum = (v: unknown): string | null => {
    const t = text(v);
    return t && TAG.test(t) ? t : null;
  };
  const beginn = datum(e.periodStartDate);
  if (!beginn) return null;
  const stand = plusTage(beginn, Math.max(1, Math.min(400, Math.round(positiv(e.dayInCycle) ?? 1))) - 1);
  const s = istObj(e.pregnancySnapshot) ? e.pregnancySnapshot : {};
  if (Object.keys(s).length > 0 || /trimester/i.test(text(e.currentPhaseType) ?? "")) {
    const von = datum(s.pregnancyCycleStartDate) ?? beginn;
    return { beginn: null, stand, schwanger: { von, bis: datum(s.dueDate) ?? datum(s.originalDueDate) ?? plusTage(von, 280) } };
  }
  return { beginn: e.isPredictedCycle === true ? null : beginn, stand, schwanger: null };
}

// ── Tages-Schnappschuss (garmin_metrics) ────────────────────────────────────

/**
 * Die Felder von GarminSnapshot, die der offizielle Weg kennt. Alle anderen
 * bleiben leer. `tag` und `verlauf` werden zusammengelegt statt ersetzt
 * (lib/garminTag.ts, gelesen aus den Meldungen in lib/garminTagDaten.ts).
 */
export type SchnappschussTeil = Partial<{
  steps: number;
  intensityMinutes: number;
  floors: number;
  restingHr: number;
  averageStress: number;
  vo2maxRunning: number;
  vo2maxCycling: number;
  fitnessAge: number;
  weightKg: number;
  respirationAvg: number;
  spo2Avg: number;
  hydrationMl: number;
  muskelKg: number;
  knochenKg: number;
  wasserPct: number;
  tag: GarminTag;
  verlauf: GarminTagVerlauf;
}>;

export function tagesTeil(e: Eintrag): { date: string; teil: SchnappschussTeil } | null {
  const date = kalendertag(e);
  if (!date) return null;
  const teil: SchnappschussTeil = {};
  const schritte = zahl(e.steps);
  if (schritte != null && schritte >= 0) teil.steps = Math.round(schritte);
  const stock = zahl(e.floorsClimbed);
  if (stock != null && stock >= 0) teil.floors = Math.round(stock);
  const moderat = zahl(e.moderateIntensityDurationInSeconds);
  const kraeftig = zahl(e.vigorousIntensityDurationInSeconds);
  // Garmins Punkte: kraeftige Minuten zaehlen doppelt (wie lib/garminMetrics.ts).
  if (moderat != null || kraeftig != null) {
    const punkte = Math.round(Math.max(0, moderat ?? 0) / 60) + 2 * Math.round(Math.max(0, kraeftig ?? 0) / 60);
    if (punkte > 0) teil.intensityMinutes = punkte;
  }
  const rhr = positiv(e.restingHeartRateInBeatsPerMinute);
  if (rhr != null) teil.restingHr = Math.round(rhr);
  // -1 heisst bei Garmin "zu wenig gemessen".
  const stress = positiv(e.averageStressLevel);
  if (stress != null) teil.averageStress = Math.round(stress);
  return Object.keys(teil).length > 0 ? { date, teil } : null;
}

export function fitnessTeil(e: Eintrag): { date: string; teil: SchnappschussTeil } | null {
  const date = kalendertag(e);
  if (!date) return null;
  const teil: SchnappschussTeil = {};
  const lauf = positiv(e.vo2Max);
  if (lauf != null) teil.vo2maxRunning = Math.round(lauf * 10) / 10;
  const rad = positiv(e.vo2MaxCycling);
  if (rad != null) teil.vo2maxCycling = Math.round(rad * 10) / 10;
  const alter = positiv(e.fitnessAge);
  if (alter != null) teil.fitnessAge = Math.round(alter);
  return Object.keys(teil).length > 0 ? { date, teil } : null;
}

/** Was eine Waage ausser Gewicht und Koerperfett misst. */
export function waageTeil(e: Eintrag): { date: string; teil: SchnappschussTeil } | null {
  const zeit = ortszeit(e.measurementTimeInSeconds, e.measurementTimeOffsetInSeconds);
  if (!zeit) return null;
  const kg = (v: unknown, max: number) => {
    const g = positiv(v);
    return g != null && g / 1000 <= max ? Math.round(g / 100) / 10 : null;
  };
  const [muskel, knochen] = [kg(e.muscleMassInGrams, 150), kg(e.boneMassInGrams, 15)];
  const wasser = positiv(e.bodyWaterInPercent);
  const teil: SchnappschussTeil = {
    ...(muskel != null ? { muskelKg: muskel } : {}),
    ...(knochen != null ? { knochenKg: knochen } : {}),
    ...(wasser != null && wasser <= 100 ? { wasserPct: Math.round(wasser * 10) / 10 } : {}),
  };
  return Object.keys(teil).length > 0 ? { date: zeit.slice(0, 10), teil } : null;
}

/** Atmung und Sauerstoff der Nacht gehoeren auch in den Schnappschuss. */
export function nachtTeil(z: GesundheitsZeile): { date: string; teil: SchnappschussTeil } | null {
  const d = z.sleepDetail as Partial<SchlafDetail> | null | undefined;
  const teil: SchnappschussTeil = {};
  if (d?.atmungProMin != null) teil.respirationAvg = d.atmungProMin;
  if (d?.spo2Prozent != null) teil.spo2Avg = d.spo2Prozent;
  return Object.keys(teil).length > 0 ? { date: z.date, teil } : null;
}

/** Mehrere Zeilen desselben Tages zusammenlegen; die spaetere gewinnt je Feld. */
export function legeTageZusammen(zeilen: GesundheitsZeile[]): GesundheitsZeile[] {
  const nachTag = new Map<string, GesundheitsZeile>();
  for (const z of zeilen) nachTag.set(z.date, { ...nachTag.get(z.date), ...z });
  return [...nachTag.values()];
}
