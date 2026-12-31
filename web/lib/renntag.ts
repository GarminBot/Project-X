// Der Renntag: wieviel Einlaufen, und was davon auf die Uhr gehoert (R-155, 26.12.2026).
//
// Anlass war Fynns Stauseelauf am 31.12.2026. Im Plan standen «12 Min locker einlaufen, 2-3 Steigerungen»
// und 50 Min fuer den Tag. Die Uhr haette daraus 12 Min Einlaufen, 35 Min «Locker» und zwei Steigerungen
// gemacht: die Schritte fuellen sonst immer die ganze Dauer, und die ganze Dauer ist hier das Rennen.
//
// Entschieden mit Fynn:
// - Im Plan steht am Renntag EINE Zeile, das Rennen, mit dem Einlaufen in seinem Text.
// - Auf der Uhr steht am Renntag EIN Training, nie zwei: das Einlaufen. Das Rennen startet der Athlet als
//   eigene Aktivitaet, so bleibt die Rennzeit sauber.
// - Je Rennen kann er es dem Coach anders sagen: nur das Rennen mit Zielpace, alles in einem, oder nichts.
//   Die Wahl steht am Rennen (races.wettkampf_daten.renntag), nicht im Plan.
//
// Rein, ohne Datenbank.

import type { WatchPlan, WatchSingleStep, WatchStep, WettkampfDaten, WettkampfEckdaten } from "@/db/schema";
import { zuHuegeligFuerTempo } from "./execution";
import type { Level } from "./framework";
import { hyroxStationen, type HyroxDivision } from "./hyrox";
import { istPflichttermin } from "./pflichttermin";
import { sportFamilie } from "./sportFamilie";
import { bejaht, gleichLang, rx } from "./uhr/bauplanLesen";
import { AUF, AUS } from "./uhr/bauplanRollen";
import { shiftIsoDate } from "./time";
import { rennstrecke, rennzielSek, zieltempoDerNotiz, type Zielrennen } from "./zielleiter";

export type RennArt = "lauf" | "rad" | "mtb" | "triathlon" | "hyrox" | "langlauf" | "mx" | "fussball" | "sonst";
export type UhrWahl = "einlaufen" | "zielpace" | "ganz" | "nichts";
export const UHR_WAHLEN: readonly UhrWahl[] = ["einlaufen", "zielpace", "ganz", "nichts"];

export type RenntagRennen = {
  name: string;
  date: string;
  /** Nur bei einem mehrtaegigen Rennen, aus einem Kalender uebernommen. */
  endDate?: string | null;
  sport?: string | null;
  note?: string | null;
  kind?: string | null;
  priority?: string | null;
  cancelledAt?: Date | string | null;
  eckdaten?: WettkampfEckdaten | null;
  course?: { distanzM: number; hatHoehen?: boolean; hmAuf?: number | null } | null;
  wettkampfDaten?: WettkampfDaten | null;
};

/** Was die Rechnung ueber den Athleten braucht. */
export type RenntagAthlet = {
  level?: Level | string | null;
  /** Hauptsportart: gilt, wenn am Rennen keine steht. */
  sport?: string | null;
  sex?: string | null;
  hyroxDivision?: HyroxDivision;
  /** Sein Zieltext: nennt das Rennen keine Zielzeit, gilt die von dort, wenn es dieselbe Strecke ist. */
  goal?: string | null;
};

/** Die Angaben aus dem Profil (getAthleteProfile). */
export const renntagAthlet = (p: { level?: string | null; sport?: string | null; sex?: string | null; goal?: string | null; performanceSettings?: { hyroxDivision?: HyroxDivision } | null }): RenntagAthlet => ({
  level: p.level,
  sport: p.sport,
  sex: p.sex,
  hyroxDivision: p.performanceSettings?.hyroxDivision,
  goal: p.goal,
});

// ── Welches Rennen ist es ───────────────────────────────────────────────────

const NACH_SPORT: Record<string, RennArt> = {
  laufsport: "lauf",
  // Fitness hat keine eigene Rennform: gestartet wird meist an einem Lauf.
  fitness: "lauf",
  radsport: "rad",
  mtb: "mtb",
  triathlon: "triathlon",
  hyrox: "hyrox",
  ski: "langlauf",
  mx: "mx",
  fussball: "fussball",
};

/** Ein Durchgang einer Serie ist kein Laufrennen: im Motocross «SM Lauf 3», auf dem Velo «Bike Cup, 3. Lauf». */
const ohneDurchgang = (name: string, sport: string): string =>
  sport === "mx"
    ? name.replace(/(?<![a-zäöüß])(?:wertungs)?l(?:auf|äufe)(?![a-zäöüß])/g, " ")
    : sport === "radsport" || sport === "mtb"
      ? name.replace(/(?<![a-zäöüß\d])(?:\d{1,2}\.\s*lauf|lauf\s*\d{1,2})(?![a-zäöüß\d])/g, " ")
      : name;

/**
 * Die Art des Rennens. Der Name geht vor: ohne Angabe steht am Eintrag die Hauptsportart, und dann
 * hiesse der Silvesterlauf eines Triathleten «Triathlon». Nur im Langlauf nicht, dort heissen die Rennen selbst «…lauf».
 */
export function rennArt(r: { name: string; sport?: string | null }, hauptsport?: string | null): RennArt {
  const sport = r.sport || hauptsport || "";
  const name = ohneDurchgang(r.name.toLowerCase(), sport);
  if (/hyrox/.test(name)) return "hyrox";
  if (/triathlon|duathlon|aquathlon|swimrun|ironman|70\.3/.test(name)) return "triathlon";
  if (/crossfit|throwdown|powerlifting|dreikampf|gewichtheb|strongman/.test(name)) return "sonst";
  if (sport === "ski") return "langlauf";
  const familie = sportFamilie(name);
  if (familie === "lauf") return "lauf";
  if (familie === "rad") return sport === "mtb" || /mtb|mountain|bike-?marathon/.test(name) ? "mtb" : "rad";
  if (familie === "ski") return "langlauf";
  if (familie === "fussball") return "fussball";
  if (familie === "schwimmen") return "sonst";
  // «Enduro» ist auch ein Mountainbike-Rennen.
  if (familie === "mx" && sport !== "mtb") return "mx";
  if (/marathon/.test(name) && sport !== "radsport" && sport !== "mtb") return "lauf";
  return NACH_SPORT[sport] ?? "sonst";
}

/** Ist dieser Eintrag ein Rennen, das stattfindet? Lager, Serienmarker und Pflichttermine sind keines. */
export function istRennen(r: { kind?: string | null; cancelledAt?: Date | string | null }): boolean {
  return !r.cancelledAt && r.kind !== "trainingslager" && r.kind !== "rennserie" && !istPflichttermin(r);
}

function kmAusText(text: string | null | undefined): number | null {
  if (!text) return null;
  // «15 km/h» ist keine Strecke, «4:00/km» auch nicht.
  const zahl = /(?<![\d.,:/])(\d{1,3}(?:[.,]\d{1,3})?)\s?-?\s?(?:km|k)(?![a-zäöüß/])/i.exec(text)?.[1];
  if (zahl) {
    const n = Number(zahl.replace(",", "."));
    if (n >= 1) return n;
  }
  if (/halb-?\s?marathon|half\s?marathon/i.test(text)) return 21.1;
  if (/marathon/i.test(text)) return 42.2;
  return null;
}

/** Die Renndistanz: Eckdaten, dann die Streckendatei, dann was im Namen oder in der Notiz steht. */
export function rennKm(r: Pick<RenntagRennen, "name" | "note" | "eckdaten" | "course">): number | null {
  const eck = r.eckdaten?.distanzKm;
  if (eck && eck > 0) return eck;
  if (r.course && r.course.distanzM > 0) return Math.round(r.course.distanzM / 10) / 100;
  return kmAusText(r.name) ?? kmAusText(r.note);
}

/** Zu viele Hoehenmeter fuer eine Pace (dieselbe Grenze wie beim Auswerten), oder ein Berg- oder Traillauf dem Namen nach. */
export function istHuegelig(r: Pick<RenntagRennen, "name" | "note" | "eckdaten" | "course">): boolean {
  if (/trail|berglauf|bergmarathon|vertical|sky-?race/i.test(r.name)) return true;
  const hm = r.eckdaten?.hmAuf ?? (r.course?.hatHoehen ? r.course.hmAuf : null);
  const km = rennKm(r);
  return km != null && zuHuegeligFuerTempo(hm, km);
}

// ── Das Aufwaermen ──────────────────────────────────────────────────────────

export type Aufwaermen = {
  art: RennArt;
  /** Locker, ohne die Steigerungen danach. 0 heisst: kein eigenes Einlaufen. */
  minuten: number;
  /** Kurze Steigerungen (Lauf) oder Antritte (Rad). */
  steigerungen: number;
  /** So steht es im Plan. Leer, wenn wir dazu nichts sagen (beim Fussball macht es das Team). */
  satz: string;
  /** Womit die Uhr es aufzeichnet, auch wo die Regel keines vorsieht: steht im Plan doch eines, kommt es dorthin. null: nie auf der Uhr. */
  uhr: "running" | "cycling" | null;
};

const STEIGERUNG_SEK = 20;
const PAUSE_MIN = 1;
/** So lange vor dem Start ist man fertig. */
export const FERTIG_VOR_START_MIN = 10;

type JeLevel = Record<Level, readonly [minuten: number, steigerungen: number]>;

// Je kuerzer das Rennen, desto laenger das Einlaufen (R-155): kurze Rennen beginnen schnell, im Marathon sind die ersten Kilometer das Einlaufen.
const LAUF: readonly { bisKm: number; je: JeLevel }[] = [
  { bisKm: 7, je: { einsteiger: [10, 3], amateur: [15, 4], elite: [20, 5] } },
  { bisKm: 12, je: { einsteiger: [10, 2], amateur: [12, 3], elite: [15, 4] } },
  { bisKm: 30, je: { einsteiger: [10, 0], amateur: [10, 2], elite: [15, 3] } },
  { bisKm: Infinity, je: { einsteiger: [0, 0], amateur: [0, 0], elite: [10, 0] } },
];
const RAD_KURZ: JeLevel = { einsteiger: [18, 2], amateur: [20, 3], elite: [25, 3] };
const LANGLAUF: JeLevel = { einsteiger: [15, 0], amateur: [15, 3], elite: [20, 3] };

const levelVon = (l: RenntagAthlet["level"]): Level => (l === "einsteiger" || l === "elite" ? l : "amateur");

const laufSatz = (min: number, n: number): string =>
  n > 0 ? `${min} Min locker einlaufen, dann ${n} Steigerungen über ${STEIGERUNG_SEK} Sek mit ${PAUSE_MIN} Min Trabpause.` : `${min} Min locker einlaufen.`;
const radSatz = (min: number, n: number): string => `${min} Min locker einfahren, dann ${n} Antritte über ${STEIGERUNG_SEK} Sek mit ${PAUSE_MIN} Min locker dazwischen.`;

function triathlonLaenge(r: RenntagRennen): "kurz" | "mittel" | "lang" {
  for (const text of [r.name, r.note ?? ""]) {
    const t = text.toLowerCase();
    if (/70\.3|halb-?distanz|mittel-?distanz|half/.test(t)) return "mittel";
    if (/sprint|olymp|kurz-?distanz|volks/.test(t)) return "kurz";
    if (/ironman|lang-?distanz|140\.6/.test(t)) return "lang";
  }
  const km = rennKm(r) ?? 0;
  return km >= 180 ? "lang" : km >= 80 ? "mittel" : "kurz";
}

/** Das Aufwaermen vor diesem Rennen: Minuten, Steigerungen und der Satz fuer den Plan. */
export function aufwaermen(r: RenntagRennen, athlet: RenntagAthlet = {}): Aufwaermen {
  const art = rennArt(r, athlet.sport);
  const level = levelVon(athlet.level);
  const name = r.name.toLowerCase();
  const km = rennKm(r);
  const fertig = `Rund ${FERTIG_VOR_START_MIN} Min vor dem Start fertig sein.`;
  const nichts = (satz: string, uhr: Aufwaermen["uhr"] = null): Aufwaermen => ({ art, minuten: 0, steigerungen: 0, satz, uhr });
  const mit = (minuten: number, steigerungen: number, satz: string, uhr: Aufwaermen["uhr"]): Aufwaermen => ({ art, minuten, steigerungen, satz: `${satz} ${fertig}`, uhr });

  switch (art) {
    case "lauf": {
      const laenge = /ultra|backyard/.test(name) ? Infinity : (km ?? 10);
      const [min, n] = LAUF.find((z) => laenge <= z.bisKm)!.je[level];
      return min ? mit(min, n, laufSatz(min, n), "running") : nichts("Kein eigenes Einlaufen: die ersten 1–2 km ruhig anlaufen.", "running");
    }
    case "rad": {
      const kurz = /zeitfahren|kriterium|criterium|\bcrit\b|\btt\b|bergrennen/.test(name);
      const lang = /marathon|gran\s?fondo|brevet|rundfahrt|cyclo-?sportive|etape/.test(name) || (km ?? 0) > 60;
      if (lang && !kurz) return nichts("Kein eigenes Einfahren: die erste Viertelstunde ruhig fahren.", "cycling");
      const [min, n] = RAD_KURZ[level];
      return mit(min, n, radSatz(min, n), "cycling");
    }
    case "mtb": {
      if (/marathon|epic|grand raid|transalp/.test(name) || (km ?? 0) > 40) return nichts("Kein eigenes Einfahren: die erste Viertelstunde ruhig fahren.", "cycling");
      return mit(15, 3, radSatz(15, 3), "cycling");
    }
    case "triathlon": {
      const laenge = triathlonLaenge(r);
      if (laenge === "lang") return nichts("Kein Einlaufen: Schultern und Hüften mobilisieren, das Schwimmen ruhig beginnen.", "running");
      return laenge === "mittel" ? mit(10, 0, laufSatz(10, 0), "running") : mit(12, 3, laufSatz(12, 3), "running");
    }
    case "hyrox":
      return mit(10, 0, "10 Min locker einlaufen, dann Hüften und Schultern mobilisieren, einige Wiederholungen an den Stationen und 3 kurze Stösse am SkiErg.", "running");
    case "langlauf": {
      if (/marathon|lopp?et|marcialonga/.test(name) || (km ?? 0) >= 40) return mit(10, 0, "10 Min locker einlaufen.", null);
      const [min, n] = LANGLAUF[level];
      return mit(min, n, n > 0 ? `${min} Min locker einlaufen, dann ${n} kurze Steigerungen.` : `${min} Min locker einlaufen.`, null);
    }
    case "mx":
      return { art, minuten: 10, steigerungen: 0, satz: "Vor jedem Lauf 10 Min auf Velo oder Rudergerät aufwärmen, darin 3-mal 30 Sek zügig.", uhr: null };
    default:
      return nichts("");
  }
}

/** Wie lange das Aufwaermen insgesamt dauert, samt Steigerungen. */
export const aufwaermDauer = (a: { minuten: number; steigerungen: number }): number => Math.round(a.minuten + a.steigerungen * (STEIGERUNG_SEK / 60 + PAUSE_MIN));

// ── Das Einlaufen, wie es im Plantext steht ─────────────────────────────────

const ZAHLWORT: Record<string, number> = { eine: 1, ein: 1, zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6 };
const REIZ = rx("steigerung|strides|antritt|beschleunigung|sprint");
const OHNE = rx("(?<![a-z])(?:kein(?:e[nmrs]?)?|ohne)\\s+(?:[a-z]+\\s+){0,2}(?:einlauf|einroll|einfahr|aufwärm|warm-?\\s?up)");

/** «Die ersten 2 km ruhig anlaufen» ist am Renntag der Beginn des Rennens, nicht das Aufwaermen davor. */
const ohneRennbeginn = (text: string | null | undefined): string => gleichLang(text ?? "").replace(/(?<![a-z])an(?:zu)?(?:lauf|roll)en(?![a-z])/g, (m) => " ".repeat(m.length));

export type EinlaufText = {
  /** null: es steht da, aber ohne Minuten. */
  minuten: number | null;
  steigerungen: number;
  sekunden: number | null;
  meter: number | null;
};

/**
 * Das Einlaufen aus der Beschreibung. Was der Athlet im Plan liest, steht auch auf der Uhr: hat der Coach
 * ihm 20 Min hingeschrieben, sind es 20. null, wenn davon nichts dasteht. Bei einer Spanne gilt die obere Zahl.
 */
export function einlaufenAusText(detail: string | null | undefined): EinlaufText | null {
  const roh = ohneRennbeginn(detail);
  if (OHNE.test(roh)) return { minuten: 0, steigerungen: 0, sekunden: null, meter: null };
  // «12 Min. locker»: der Punkt der Abkuerzung trennt keinen Satz, der Umbruch nach «Aufwaermen:» auch nicht.
  const saetze = bejaht(roh.replace(/(?<![a-z])(min|sek|ca|std|bzw)\./g, "$1 ").replace(/:\s*\n/g, ": ")).split(/\.(?!\d)|[;\n]/);
  const i = saetze.findIndex((s) => AUF.test(s));
  if (i < 0) return null;

  const wort = AUF.exec(saetze[i])!.index;
  let minuten: number | null = null;
  let naechste = Infinity;
  // Die Zahl, die dem Wort am naechsten steht, ausser «30 Min vor dem Start» und «3x1 Min».
  for (const m of saetze[i].matchAll(/(?<![\dx,.:]|x\s)(\d{1,2})(?:\s*(?:-|bis)\s*(\d{1,2}))?\s*min(?:uten)?(?![a-z])(?!\s*(?:vor|davor|vorher))/g)) {
    const abstand = Math.abs(m.index - wort);
    if (abstand < naechste) [minuten, naechste] = [Number(m[2] ?? m[1]), abstand];
  }

  const rest = `${saetze[i]} . ${saetze[i + 1] ?? ""}`;
  const reiz = REIZ.exec(rest);
  if (!reiz) return { minuten, steigerungen: 0, sekunden: null, meter: null };
  const davor = rest.slice(0, reiz.index);
  const danach = rest.slice(reiz.index);
  const anzahl =
    /(?<![\d:])(\d{1,2})(?:\s*(?:-|bis)\s*(\d{1,2}))?\s*(?:x|mal)?\s*(?:\d{1,3}(?:\s*-\s*\d{1,3})?\s*(?:s|sek(?:unden)?|m|meter)\s+)?(?:[a-z-]+\s+){0,2}$/.exec(davor) ??
    /^[a-z-]+\s*\(?\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*x/.exec(danach);
  const alsWort = /(?<![a-z])(eine?(?!\s+paar)|zwei|drei|vier|funf|fuenf|sechs)\s+(?:[a-z-]+\s+){0,2}$/.exec(davor)?.[1];
  const n = anzahl ? Number(anzahl[2] ?? anzahl[1]) : alsWort ? ZAHLWORT[alsWort] : 3;
  const mass =
    /(\d{1,3})\s*(s|sek(?:unden)?|m|meter)\s+(?:[a-z-]+\s+){0,2}$/.exec(davor) ?? /^[a-z-]+\s*(?:\(|uber|a|von|je|zu|mit)?\s*(?:je\s+)?(?:\d{1,2}\s*x\s*)?(\d{1,3})(?:\s*-\s*\d{1,3})?\s*(s|sek(?:unden)?|m|meter)(?![a-z])/.exec(danach);
  const wert = mass ? Number(mass[1]) : null;
  const inMetern = mass ? /^m/.test(mass[2]) : false;
  return { minuten, steigerungen: n >= 1 && n <= 10 ? n : 3, sekunden: wert && !inMetern ? wert : null, meter: wert && inMetern ? wert : null };
}

/** Nennt der Text das Aufwaermen schon, auch als «kein eigenes Einlaufen»? */
export const nenntEinlaufen = (detail: string | null | undefined): boolean => AUF.test(ohneRennbeginn(detail));
export const nenntAuslaufen = (text: string | null | undefined): boolean => AUS.test(gleichLang(text ?? ""));

// ── Zielpace und Startzeit ──────────────────────────────────────────────────

/** Ein Band in Sekunden je Kilometer; `vonSek` ist das schnellere Ende. */
export type Paceband = { vonSek: number; bisSek: number };

/** Schneller als 2:30 oder langsamer als 9:00 je Kilometer ist keine Renn-Pace, sondern ein Lesefehler. */
const PACE_MOEGLICH = (sek: number): boolean => sek >= 150 && sek <= 540;
const BAND = 0.02;

const auf5 = (n: number): number => Math.round(n / 5) * 5;
const minSek = (sek: number): string => `${Math.floor(sek / 60)}:${String(Math.round(sek % 60)).padStart(2, "0")}`;
export const paceText = (p: Paceband): string => (p.vonSek === p.bisSek ? `${minSek(p.vonSek)}/km` : `${minSek(p.vonSek)}–${minSek(p.bisSek)}/km`);

/** Zwei Prozent um die Zielpace: enger meldet sich die Uhr dauernd, weil das GPS schwankt. */
export const bandUm = (sek: number): Paceband => ({ vonSek: auf5(sek * (1 - BAND)), bisSek: auf5(sek * (1 + BAND)) });

/** «4:00», «4:00/km», «3:55-4:05». */
export function lesePace(text: string): Paceband | null {
  const m = /(\d{1,2}):([0-5]\d)(?:\s*(?:[-–]|bis)\s*(\d{1,2}):([0-5]\d))?/.exec(text);
  if (!m) return null;
  const a = Number(m[1]) * 60 + Number(m[2]);
  if (!PACE_MOEGLICH(a)) return null;
  if (!m[3]) return bandUm(a);
  const b = Number(m[3]) * 60 + Number(m[4]);
  return PACE_MOEGLICH(b) ? { vonSek: Math.min(a, b), bisSek: Math.max(a, b) } : null;
}

/** Der letzte Tag eines mehrtaegigen Rennens. null: es dauert einen Tag. */
export const letzterRenntag = (r: Pick<RenntagRennen, "date" | "endDate">): string | null => (r.endDate && r.endDate > r.date ? r.endDate : null);

/** Ein Laufrennen, wie lib/zielleiter.ts es liest: dort zaehlt die Sportart am Eintrag, hier der Name (rennArt). */
export const alsLaufrennen = (r: RenntagRennen): Zielrennen => ({
  ...r,
  sport: "laufsport",
  kind: null,
  course: r.course ? { distanzM: r.course.distanzM, hmAuf: r.course.hmAuf ?? null } : null,
});

/**
 * Die Zielpace, die am Rennen steht, nur beim Laufen. Gelesen wird sie wie fuer die Renneinteilung im Gespraech
 * (lib/zielleiter.ts): die Notiz, sonst sein Zieltext ueber dieselbe Strecke. Mit einer zweiten Leseart staende auf
 * der Uhr eine andere Pace, als der Coach ihm nennt. Das Zeitbudget gilt nur, wo beides fehlt.
 */
export function paceAusRennen(r: RenntagRennen, athlet: RenntagAthlet = {}): number | null {
  if (rennArt(r, athlet.sport) !== "lauf") return null;
  const rennen = alsLaufrennen(r);
  const strecke = rennstrecke(rennen);
  const sek = strecke && (rennzielSek(rennen, strecke, athlet.goal) ?? r.wettkampfDaten?.zeitbudget?.zielSek);
  const pace = strecke && sek ? sek / strecke.km : zieltempoDerNotiz(r.note);
  return pace && PACE_MOEGLICH(pace) ? Math.round(pace) : null;
}

/** Die Zielpace fuer die Uhr: die er eigens dafuer genannt hat, sonst die vom Rennen. */
export function zielband(r: RenntagRennen, athlet: RenntagAthlet = {}): Paceband | null {
  const genannt = r.wettkampfDaten?.renntag?.zielPace;
  if (genannt) return genannt;
  const pace = paceAusRennen(r, athlet);
  return pace ? bandUm(pace) : null;
}

/** Braucht diese Wahl eine Zielpace? «Alles in einem» nur beim Laufen, im HYROX ist es eine Liste. */
export const brauchtPace = (wahl: string | null | undefined, r: RenntagRennen, athlet: RenntagAthlet = {}): boolean =>
  wahl === "zielpace" || (wahl === "ganz" && rennArt(r, athlet.sport) === "lauf");

/** «11:20», «11.20», «11 Uhr»: als «HH:MM», sonst null. */
export function leseStartzeit(text: string): string | null {
  const m = /^\s*(\d{1,2})(?:[:.]([0-5]\d))?\s*(?:uhr)?\s*$/i.exec(text);
  if (!m || Number(m[1]) > 23) return null;
  return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** Die Startzeit: was er dem Coach gesagt hat, sonst «Start 11:20» in der Notiz am Rennen. Vor fuenf Uhr ist es eine Pace. */
export function rennStart(r: Pick<RenntagRennen, "note" | "wettkampfDaten">): string | null {
  const gesagt = r.wettkampfDaten?.renntag?.startzeit;
  if (gesagt) return gesagt;
  const m = /(?<![a-zäöüß])(?:start(?:zeit|schuss)?|anpfiff|kick-?off)(?:\s+(?:ist|um|ab|ca\.?|gegen))*\s*:?\s*(\d{1,2}[:.][0-5]\d(?![\d:.]|\s*(?:\/|min|pro|je))|\d{1,2}(?=\s*uhr))/i.exec(r.note ?? "");
  const zeit = m && leseStartzeit(m[1]);
  return zeit && zeit >= "05:00" ? zeit : null;
}

/** Ab hier lohnt sich die Frage nach der Startzeit: der Zeitplan steht, und es bleibt Zeit, den Tag zu planen. */
export const STARTZEIT_TAGE_VORHER = 4;

/** Fehlt bei einem Rennen der naechsten Tage die Startzeit? Beim Spiel sagt das Team, wann es losgeht. */
export function startzeitOffen(r: RenntagRennen, heute: string, athlet: RenntagAthlet = {}): boolean {
  if (!istRennen(r) || r.date < heute || r.date > shiftIsoDate(heute, STARTZEIT_TAGE_VORHER) || rennStart(r)) return false;
  const art = rennArt(r, athlet.sport);
  return art !== "fussball" && art !== "sonst";
}

/** Wann das Einlaufen beginnt, auf fuenf Minuten abgerundet. null vor Mitternacht. */
export function einlaufenAb(startzeit: string, dauerMin: number): string | null {
  const [h, m] = startzeit.split(":").map(Number);
  const ab = Math.floor((h * 60 + m - FERTIG_VOR_START_MIN - dauerMin) / 5) * 5;
  return ab >= 0 ? `${String(Math.floor(ab / 60)).padStart(2, "0")}:${String(ab % 60).padStart(2, "0")}` : null;
}

// ── Was auf die Uhr kommt ───────────────────────────────────────────────────

/** Welche Wahl es bei diesem Rennen gibt. */
export function moeglicheWahl(r: RenntagRennen, athlet: RenntagAthlet = {}): UhrWahl[] {
  const auf = aufwaermen(r, athlet);
  if (auf.art === "lauf") return istHuegelig(r) ? ["einlaufen", "nichts"] : [...UHR_WAHLEN];
  if (auf.art === "hyrox") return ["einlaufen", "ganz", "nichts"];
  return auf.uhr ? ["einlaufen", "nichts"] : ["nichts"];
}

/** Was fuer dieses Rennen gilt: seine Wahl, sonst das Einlaufen. Eine Wahl, die hier nicht (mehr) geht, zaehlt nicht. */
export function geltendeWahl(r: RenntagRennen, athlet: RenntagAthlet = {}): UhrWahl {
  const moeglich = moeglicheWahl(r, athlet);
  const wahl = r.wettkampfDaten?.renntag?.uhr;
  if (wahl && moeglich.includes(wahl) && (!brauchtPace(wahl, r, athlet) || zielband(r, athlet))) return wahl;
  return moeglich[0];
}

export type RenntagUhr = { auf: true; plan: WatchPlan } | { auf: false; grund: string };

type Zeile = { title: string; detail?: string | null };

function einlaufSchritte(auf: Aufwaermen, text: EinlaufText | null): WatchStep[] {
  const rad = auf.uhr === "cycling";
  const minuten = text?.minuten ?? auf.minuten;
  if (minuten <= 0) return [];
  const n = text ? text.steigerungen : auf.steigerungen;
  const steps: WatchStep[] = [{ kind: "single", stepType: "warmup", description: rad ? "Locker einfahren" : "Locker einlaufen", durationMinutes: minuten }];
  if (n <= 0) return steps;
  const runde: WatchSingleStep[] = [
    {
      kind: "single",
      stepType: "interval",
      description: rad ? "Antritt" : "Steigerung",
      ...(text?.meter ? { distanceMeters: text.meter } : { durationMinutes: (text?.sekunden ?? STEIGERUNG_SEK) / 60 }),
    },
    { kind: "single", stepType: "recovery", description: rad ? "Locker rollen" : "Locker traben", durationMinutes: PAUSE_MIN },
  ];
  return [...steps, ...(n === 1 ? runde : [{ kind: "repeat" as const, description: rad ? "Antritte" : "Steigerungen", iterations: n, steps: runde }])];
}

/**
 * Das Rennen als ein Schritt, der erst mit der Stopptaste endet: mit der Renndistanz als Mass waere er zu frueh
 * fertig, das GPS misst mehr als die vermessene Strecke. Fuer Geraete ohne offene Schritte steht fuenf Prozent mehr da.
 */
function rennSchritt(r: RenntagRennen, pace: Paceband): WatchSingleStep {
  const km = rennKm(r);
  return {
    kind: "single",
    stepType: "interval",
    description: "Rennen",
    offen: true,
    ...(km ? { distanceMeters: Math.ceil(km * 10.5) * 100 } : {}),
    target: { type: "pace", min: pace.vonSek / 60, max: pace.bisSek / 60 },
  };
}

/** Zwischen Einlaufen und Rennen. Kann das Geraet keinen offenen Schritt, wartet es hoechstens eine halbe Stunde; die Lap-Taste geht auch dort. */
const WARTEN: WatchSingleStep = { kind: "single", stepType: "rest", description: "Lap-Taste beim Startschuss", offen: true, durationMinutes: 30 };

/** Ein Teil des HYROX-Rennens, weiter mit der Lap-Taste. */
const teil = (uebung: string, menge: string, trenner = " "): WatchSingleStep => ({ kind: "single", stepType: "interval", description: `${uebung}${trenner}${menge}`, uebung, offen: true });

/** Steht die Distanz nicht am Rennen, dann oft im Titel der Planzeile («Stauseelauf 7.53 km»). */
export function mitDistanz(r: RenntagRennen, titel: string): RenntagRennen {
  const km = rennKm(r) == null ? kmAusText(titel) : null;
  return km ? { ...r, course: { distanzM: km * 1000 } } : r;
}

/** Der Uhr-Plan fuer einen Renntag, oder warum an diesem Tag nichts auf die Uhr gehoert. */
export function renntagUhr(rennen: RenntagRennen, zeile: Zeile, athlet: RenntagAthlet = {}): RenntagUhr {
  const r = mitDistanz(rennen, zeile.title);
  const auf = aufwaermen(r, athlet);
  const wahl = geltendeWahl(r, athlet);
  const rahmen = { quelle: "code" as const, nurRahmen: true as const };
  if (wahl === "nichts") {
    return {
      auf: false,
      grund:
        auf.uhr || moeglicheWahl(r, athlet).length > 1
          ? "Für dieses Rennen soll nichts auf die Uhr, so hast du es mit dem Coach abgemacht."
          : "An diesem Wettkampftag gehört kein Training auf die Uhr. Was du davor machst, steht im Text.",
    };
  }
  const vorher = einlaufMinuten(r, zeile.detail, athlet) > 0 ? " Das Einlaufen machst du vorher ohne Programm." : "";
  if (wahl === "ganz" && auf.art === "hyrox") {
    const steps = hyroxStationen({ sex: athlet.sex, division: athlet.hyroxDivision }).flatMap((s, i): WatchStep[] => [teil(`Lauf ${i + 1} von 8`, "1 km", ": "), teil(s.name, s.menge)]);
    return {
      auf: true,
      plan: { ...rahmen, sport: "running", renntag: wahl, titel: `Rennen: ${r.name}`, kurz: "Das Programm enthält alle Läufe und Stationen. Starte es beim Startschuss und drück nach jedem Teil einmal die Lap-Taste." + vorher, steps },
    };
  }
  const einlaufen = auf.uhr ? einlaufSchritte(auf, einlaufenAusText(zeile.detail)) : [];
  const pace = zielband(r, athlet);
  if ((wahl === "zielpace" || wahl === "ganz") && pace) {
    const alles = wahl === "ganz" && einlaufen.length > 0;
    return {
      auf: true,
      plan: {
        ...rahmen,
        sport: "running",
        renntag: wahl,
        titel: `Rennen: ${r.name}`,
        kurz: alles
          ? `Das Programm enthält Einlaufen und Rennen. Nach dem Einlaufen wartet die Uhr, bis du beim Startschuss die Lap-Taste drückst. Dann läuft das Rennen mit ${paceText(pace)}, im Ziel stoppst du.`
          : `Das Programm ist nur das Rennen, mit deiner Zielpace ${paceText(pace)}. Starte es beim Startschuss und stopp im Ziel.${vorher}`,
        steps: [...(alles ? [...einlaufen, WARTEN] : []), rennSchritt(r, pace)],
      },
    };
  }
  const wort = auf.uhr === "cycling" ? "Einfahren" : "Einlaufen";
  if (einlaufen.length === 0) return { auf: false, grund: `Vor diesem Rennen gibt es kein eigenes ${wort}, deshalb steht nichts auf der Uhr.` };
  return {
    auf: true,
    plan: {
      ...rahmen,
      sport: auf.uhr!,
      renntag: "einlaufen",
      titel: `${wort}: ${r.name}`,
      // Steht in der Beschreibung bei Garmin und auf der Karte, dort auch fuer Athleten ohne verbundene Uhr.
      kurz: `Das Programm ist nur das ${wort}. Stopp es vor dem Start und starte das Rennen als eigene Aktivität.`,
      steps: einlaufen,
    },
  };
}

// ── In Worten, fuer den Coach und die Karte ─────────────────────────────────

/** Wie das Aufwaermen bei diesem Rennen heisst. */
export function aufwaermWort(r: RenntagRennen, athlet: RenntagAthlet = {}): string {
  const auf = aufwaermen(r, athlet);
  return auf.uhr === "cycling" ? "Einfahren" : auf.art === "mx" ? "Aufwärmen" : "Einlaufen";
}

/** Wie lange er sich aufwaermt: was im Plan steht, sonst die Regel. 0: kein eigenes Aufwaermen. */
export function einlaufMinuten(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}): number {
  const auf = aufwaermen(r, athlet);
  const text = einlaufenAusText(detail);
  return aufwaermDauer(text ? { minuten: text.minuten ?? auf.minuten, steigerungen: text.steigerungen } : auf);
}

/** Startzeit und Beginn des Aufwaermens. null, solange der Start nicht bekannt ist. */
export function renntagZeiten(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}): { start: string; ab: string | null } | null {
  const start = rennStart(r);
  if (!start) return null;
  const dauer = einlaufMinuten(r, detail, athlet);
  return { start, ab: dauer > 0 ? einlaufenAb(start, dauer) : null };
}

/** «12 Min locker, dann 3 Steigerungen über 20 Sek»: dieselben Zahlen wie im Plan und auf der Uhr. */
function einlaufWorte(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet): string | null {
  const auf = aufwaermen(r, athlet);
  const text = einlaufenAusText(detail);
  const minuten = text?.minuten ?? auf.minuten;
  if (!auf.uhr || minuten <= 0) return null;
  const n = text ? text.steigerungen : auf.steigerungen;
  const was = auf.uhr === "cycling" ? "Antritt" : "Steigerung";
  const mass = text?.meter ? `${text.meter} m` : `${text?.sekunden ?? STEIGERUNG_SEK} Sek`;
  return `${minuten} Min locker${n > 0 ? `, dann ${n} ${was}${n === 1 ? "" : auf.uhr === "cycling" ? "e" : "en"} über ${mass}` : ""}`;
}

/**
 * Start und Aufwaermen fuer den Coach: «Start 11:20, Einlaufen ab 10:50 (12 Min locker, dann 3 Steigerungen über 20 Sek).»
 * Ohne die Zahlen nannte er dem Athleten eine eigene Dauer, einmal 15 und einmal 20 Min. Leer, wenn nichts feststeht.
 */
export function ablaufWorte(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}): string {
  const zeiten = renntagZeiten(r, detail, athlet);
  const wie = einlaufWorte(r, detail, athlet);
  const wort = aufwaermWort(r, athlet);
  const auf = zeiten?.ab ? `${wort} ab ${zeiten.ab}${wie ? ` (${wie})` : ""}` : wie ? `${wort}: ${wie}` : null;
  const teile = [zeiten ? `Start ${zeiten.start}` : null, auf].filter(Boolean);
  return teile.length > 0 ? `${teile.join(", ")}.` : "";
}

/** Eine Wahl in Worten, mit ihrem Namen im Werkzeug. */
export function wahlWorte(wahl: UhrWahl, r: RenntagRennen, athlet: RenntagAthlet = {}): string {
  switch (wahl) {
    case "einlaufen":
      return `einlaufen (nur das ${aufwaermWort(r, athlet)})`;
    case "zielpace":
      return "zielpace (nur das Rennen mit Zielpace)";
    case "ganz":
      return rennArt(r, athlet.sport) === "hyrox" ? "ganz (alle Läufe und Stationen als Liste)" : "ganz (Einlaufen und Rennen in einem Programm)";
    default:
      return "nichts";
  }
}

/** Ohne eigenes Einlaufen (Marathon) bleibt von «einlaufen» nichts uebrig, und von «ganz» beim Laufen nur das Rennen. */
function wirklich(wahl: UhrWahl, r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet): UhrWahl {
  if (einlaufMinuten(r, detail, athlet) > 0) return wahl;
  if (wahl === "einlaufen") return "nichts";
  return wahl === "ganz" && rennArt(r, athlet.sport) === "lauf" ? "zielpace" : wahl;
}

/** Was er bei diesem Rennen waehlen kann, jedes nur einmal: beim Marathon gibt es kein Einlaufen zu waehlen. */
export const wahlHier = (r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}): UhrWahl[] => [
  ...new Set(moeglicheWahl(r, athlet).map((w) => wirklich(w, r, detail, athlet))),
];

/** Was fuer diesen Renntag auf die Uhr gehoert. Ob es dort schon liegt, sagt die Planzeile. */
export function uhrWorte(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}): string {
  const soll = renntagUhr(r, { title: r.name, detail }, athlet);
  if (!soll.auf) return "nichts";
  const pace = zielband(r, athlet);
  const wahl = wirklich(soll.plan.renntag ?? "einlaufen", r, detail, athlet);
  const vorher = einlaufMinuten(r, detail, athlet) > 0 ? "; das Einlaufen macht er vorher ohne Programm" : "";
  if (wahl === "zielpace") return `nur das Rennen mit Zielpace ${paceText(pace!)}${vorher}`;
  if (wahl === "ganz") return pace && rennArt(r, athlet.sport) === "lauf" ? `Einlaufen und Rennen in einem Programm, mit Zielpace ${paceText(pace)}` : `alle Läufe und Stationen als Liste, damit zeichnet er das Rennen auf${vorher}`;
  return `nur das ${aufwaermWort(r, athlet)}, das Rennen startet er selbst als eigene Aktivität`;
}

/** Hat er ein Geraet verbunden, auf das ein Training geht? */
export const uhrVerbunden = (apps: ReadonlySet<string>): boolean => ["garmin", "coros", "wahoo", "intervals"].some((p) => apps.has(p));

/** So lange vorher spricht der Coach ueber den Renntag selbst. */
export const RENNTAG_WOCHE = 7;

/**
 * Der Renntag fuer den Coach, eingerueckt unter dem Rennen. Ohne `mitUhr` (kein Geraet verbunden) nur
 * die Zeiten. Leer, wenn es nichts zu sagen gibt.
 */
export function renntagZeile(r: RenntagRennen, detail: string | null | undefined, athlet: RenntagAthlet = {}, mitUhr = true): string {
  const art = rennArt(r, athlet.sport);
  const teile = [
    ablaufWorte(r, detail, athlet),
    rennStart(r) || art === "fussball" ? null : "Die Startzeit fehlt. Nennt er sie, auch weiter oben im Verlauf, trag sie ein. Von dir aus musst du nicht danach fragen.",
  ];
  const moeglich = wahlHier(r, detail, athlet);
  if (mitUhr && moeglich.length > 1) {
    const jetzt = wirklich(geltendeWahl(r, athlet), r, detail, athlet);
    teile.push(`Für die Uhr: ${uhrWorte(r, detail, athlet)}. Will er es anders: ${moeglich.filter((w) => w !== jetzt).map((w) => wahlWorte(w, r, athlet)).join(", ")}.`);
  }
  const text = teile.filter(Boolean).join(" ");
  return text ? `\n  Renntag (manage_races, action renntag): ${text}` : "";
}

// ── Welche Planzeile gehoert zum Rennen ─────────────────────────────────────

const RANG: Record<string, number> = { A: 0, B: 1, C: 2 };
const gleichText = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Das Rennen dieses Tages; bei mehreren das, dessen Name im Titel steht, sonst das wichtigste. */
export function rennenAm<R extends RenntagRennen>(rennen: readonly R[], datum: string | null | undefined, titel?: string | null): R | null {
  const am = rennen.filter((r) => r.date === datum && istRennen(r));
  if (am.length < 2) return am[0] ?? null;
  const t = gleichText(titel ?? "");
  return am.find((r) => t.includes(gleichText(r.name))) ?? [...am].sort((a, b) => (RANG[a.priority ?? ""] ?? 3) - (RANG[b.priority ?? ""] ?? 3))[0];
}

/**
 * Das Rennen hinter einer Planzeile, oder null, wenn sie keine Rennzeile ist. Eine Zeile vom Typ «wettkampf» ist
 * immer eine, auch wenn der Kalendereintrag dazu fehlt; ein fester Termin nur, wenn er so heisst wie das Rennen.
 */
export function rennenZurZeile<R extends RenntagRennen>(
  zeile: { date?: string | null; title: string; sessionTyp?: string | null },
  rennen: readonly R[],
): R | RenntagRennen | null {
  const r = rennenAm(rennen, zeile.date, zeile.title);
  if (zeile.sessionTyp === "wettkampf") return r ?? { name: zeile.title, date: zeile.date ?? "" };
  return zeile.sessionTyp === "fix" && r && gleichText(zeile.title).includes(gleichText(r.name)) ? r : null;
}

/** Was fuer eine Planzeile auf die Uhr gehoert. null: keine Rennzeile, dann baut sie der gewoehnliche Weg. `rennen` auch mit abgesagten. */
export function renntagFuerZeile(
  zeile: { date?: string | null; title: string; detail?: string | null; sessionTyp?: string | null },
  rennen: readonly RenntagRennen[],
  athlet: RenntagAthlet,
): RenntagUhr | null {
  const r = rennenZurZeile(zeile, rennen);
  if (!r) return null;
  const abgesagt = !rennenAm(rennen, zeile.date) && rennen.some((x) => x.date === zeile.date && x.cancelledAt && gleichText(zeile.title).includes(gleichText(x.name)));
  return abgesagt ? { auf: false, grund: "Dieses Rennen ist abgesagt." } : renntagUhr(r, zeile, athlet);
}
