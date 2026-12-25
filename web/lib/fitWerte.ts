// Alles, was die Uhr ausser Puls, Tempo, Leistung und Runden in ihre Datei
// schreibt: Schrittfrequenz, Laufdynamik, Atmung, Trainingslast, Pedalwerte,
// Schwimmzuege, Geh- und Stehpausen.
//
// "der coach soll alles sehen, auch zum beispiel die schrittfrequenz" (Fynn,
// 24.12.2026). Die Datei gibt Garmin nur einmal heraus, und wir bewahren sie
// nicht auf: was hier nicht gelesen wird, ist fuer diese Einheit verloren.
//
// Nur Messwerte, kein Urteil. Jeder Wert hat ein Band, ausserhalb davon fehlt
// er: eine Uhr ohne den passenden Sensor schreibt gern 0 oder den Hoechstwert.
// Die Temperatur des Uhrsensors fehlt mit Absicht, er misst die Haut mit (R-153).
//
// Rein. Geprueft mit Dateien aus Garmins eigenem Encoder (tests/fitWerte.test.mjs).

import type { GarminActivityDetail, GarminPhase, GarminRunde, GarminRundeMehr, WorkoutVerlauf } from "@/db/schema";
import { hmBereich } from "./hoehenmeter";
import { classifySport } from "./trainingLoad";

type Mesg = Record<string, unknown>;
export type FitNachrichten = {
  sessionMesgs?: Mesg[];
  lapMesgs?: Mesg[];
  recordMesgs?: Mesg[];
  /** Start und Stopp der Uhr. */
  eventMesgs?: Mesg[];
  setMesgs?: Mesg[];
  timeInZoneMesgs?: Mesg[];
  weatherConditionsMesgs?: Mesg[];
  /** Bahnen im Schwimmbecken. */
  lengthMesgs?: Mesg[];
  /** Zeit je Art: Belastung und Pause, Laufen und Gehen, Abfahrt und Lift. */
  splitSummaryMesgs?: Mesg[];
  /** VO2max aus dieser Einheit. */
  maxMetDataMesgs?: Mesg[];
  /** Uhr und angeschlossene Sensoren. */
  deviceInfoMesgs?: Mesg[];
};

// ── LESEN NACH TABELLE ──────────────────────────────────────────────────────

type Zahlenfeld<T> = { [K in keyof T]-?: NonNullable<T[K]> extends number ? K : never }[keyof T] & string;
/** Ziel, Felder der Datei (das erste brauchbare gilt), Band in der Einheit des Ziels, Stellen, Faktor. */
type Regel<Z extends string = string> = readonly [ziel: Z, quellen: readonly string[], min: number, max: number, stellen: number, faktor?: number];

const runde = (v: number, stellen: number): number => Math.round(v * 10 ** stellen) / 10 ** stellen;

function liesEinen(o: Mesg | undefined, [, quellen, min, max, stellen, faktor = 1]: Regel): number | null {
  for (const q of quellen) {
    const roh = o?.[q];
    if (typeof roh !== "number" || !Number.isFinite(roh)) continue;
    const wert = roh * faktor;
    if (wert >= min && wert <= max) return runde(wert, stellen);
  }
  return null;
}

function lies<Z extends string>(o: Mesg | undefined, regeln: readonly Regel<Z>[]): Partial<Record<Z, number>> {
  const erg: Partial<Record<Z, number>> = {};
  for (const regel of regeln) {
    const wert = liesEinen(o, regel);
    if (wert != null) erg[regel[0]] = wert;
  }
  return erg;
}

type Ganz = Zahlenfeld<GarminActivityDetail>;
type JeRunde = Zahlenfeld<GarminRundeMehr>;

const ATMUNG = ["enhancedAvgRespirationRate", "avgRespirationRate"] as const;

const ALLE: readonly Regel<Ganz>[] = [
  ["trainingslastUhr", ["trainingLoadPeak"], 1, 3000, 0],
  ["minHr", ["minHeartRate"], 25, 220, 0],
  ["bewegtSek", ["totalMovingTime"], 1, 400_000, 0],
  ["gesamtSek", ["totalElapsedTime"], 1, 400_000, 0],
  ["hoeheMinM", ["enhancedMinAltitude", "minAltitude"], -450, 9000, 0],
  ["hoeheMaxM", ["enhancedMaxAltitude", "maxAltitude"], -450, 9000, 0],
  ["atmungAvg", ATMUNG, 4, 90, 0],
  ["atmungMin", ["enhancedMinRespirationRate", "minRespirationRate"], 4, 90, 0],
  ["atmungMax", ["enhancedMaxRespirationRate", "maxRespirationRate"], 4, 120, 0],
  ["arbeitKj", ["totalWork"], 1, 60_000, 0, 1 / 1000],
  ["tssUhr", ["trainingStressScore"], 1, 2000, 0],
  ["intensitaetUhr", ["intensityFactor"], 0.1, 2.5, 2],
  ["stressAvg", ["avgStress"], 1, 100, 0],
  ["spo2Avg", ["avgSpo2"], 60, 100, 0],
  ["hrvMs", ["rmssdHrv"], 3, 250, 0],
  ["kerntemperaturC", ["avgCoreTemperature"], 33, 43, 1],
];

/** Die Werte jedes Schritts, fuer alles zu Fuss: fuer die ganze Einheit und je Runde dieselben Felder. */
const SCHRITT: readonly Regel<Ganz & JeRunde>[] = [
  ["bodenkontaktMs", ["avgStanceTime"], 100, 500, 0],
  ["bodenkontaktLinksPct", ["avgStanceTimeBalance"], 30, 70, 1],
  ["vertikaleBewegungCm", ["avgVerticalOscillation"], 2, 25, 1, 0.1],
  ["vertikalesVerhaeltnisPct", ["avgVerticalRatio"], 1, 30, 1],
  ["schrittlaengeM", ["avgStepLength"], 0.2, 3, 2, 0.001],
];

const RAD: readonly Regel<Ganz>[] = [
  ["drehmomentLinksPct", ["avgLeftTorqueEffectiveness"], 1, 100, 0],
  ["drehmomentRechtsPct", ["avgRightTorqueEffectiveness"], 1, 100, 0],
  ["trittruheLinksPct", ["avgLeftPedalSmoothness"], 1, 100, 0],
  ["trittruheRechtsPct", ["avgRightPedalSmoothness"], 1, 100, 0],
  ["stehendSek", ["timeStanding"], 1, 100_000, 0],
  ["stehendAnzahl", ["standCount"], 1, 10_000, 0],
  ["grit", ["totalGrit"], 0.1, 10_000, 1],
  ["flow", ["avgFlow"], 0.1, 1000, 1],
  ["spruenge", ["jumpCount"], 1, 10_000, 0],
];

const WASSER: readonly Regel<Ganz>[] = [
  ["zuege", ["totalStrokes"], 1, 200_000, 0],
  ["beckenM", ["poolLength"], 5, 200, 1],
  ["bahnen", ["numActiveLengths"], 1, 5000, 0],
];

const RUNDE: readonly Regel<JeRunde>[] = [
  ["maxPuls", ["maxHeartRate"], 30, 250, 0],
  ["normWatt", ["normalizedPower"], 1, 3000, 0],
  ["maxWatt", ["maxPower"], 1, 5000, 0],
  ["hmAuf", ["totalAscent"], 1, 9000, 0],
  ["hmAb", ["totalDescent"], 1, 9000, 0],
  ["atmung", ATMUNG, 4, 90, 0],
];

// ── WAS EINE EIGENE RECHNUNG BRAUCHT ────────────────────────────────────────

const zahl = (o: Mesg | undefined, k: string): number | null => {
  const v = o?.[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** Zu Fuss zaehlt FIT nur ein Bein: 85 in der Datei sind 170 auf dem Display. */
function frequenzAus(o: Mesg | undefined, welche: "avg" | "max", zuFuss: boolean): number | null {
  const c = zahl(o, `${welche}Cadence`);
  if (c == null || c <= 0) return null;
  const f = Math.round(zuFuss ? (c + (zahl(o, `${welche}FractionalCadence`) ?? 0)) * 2 : c);
  return f >= 10 && f <= 300 ? f : null;
}

/** Schneller als 12 m/s laeuft niemand: dann war es ein Sprung im Satellitensignal. */
function bestesTempo(o: Mesg | undefined, zuFuss: boolean): number | null {
  const v = zahl(o, "enhancedMaxSpeed") ?? zahl(o, "maxSpeed");
  return v != null && v > 0.3 && v < (zuFuss ? 12 : 70) ? runde(1000 / 60 / v, 3) : null;
}

/**
 * Der Anteil des linken Beins. FIT traegt den des RECHTEN und ein Bit, das sagt,
 * dass die Seite bekannt ist. Ohne das Bit weiss niemand, welches Bein gemeint ist.
 */
function balanceLinks(v: unknown, seiteBekannt: number, anteil: number, teiler: number): number | null {
  if (typeof v !== "number" || (v & seiteBekannt) === 0) return null;
  const rechts = (v & anteil) / teiler;
  return rechts >= 5 && rechts <= 95 ? runde(100 - rechts, 1) : null;
}
const balanceGanz = (o: Mesg | undefined) => balanceLinks(o?.leftRightBalance, 0x8000, 0x3fff, 100);

/** Schritte: die Datei zaehlt Doppelschritte. Passt die Zahl nicht zur Frequenz, zaehlt dieses Geraet anders. */
function schritteAus(s: Mesg | undefined): number | null {
  const doppel = zahl(s, "totalCycles");
  const minuten = (zahl(s, "totalTimerTime") ?? 0) / 60;
  const frequenz = frequenzAus(s, "avg", true);
  if (doppel == null || doppel <= 0 || minuten <= 0 || frequenz == null) return null;
  const jeMinute = (doppel * 2) / minuten;
  return jeMinute > frequenz * 0.4 && jeMinute < frequenz * 1.25 ? Math.round(doppel * 2) : null;
}

/** Mittel und Spanne einer Messung ueber die Aufzeichnung, falls die Uhr sie nicht selbst zusammenfasst. */
function spanneAus(records: Mesg[], regel: Regel): { avg: number; min: number; max: number } | null {
  let summe = 0;
  let anzahl = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const r of records) {
    const w = liesEinen(r, regel);
    if (w == null) continue;
    summe += w;
    anzahl += 1;
    min = Math.min(min, w);
    max = Math.max(max, w);
  }
  return anzahl >= 10 ? { avg: Math.round(summe / anzahl), min, max } : null;
}

// ── BAHNEN, PHASEN, SENSOREN ────────────────────────────────────────────────

const STIL: Record<string, string> = {
  freestyle: "Kraul",
  backstroke: "Rücken",
  breaststroke: "Brust",
  butterfly: "Delfin",
  drill: "Technik",
  mixed: "gemischt",
  im: "Lagen",
};

/** Zuege je Bahn und SWOLF (Sekunden plus Zuege einer Bahn) aus den geschwommenen Bahnen. */
function bahnwerte(bahnen: Mesg[]): { zuegeJeBahn?: number; swolf?: number } {
  const paare = bahnen.flatMap((b) => {
    const zuege = zahl(b, "totalStrokes");
    const sek = zahl(b, "totalTimerTime");
    return b.lengthType !== "idle" && zuege != null && zuege > 0 && zuege < 200 && sek != null && sek > 5 && sek < 600 ? [{ zuege, sek }] : [];
  });
  if (paare.length === 0) return {};
  const mittel = (f: (p: { zuege: number; sek: number }) => number) => paare.reduce((s, p) => s + f(p), 0) / paare.length;
  return { zuegeJeBahn: runde(mittel((p) => p.zuege), 1), swolf: Math.round(mittel((p) => p.zuege + p.sek)) };
}

const PHASEN: Record<string, string> = {
  intervalWarmup: "Aufwärmen",
  intervalActive: "Belastung",
  intervalRest: "Pause",
  intervalRecovery: "Pause",
  intervalCooldown: "Cool-down",
  rwdRun: "gelaufen",
  rwdWalk: "gegangen",
  rwdStand: "gestanden",
  runActive: "gelaufen",
  runRest: "Pause",
  climbActive: "geklettert",
  climbRest: "Pause",
  ascentSplit: "bergauf",
  descentSplit: "bergab",
  skiRunSplit: "Abfahrt",
  skiLiftSplit: "Lift",
  surfActive: "auf der Welle",
  windsurfActive: "auf dem Brett",
};

function phasenAus(m: FitNachrichten): GarminPhase[] {
  const jeArt = new Map<string, GarminPhase & { pulsSek: number; pulsSumme: number }>();
  for (const s of m.splitSummaryMesgs ?? []) {
    const art = typeof s.splitType === "string" ? PHASEN[s.splitType] : undefined;
    const sek = zahl(s, "totalTimerTime");
    if (!art || sek == null || sek < 5) continue;
    const p = jeArt.get(art) ?? { art, pulsSek: 0, pulsSumme: 0 };
    p.sekunden = (p.sekunden ?? 0) + sek;
    for (const [ziel, quelle] of [["anzahl", "numSplits"], ["distanzM", "totalDistance"], ["hmAuf", "totalAscent"], ["hmAb", "totalDescent"]] as const) {
      const w = zahl(s, quelle);
      if (w != null && w > 0) p[ziel] = (p[ziel] ?? 0) + w;
    }
    const puls = zahl(s, "avgHeartRate");
    if (puls != null && puls > 30 && puls < 250) {
      p.pulsSek += sek;
      p.pulsSumme += puls * sek;
    }
    jeArt.set(art, p);
  }
  // Nur eine Art ist die ganze Einheit und sagt nichts, was nicht schon dasteht.
  if (jeArt.size < 2) return [];
  return [...jeArt.values()].map(({ pulsSek, pulsSumme, ...p }) => ({
    art: p.art,
    ...(p.anzahl ? { anzahl: p.anzahl } : {}),
    sekunden: Math.round(p.sekunden ?? 0),
    ...(p.distanzM ? { distanzM: Math.round(p.distanzM) } : {}),
    ...(pulsSek > 0 ? { puls: Math.round(pulsSumme / pulsSek) } : {}),
    ...(p.hmAuf ? { hmAuf: Math.round(p.hmAuf) } : {}),
    ...(p.hmAb ? { hmAb: Math.round(p.hmAb) } : {}),
  }));
}

const SENSOR: Record<string, string> = {
  heartRate: "Pulssensor",
  bikePower: "Leistungsmesser",
  strideSpeedDistance: "Laufsensor",
  footpod: "Laufsensor",
  bikeSpeedCadence: "Temposensor",
  bikeSpeed: "Temposensor",
  bikeCadence: "Trittfrequenzsensor",
  bikeTrainer: "Rollentrainer",
  muscleOxygen: "Muskelsauerstoff-Sensor",
};

function sensorenAus(m: FitNachrichten): string[] {
  const namen = (m.deviceInfoMesgs ?? []).flatMap((d) => [d.antplusDeviceType, d.bleDeviceType]).flatMap((t) => (typeof t === "string" && SENSOR[t] ? [SENSOR[t]] : []));
  return [...new Set(namen)];
}

// ── DIE GANZE EINHEIT ───────────────────────────────────────────────────────

export function werteDerEinheit(m: FitNachrichten, typ: string): Partial<GarminActivityDetail> {
  const s = m.sessionMesgs?.[0];
  const records = m.recordMesgs ?? [];
  const sport = classifySport(typ);
  const zuFuss = hmBereich(typ) === "fuss";
  const erg: Partial<GarminActivityDetail> = lies(s, [
    ...ALLE,
    ...(zuFuss ? SCHRITT : []),
    ...(sport === "ride" ? RAD : []),
    // "totalStrokes" steht auch beim Rad: dort sind es Pedalumdrehungen, keine Zuege.
    ...(sport !== "ride" && !zuFuss ? WASSER : []),
  ]);

  const frequenzMax = frequenzAus(s, "max", zuFuss);
  if (frequenzMax != null) erg.frequenzMax = frequenzMax;
  const tempo = bestesTempo(s, zuFuss);
  if (tempo != null) erg.bestesTempoMinProKm = tempo;
  const schritte = zuFuss ? schritteAus(s) : null;
  if (schritte != null) erg.schritte = schritte;
  const links = sport === "ride" ? balanceGanz(s) : null;
  if (links != null) erg.balanceLinksPct = links;

  if (erg.hoeheMinM == null || erg.hoeheMaxM == null) {
    const h = spanneAus(records, ["", ["enhancedAltitude", "altitude"], -450, 9000, 0]);
    if (h) Object.assign(erg, { hoeheMinM: h.min, hoeheMaxM: h.max });
  }
  if (erg.atmungAvg == null) {
    const a = spanneAus(records, ["", ["enhancedRespirationRate", "respirationRate"], 4, 120, 0]);
    if (a) Object.assign(erg, { atmungAvg: a.avg, atmungMin: a.min, atmungMax: a.max });
  }

  if (sport === "swim") {
    Object.assign(erg, bahnwerte(m.lengthMesgs ?? []));
    const stil = typeof s?.swimStroke === "string" ? STIL[s.swimStroke] : undefined;
    if (stil) erg.schwimmstil = stil;
  }
  const vo2 = (m.maxMetDataMesgs ?? []).map((x) => zahl(x, "vo2Max")).filter((v): v is number => v != null && v > 10 && v < 100);
  if (vo2.length > 0) erg.vo2max = runde(vo2[vo2.length - 1], 1);
  const phasen = phasenAus(m);
  if (phasen.length > 0) erg.phasen = phasen;
  // Auch die leere Liste ist eine Auskunft: es war kein Gurt verbunden (lib/pulsPruefung.ts).
  if (m.deviceInfoMesgs?.length) erg.sensoren = sensorenAus(m);
  return erg;
}

// ── JE RUNDE ────────────────────────────────────────────────────────────────

const RUNDENART: Record<string, GarminRunde["art"]> = {
  warmup: "aufwaermen",
  active: "belastung",
  interval: "belastung",
  rest: "pause",
  recovery: "pause",
  cooldown: "cooldown",
};

/** Frequenz und Art: das steht ueberall, wo die Runden stehen. */
export function rundeDazu(l: Mesg, typ: string): Pick<GarminRunde, "frequenz" | "art"> {
  const frequenz = frequenzAus(l, "avg", hmBereich(typ) === "fuss");
  const art = typeof l.intensity === "string" ? RUNDENART[l.intensity] : undefined;
  return { ...(frequenz != null ? { frequenz } : {}), ...(art ? { art } : {}) };
}

/** Ohne Training auf der Uhr heisst jede Runde "active". Das ist keine Auskunft, also weg damit. */
export function nurEchteArten(runden: GarminRunde[]): GarminRunde[] {
  if (new Set(runden.map((r) => r.art)).size > 1) return runden;
  return runden.map((r) => {
    const ohne = { ...r };
    delete ohne.art;
    return ohne;
  });
}

/** Alles Weitere zu einer Runde (GarminRundeMehr), gelesen nur auf Nachfrage. */
export function rundeMehr(l: Mesg, typ: string, laengen: Mesg[] = []): GarminRundeMehr {
  const sport = classifySport(typ);
  const zuFuss = hmBereich(typ) === "fuss";
  const erg: GarminRundeMehr = lies(l, [...RUNDE, ...(zuFuss ? SCHRITT : [])]);
  const tempo = bestesTempo(l, zuFuss);
  if (tempo != null) erg.bestesTempoMinProKm = tempo;
  const links = sport === "ride" ? balanceGanz(l) : null;
  if (links != null) erg.balanceLinksPct = links;
  if (sport === "swim") {
    const bahnen = zahl(l, "numActiveLengths");
    if (bahnen != null && bahnen > 0) erg.bahnen = bahnen;
    const erste = zahl(l, "firstLengthIndex");
    const anzahl = zahl(l, "numLengths");
    if (erste != null && anzahl != null) {
      Object.assign(
        erg,
        bahnwerte(laengen.filter((b) => {
          const i = zahl(b, "messageIndex");
          return i != null && i >= erste && i < erste + anzahl;
        })),
      );
    }
  }
  return erg;
}

// ── DER VERLAUF ─────────────────────────────────────────────────────────────

/** Diese Werte aendern sich langsam und werden als Abschnitt gelesen: ein Wert je zehn Sekunden reicht. */
const ZUSATZ_SCHRITT_SEK = 10;
const ZUSATZ_PUNKTE = 3600;

const ZUSATZ: readonly Regel[] = [
  ["atmung", ["enhancedRespirationRate", "respirationRate"], 4, 120, 0],
  ["stress", ["currentStress"], 1, 100, 0],
  ["kerntemperaturC", ["coreTemperature"], 33, 43, 1],
];
const ZUSATZ_SCHRITT: readonly Regel[] = [
  ["bodenkontaktMs", ["stanceTime"], 100, 500, 0],
  ["bodenkontaktLinksPct", ["stanceTimeBalance"], 30, 70, 1],
  ["vertikaleBewegungCm", ["verticalOscillation"], 2, 25, 1, 0.1],
  ["vertikalesVerhaeltnisPct", ["verticalRatio"], 1, 30, 1],
  // In Zentimetern: der Verlauf traegt hoechstens eine Stelle nach dem Komma.
  ["schrittlaengeCm", ["stepLength"], 20, 300, 0, 0.1],
];

/** Die uebrigen Messreihen der Uhr ab `startMs`, je Abschnitt gemittelt. undefined, wenn sie keine schreibt. */
export function zusatzReihen(records: Mesg[], startMs: number, laengeSek: number, typ: string): WorkoutVerlauf["zusatz"] {
  const sport = classifySport(typ);
  const schrittSek = ZUSATZ_SCHRITT_SEK * Math.max(1, Math.ceil(laengeSek / ZUSATZ_SCHRITT_SEK / ZUSATZ_PUNKTE));
  const n = Math.ceil(laengeSek / schrittSek);
  const regeln = [...ZUSATZ, ...(hmBereich(typ) === "fuss" ? ZUSATZ_SCHRITT : [])];
  const topf = new Map<string, { summe: number[]; anzahl: number[]; stellen: number }>();
  const dazu = (name: string, i: number, wert: number, stellen: number) => {
    const t = topf.get(name) ?? { summe: new Array<number>(n).fill(0), anzahl: new Array<number>(n).fill(0), stellen };
    t.summe[i] += wert;
    t.anzahl[i] += 1;
    topf.set(name, t);
  };
  for (const r of records) {
    const t = r.timestamp instanceof Date ? r.timestamp.getTime() : typeof r.timestamp === "number" ? r.timestamp : NaN;
    const i = Math.floor((t - startMs) / 1000 / schrittSek);
    if (!(i >= 0 && i < n)) continue;
    for (const regel of regeln) {
      const wert = liesEinen(r, regel);
      if (wert != null) dazu(regel[0], i, wert, regel[4]);
    }
    const links = sport === "ride" ? balanceLinks(r.leftRightBalance, 0x80, 0x7f, 1) : null;
    if (links != null) dazu("balanceLinksPct", i, links, 1);
  }
  if (topf.size === 0) return undefined;
  const reihen: Record<string, (number | null)[]> = {};
  for (const [name, { summe, anzahl, stellen }] of topf) reihen[name] = summe.map((s, i) => (anzahl[i] > 0 ? runde(s / anzahl[i], stellen) : null));
  return { schrittSek, reihen };
}
