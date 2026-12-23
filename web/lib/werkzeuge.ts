/**
 * Die Rechner der /tools-Seite: reine Funktionen, ohne DOM und ohne
 * Datenbank — damit sie ohne Browser pruefbar sind und die Komponenten nur
 * noch Eingabe und Anzeige sind.
 *
 * JEDER Rechner hier steht auf einer Stelle des Referenzdokuments oder auf
 * einer Rechnung, die das Projekt schon an anderer Stelle macht (Zonen,
 * Steigung, Fluessigkeit, MET). Was das Dokument nicht hergibt, wird nicht
 * erfunden — der Rampentest hat dort keinen Umrechnungsfaktor, also gibt es
 * hier keinen. Die Herkunft steht an jeder Funktion.
 *
 * Der Katalog (WERKZEUGE_JE_SPORT) legt fest, welche Rechner eine Sportart
 * bekommt. Ein Waechter-Test haelt fest, dass es je Sportart mindestens vier
 * sind und jede Kennung eine Komponente hat.
 */

import type { Sport } from "./framework";
import { STARTWERTE } from "./startwerte";
import { computeMonotonyStrain } from "./trainingLoad";
import { metLaufen, metRad, metPauschal } from "./tdee";

/* ── Zeit ─────────────────────────────────────────────────────────────── */

/** "47:30" oder "1:02:00" -> Sekunden; null bei ungueltiger Eingabe. */
export function parseZeit(input: string): number | null {
  const parts = input.trim().split(":").map(Number);
  if (parts.some((p) => Number.isNaN(p) || p < 0) || parts.length < 1 || parts.length > 3) return null;
  const secs = parts.reduce((acc, p) => acc * 60 + p, 0);
  return secs > 0 ? secs : null;
}

export function fmtZeit(totalSecs: number): string {
  const s = Math.round(totalSecs);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? h + ":" : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** "4:52" -> 292 Sekunden je km; toleriert "4.52" nicht (das waere eine Dezimalzahl). */
export function parsePace(input: string): number | null {
  const s = parseZeit(input);
  return s != null && s >= 120 && s <= 1200 ? s : null;
}

export function parseDezimal(input: string): number | null {
  const v = parseFloat(input.replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

/* ── Feldtests (3.2) ──────────────────────────────────────────────────── */

/**
 * 3.2, Laufen ohne Laktatgeraet: "Primaer: 30-min-Zeitfahren, Auswertung nur
 * letzte 20 Minuten. Alternative: reiner 20-min-Test", dann Tempo durch 0.95 und
 * Puls mal 0.98 (Fynns Korrektur vom 22.12.2026; vorher 0.98 fuer beides, rund
 * 8 bis 10 s/km zu schnell). Dieselben Zahlen wie im Coach: lib/startwerte.ts.
 */
export const LAUF_20MIN_FAKTOR_TEMPO = STARTWERTE.testfaktoren.lauf20MinTempo;
export const LAUF_20MIN_FAKTOR_PULS = STARTWERTE.testfaktoren.lauf20MinPuls;

/** 3.2, Radsport: "Falls ein 20-min-Test gefahren wird: 95 % der Durchschnittsleistung als FTP." */
export const RAD_20MIN_FAKTOR = STARTWERTE.testfaktoren.rad20MinLeistung;

export type LaufFeldtest = { schwellenpaceSek: number; lthr: number | null; variante: "30" | "20" };

/**
 * Schwellenpace und Schwellenpuls aus dem Laufen-Feldtest.
 * 30-min-Variante: die Werte der LETZTEN 20 Minuten sind die Schwelle.
 * 20-min-Variante: Tempo (nicht Pace!) mal 0.95, Puls mal 0.98 — eine langsamere
 * Pace ist eine hoehere Sekundenzahl, deshalb wird die Pace GETEILT.
 */
export function laufFeldtest(variante: "30" | "20", paceSek: number, hf: number | null): LaufFeldtest {
  const ganz = variante === "20";
  return {
    schwellenpaceSek: Math.round(paceSek / (ganz ? LAUF_20MIN_FAKTOR_TEMPO : 1)),
    lthr: hf == null ? null : Math.round(hf * (ganz ? LAUF_20MIN_FAKTOR_PULS : 1)),
    variante,
  };
}

export function radFeldtest(wattMittel20Min: number): number {
  return Math.round(wattMittel20Min * RAD_20MIN_FAKTOR);
}

/**
 * CSS (Critical Swim Speed) aus 2x400 m / 2x200 m — der Test, den 3.2 fuer
 * Triathlon nennt. CSS = (400 - 200) / (t400 - t200), also die Geschwindigkeit
 * der ZWEITEN 200 m, wenn man die Ermuedung der ersten herausrechnet.
 */
export function css(t400Sek: number, t200Sek: number): { mProSek: number; sekPro100: number } | null {
  const d = t400Sek - t200Sek;
  if (d <= 0) return null;
  const mProSek = 200 / d;
  return { mProSek, sekPro100: 100 / mProSek };
}

/* ── Watt (Rad) ───────────────────────────────────────────────────────── */

export const WATT_ZONEN = [
  { name: "Zone 1", rolle: "Erholung", desc: "aktive Erholung" },
  { name: "Zone 2", rolle: "Grundlage", desc: "die meisten Stunden" },
  { name: "Zone 3", rolle: "Tempo", desc: "zügig, selten das Ziel" },
  { name: "Zone 4", rolle: "Schwelle", desc: "um die FTP" },
  { name: "Zone 5", rolle: "VO2max", desc: "3-8 Minuten hart" },
  { name: "Zone 6", rolle: "Anaerob", desc: "30 Sek bis 2 Min" },
  { name: "Zone 7", rolle: "Neuromuskulär", desc: "Sprints" },
];

/**
 * Anstieg: Zeit fuer eine Steigung aus Leistung, Gewicht und Gefaelle.
 *
 * Physik, keine Trainingsregel: P = m g v (sin a + Crr cos a) + 0.5 rho CdA v^3.
 * Windstill, Standardwerte fuer Rollwiderstand und Stirnflaeche — eine
 * Naeherung, die auf einer 8-%-Rampe brauchbar ist und im Flachen zu grob.
 * Aufgeloest wird nach v per Newton-Iteration.
 */
export const ANSTIEG_KONSTANTEN = {
  g: 9.81,
  rho: 1.2,
  /** Bergauf sitzt man aufrecht: CdA in Kletterposition. */
  cda: 0.35,
  crr: { strasse: 0.004, mtb: 0.008 } as const,
} as const;

export type Anstieg = { sekunden: number; kmh: number; vam: number; wProKg: number };

export function anstieg(p: {
  watt: number;
  fahrerKg: number;
  radKg: number;
  steigungPct: number;
  laengeKm: number;
  untergrund: "strasse" | "mtb";
}): Anstieg | null {
  if (p.watt <= 0 || p.fahrerKg <= 0 || p.laengeKm <= 0) return null;
  const { g, rho, cda } = ANSTIEG_KONSTANTEN;
  const crr = ANSTIEG_KONSTANTEN.crr[p.untergrund];
  const m = p.fahrerKg + p.radKg;
  const a = Math.atan(p.steigungPct / 100);
  const roll = m * g * (Math.sin(a) + crr * Math.cos(a));
  // f(v) = roll*v + 0.5*rho*cda*v^3 - P = 0
  let v = 5;
  for (let i = 0; i < 40; i++) {
    const f = roll * v + 0.5 * rho * cda * v ** 3 - p.watt;
    const df = roll + 1.5 * rho * cda * v ** 2;
    const next = v - f / df;
    if (!Number.isFinite(next) || next <= 0) return null;
    if (Math.abs(next - v) < 1e-6) {
      v = next;
      break;
    }
    v = next;
  }
  const sekunden = (p.laengeKm * 1000) / v;
  const hoehe = p.laengeKm * 1000 * Math.sin(a);
  return {
    sekunden,
    kmh: v * 3.6,
    vam: sekunden > 0 ? (hoehe / sekunden) * 3600 : 0,
    wProKg: p.watt / p.fahrerKg,
  };
}

/* ── Session-RPE (5.3 / R-20 / 16.4.3) ────────────────────────────────── */

/**
 * 16.4.3: MX-Rennen zaehlen "mit hoeherem Multiplikator als Training
 * (Richtwert +20-30 %)". Gerechnet wird die Mitte, angezeigt die Spanne.
 */
export const MX_RENNEN_FAKTOR = { min: 1.2, mitte: 1.25, max: 1.3 } as const;

export type RpeEinheit = { rpe: number; minuten: number; rennen?: boolean };

/** Session-RPE nach Foster: RPE (1-10) mal Dauer in Minuten. */
export function sessionRpe(e: RpeEinheit): number {
  if (e.rpe < 1 || e.rpe > 10 || e.minuten <= 0) return 0;
  return Math.round(e.rpe * e.minuten * (e.rennen ? MX_RENNEN_FAKTOR.mitte : 1));
}

export function sessionRpeSumme(einheiten: RpeEinheit[]): number {
  return einheiten.reduce((s, e) => s + sessionRpe(e), 0);
}

export type Wochenlast = { wochenlast: number; monotonie: number | null; strain: number | null; tageMitLast: number };

/**
 * Sieben Tageslasten (Mo..So, in Session-RPE) -> Wochenlast, Monotonie und
 * Strain — dieselbe Rechnung wie unter Analyse (computeMonotonyStrain), damit
 * hier nicht eine zweite Fassung von Foster steht.
 */
export function wochenlast(tage: number[]): Wochenlast {
  const map = new Map<string, number>();
  // Beliebige, aber feste Tage: die Funktion braucht nur sieben aufeinander-
  // folgende Kalendertage, das Datum selbst ist ihr egal.
  const basis = Date.UTC(2026, 0, 12); // ein Montag
  for (let i = 0; i < 7; i++) {
    map.set(new Date(basis + i * 86400000).toISOString().slice(0, 10), Math.max(0, tage[i] ?? 0));
  }
  const r = computeMonotonyStrain(map, new Date(basis + 6 * 86400000).toISOString().slice(0, 10));
  return {
    wochenlast: r.weekLoad,
    monotonie: r.monotony,
    strain: r.strain,
    tageMitLast: tage.filter((t) => t > 0).length,
  };
}

/** Foster: Monotonie ueber 2 heisst "jeden Tag aehnlich viel" — dieselbe Schwelle wie unter Analyse. */
export const MONOTONIE_WARNUNG = 2;

/* ── Kraft ────────────────────────────────────────────────────────────── */

/**
 * 1RM-Schaetzung — "1RM-Proxy" ist der KPI fuer Fitness/Allgemein (4).
 * Epley: w (1 + r/30). Brzycki: w * 36 / (37 - r). Beide sind Naeherungen,
 * die ueber 10 Wiederholungen auseinanderlaufen; deshalb die Grenze.
 */
export const EIN_RM_MAX_WDH = 10;

export function einRm(gewicht: number, wdh: number): { epley: number; brzycki: number; mittel: number } | null {
  if (gewicht <= 0 || wdh < 1 || wdh > EIN_RM_MAX_WDH) return null;
  const epley = wdh === 1 ? gewicht : gewicht * (1 + wdh / 30);
  const brzycki = wdh === 1 ? gewicht : (gewicht * 36) / (37 - wdh);
  return { epley, brzycki, mittel: (epley + brzycki) / 2 };
}

/**
 * Last fuer eine Wiederholungszahl aus dem 1RM — die Umkehrung von Epley,
 * keine eigene Prozenttabelle. Die Bereiche kommen aus dem Dokument:
 * Maximalkraft 3-6 Wdh (8.1), Basis/Technik 6-8 Wdh (16.5.4).
 */
export function lastFuerWdh(einRmKg: number, wdh: number): number {
  return einRmKg / (1 + wdh / 30);
}

export const KRAFT_BEREICHE = [
  { name: "Maximalkraft", wdh: [3, 6] as const, quelle: "8.1: 3-6 Wdh @ 80-85 % 1RM, volle Pausen" },
  { name: "Basis / Technik", wdh: [6, 8] as const, quelle: "16.5.4: Basis-Block 6-8 Wdh" },
];

/* ── Wiederholte Sprints (Fussball, KPI "wiederholbare Sprintzeit") ─── */

export type Sprints = { beste: number; mittel: number; letzte: number; abfallPct: number; n: number };

/**
 * Prozentualer Leistungsabfall ueber eine Sprintserie:
 * (Summe der Zeiten / (beste Zeit x Anzahl) - 1) x 100. Null Prozent heisst,
 * jeder Sprint war so schnell wie der beste.
 */
export function sprintserie(zeitenSek: number[]): Sprints | null {
  const z = zeitenSek.filter((t) => Number.isFinite(t) && t > 0);
  if (z.length < 3) return null;
  const beste = Math.min(...z);
  const summe = z.reduce((s, t) => s + t, 0);
  return {
    beste,
    mittel: summe / z.length,
    letzte: z[z.length - 1],
    abfallPct: (summe / (beste * z.length) - 1) * 100,
    n: z.length,
  };
}

/* ── Hyrox (16.5.1 / 16.5.5) ──────────────────────────────────────────── */

export const HYROX_STATIONEN = [
  "SkiErg",
  "Sled Push",
  "Sled Pull",
  "Burpee Broad Jumps",
  "Rowing",
  "Farmers Carry",
  "Sandbag Lunges",
  "Wall Balls",
] as const;

/** 16.5.5: Run 1 bis Run 8 sollen innerhalb von 7 Sekunden liegen. */
export const HYROX_RUN_SPREIZUNG_ZIEL_SEK = 7;

export type HyroxDiagnose = {
  laufenSek: number;
  stationenSek: number;
  roxzoneSek: number;
  gesamtSek: number;
  laufAnteilPct: number;
  stationsAnteilPct: number;
  runSpreizungSek: number;
  langsamsteRun: number;
  schnellsteRun: number;
  /** Die drei Stationen, in denen am meisten Zeit liegt — absteigend. */
  groessteStationen: { name: string; sek: number }[];
  /** "Kraftplan mit Laufanteil" oder umgekehrt — 16.5.1 Punkt 2. */
  lesart: string;
};

export function hyroxDiagnose(runsSek: number[], stationenSek: number[], roxzoneSek: number): HyroxDiagnose | null {
  if (runsSek.length !== 8 || stationenSek.length !== 8) return null;
  if (runsSek.some((s) => !(s > 0)) || stationenSek.some((s) => !(s > 0)) || roxzoneSek < 0) return null;
  const laufenSek = runsSek.reduce((s, v) => s + v, 0);
  const stSek = stationenSek.reduce((s, v) => s + v, 0);
  const gesamtSek = laufenSek + stSek + roxzoneSek;
  const groessteStationen = HYROX_STATIONEN.map((name, i) => ({ name, sek: stationenSek[i] }))
    .sort((a, b) => b.sek - a.sek)
    .slice(0, 3);
  const laufAnteilPct = (laufenSek / gesamtSek) * 100;
  const stationsAnteilPct = (stSek / gesamtSek) * 100;
  // Ein reiner Anteil sagt noch nichts — bei der Mehrheit liegt das Laufen bei
  // 45-55 %. Erst ein deutliches Uebergewicht der Stationen macht aus dem Plan
  // einen "Kraftplan mit Laufanteil".
  const lesart =
    stationsAnteilPct > laufAnteilPct + 5
      ? "Die Zeit liegt in den Stationen: ein Kraftplan mit Laufanteil, nicht ein Laufplan mit Kraftanteil (16.5.1)."
      : laufAnteilPct > stationsAnteilPct + 5
        ? "Die Zeit liegt im Laufen: Laufumfang und Compromised Running zuerst, Stationen auf Erhaltungsdosis."
        : "Laufen und Stationen sind ausgeglichen — die Roxzone und die langsamste Station entscheiden.";
  return {
    laufenSek,
    stationenSek: stSek,
    roxzoneSek,
    gesamtSek,
    laufAnteilPct,
    stationsAnteilPct,
    runSpreizungSek: Math.max(...runsSek) - Math.min(...runsSek),
    langsamsteRun: runsSek.indexOf(Math.max(...runsSek)) + 1,
    schnellsteRun: runsSek.indexOf(Math.min(...runsSek)) + 1,
    groessteStationen,
    lesart,
  };
}

/**
 * 16.5.4, Ueber-Renngewicht-Prinzip: "Referenz Sled Push 170-180 kg bei 152 kg
 * Renngewicht" — das sind +12 bis +18 %. Der Rechner nennt den Abstand des
 * Trainingsgewichts zum Renngewicht und diesen Korridor.
 */
export const UEBER_RENNGEWICHT_PCT = { min: 12, max: 18 } as const;

export function ueberRenngewicht(trainingKg: number, rennKg: number): { pct: number; imKorridor: boolean } | null {
  if (trainingKg <= 0 || rennKg <= 0) return null;
  const pct = (trainingKg / rennKg - 1) * 100;
  return { pct, imKorridor: pct >= UEBER_RENNGEWICHT_PCT.min && pct <= UEBER_RENNGEWICHT_PCT.max };
}

/* ── Brick (15.4) ─────────────────────────────────────────────────────── */

/**
 * 15.4: "Radeinheiten in gleicher HF-/RPE-Zone mit ca. 50-70 % des
 * muskuloskelettalen Belastungsgewichts einer aequivalenten Laufeinheit
 * ansetzen" — ein Richtwert, ausdruecklich keine validierte Konstante.
 */
export const RAD_MSK_FAKTOR = { min: 0.5, max: 0.7 } as const;

export function brickLast(laufMin: number, radMin: number): { metabolischMin: number; mskMin: number; mskMax: number } {
  const l = Math.max(0, laufMin);
  const r = Math.max(0, radMin);
  return {
    metabolischMin: l + r,
    mskMin: l + r * RAD_MSK_FAKTOR.min,
    mskMax: l + r * RAD_MSK_FAKTOR.max,
  };
}

/* ── Segment-Trend (3.1) ──────────────────────────────────────────────── */

export function segmentTrend(referenzSek: number, neuSek: number, laengeKm: number | null) {
  if (referenzSek <= 0 || neuSek <= 0) return null;
  const pct = (neuSek / referenzSek - 1) * 100;
  return {
    pct,
    differenzSek: neuSek - referenzSek,
    kmhNeu: laengeKm && laengeKm > 0 ? (laengeKm / neuSek) * 3600 : null,
    kmhReferenz: laengeKm && laengeKm > 0 ? (laengeKm / referenzSek) * 3600 : null,
  };
}

/* ── Energie (6.5, lib/tdee.ts) ───────────────────────────────────────── */

export type EnergieArt = "laufen" | "rad" | "schwimmen" | "kraft" | "zirkel" | "fussball" | "ski" | "mx" | "allgemein";

/** MET je Art — Laufen und Rad aus dem Tempo, der Rest aus derselben Tabelle wie der Tagesbedarf. */
export function metFuer(art: EnergieArt, kmh: number | null): number {
  if (art === "laufen" && kmh && kmh >= 3 && kmh <= 25) return metLaufen(kmh);
  if (art === "rad" && kmh && kmh >= 5 && kmh <= 70) return metRad(kmh);
  const text: Record<EnergieArt, string> = {
    laufen: "lauf",
    rad: "rad",
    schwimmen: "schwimm",
    kraft: "kraft",
    zirkel: "zirkel",
    fussball: "fussball",
    ski: "langlauf",
    mx: "motocross",
    allgemein: "",
  };
  const p = metPauschal(text[art]);
  if (p != null) return p;
  if (art === "laufen") return 8.5;
  if (art === "rad") return 8;
  return 6;
}

/**
 * Energieumsatz einer Einheit. "gesamt" ist MET x kg x h; "ueberRuhe" zieht
 * den Ruheumsatz derselben Zeit ab (MET - 1) — das ist der Wert, den 6.5 dem
 * Training zurechnet, sonst zaehlt die Stunde doppelt.
 */
export function energie(met: number, gewichtKg: number, minuten: number): { gesamt: number; ueberRuhe: number } {
  const h = minuten / 60;
  return {
    gesamt: Math.round(met * gewichtKg * h),
    ueberRuhe: Math.round(Math.max(0, met - 1) * gewichtKg * h),
  };
}

/* ── Katalog ──────────────────────────────────────────────────────────── */

export const WERKZEUGE = {
  pace: "Pace",
  hfZonen: "Herzfrequenz-Zonen",
  prognose: "Prognose",
  feldtest: "Feldtest auswerten",
  steigung: "Steigungs-Pace",
  wattZonen: "Watt-Zonen",
  anstieg: "Anstieg und Watt je Kilo",
  segment: "Segment-Trend",
  brick: "Rad und Laufen zusammen",
  sessionRpe: "Belastung einer Einheit",
  wochenlast: "Wochenlast",
  einRm: "1RM und Trainingslasten",
  sprints: "Wiederholte Sprints",
  hyroxSplits: "Renn-Splits",
  hyroxGewichte: "Renngewichte",
  fluessigkeit: "Flüssigkeit",
  energie: "Energieumsatz",
} as const;

export type WerkzeugId = keyof typeof WERKZEUGE;

/**
 * Welche Rechner eine Sportart bekommt. Reihenfolge = Reihenfolge auf der
 * Seite: das Sportartspezifische zuerst, Koerper (Fluessigkeit, Energie)
 * zuletzt, weil es fuer alle gleich ist.
 */
export const WERKZEUGE_JE_SPORT: Record<Sport, WerkzeugId[]> = {
  laufsport: ["pace", "hfZonen", "feldtest", "prognose", "steigung", "brick", "fluessigkeit", "energie"],
  radsport: ["wattZonen", "hfZonen", "feldtest", "anstieg", "segment", "fluessigkeit", "energie"],
  mtb: ["wattZonen", "hfZonen", "feldtest", "anstieg", "segment", "fluessigkeit", "energie"],
  triathlon: ["feldtest", "pace", "wattZonen", "hfZonen", "prognose", "steigung", "anstieg", "brick", "fluessigkeit", "energie"],
  hyrox: ["hyroxSplits", "hyroxGewichte", "pace", "hfZonen", "feldtest", "sessionRpe", "wochenlast", "einRm", "fluessigkeit", "energie"],
  fitness: ["einRm", "sessionRpe", "wochenlast", "hfZonen", "fluessigkeit", "energie"],
  fussball: ["sessionRpe", "wochenlast", "sprints", "hfZonen", "feldtest", "fluessigkeit", "energie"],
  mx: ["sessionRpe", "wochenlast", "hfZonen", "wattZonen", "fluessigkeit", "energie"],
  ski: ["pace", "hfZonen", "feldtest", "sessionRpe", "fluessigkeit", "energie"],
};

export const MIN_WERKZEUGE_JE_SPORT = 4;
