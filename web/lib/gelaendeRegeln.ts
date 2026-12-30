// Abschnitt 19 (Gelaende) — die Regeln, die rechnen.
//
// Das Referenzdokument nennt Formeln: "hoechstens max(1.10 x, +150 Hm) ueber
// dem groessten Aufstieg der letzten 30 Tage", "die halbe Rennabfahrt bis
// spaetestens 10 Tage vorher", "Abstieg = Aufstieg, wenn Start und Ziel der
// Spur hoechstens 200 m auseinanderliegen". Ueber 60 Einheiten rechnet ein
// Sprachmodell so etwas nicht verlaesslich, und Planung, Chat und
// Verletzungsflag muessen dieselbe Grenze sehen. Deshalb rechnet dieses Modul
// die ZAHLEN; welche Einheit daraus wird, entscheidet der Coach mit den Regeln
// aus Abschnitt 19 — die Grenze verlaeuft zwischen Daten und Modellwissen,
// nicht zwischen Code und Modell.
//
// Was hier steht (Regelnummern aus Abschnitt 0 des Referenzdokuments):
//   R-69a  Spitze einer Einheit bergauf        R-81  Spitze einer Einheit, Distanz
//   R-72c  Spitze einer Einheit bergab         R-74  Abstiegskanal und Abdeckung
//   R-72b/R-73a  Abfahrts-Ziel und Fenster     R-72e/f  Auffrischen, Wiedereinstieg
//   R-73b-d  Taper-Deckel                      R-73h  nach dem Rennen
//   R-69d  Wochenhinweis                       R-70, R-71, R-75-R-78  welche
//                                              Planungsregeln die Strecke ausloest
//
// REIN: keine Datenbank, keine Uhr — `heute` kommt herein. Die Einheiten
// muessen ZUSAMMENGEFUEHRT sein (mergeDuplicateActivities), sonst zaehlt jede
// an Strava weitergeleitete Garmin-Einheit als eigene Spitze.

import type { Level, Sport } from "./framework";
import { STRECKEN_SPORTARTEN, hmBereich, hoehenmeterAb, hoehenmeterAuf, type HmBereich, type HmEinheit } from "./hoehenmeter";
import { wegUnmoeglich } from "./messfehler";
import { hatStreckendaten, imAnforderungsfenster, streckenAnforderung, type Anforderung, type AnforderungsRennen } from "./streckenAnforderung";
import { shiftIsoDate, wochenMontag } from "./time";
import { classifySport } from "./trainingLoad";

// ── Konstanten (Abschnitt 19, alle als Setzung gekennzeichnet) ──────────────

/** Einheiten-Spitze: Faktor ueber dem 30-Tage-Maximum (Frandsen et al. 2025: ab +10 % mehr Verletzungen). */
export const SPITZE_FAKTOR = 1.1;
/** Sockel, damit eine flache Basis vom Fleck kommt: bergauf +150 Hm, bergab +100 m (R-69a, R-72c). */
export const SOCKEL_AUF_HM = 150;
export const SOCKEL_AB_M = 100;
/** Halbiert bei Einsteigern und nach einer Verletzung in den letzten 12 Monaten (R-69e). */
export const SOCKEL_AUF_HM_VORSICHT = 75;
export const SOCKEL_AB_M_VORSICHT = 50;
/** Ohne Vorgeschichte: Einstieg mit 150 Hm bzw. 150 m am Stueck (R-72c, Maeo 2017: 110 m schadenfrei). */
export const EINSTIEG_M = 150;
/** Fenster der Spitzenregel (Frandsen 2025: laengste Einheit der letzten 30 Tage). */
export const SPITZE_FENSTER_TAGE = 30;
/** Zwischen zwei neuen Abstiegsspitzen (R-72c: Kraft bei Trainierten nach ~72 h zurueck). */
export const ABSTIEG_SPITZEN_ABSTAND_H = 72;
/** Start und Ziel der Spur hoechstens so weit auseinander: Rundlauf, also Abstieg = Aufstieg (R-74d). */
export const RUNDLAUF_BIS_M = 200;
/** Darunter feuern die Regeln, die "zu wenig Abstieg" melden, nicht selbst (R-74d). */
export const ABDECKUNG_MIN = 0.8;
/** Muskulaer belastend ab max(300 m, 1.5 x Median der 6 Wochen davor) oder neuer 6-Wochen-Spitze (R-74b). */
export const BELASTEND_AB_M = 300;
export const BELASTEND_MEDIAN_FAKTOR = 1.5;
/**
 * Eine neue 6-Wochen-Spitze zaehlt erst ab 200 m als belastend — sonst waere
 * "210 statt 200 m" eine muskulaer belastende Einheit. Dieselbe Schwelle, ab
 * der R-72e/f eine Abfahrt ueberhaupt als Abfahrt zaehlen (gesetzt, 24.09.2026).
 */
export const NEUE_SPITZE_AB_M = 200;
/** R-72: gilt fuer Rennen mit einer Abfahrt am Stueck ab 300 m. */
export const RENNABFAHRT_AB_M = 300;
/** 19.1: ein Rennen liegt im Gelaende ab 20 Hm/km oder einem Anstieg bzw. einer Abfahrt am Stueck ab 300 m. */
export const GELAENDE_HM_PRO_KM = 20;
export const AM_STUECK_AB_M = 300;

const TAG_MS = 86_400_000;
const tage = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / TAG_MS);

// ── Einheiten ────────────────────────────────────────────────────────────────

/** Was eine Einheit fuer diese Rechnungen mitbringt — die schlanken Kontextspalten reichen. */
export type GelaendeEinheit = HmEinheit & {
  distanceKm?: number | null;
  /** Abstand erster zu letzter Punkt der Spur in m (Route.startZielM), falls bekannt. */
  routeStartZielM?: number | null;
  /** Traegt die Einheit eine Spur? */
  hatSpur?: boolean | null;
  /** Fuer den unmoeglichen Weg (lib/messfehler.ts). */
  durationMin?: number | null;
};

export type AbstiegHerkunft = "gemessen" | "rundlauf" | "laufband";
export type Abstieg = { m: number; herkunft: AbstiegHerkunft };

const LAUFBAND = /laufband|treadmill|indoor|virtual/i;

/**
 * Abstieg einer Einheit (R-74d) — gemessen, hergeleitet oder unbekannt (null).
 *
 * - Gemessen: die Spalte oder Garmins Detail.
 * - Laufband ohne Spur: 0 (ein Band hat kein Gefaelle).
 * - Rundlauf: Start und Ziel hoechstens 200 m auseinander. Dann ist der
 *   Abstieg bis auf Mess- und Glaettungsfehler der Aufstieg — Geometrie:
 *   Summe Aufstieg − Summe Abstieg = Zielhoehe − Starthoehe.
 * - Sonst unbekannt, WEDER 0 NOCH der Aufstieg. Die Spur traegt keine Hoehe,
 *   eine Punkt-zu-Punkt-Strecke bleibt also offen.
 */
export function abstiegEinheit(a: GelaendeEinheit): Abstieg | null {
  const gemessen = hoehenmeterAb(a);
  if (gemessen != null) return { m: gemessen, herkunft: "gemessen" };
  if (!a.hatSpur && LAUFBAND.test(`${a.type} ${a.title}`)) return { m: 0, herkunft: "laufband" };
  const auf = hoehenmeterAuf(a);
  if (auf != null && a.routeStartZielM != null && a.routeStartZielM <= RUNDLAUF_BIS_M) return { m: auf, herkunft: "rundlauf" };
  return null;
}

const istFuss = (a: GelaendeEinheit) => hmBereich(a.type) === "fuss";
const istLauf = (a: GelaendeEinheit) => classifySport(a.type) === "run";
const km = (a: GelaendeEinheit) =>
  typeof a.distanceKm === "number" && Number.isFinite(a.distanceKm) && a.distanceKm > 0 && !wegUnmoeglich(a, classifySport(a.type)) ? a.distanceKm : null;

/**
 * Obergrenze der naechsten Spitze: `max(1.10 x Max30, Max30 + Sockel)`, nie
 * ueber das Doppelte, ohne Vorgeschichte der Einstieg.
 */
export function spitzenGrenze(max30: number | null, sockel: number): number {
  if (max30 == null || max30 <= 0) return EINSTIEG_M;
  return Math.round(Math.max(EINSTIEG_M, Math.min(2 * max30, Math.max(SPITZE_FAKTOR * max30, max30 + sockel))));
}

type Wert = { wert: number; date: string; title: string };

function maxIm<T extends GelaendeEinheit>(
  einheiten: readonly T[],
  vonInkl: string,
  bisExkl: string,
  lies: (a: T) => number | null,
): Wert | null {
  let best: Wert | null = null;
  for (const a of einheiten) {
    if (a.date < vonInkl || a.date >= bisExkl) continue;
    const w = lies(a);
    if (w == null) continue;
    if (!best || w > best.wert) best = { wert: w, date: a.date, title: a.title };
  }
  return best;
}

// ── R-69a, R-72c, R-81: Spitzen einer Einheit ────────────────────────────────

export type SpitzenArt = "distanz" | "aufstieg" | "abstieg";
export type EinheitenSpitze = { art: SpitzenArt; date: string; title: string; wert: number; grenze: number; bezug: number | null };

/**
 * Die Einheiten der letzten 7 Tage, die ueber ihrer Spitzengrenze lagen —
 * gemessen am Maximum der 30 Tage VOR der jeweiligen Einheit. Das ist das
 * erweiterte Kriterium 1 des Verletzungsflags (5.4, Entscheid vom 24.09.2026).
 *
 * Nur wenn die geladene Historie 30 Tage vor die Einheit reicht: sonst waere
 * bei einem neuen Konto jede erste Einheit eine "Spitze".
 */
export function einheitenSpitzen(einheiten: readonly GelaendeEinheit[], heute: string): EinheitenSpitze[] {
  if (einheiten.length === 0) return [];
  const aelteste = einheiten.reduce((min, a) => (a.date < min ? a.date : min), einheiten[0].date);
  const von7 = shiftIsoDate(heute, -6);
  const spitzen: EinheitenSpitze[] = [];
  for (const a of einheiten) {
    if (a.date < von7 || a.date > heute) continue;
    const fensterStart = shiftIsoDate(a.date, -SPITZE_FENSTER_TAGE);
    if (aelteste > fensterStart) continue;
    const d = km(a);
    if (istLauf(a) && d != null) {
      const l30 = maxIm(einheiten, fensterStart, a.date, (x) => (istLauf(x) ? km(x) : null));
      if (l30 && d > SPITZE_FAKTOR * l30.wert) {
        spitzen.push({ art: "distanz", date: a.date, title: a.title, wert: d, grenze: Math.round(SPITZE_FAKTOR * l30.wert * 10) / 10, bezug: l30.wert });
      }
    }
    // Bergauf und bergab nur MIT einer Vergleichseinheit in den 30 Tagen
    // davor: der erste huegelige Lauf nach Wochen ohne ist ein Wiedereinstieg
    // (R-07), keine Spitze. Ohne diese Bedingung meldete das Flag in
    // Produktion (24.09.2026) bei einem Radfahrer einen einzelnen Lauf mit
    // 209 Hm als Spitze ueber der Einstiegsgrenze von 150 Hm.
    if (istFuss(a)) {
      const auf = hoehenmeterAuf(a);
      if (auf != null) {
        const a30 = maxIm(einheiten, fensterStart, a.date, (x) => (istFuss(x) ? hoehenmeterAuf(x) : null));
        if (a30) {
          const grenze = spitzenGrenze(a30.wert, SOCKEL_AUF_HM);
          if (auf > grenze) spitzen.push({ art: "aufstieg", date: a.date, title: a.title, wert: auf, grenze, bezug: a30.wert });
        }
      }
      const ab = abstiegEinheit(a);
      if (ab && ab.m > 0) {
        const d30 = maxIm(einheiten, fensterStart, a.date, (x) => (istFuss(x) ? (abstiegEinheit(x)?.m ?? null) : null));
        if (d30) {
          const grenze = spitzenGrenze(d30.wert, SOCKEL_AB_M);
          if (ab.m > grenze) spitzen.push({ art: "abstieg", date: a.date, title: a.title, wert: ab.m, grenze, bezug: d30.wert });
        }
      }
    }
  }
  return spitzen.sort((x, y) => y.date.localeCompare(x.date));
}

/** Kurzer Satz fuer das Verletzungsflag und den Kontext. */
export function beschreibeSpitze(s: EinheitenSpitze): string {
  const was = s.art === "distanz" ? `${s.wert} km` : s.art === "aufstieg" ? `${s.wert} Hm bergauf` : `${s.wert} m bergab`;
  const bezug =
    s.bezug == null
      ? "ohne vergleichbare Einheit in den 30 Tagen davor"
      : s.art === "distanz"
        ? `laengster Lauf der 30 Tage davor ${s.bezug} km`
        : `groesste Einheit der 30 Tage davor ${s.bezug} ${s.art === "aufstieg" ? "Hm" : "m"}`;
  return `${s.date} ${s.title}: ${was} ueber der Grenze ${s.grenze}${s.art === "distanz" ? " km" : s.art === "aufstieg" ? " Hm" : " m"} (${bezug})`;
}

/** Dieselbe Spitze fuer den Athleten, als Teilsatz mit der Zahl aus seiner Einheit (lib/overload.ts). */
export function spitzeFuerIhn(s: EinheitenSpitze): string {
  const tag = `${s.date.slice(8, 10)}.${s.date.slice(5, 7)}.`;
  const davor = s.bezug == null ? "" : ` (30 Tage davor höchstens ${s.bezug})`;
  if (s.art === "distanz") return `der Lauf vom ${tag} hatte ${s.wert} km${davor}`;
  return s.art === "aufstieg" ? `der ${tag} hatte ${s.wert} Höhenmeter${davor}` : `der ${tag} hatte ${s.wert} m bergab${davor}`;
}

// ── R-74: Abstiegskanal ──────────────────────────────────────────────────────

export type AbstiegKanal = {
  /** Fuss-Einheiten der letzten 6 Wochen. */
  einheiten: number;
  gemessen: number;
  rundlauf: number;
  laufband: number;
  unbekannt: number;
  /** Anteil der Fuss-MINUTEN mit bekanntem Abstieg (R-74a). null ohne Minuten. */
  abdeckung: number | null;
  /** Groesster bekannter Abstieg einer Einheit in 6 und in 30 Tagen. */
  max42: Wert | null;
  max30: Wert | null;
  /** Wochensummen der BEKANNTEN Abstiege je Kalenderwoche, die laufende (Montag bis heute) zuerst, 4 Wochen. */
  wochen: number[];
  /** Muskulaer belastende Einheiten der letzten 7 Tage (R-74b). */
  belastend: { date: string; title: string; m: number; neueSpitze: boolean }[];
  /** Die letzte Einheit, die ihr 6-Wochen-Maximum uebertraf (72-h-Abstand, R-72c). */
  letzteNeueSpitze: string | null;
  /** Letzte Einheit mit mindestens 200 m Abstieg (R-72f), in den letzten 6 Wochen. */
  letzteAb200: string | null;
};

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function abstiegKanal(einheiten: readonly GelaendeEinheit[], heute: string): AbstiegKanal | null {
  const von42 = shiftIsoDate(heute, -41);
  const fuss = einheiten.filter((a) => istFuss(a) && a.date >= von42 && a.date <= heute);
  if (fuss.length === 0) return null;
  let gemessen = 0;
  let rundlauf = 0;
  let laufband = 0;
  let minutenAlle = 0;
  let minutenBekannt = 0;
  // Kalenderwochen, die laufende zuerst (Entscheid vom 07.11.2026).
  const montag = wochenMontag(heute);
  const wochen = [0, 0, 0, 0];
  for (const a of fuss) {
    const ab = abstiegEinheit(a);
    const min = typeof a.durationMin === "number" && a.durationMin > 0 ? a.durationMin : 0;
    minutenAlle += min;
    if (!ab) continue;
    minutenBekannt += min;
    if (ab.herkunft === "gemessen") gemessen++;
    else if (ab.herkunft === "rundlauf") rundlauf++;
    else laufband++;
    const woche = tage(wochenMontag(a.date), montag) / 7;
    if (woche >= 0 && woche < 4) wochen[woche] += ab.m;
  }
  const lies = (x: GelaendeEinheit) => (istFuss(x) ? (abstiegEinheit(x)?.m ?? null) : null);
  const morgen = shiftIsoDate(heute, 1);

  // R-74b je Einheit der letzten 7 Tage, gemessen an den 6 Wochen DAVOR.
  const belastend: AbstiegKanal["belastend"] = [];
  let letzteNeueSpitze: string | null = null;
  const sortiert = [...einheiten].filter(istFuss).sort((x, y) => x.date.localeCompare(y.date));
  for (const a of sortiert) {
    if (a.date < von42 || a.date > heute) continue;
    const ab = abstiegEinheit(a);
    if (!ab || ab.m <= 0) continue;
    const davorStart = shiftIsoDate(a.date, -42);
    const davor = sortiert
      .filter((x) => x.date >= davorStart && x.date < a.date)
      .map((x) => abstiegEinheit(x)?.m)
      .filter((m): m is number => m != null && m > 0);
    const maxDavor = davor.length ? Math.max(...davor) : 0;
    const neueSpitze = ab.m > maxDavor && ab.m >= NEUE_SPITZE_AB_M;
    if (neueSpitze) letzteNeueSpitze = a.date;
    const med = median(davor);
    const schwelle = Math.max(BELASTEND_AB_M, med != null ? BELASTEND_MEDIAN_FAKTOR * med : 0);
    if (tage(a.date, heute) <= 6 && (ab.m >= schwelle || (neueSpitze && davor.length > 0 && ab.m >= NEUE_SPITZE_AB_M))) {
      belastend.push({ date: a.date, title: a.title, m: ab.m, neueSpitze });
    }
  }
  const mit200 = fuss.filter((a) => (abstiegEinheit(a)?.m ?? 0) >= 200).map((a) => a.date).sort();
  return {
    einheiten: fuss.length,
    gemessen,
    rundlauf,
    laufband,
    unbekannt: fuss.length - gemessen - rundlauf - laufband,
    abdeckung: minutenAlle > 0 ? minutenBekannt / minutenAlle : null,
    max42: maxIm(einheiten, von42, morgen, lies),
    max30: maxIm(einheiten, shiftIsoDate(heute, -SPITZE_FENSTER_TAGE), morgen, lies),
    wochen,
    belastend: belastend.sort((x, y) => y.date.localeCompare(x.date)),
    letzteNeueSpitze,
    letzteAb200: mit200.length ? mit200[mit200.length - 1] : null,
  };
}

/**
 * Die Tage, die nach einer muskulaer belastenden Abfahrt aus dem
 * Oekonomie-Trend fallen (R-74c, R-80): der Tag danach bis drei Tage danach.
 * Chen et al. 2007: Sauerstoffverbrauch bis Tag 3 um 4-7 % hoeher.
 */
export function tageNachBelastenderAbfahrt(einheiten: readonly GelaendeEinheit[], heute = "9999-12-31"): Set<string> {
  const aus = new Set<string>();
  // Ueber die ganze geladene Historie, nicht nur die letzten 7 Tage: der
  // Trend blickt Wochen zurueck.
  const sortiert = [...einheiten].filter(istFuss).sort((x, y) => x.date.localeCompare(y.date));
  for (const a of sortiert) {
    if (a.date > heute) continue;
    const ab = abstiegEinheit(a);
    if (!ab || ab.m <= 0) continue;
    const davorStart = shiftIsoDate(a.date, -42);
    const davor = sortiert
      .filter((x) => x.date >= davorStart && x.date < a.date)
      .map((x) => abstiegEinheit(x)?.m)
      .filter((m): m is number => m != null && m > 0);
    const med = median(davor);
    const neueSpitze = davor.length > 0 && ab.m > Math.max(...davor) && ab.m >= NEUE_SPITZE_AB_M;
    const schwelle = Math.max(BELASTEND_AB_M, med != null ? BELASTEND_MEDIAN_FAKTOR * med : 0);
    if (ab.m >= schwelle || neueSpitze) for (let i = 1; i <= 3; i++) aus.add(shiftIsoDate(a.date, i));
  }
  return aus;
}

// ── Die ganze Lage fuer den Kontext ──────────────────────────────────────────

export type GelaendeRennen = {
  name: string;
  date: string;
  tage: number;
  priority: string;
  /** Groesste Abfahrt am Stueck — null ohne Profil ODER wenn keine nennenswerte da ist; welches, sagt `profil`. */
  abfahrtAmStueck: number | null;
  abstiegGesamt: number | null;
  aufstiegGesamt: number | null;
  hmProKm: number | null;
  sehrSteilKmAuf: number | null;
  anstiegAmStueck: { hm: number; prozent: number } | null;
  anteilSteigendKm: number | null;
  /** Wo das Rennen trainiert wird (lib/streckenAnforderung.ts bereicheFuer). */
  bereiche: HmBereich[];
  /**
   * Ist das Profil am Stueck bekannt — Datei mit Hoehen, nach Phase 3 gebaut?
   * Ohne (nur Eckdaten, Datei ohne Hoehen, alte Datei) sind Abfahrt, Anstieg
   * und Steilheit UNBEKANNT, nicht klein.
   */
  profil: boolean;
  /**
   * Ohne Profil, aber ab 20 Hm/km und 300 m Abstieg: R-72 gilt vorsorglich
   * (19.1). In Produktion (24.09.2026) bekam Aqueduto — 42 Hm/km, nur
   * Eckdaten, 17 Tage vor dem Rennen — sonst keine einzige Bergab-Regel.
   */
  abfahrtOffen: boolean;
  /** Erster Taper-Tag vor dem Rennen, mindestens 10 (R-73b). */
  taperAb: number;
};

export type GelaendeLage = {
  heute: string;
  vorsicht: boolean;
  /** Das naechste A/B-Rennen mit Streckendaten (dasselbe wie im Block "## Streckenanforderung"). */
  rennen: GelaendeRennen | null;
  /**
   * Das naechste A-Rennen mit Streckendaten, WENN es nicht `rennen` ist. R-70,
   * R-71 und R-78 gelten nur fuer das A-Rennen — ein B-Rennen davor darf sie
   * nicht verdecken.
   */
  aRennen: GelaendeRennen | null;
  /** Letzte 30 Tage, fuer die naechste Spitze. */
  aufstiegMax30: Wert | null;
  laengsterLauf30: Wert | null;
  kanal: AbstiegKanal | null;
  /** Aufstieg diese Woche (Montag bis heute) gegen den Schnitt der 4 ganzen Wochen davor (R-69d). */
  wocheAuf: { diese: number; schnitt: number; montag: string } | null;
  /** Hm/km im Training der letzten 8 Wochen zu Fuss (R-70). */
  trainingHmProKm: number | null;
  /** Ein vergangenes Rennen mit >= 1000 m Abstieg in den letzten 14 Tagen (R-73h). */
  nachRennen: { name: string; date: string; abstieg: number | null; km: number | null; bis: string } | null;
  /** R-72e: Schwelle max(200 m, 1/4 der Rennabfahrt) und die letzte Einheit darueber (6 Wochen). */
  auffrischen: { schwelleM: number; letzte: string | null } | null;
};

type RennenFuerLage = {
  name: string;
  date: string;
  priority: string;
  kind?: string | null;
  cancelledAt?: unknown;
};

function rennenAus(a: Anforderung & { priority: string }, level: Level): GelaendeRennen {
  const profil = Boolean(a.datei && a.datei.hmAuf != null && !a.alteDatei);
  const abstiegGesamt = a.offiziell?.hmAb ?? a.datei?.hmAb ?? null;
  return {
    name: a.name,
    date: a.date,
    tage: a.tage,
    priority: a.priority,
    abfahrtAmStueck: a.groessteAbfahrt?.hm ?? null,
    abstiegGesamt,
    aufstiegGesamt: a.offiziell?.hmAuf ?? a.datei?.hmAuf ?? null,
    hmProKm: a.hmProKm,
    sehrSteilKmAuf: a.steilheit ? a.steilheit.auf.sehrSteil : null,
    anstiegAmStueck: a.groessterAnstieg ? { hm: a.groessterAnstieg.hm, prozent: a.groessterAnstieg.steigungProzent } : null,
    anteilSteigendKm:
      a.steilheit && (a.datei?.distanzKm ?? 0) > 0
        ? (a.steilheit.auf.laufbar + a.steilheit.auf.steil + a.steilheit.auf.sehrSteil) / (a.datei?.distanzKm as number)
        : null,
    bereiche: a.bereiche,
    profil,
    abfahrtOffen: !profil && (a.hmProKm ?? 0) >= GELAENDE_HM_PRO_KM && (abstiegGesamt ?? 0) >= RENNABFAHRT_AB_M,
    taperAb: Math.max(10, a.priority === "A" ? (level === "einsteiger" ? 7 : 14) : 5),
  };
}

/** Faellt das Rennen unter R-72 — Abfahrt am Stueck ab 300 m, oder ohne Profil vorsorglich? */
const unterR72 = (r: GelaendeRennen) => (r.abfahrtAmStueck ?? 0) >= RENNABFAHRT_AB_M || r.abfahrtOffen;

/** 19.1: liegt das Rennen im Gelaende? */
export function rennenImGelaende(r: GelaendeRennen | null): boolean {
  if (!r) return false;
  return (r.hmProKm ?? 0) >= GELAENDE_HM_PRO_KM || (r.anstiegAmStueck?.hm ?? 0) >= AM_STUECK_AB_M || unterR72(r);
}

/**
 * Bekommt der Athlet den ganzen Block oder nur die eine Zeile fuer "flach
 * unterwegs"? Den ganzen, wenn ein Rennen im Gelaende liegt (19.1) oder er
 * selbst im Gelaende trainiert (30 Tage: eine Einheit ab 150 Hm bergauf oder
 * 150 m bergab). Sonst bekamen flache Laeufer ohne Bergrennen in Produktion
 * (24.09.2026) Abdeckungszahlen und "hoechstens 160 Hm", die ihre Planung
 * nichts angehen.
 */
export function imGelaende(l: Pick<GelaendeLage, "rennen" | "aRennen" | "aufstiegMax30" | "kanal">): boolean {
  return (
    rennenImGelaende(l.rennen) ||
    rennenImGelaende(l.aRennen) ||
    (l.aufstiegMax30?.wert ?? 0) >= EINSTIEG_M ||
    (l.kanal?.max30?.wert ?? 0) >= EINSTIEG_M
  );
}

export function gelaendeLage(p: {
  einheiten: readonly GelaendeEinheit[];
  heute: string;
  level: Level;
  /** Die Streckenanforderung des naechsten A/B-Rennens mit Daten (lib/streckenAnforderung.ts). */
  anforderung: (Anforderung & { priority: string }) | null;
  /** Die des naechsten A-Rennens mit Daten, falls ein anderes (R-70, R-71, R-78). */
  anforderungA?: (Anforderung & { priority: string }) | null;
  /** Alle Wettkaempfe mit ihrer Anforderung, fuer R-73h (vergangene). */
  vergangene?: { rennen: RennenFuerLage; anforderung: Anforderung | null }[];
}): GelaendeLage {
  const { einheiten, heute } = p;
  const vorsicht = p.level === "einsteiger";
  const morgen = shiftIsoDate(heute, 1);
  const von30 = shiftIsoDate(heute, -SPITZE_FENSTER_TAGE);
  const aufstiegMax30 = maxIm(einheiten, von30, morgen, (a) => (istFuss(a) ? hoehenmeterAuf(a) : null));
  const laengsterLauf30 = maxIm(einheiten, von30, morgen, (a) => (istLauf(a) ? km(a) : null));

  let diese = 0;
  let vorher = 0;
  let hatVorher = false;
  let kmSumme = 0;
  let hmSumme = 0;
  const aelteste = einheiten.length ? einheiten.reduce((m, a) => (a.date < m ? a.date : m), einheiten[0].date) : heute;
  // R-69d in Kalenderwochen (Entscheid vom 07.11.2026, wochenMontag in
  // lib/time.ts): die laufende Woche ab Montag gegen den Schnitt der vier
  // ganzen Wochen davor. Vorher die letzten sieben Tage gegen die 28 davor —
  // ein huegeliger Long Run, der vom Sonntag auf den Samstag rutscht, stand
  // dann am Samstag doppelt in "dieser Woche".
  const montag = wochenMontag(heute);
  const vierWochenVorher = shiftIsoDate(montag, -28);
  for (const a of einheiten) {
    if (!istFuss(a)) continue;
    const alter = tage(a.date, heute);
    const auf = hoehenmeterAuf(a);
    if (alter >= 0 && alter < 56 && auf != null && km(a) != null) {
      kmSumme += km(a) as number;
      hmSumme += auf;
    }
    if (auf == null) continue;
    if (a.date >= montag && a.date <= heute) diese += auf;
    else if (a.date >= vierWochenVorher && a.date < montag) {
      vorher += auf;
      hatVorher = true;
    }
  }
  // Nur wenn die Historie alle vier Wochen abdeckt — sonst zaehlten Wochen vor
  // dem ersten Training als Nullwochen und druecken den Schnitt.
  const wocheAuf = hatVorher && aelteste <= vierWochenVorher ? { diese, schnitt: Math.round(vorher / 4), montag } : null;

  const rennen = p.anforderung ? rennenAus(p.anforderung, p.level) : null;
  const a = p.anforderungA;
  const aRennen = a && !(rennen && a.date === rennen.date && a.name === rennen.name) ? rennenAus(a, p.level) : null;

  let nachRennen: GelaendeLage["nachRennen"] = null;
  for (const v of p.vergangene ?? []) {
    const r = v.rennen;
    if ((r.kind ?? "wettkampf") !== "wettkampf" || r.cancelledAt) continue;
    const her = tage(r.date, heute);
    if (her < 1 || her > 14) continue;
    const ab = v.anforderung?.offiziell?.hmAb ?? v.anforderung?.datei?.hmAb ?? null;
    const dist = v.anforderung?.offiziell?.distanzKm ?? v.anforderung?.datei?.distanzKm ?? null;
    if (ab == null || ab < 1000) continue;
    const lang = ab >= 5000 || (dist != null && dist > 100);
    const bis = shiftIsoDate(r.date, lang ? 14 : 7);
    if (bis < heute) continue;
    if (!nachRennen || r.date > nachRennen.date) nachRennen = { name: r.name, date: r.date, abstieg: ab, km: dist, bis };
  }

  let auffrischen: GelaendeLage["auffrischen"] = null;
  if (rennen && (rennen.abfahrtAmStueck != null || rennen.abfahrtOffen)) {
    // Ohne Profil ist die Rennabfahrt unbekannt: dann die Untergrenze 200 m.
    const schwelleM = Math.max(200, Math.round((rennen.abfahrtAmStueck ?? 0) / 4));
    const von42 = shiftIsoDate(heute, -41);
    const daten = einheiten
      .filter((x) => istFuss(x) && x.date >= von42 && x.date <= heute && (abstiegEinheit(x)?.m ?? 0) >= schwelleM)
      .map((x) => x.date)
      .sort();
    auffrischen = { schwelleM, letzte: daten.length ? daten[daten.length - 1] : null };
  }

  return {
    heute,
    vorsicht,
    rennen,
    aRennen,
    aufstiegMax30,
    laengsterLauf30,
    kanal: abstiegKanal(einheiten, heute),
    wocheAuf,
    trainingHmProKm: kmSumme > 0 ? Math.round(hmSumme / kmSumme) : null,
    nachRennen,
    auffrischen,
  };
}

// ── Darstellung ──────────────────────────────────────────────────────────────

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const kurz = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WOCHENTAG[d.getUTCDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
};

/** Die Zeilen, die gelten — jede mit der Regel, aus der sie kommt. Leer, wenn nichts gilt. */
export function gelaendeZeilen(l: GelaendeLage): string[] {
  const z: string[] = [];
  const r = l.rennen;
  const sockelAuf = l.vorsicht ? SOCKEL_AUF_HM_VORSICHT : SOCKEL_AUF_HM;
  const sockelAb = l.vorsicht ? SOCKEL_AB_M_VORSICHT : SOCKEL_AB_M;
  const vorsichtHinweis = l.vorsicht ? " (Einsteiger: halbe Sockel)" : "";

  if (l.nachRennen) {
    const n = l.nachRennen;
    z.push(
      `- Nach dem Rennen (R-73h): ${n.name} am ${kurz(n.date)} mit ${n.abstieg} m Abstieg — bis ${kurz(n.bis)} keine neue Abstiegsspitze und keine Schluesseleinheit.`,
    );
  }

  if (!imGelaende(l)) {
    // Flach unterwegs, kein Rennen im Gelaende: nur die Grenze fuer den Fall,
    // dass eine Einheit huegelig wird (R-69 gilt fuer "Planung mit Hoehenmetern").
    if (l.aufstiegMax30 || l.kanal) {
      const bisher = l.aufstiegMax30
        ? `in 30 Tagen hoechstens ${l.aufstiegMax30.wert} Hm bergauf in einer Einheit`
        : "in 30 Tagen keine Fuss-Einheit mit gemessenen Hoehenmetern";
      z.push(
        `- Flach unterwegs (R-69a, R-72c): ${bisher}. Wird eine Einheit huegelig: hoechstens ` +
          `${spitzenGrenze(l.aufstiegMax30?.wert ?? null, sockelAuf)} Hm bergauf und ${spitzenGrenze(l.kanal?.max30?.wert ?? null, sockelAb)} m bergab${vorsichtHinweis}.`,
      );
    }
    return z;
  }

  // Die Spitzen gelten fuer jede Planung mit Hoehenmetern, nicht nur vor einem Rennen.
  {
    const max = l.aufstiegMax30;
    const grenze = spitzenGrenze(max?.wert ?? null, sockelAuf);
    const vorsichtGrenze = spitzenGrenze(max?.wert ?? null, SOCKEL_AUF_HM_VORSICHT);
    z.push(
      `- Aufstieg einer Einheit (R-69a): ` +
        (max ? `groesster der 30 Tage ${max.wert} Hm (${kurz(max.date)})` : "in 30 Tagen keiner mit Wert") +
        ` → naechste Einheit hoechstens ${grenze} Hm${vorsichtHinweis}` +
        (!l.vorsicht && vorsichtGrenze !== grenze ? `; nach einer Verletzung in den letzten 12 Monaten ${vorsichtGrenze} Hm` : "") +
        ". Nie Kilometer- und Hoehenmeter-Spitze in derselben Woche, wenn Vorsicht gilt.",
    );
  }

  const k = l.kanal;
  if (k) {
    const bekannt = k.gemessen + k.rundlauf + k.laufband;
    const herkunft = [k.gemessen ? `${k.gemessen} gemessen` : "", k.rundlauf ? `${k.rundlauf} Rundlauf` : "", k.laufband ? `${k.laufband} Laufband` : ""]
      .filter(Boolean)
      .join(", ");
    const abd = k.abdeckung != null ? Math.round(k.abdeckung * 100) : null;
    z.push(
      `- Abstieg (R-74): bekannt bei ${bekannt} von ${k.einheiten} Fuss-Einheiten in 6 Wochen${herkunft ? ` (${herkunft})` : ""}` +
        (abd != null ? `, ${abd} % der Minuten` : "") +
        `. Unbekannt heisst unbekannt: weder 0 noch gleich dem Aufstieg.` +
        (k.wochen.some((w) => w > 0) ? ` Bekannter Abstieg je Woche Mo–So (diese Woche bis heute zuerst): ${k.wochen.join(" / ")} m.` : ""),
    );
    const max30 = k.max30;
    const grenze = spitzenGrenze(max30?.wert ?? null, sockelAb);
    const frueh = k.letzteNeueSpitze ? shiftIsoDate(k.letzteNeueSpitze, Math.ceil(ABSTIEG_SPITZEN_ABSTAND_H / 24)) : null;
    const wartet = frueh != null && frueh > l.heute;
    z.push(
      `- Abstieg einer Einheit (R-72c): ` +
        (max30 ? `groesster bekannter der 30 Tage ${max30.wert} m (${kurz(max30.date)})` : "in 30 Tagen keiner bekannt") +
        ` → naechste Spitze hoechstens ${grenze} m${vorsichtHinweis}` +
        (wartet ? `, fruehestens ${kurz(frueh as string)} (72 h nach der letzten neuen Spitze)` : "") +
        ".",
    );
    for (const b of k.belastend.slice(0, 1)) {
      const bis = shiftIsoDate(b.date, b.neueSpitze ? 3 : 2);
      if (bis > l.heute) {
        z.push(
          `- Muskulaer belastend (R-74b): ${kurz(b.date)} ${b.title}, ${b.m} m bergab${b.neueSpitze ? " (neue Spitze)" : ""} — bis und mit ${kurz(shiftIsoDate(bis, -1))} keine Schluesseleinheit. ` +
            `Hoeherer Puls oder hoeheres RPE bei gleichem Tempo in diesen Tagen ist kein Formverlust (R-74c); frag nach Muskelkater.`,
        );
      }
    }
  }

  if (l.wocheAuf && l.wocheAuf.schnitt > 0) {
    const w = l.wocheAuf;
    const grenze = Math.max(1.3 * w.schnitt, w.schnitt + 300);
    if (w.diese > grenze) {
      z.push(
        `- Wochenhinweis (R-69d): ${w.diese} Hm diese Woche (seit ${kurz(w.montag)}) gegen Ø ${w.schnitt} der 4 Wochen davor — sprich die Steigerung an und frag nach Achillessehne, Wade und Knie. Ein Hinweis, kein Stopp.`,
      );
    }
  }

  if (!r) return z;

  // ── Rennen: Abfahrts-Ziel, Fenster, Taper (R-72, R-73) ──
  const abfahrt = r.abfahrtAmStueck;
  const abdeckungOk = k?.abdeckung != null && k.abdeckung >= ABDECKUNG_MIN;
  const nachfragen = " Abdeckung unter 80 %: nicht selbst melden, sondern nachfragen, welche Abfahrten er gelaufen ist (R-74d).";
  if (unterR72(r)) {
    // Ohne Profil ist die halbe Rennabfahrt unbekannt — dann gibt es kein Ziel in Metern.
    const ziel = abfahrt != null && abfahrt >= RENNABFAHRT_AB_M ? Math.round(abfahrt / 2) : null;
    const spaetestens = shiftIsoDate(r.date, -r.taperAb);
    const bestVon = shiftIsoDate(r.date, -21);
    const bestBis = shiftIsoDate(r.date, -14);
    // Das Fenster 21-14 Tage vorher (R-73a), soweit es noch vor uns liegt —
    // und ohne "am besten bis", wenn das der Termin selbst ist (A-Rennen: beides 14 Tage).
    const fenster =
      bestVon >= l.heute
        ? `spaetestens ${kurz(spaetestens)}, am besten zwischen ${kurz(bestVon)} und ${kurz(bestBis)}`
        : bestBis >= l.heute && bestBis < spaetestens
          ? `spaetestens ${kurz(spaetestens)}, am besten bis ${kurz(bestBis)}`
          : `spaetestens ${kurz(spaetestens)}`;
    const bisher = k?.max42?.wert ?? 0;
    if (r.tage > r.taperAb) {
      if (ziel == null) {
        z.push(
          `- Abfahrts-Ziel (R-72b, R-73a): die groesste Abfahrt am Stueck ist ohne Streckenprofil unbekannt (${r.abstiegGesamt} m Abstieg insgesamt, ${r.hmProKm} Hm/km) — R-72 gilt deshalb vorsorglich. ` +
            `Frag nach der Streckendatei (GPX) oder der laengsten Abfahrt; bis dahin wird nur ueber R-72c aufgebaut, die groesste Abstiegseinheit ${fenster}; ` +
            `bisher hoechstens ${bisher} m in einer Einheit (6 Wochen).` +
            (abdeckungOk ? "" : nachfragen),
        );
      } else {
        const erreicht = bisher >= ziel;
        z.push(
          `- Abfahrts-Ziel (R-72b, R-73a): halbe Rennabfahrt = ${ziel} m am Stueck, ${fenster} — ` +
            (erreicht
              ? `die 6 Wochen zeigen ${bisher} m in einer Einheit (${kurz(k?.max42?.date as string)}) — am Stueck kann es weniger gewesen sein.`
              : `bisher hoechstens ${bisher} m in einer Einheit (6 Wochen); aufgebaut wird nur ueber R-72c. Reicht die Zeit nicht, nicht aufholen, sondern ehrlich sagen (R-72d).` +
                (abdeckungOk ? "" : nachfragen)),
        );
      }
    }
    if (r.tage <= 56 && r.tage > r.taperAb && l.auffrischen) {
      const { schwelleM, letzte } = l.auffrischen;
      if (letzte == null || tage(letzte, l.heute) > 14) {
        z.push(
          `- Auffrischen (R-72e): in den letzten 14 Tagen keine Einheit mit mindestens ${schwelleM} m Abstieg bekannt — eine in gewohnter Groesse, locker.` +
            (abdeckungOk ? "" : nachfragen),
        );
      }
    }
    const letzte200 = k?.letzteAb200;
    if (r.tage > r.taperAb && (letzte200 == null || tage(letzte200, l.heute) > 28)) {
      z.push(
        `- Gewoehnung (R-72f): seit mindestens 4 Wochen keine Einheit mit 200 m Abstieg bekannt — gilt als ungewohnt, Aufbau nach R-72c von vorn ab 100–150 m locker.` +
          (abdeckungOk ? "" : nachfragen),
      );
    }
    if (r.tage <= r.taperAb) {
      const deckel = ziel != null ? Math.min(k?.max42?.wert ?? ziel, ziel) : (k?.max42?.wert ?? null);
      z.push(
        `- Taper (R-73b): ab jetzt keine neue Abstiegsspitze` +
          (ziel != null ? `, keine Einheit ab ${ziel} m bergab (halbe Rennabfahrt)` : "") +
          `, keine schnellen Bergab-Intervalle; Wochenabstieg um 50–60 % senken, die steilsten Abschnitte zuerst weg, nicht auf null.` +
          (r.tage >= 5 && r.tage <= 9 && deckel != null ? ` 5–9 Tage vorher: nur gewohnte Abfahrten bis ${Math.round(deckel / 2)} m, locker (R-73c).` : "") +
          (r.tage <= 4 ? " Letzte 4 Tage: keine geplante Bergab-Einheit, unvermeidliche Abfahrten hoechstens 150 m am Stueck (R-73d)." : "") +
          " Kraft: letzte schwere oder exzentrische Einheit mindestens 10 Tage vorher, Erhaltung 5–7 Tage vorher, in den letzten 3–4 Tagen nichts Exzentrisches (R-73e).",
      );
    }
  }

  // ── Welche Planungsregeln die Strecke ausloest (R-70, R-71, R-75-R-78) ──
  const nah = streckenRegeln(r, l);
  const fern = l.aRennen ? streckenRegeln(l.aRennen, l) : [];
  if (nah.length) z.push(`- Fuer ${l.aRennen ? r.name : "diese Strecke"} gilt: ${nah.join("; ")}.`);
  if (l.aRennen && fern.length) z.push(`- Fuer ${l.aRennen.name} (A-Rennen in ${l.aRennen.tage} Tagen) gilt: ${fern.join("; ")}.`);
  return z;
}

/**
 * Welche Planungsregeln eine Strecke ausloest. R-70, R-71 und R-78 nennen im
 * Dokument das A-Rennen als Ausloeser, R-75 ein Rennen unter R-72, R-76 und
 * R-77 jedes Rennen mit dem Profil.
 */
function streckenRegeln(r: GelaendeRennen, l: GelaendeLage): string[] {
  const regeln: string[] = [];
  const istA = r.priority === "A";
  const berg = r.hmProKm != null && r.hmProKm >= GELAENDE_HM_PRO_KM;
  if (istA && berg && l.trainingHmProKm != null && l.trainingHmProKm < (r.hmProKm as number) / 2) {
    regeln.push(`Flachland-Modus (R-70): Rennen ${r.hmProKm} Hm/km, Training der 8 Wochen ${l.trainingHmProKm} Hm/km`);
  }
  if (istA && berg && r.aufstiegGesamt != null) {
    const hmProKm = r.hmProKm as number;
    const wochen = Math.floor(r.tage / 7);
    if (r.tage > 21) {
      const phase = r.tage > 70 ? "Aufbau" : "spezifische Phase (10–3 Wochen vorher)";
      regeln.push(
        `Spezifische Vorbereitung (R-71, ${phase}, noch ${wochen} Wochen): langer Lauf im renntypischen Gelaende ab ${Math.round(0.75 * hmProKm)} Hm/km; ` +
          `groesste Einheit bis 3 Wochen vorher ${Math.round(0.6 * r.aufstiegGesamt)}–${Math.round(0.75 * r.aufstiegGesamt)} Hm (60–75 % des Rennaufstiegs; laengere Rennen: zwei Tage zusammen 50–75 %)`,
      );
    } else {
      // R-71c: die groesste spezifische Einheit liegt bis 3 Wochen vorher — danach keine groessere.
      regeln.push(`Spezifische Vorbereitung (R-71c): die groesste spezifische Einheit gehoerte bis ${kurz(shiftIsoDate(r.date, -21))} — jetzt keine groessere mehr`);
    }
  }
  if (unterR72(r)) regeln.push("exzentrische Kraft fuer Quadrizeps und Waden, beidseitig, 48 h vor Schluesseleinheiten (R-75)");
  const steil = r.sehrSteilKmAuf ?? 0;
  const anstieg = r.anstiegAmStueck;
  if (steil >= 1 || (anstieg && anstieg.prozent >= 15 && anstieg.hm >= AM_STUECK_AB_M)) {
    regeln.push(`Gehen am Steilen: ueber 20 % zuegig gehen, Gehbloecke in den letzten 8 Wochen (R-76; ${steil.toFixed(1)} km ueber 20 %)`);
  }
  if (steil > 0) regeln.push("Stoecke ab etwa 25 %, falls er sie nutzen will; mit Stoecken Puls statt RPE als Ziel (R-77)");
  // R-78 aus dem Profil; ohne Profil vorsorglich ab 20 Hm/km (19.1).
  const r78Profil = (r.anteilSteigendKm ?? 0) >= 0.15 || (anstieg?.hm ?? 0) >= AM_STUECK_AB_M;
  const r78Offen = !r.profil && berg;
  if (istA && (r78Profil || r78Offen) && r.tage <= 70 && r.tage > r.taperAb) {
    regeln.push(
      `genau ein HIT-Slot pro Belastungswoche als Bergintervall, der zweite flach; Uhr: Puls oder RPE, nie Pace (R-78, R-79` +
        (r78Profil ? ")" : `; ohne Streckenprofil vorsorglich aus ${r.hmProKm} Hm/km)`),
    );
  }
  return regeln;
}

/** Hauptsportarten, deren Training zu Fuss ist — fuer sie gilt Abschnitt 19 auch ohne Rennen. */
const FUSS_SPORTARTEN: ReadonlySet<string> = new Set(["laufsport", "triathlon"]);

/**
 * Gilt Abschnitt 19 fuer diesen Athleten? Die Regeln sind fuer Einheiten zu
 * Fuss. Vorher genuegte eine Sportart mit Strecke — in Produktion (24.09.2026)
 * bekam ein Radfahrer ohne Lauf-Rennen "hoechstens 359 Hm" aus einem
 * einzelnen Lauf. Jetzt: Hauptsportart zu Fuss, oder ein Rennen zu Fuss im
 * Fenster.
 */
export function gelaendeFuerFuss(sport: string, l: Pick<GelaendeLage, "rennen" | "aRennen">): boolean {
  return FUSS_SPORTARTEN.has(sport) || Boolean(l.rennen?.bereiche.includes("fuss") || l.aRennen?.bereiche.includes("fuss"));
}

/**
 * Zaehlen Hoehenmeter fuer diesen Athleten? Eine Sportart mit Strecke als
 * Hauptsportart ODER ein kuenftiger Wettkampf einer solchen (ein Fussballer,
 * der im Dezember einen Berglauf bestreitet). Steuert die Hoehenmeter-Zeilen
 * aus Phase 1 (auch Rad); ob Abschnitt 19 gilt, sagt gelaendeFuerFuss.
 */
export function gelaendeRelevant(
  sport: string,
  races: readonly { date: string; kind?: string | null; sport?: string | null }[],
  heute: string,
): boolean {
  return (
    STRECKEN_SPORTARTEN.has(sport as Sport) ||
    races.some(
      (r) => r.date >= heute && (r.kind ?? "wettkampf") === "wettkampf" && STRECKEN_SPORTARTEN.has((r.sport ?? sport) as Sport),
    )
  );
}

/**
 * Die Lage aus Einheiten und Wettkaempfen — der EINE Einstieg fuer Kontext
 * (lib/coach.ts) und Neuplanung (lib/plan.ts). Die vergangenen Rennen der
 * letzten 14 Tage tragen R-73h.
 *
 * Welches Rennen: das naechste A/B-Rennen mit Streckendaten im Fenster
 * (dasselbe Fenster wie "## Streckenanforderung"), aber das naechste IM
 * GELAENDE (19.1) vor einem flachen — sonst verdeckte ein flacher 10er in zwei
 * Wochen den Bergab-Aufbau fuer das Bergrennen danach. Dazu das naechste
 * A-Rennen im Gelaende, fuer R-70, R-71 und R-78.
 */
export function gelaendeLageFuer(p: {
  einheiten: readonly GelaendeEinheit[];
  races: readonly (AnforderungsRennen & { kind?: string | null })[];
  sport: string;
  level: Level;
  heute: string;
}): GelaendeLage {
  const imFenster = p.races
    .filter((r) => imAnforderungsfenster(r, p.heute, p.sport) && hatStreckendaten(r))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => {
      const a = { ...streckenAnforderung(r, p.heute, p.sport), priority: r.priority };
      return { a, gelaende: rennenImGelaende(rennenAus(a, p.level)) };
    });
  const nah = imFenster.find((x) => x.gelaende) ?? imFenster[0] ?? null;
  const naechstesA = imFenster.find((x) => x.gelaende && x.a.priority === "A") ?? null;
  const vergangene = p.races
    .filter((r) => r.date < p.heute && r.date >= shiftIsoDate(p.heute, -14) && !r.cancelledAt)
    .map((r) => ({ rennen: r, anforderung: hatStreckendaten(r) ? streckenAnforderung(r, p.heute, p.sport) : null }));
  return gelaendeLage({
    einheiten: p.einheiten,
    heute: p.heute,
    level: p.level,
    anforderung: nah?.a ?? null,
    anforderungA: naechstesA?.a ?? null,
    vergangene,
  });
}

/** Der Block fuer den Athletenkontext. Leer, wenn nichts gilt. */
export function renderGelaende(l: GelaendeLage): string {
  const z = gelaendeZeilen(l);
  if (z.length === 0) return "";
  const rennen = [l.rennen, l.aRennen].filter((r): r is GelaendeRennen => rennenImGelaende(r));
  const kopf = rennen.length
    ? `## Gelaende-Regeln (Abschnitt 19, gerechnet fuer ${rennen.map((r) => `${r.name} in ${r.tage} Tagen`).join(" und ")})`
    : "## Gelaende-Regeln (Abschnitt 19)";
  return `${kopf}\n${z.join("\n")}\n`;
}

/** R-81: die Distanz-Spitze fuer JEDEN Laeufer, auch ohne Berg. Leer ohne Laeufe. */
export function renderDistanzSpitze(l: Pick<GelaendeLage, "laengsterLauf30">): string {
  const lauf = l.laengsterLauf30;
  if (!lauf) return "";
  return (
    `Einheiten-Spitze (R-81): laengster Lauf der 30 Tage ${lauf.wert} km (${kurz(lauf.date)}) → kein Lauf ueber ` +
    `${Math.round(SPITZE_FAKTOR * lauf.wert * 10) / 10} km. Ab 10 % ueber der laengsten Einheit steigt das Verletzungsrisiko ` +
    `(5'205 Laeufer, Frandsen et al. 2025) — das Wochenverhaeltnis hing dort nicht damit zusammen. ` +
    `Die Grenze waechst mit jedem langen Lauf um 10 % — fuer den langen Lauf ist sie der naechste Schritt, kein Grund, ihn kurz zu halten.`
  );
}

/**
 * Das Kurz-Auftrag fuer das ENDE des Neuaufbau-Kontexts: die harten Zahlen.
 *
 * Wie gemeinsameTermineAuftrag: bei 77 000 Eingabe-Tokens ueberlas das Modell
 * Anweisungen in der Mitte des Kontexts (23.09.2026). Die Grenzen stehen
 * deshalb am Schluss noch einmal, knapp.
 */
export function gelaendeAuftrag(l: GelaendeLage, opts: { gelaende: boolean }): string {
  const zeilen: string[] = [];
  const lauf = l.laengsterLauf30;
  if (lauf) {
    // Die Grenze ist auch das Ziel des langen Laufs, nicht nur ein Deckel: der Plan rechnet in
    // Minuten, die Grenze in Kilometern, und bis zum 16.11.2026 rechnete niemand um (Fynns
    // Longrun blieb bei 40 Min, Analyse "kein Longrun"). Und sie waechst mit jedem langen Lauf.
    const grenze = Math.round(SPITZE_FAKTOR * lauf.wert * 10) / 10;
    zeilen.push(
      `- Kein Lauf ueber ${grenze} km (R-81). Fuer den langen Lauf ist das auch der naechste Schritt: rechne die Grenze mit der lockeren Median-Pace aus "## Reale Trainingsrealitaet" in Minuten um. Laeuft er sie, liegt sie danach bei ${Math.round(SPITZE_FAKTOR * grenze * 10) / 10} km.`,
    );
  }
  // Flach unterwegs ohne Rennen im Gelaende: die eine Zeile im Kontext reicht,
  // am Ende steht nur die Distanz.
  if (!opts.gelaende || !imGelaende(l)) {
    return zeilen.length
      ? `\n\n## Grenzen fuer diese Planung (gerechnet, 5.4.1)\n${zeilen.join("\n")}\nSie gilt fuer jede Einheit dieser 14 Tage.`
      : "";
  }
  zeilen.push(`- Keine Einheit ueber ${spitzenGrenze(l.aufstiegMax30?.wert ?? null, l.vorsicht ? SOCKEL_AUF_HM_VORSICHT : SOCKEL_AUF_HM)} Hm bergauf (R-69a).`);
  if (l.kanal) {
    zeilen.push(
      `- Keine Einheit ueber ${spitzenGrenze(l.kanal.max30?.wert ?? null, l.vorsicht ? SOCKEL_AB_M_VORSICHT : SOCKEL_AB_M)} m bergab, und zwischen zwei neuen Abstiegsspitzen 72 h (R-72c).`,
    );
    const b = l.kanal.belastend[0];
    if (b) {
      const bis = shiftIsoDate(b.date, b.neueSpitze ? 3 : 2);
      if (bis > l.heute) zeilen.push(`- Bis und mit ${kurz(shiftIsoDate(bis, -1))} keine Schluesseleinheit (R-74b, ${b.m} m bergab am ${kurz(b.date)}).`);
    }
  }
  if (l.rennen && l.rennen.tage <= l.rennen.taperAb && unterR72(l.rennen)) {
    zeilen.push(`- Taper vor ${l.rennen.name}: keine neue Abstiegsspitze, Wochenabstieg −50–60 %, letzte 4 Tage hoechstens 150 m am Stueck (R-73).`);
  }
  if (l.nachRennen) zeilen.push(`- Bis ${kurz(l.nachRennen.bis)} keine neue Abstiegsspitze und keine Schluesseleinheit (R-73h).`);
  if (zeilen.length === 0) return "";
  return `\n\n## Gelaende-Grenzen fuer diese Planung (gerechnet, Abschnitt 19)\n${zeilen.join("\n")}\nSie gelten fuer jede Einheit dieser 14 Tage. Passt ein Ziel nicht hinein, sag es, statt die Grenze zu brechen.`;
}
