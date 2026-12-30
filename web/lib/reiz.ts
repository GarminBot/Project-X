// Was ein Qualitaetsreiz ist und ob er ZAEHLT — fuer den Plan und fuer die
// Aufzeichnung, an EINER Stelle.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Fynns Trainingsdokument vom 11.11.2026, 4.2 Punkt 4: "Mindestdosis pro
// Qualitaetsreiz (ein Reiz 'zaehlt' erst dann): Schwellen-Reiz >= ~15-25 min,
// VO2max-Reiz >= ~12-15 min kumulierte echte Arbeitszeit im Zielband — Pausen
// zaehlen nicht mit." Der bestaetigte Fall dazu: sechs Monate formal "mit
// VO2max-Formaten" geplant, real rund sechs Minuten harte Zeit pro Woche. Bis
// dahin zaehlte jede Planzeile vom Typ "hit" oder "schwelle" als Reiz, egal wie
// kurz, und die Reiz-Bilanz zaehlte einen Lauf ab FUENF Minuten ueber der
// Schwelle (eine Zahl ohne Grundlage im Dokument).
//
// Wo das Dokument eine Spanne nennt, gilt das untere Ende (Entscheid Fynn,
// 11.11.2026): 15 Minuten Schwelle, 12 Minuten VO2max.
//
// ── DIE STEUERGROESSE DER SPORTART, NICHT DIE PULSZONEN DER UHR ─────────────
// Gemessen am 11.11.2026: beim Konto des bestaetigten Falls zeigten die
// Pulszonen der Uhr 16 Einheiten mit mindestens 12 Minuten in Zone 4 und 5,
// nach der Pace lagen 1.9 % der Laufzeit ueber der Schwelle. Ein Waechter auf
// den Geraetezonen haette den Fall nie gemeldet. Deshalb, je Einheit in dieser
// Reihenfolge:
//   1. Laufen: die Pace jeder Runde gegen die Schwellenpace (lib/paceZonen.ts),
//      ohne tragende Runden die Ø-Pace der ganzen Einheit (geschaetzt);
//   2. Rad: die Leistungszonen gegen die FTP, ohne sie die Ø-/NP-Leistung;
//   3. Puls nur als Rueckfall, und dann gegen die EIGENE Schwellenherzfrequenz
//      (Runden-Puls, sonst Zonen mit bekannter Untergrenze, sonst Ø-Puls);
//   4. zuletzt der Plan: eine harte Planzeile mit erreichter Dosis, die nicht
//      als ausgefallen gemeldet ist.
// Was nichts davon hat, ist "nicht messbar" — eine eigene Antwort, nie ein
// stilles "kein Reiz" (bei 4 von 11 Konten fehlen die Zonenminuten ganz).
//
// "An der Schwelle" ist Pace-Zone 4 (94-101 % der Schwellengeschwindigkeit),
// Leistungszone 4 (90-105 % FTP), 94-99 % des Schwellenpulses; "darueber" ist
// Zone 5 und hoeher. Ein Schwellenreiz zaehlt mit 15 Minuten AB der Schwelle
// (an + darueber), ein VO2max-Reiz mit 12 Minuten darueber. Die Grenzen sind
// die der Uhr-Ziele (lib/uhr/zielUmrechnung.ts) — hier nur angewendet.
//
// MX und Fussball: dort sind die Moto-Tage und die Vereinstermine die Reize
// (R-53, 9.3), so wie der Wochenvertrag sie zaehlt. Eine Mindestdosis gibt es
// fuer sie nicht — sie gilt fuer die Rad-/Lauf-Formate aus 4.2.
//
// Reine Rechnung, keine Datenbank. Die Zahlen je Einheit liefert
// lib/reizDatenLaden.ts (in der Datenbank summiert, siehe dort).

import type { GarminRunde, GarminZonenMinuten, PerformanceSettings } from "@/db/schema";
import { groupLikelyDuplicateActivities, ordneEinheit } from "./analyticsShaping";
import { istMxAufzeichnung, istMxEinheit } from "./mx";
import { istLeistungstest } from "./testOhneZiel";
import { DEFAULT_SOURCE_PRIORITY, MANUAL_SOURCE, mitManuell } from "./sourcePriority";
import { RUNDEN_MINDESTDECKUNG } from "./paceZonen";
import { classifySport } from "./trainingLoad";
import { PACE_FAKTOR, PCT_FTP, PCT_LTHR } from "./uhr/zielUmrechnung";
import { shiftIsoDate } from "./time";

/** 4.2 Punkt 4, unteres Ende der Spannen: so viele Minuten Arbeitszeit im Zielband braucht ein Reiz. */
export const MINDESTDOSIS_MIN = { schwelle: 15, vo2max: 12 } as const;

export type ReizArt = keyof typeof MINDESTDOSIS_MIN;

/** Welches Zielband ein Plan-Typ hat: Schwelle oder ueber der Schwelle. Alles andere ist kein Qualitaetsreiz. */
export function reizArtDesTyps(sessionTyp: string | null | undefined): ReizArt | null {
  if (sessionTyp === "schwelle") return "schwelle";
  if (sessionTyp === "hit") return "vo2max";
  return null;
}

/** Formate ueber der Schwelle (4.2), auch wenn die Zeile als "schwelle" getippt ist. */
export const VO2MAX_TEXT =
  /vo2\s?max|ueber-?schwell|über-?schwell|mikrointervall|30\s*\/\s*30|30\s*\/\s*15|13\s*[x×]\s*30|r[øo]e?nnestad|bossi|surges?\b|4\s*[x×]\s*4\s*min|h(?:ü|ue)gelwiederholung/i;

/**
 * Ist die Zeile ein VO2max-Reiz? "hit" immer, "schwelle" (oder ohne Typ) nach dem
 * Format im Text. EINE Erkennung fuer die Dosis (planDosis), den Masters-Erhalt und
 * den Entwicklungsblock (lib/masters.ts) — vorher stand sie nur dort, und dieselbe
 * Zeile "Mikrointervalle 13x30/15" mit 13 Minuten war fuer den Erhalt ein Reiz, fuer
 * den Wochenvertrag "unter der Dosis" (Pruefer-Befund 11.11.2026).
 */
export function istVo2maxReiz(z: { title?: string | null; detail?: string | null; sessionTyp?: string | null }): boolean {
  if (z.sessionTyp === "hit") return true;
  if (z.sessionTyp && z.sessionTyp !== "schwelle") return false;
  return VO2MAX_TEXT.test(`${z.title ?? ""} ${z.detail ?? ""}`);
}

/** Das Zielband einer Planzeile: der Typ, und ein VO2max-Format bleibt eines, auch als "schwelle" getippt. */
export function reizArtDerZeile(z: { sessionTyp?: string | null; title?: string | null; detail?: string | null }): ReizArt | null {
  const art = reizArtDesTyps(z.sessionTyp);
  return art === "schwelle" && istVo2maxReiz(z) ? "vo2max" : art;
}

export type PlanDosis = {
  art: ReizArt;
  mindestMin: number;
  /** null: die Zeile nennt keine Arbeitszeit (geschrieben vor dem 11.11.2026). */
  arbeitMin: number | null;
  /**
   * "erreicht"  zaehlt fuer die Wochenzahl
   * "darunter"  faerbt die Einheit, fuellt sie aber nicht — zaehlt nicht
   * "unbekannt" Altbestand ohne Zahl: zaehlt wie bisher. Jeder Schreibweg verlangt
   *             die Zahl seit dem 11.11.2026 (Edit-Werkzeug: Ablehnung; Neuaufbau:
   *             ein zweiter Versuch, ohneArbeitszeit), die Zeilen ohne sie
   *             laufen mit dem Planfenster aus. Sie als "darunter" zu zaehlen, haette am
   *             ersten Tag jede vereinbarte Wochenzahl als verfehlt gemeldet.
   *             Ebenso ein Leistungstest mit weniger Minuten: er ersetzt die harte Einheit
   *             des Tages (R-39), und seine Dauer gibt das Protokoll vor.
   */
  dosis: "erreicht" | "darunter" | "unbekannt";
};

/** Die Dosis einer Planzeile — null, wenn sie kein Qualitaetsreiz ist. */
export function planDosis(z: { sessionTyp?: string | null; arbeitMin?: number | null; title?: string | null; detail?: string | null }): PlanDosis | null {
  const art = reizArtDerZeile(z);
  if (!art) return null;
  const mindestMin = MINDESTDOSIS_MIN[art];
  const arbeitMin = typeof z.arbeitMin === "number" && Number.isFinite(z.arbeitMin) && z.arbeitMin >= 0 ? z.arbeitMin : null;
  const zuWenig = () => (istLeistungstest({ title: z.title ?? "", sessionTyp: z.sessionTyp ?? null }) ? "unbekannt" : "darunter");
  return { art, mindestMin, arbeitMin, dosis: arbeitMin == null ? "unbekannt" : arbeitMin >= mindestMin ? "erreicht" : zuWenig() };
}

/**
 * Die Arbeitszeit, wie sie in die Zeile kommt: eine ganze Zahl ab 0 fuer eine harte
 * Einheit, sonst null — eine lockere Einheit hat keine "Arbeitszeit im Zielband".
 * Fuer beide Schreibwege (Neuaufbau samt Wochenplanung, Edit-Werkzeug).
 */
export function arbeitMinFuer(w: { sessionTyp?: string | null; arbeitMin?: unknown }): number | null {
  if (!reizArtDesTyps(w.sessionTyp)) return null;
  const n = typeof w.arbeitMin === "number" ? w.arbeitMin : typeof w.arbeitMin === "string" ? Number(w.arbeitMin) : NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  // Eine Arbeitszeit ueber vier Stunden ist ein Tippfehler (Sekunden statt Minuten), keine Einheit.
  return n > 240 ? null : Math.round(n);
}

/**
 * Harte Zeilen ohne Arbeitszeit — das Pflichtfeld aus 6.4, geprueft dort, wo es sich
 * beheben laesst: im Vorschlag des Neuaufbaus, mit EINEM zweiten Versuch
 * (lib/plan.ts); das Edit-Werkzeug lehnt ohne
 * Zahl ab. Bewusst nicht als Befund auf gespeicherten Zeilen: der Altbestand von vor
 * dem 11.11.2026 hat keine Zahl und laeuft mit dem Planfenster aus — als Befund stuende
 * er zwei Wochen lang auf jeder Planseite und im Chat. Die MX-Moto hat keine Dosis.
 */
export function ohneArbeitszeit(
  zeilen: readonly { date: string; title?: string | null; detail?: string | null; sessionTyp?: string | null; arbeitMin?: unknown }[],
): string[] {
  return zeilen
    .filter((z) => reizArtDesTyps(z.sessionTyp) != null && arbeitMinFuer(z) == null && !istMxEinheit(z.title ?? "", z.detail ?? ""))
    .map(
      (z) =>
        `${z.date} "${z.title ?? ""}": harte Einheit (${z.sessionTyp}) ohne arbeitMin — trage die echte Arbeitszeit im Zielband ein ` +
        `(ohne Pausen, Ein- und Auslaufen), sonst laesst sich die Mindestdosis nicht pruefen.`,
    );
}

/** Das Feld im Antwortschema des Neuaufbaus (strict: nullable und Pflicht). */
export const ARBEIT_MIN_SCHEMA = {
  type: ["integer", "null"],
  description:
    `NUR bei sessionTyp "hit" oder "schwelle": die ECHTE Arbeitszeit im Zielband in Minuten — Pausen, Ein- und Auslaufen zaehlen NICHT. ` +
    `Beispiele: 5x6 Min an der Schwelle = 30, 3 Serien 13x30/15 s = 19.5 -> 20, 4x4 Min VO2max = 16, eine Serie 13x30/15 = 7. Bei allen anderen Typen null.`,
} as const;

/** Die Regel fuer den Prompt der Planung — eine Fassung fuer jeden Neuaufbau. */
export const ARBEIT_MIN_REGEL =
  `ARBEITSZEIT UND MINDESTDOSIS (R-84 Punkt 4): Jede Einheit mit sessionTyp "hit" oder "schwelle" traegt arbeitMin = die echte Arbeitszeit im Zielband ohne Pausen. ` +
  `Ein Schwellenreiz zaehlt erst ab ${MINDESTDOSIS_MIN.schwelle} Minuten, ein VO2max-Reiz erst ab ${MINDESTDOSIS_MIN.vo2max} Minuten — darunter "faerbt" das Format die Einheit, fuellt sie aber nicht und zaehlt weder fuer die Mindestzahl der Woche noch fuer den Masters-Pflichtreiz. ` +
  `Plane eine harte Einheit also mit genug Arbeitszeit (z. B. 3 Serien 13x30/15 statt einer), oder nenne sie, was sie ist (Steigerungen in einer lockeren Einheit sind z1z2 mit arbeitMin null).`;

/** Zaehlt eine Planzeile als Qualitaetsreiz der Woche? Unter der Dosis nicht (4.2 Punkt 4). */
export function planReizZaehlt(z: { sessionTyp?: string | null; arbeitMin?: number | null; title?: string | null; detail?: string | null }): boolean {
  const d = planDosis(z);
  return d != null && d.dosis !== "darunter";
}

// ── Aufzeichnung ────────────────────────────────────────────────────────────

/** Was die Datenbank je Einheit liefert (lib/repo.ts getReizDatenSeit) — kompakt, ohne die Runden selbst. */
export type ReizDatenZeile = {
  id: string;
  date: string;
  type: string;
  title: string;
  durationMin: number;
  distanceKm: number | null;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  elevationGainM: number | null;
  trainingseffektAnaerob: number | null;
  /** Sekunden je Pace-Zone 1-5 aus den Runden (nur mit Schwellenpace). */
  paceZonen: { gedecktSek: number; zonenSek: readonly number[] } | null;
  /** Sekunden der Runden mit Puls, und davon an/ueber der Schwelle — je gegen den Lauf- und den Rad-Schwellenpuls. */
  pulsRunden: { gedecktSek: number; lauf: { an: number; ueber: number } | null; rad: { an: number; ueber: number } | null } | null;
  leistungsZonen: GarminZonenMinuten[] | null;
  pulsZonen: GarminZonenMinuten[] | null;
  /** Die Runden selbst — nur fuer lange Einheiten (Entkopplung, lib/fundament.ts). */
  runden: GarminRunde[] | null;
  /** Wie der Puls dieser Runden gemessen ist (lib/pulsPruefung.ts). */
  sensoren?: string[] | null;
  trittfrequenz?: number | null;
  /** Quelle und Start der Zeile — nur fuer die Entdopplung (entdoppleReizZeilen). */
  source?: string;
  startedAt?: string | null;
};

/**
 * Eine Zeile je realer Einheit (CLAUDE.md: "jede Einheit genau einmal").
 *
 * getReizDatenSeit liest die Tabelle roh, und wer Garmin UND Strava verbunden hat,
 * traegt jede Einheit zweimal: die Strava-Kopie ohne Runden zaehlte als geschaetzt,
 * die Laufminuten doppelt und ein Schwellenlauf zweimal (Pruefer-Befund 11.11.2026).
 * Gruppiert wird nach derselben Regel wie fuer Dashboard und /analytics
 * (groupLikelyDuplicateActivities). Je Gruppe fuehrt die Quelle nach der Reihenfolge
 * des Athleten; jede Messung kommt von der Zeile, die sie am besten traegt (die
 * meisten gedeckten Sekunden bzw. Minuten), Dauer und Distanz vom Geraet statt von
 * einer manuellen Zeile. Zeilen ohne Quelle werden nie zusammengefuehrt.
 */
export function entdoppleReizZeilen(zeilen: readonly ReizDatenZeile[], reihenfolge?: readonly string[] | null): ReizDatenZeile[] {
  const order = mitManuell([...(reihenfolge?.length ? reihenfolge : DEFAULT_SOURCE_PRIORITY)]);
  const index = new Map(zeilen.map((z, i) => [z, i]));
  const mitQuelle = zeilen
    .filter((z) => typeof z.source === "string" && z.source.length > 0)
    .map((z) => ({
      id: z.id,
      date: z.date,
      title: z.title,
      type: z.type,
      distanceKm: z.distanceKm ?? 0,
      durationMin: z.durationMin,
      avgHr: z.avgHr,
      avgPaceMinPerKm: z.avgPaceMinPerKm,
      source: z.source as string,
      startedAt: z.startedAt ?? null,
      zeile: z,
    }));
  const raus: { zeile: ReizDatenZeile; i: number }[] = zeilen
    .filter((z) => !(typeof z.source === "string" && z.source.length > 0))
    .map((z) => ({ zeile: z, i: index.get(z)! }));
  for (const g of groupLikelyDuplicateActivities(mitQuelle)) {
    const sortiert = ordneEinheit(g.activities, order).map((a) => a.zeile);
    raus.push({ zeile: fuehreReizZeilenZusammen(sortiert), i: Math.min(...g.activities.map((a) => index.get(a.zeile)!)) });
  }
  return raus.sort((a, b) => a.i - b.i).map((r) => r.zeile);
}

/** Die beste von mehreren Messungen derselben Einheit: die mit dem groessten Mass, bei Gleichstand die erste. */
function beste<T>(werte: readonly (T | null)[], mass: (t: T) => number): T | null {
  let sieger: T | null = null;
  for (const w of werte) if (w != null && (sieger == null || mass(w) > mass(sieger))) sieger = w;
  return sieger;
}

const zonenMinuten = (zs: readonly GarminZonenMinuten[]) => zs.reduce((s, z) => s + (Number.isFinite(z.minuten) ? z.minuten : 0), 0);

function fuehreReizZeilenZusammen(g: readonly ReizDatenZeile[]): ReizDatenZeile {
  if (g.length === 1) return g[0];
  const base: ReizDatenZeile = { ...g[0] };
  // Dauer und Distanz misst das Geraet, auch wenn die manuelle Zeile fuehrt — wie
  // mergeDuplicateActivities (lib/analyticsShaping.ts).
  const geraet = g.find((z) => z.source !== MANUAL_SOURCE);
  if (base.source === MANUAL_SOURCE && geraet) {
    if ((geraet.distanceKm ?? 0) > 0) base.distanceKm = geraet.distanceKm;
    if (geraet.durationMin > 0) base.durationMin = geraet.durationMin;
  }
  if (base.durationMin <= 0) base.durationMin = g.find((z) => z.durationMin > 0)?.durationMin ?? base.durationMin;
  base.distanceKm = base.distanceKm ?? g.find((z) => z.distanceKm != null)?.distanceKm ?? null;
  base.avgHr = base.avgHr ?? g.find((z) => z.avgHr != null)?.avgHr ?? null;
  base.avgPaceMinPerKm = base.avgPaceMinPerKm ?? g.find((z) => z.avgPaceMinPerKm != null)?.avgPaceMinPerKm ?? null;
  base.avgWatts = base.avgWatts ?? g.find((z) => z.avgWatts != null)?.avgWatts ?? null;
  base.normalizedWatts = base.normalizedWatts ?? g.find((z) => z.normalizedWatts != null)?.normalizedWatts ?? null;
  base.elevationGainM = base.elevationGainM ?? g.find((z) => z.elevationGainM != null)?.elevationGainM ?? null;
  base.trainingseffektAnaerob = base.trainingseffektAnaerob ?? g.find((z) => z.trainingseffektAnaerob != null)?.trainingseffektAnaerob ?? null;
  base.paceZonen = beste(g.map((z) => z.paceZonen), (p) => p.gedecktSek);
  base.pulsRunden = beste(g.map((z) => z.pulsRunden), (p) => p.gedecktSek);
  base.leistungsZonen = beste(g.map((z) => (z.leistungsZonen?.length ? z.leistungsZonen : null)), zonenMinuten);
  base.pulsZonen = beste(g.map((z) => (z.pulsZonen?.length ? z.pulsZonen : null)), zonenMinuten);
  const mitRunden = beste(g.map((z) => (z.runden?.length ? z : null)), (z) => z.runden!.length);
  base.runden = mitRunden?.runden ?? null;
  // Der Sensor gehoert zu der Aufzeichnung, von der die Runden kommen.
  base.sensoren = mitRunden?.sensoren ?? null;
  base.trittfrequenz = mitRunden?.trittfrequenz ?? null;
  return base;
}

export type ReizMessung = {
  /** null = nicht messbar. "plan" setzt erst reizVerlauf ein. */
  quelle: "pace" | "watt" | "puls" | "sportart" | null;
  /** Aus Runden/Zonen gemessen oder aus dem Mittelwert der ganzen Einheit geschaetzt. */
  genau: boolean;
  /** Minuten an der Schwelle (Zone 4) und darueber (Zone 5 und hoeher). */
  anMin: number;
  ueberMin: number;
};

export type ReizUrteil = {
  /** Der Reiz, den die Einheit setzt, wenn sie die Dosis erreicht. */
  art: ReizArt | "sportart" | null;
  /** Erreicht sie die Mindestdosis? */
  zaehlt: boolean;
  /** Harte Zeit vorhanden, aber unter der Dosis ("faerbt, fuellt nicht"). */
  darunter: boolean;
  messung: ReizMessung;
};

const NICHT_MESSBAR: ReizMessung = { quelle: null, genau: false, anMin: 0, ueberMin: 0 };

/** Das Urteil aus den Minuten: VO2max mit 12 Minuten darueber, sonst Schwelle mit 15 Minuten ab der Schwelle. */
export function urteilAusMessung(m: ReizMessung): ReizUrteil {
  if (m.quelle === "sportart") return { art: "sportart", zaehlt: true, darunter: false, messung: m };
  if (m.quelle == null) return { art: null, zaehlt: false, darunter: false, messung: m };
  if (m.ueberMin >= MINDESTDOSIS_MIN.vo2max) return { art: "vo2max", zaehlt: true, darunter: false, messung: m };
  if (m.anMin + m.ueberMin >= MINDESTDOSIS_MIN.schwelle) return { art: "schwelle", zaehlt: true, darunter: false, messung: m };
  // Eine Minute Puls-Spitze ist kein Reiz "unter der Dosis" — erst ab zwei Minuten harter Zeit.
  return { art: null, zaehlt: false, darunter: m.anMin + m.ueberMin >= 2, messung: m };
}

/** Die Schwellen, gegen die gemessen wird — aus den Leistungseinstellungen. */
export type ReizSchwellen = {
  schwellenpace: number | null;
  ftp: number | null;
  lthrLauf: number | null;
  lthrRad: number | null;
};

export function reizSchwellenAus(s: PerformanceSettings | null | undefined): ReizSchwellen {
  const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  return {
    schwellenpace: pos(s?.thresholdPaceMinPerKm),
    ftp: pos(s?.ftpWatts),
    lthrLauf: pos(s?.lthrRun),
    lthrRad: pos(s?.lthrRide),
  };
}

const minuten = (sek: number) => sek / 60;

/** Zonen mit Untergrenze gegen eine Schwelle einordnen; ohne Untergrenze nach der Zonennummer (Coggan bzw. 5 Pulszonen). */
function zonenAnUeber(
  zonen: readonly GarminZonenMinuten[],
  schwelle: number,
  grenzen: { an: number; ueber: number },
  nachNummer: { an: number; ueber: number } | null,
): { an: number; ueber: number } | null {
  if (zonen.length === 0) return null;
  const mitGrenze = zonen.every((z) => typeof z.von === "number");
  if (!mitGrenze && !nachNummer) return null;
  let an = 0;
  let ueber = 0;
  for (const z of zonen) {
    const m = Number.isFinite(z.minuten) ? z.minuten : 0;
    if (mitGrenze) {
      const anteil = (z.von as number) / schwelle;
      if (anteil >= grenzen.ueber) ueber += m;
      else if (anteil >= grenzen.an) an += m;
    } else if (nachNummer) {
      if (z.zone >= nachNummer.ueber) ueber += m;
      else if (z.zone >= nachNummer.an) an += m;
    }
  }
  return { an, ueber };
}

/**
 * Wie hart war EINE Einheit — gemessen an der Steuergroesse ihrer Sportart.
 *
 * `hauptSport`: MX und Fussball zaehlen ihre Moto- bzw. Fussballeinheit als Reiz
 * der Sportart (keine Dosis).
 */
export function messeEinheit(e: ReizDatenZeile, s: ReizSchwellen, hauptSport?: string | null): ReizMessung {
  const bucket = classifySport(e.type);
  const dauer = Math.max(0, e.durationMin);
  if (dauer <= 0) return NICHT_MESSBAR;

  if (hauptSport === "mx" && bucket === "other" && istMxAufzeichnung(e.type, e.title)) {
    return { quelle: "sportart", genau: true, anMin: 0, ueberMin: 0 };
  }
  if (hauptSport === "fussball" && /fu(ss|ß)ball|soccer|football/i.test(`${e.type} ${e.title}`)) {
    return { quelle: "sportart", genau: true, anMin: 0, ueberMin: 0 };
  }

  // 1. Laufen ueber die Pace.
  if (bucket === "run" && s.schwellenpace) {
    const p = e.paceZonen;
    if (p && p.gedecktSek >= dauer * 60 * RUNDEN_MINDESTDECKUNG) {
      return { quelle: "pace", genau: true, anMin: minuten(p.zonenSek[3] ?? 0), ueberMin: minuten(p.zonenSek[4] ?? 0) };
    }
    if (e.avgPaceMinPerKm && e.avgPaceMinPerKm > 0) {
      const f = e.avgPaceMinPerKm / s.schwellenpace;
      return { quelle: "pace", genau: false, anMin: f < PACE_FAKTOR.z3 && f >= PACE_FAKTOR.z4 ? dauer : 0, ueberMin: f < PACE_FAKTOR.z4 ? dauer : 0 };
    }
  }

  // 2. Rad ueber die Leistung (Coggan: Zone 4 = 90-105 % FTP, darueber Zone 5+).
  if (bucket === "ride" && s.ftp) {
    const z = e.leistungsZonen?.length
      ? zonenAnUeber(e.leistungsZonen, s.ftp, { an: PCT_FTP[2], ueber: PCT_FTP[3] }, { an: 4, ueber: 5 })
      : null;
    if (z) return { quelle: "watt", genau: true, anMin: z.an, ueberMin: z.ueber };
    const w = e.normalizedWatts ?? e.avgWatts;
    if (w && w > 0) {
      const f = w / s.ftp;
      return { quelle: "watt", genau: false, anMin: f >= PCT_FTP[2] && f < PCT_FTP[3] ? dauer : 0, ueberMin: f >= PCT_FTP[3] ? dauer : 0 };
    }
  }

  // 3. Puls gegen den EIGENEN Schwellenpuls — nie die Zonen der Uhr nach ihrer Nummer.
  const lthr = bucket === "ride" ? s.lthrRad : (s.lthrLauf ?? s.lthrRad);
  if (lthr && bucket !== "swim") {
    const pr = e.pulsRunden;
    const seite = bucket === "ride" ? pr?.rad : pr?.lauf ?? pr?.rad;
    if (pr && seite && pr.gedecktSek >= dauer * 60 * RUNDEN_MINDESTDECKUNG) {
      return { quelle: "puls", genau: true, anMin: minuten(seite.an), ueberMin: minuten(seite.ueber) };
    }
    const z = e.pulsZonen?.length ? zonenAnUeber(e.pulsZonen, lthr, { an: PCT_LTHR.z3, ueber: PCT_LTHR.z4 }, null) : null;
    if (z) return { quelle: "puls", genau: true, anMin: z.an, ueberMin: z.ueber };
    // Der Ø-Puls der GANZEN Einheit nur fuer Lauf und Rad: bei HIIT, Hyrox oder Kraft
    // mit Uhr machte ein hoher Schnitt die ganze Dauer zum Schwellenreiz (Pruefer-Befund
    // 11.11.2026). Dort zaehlen nur Runden und Zonen mit bekannter Untergrenze.
    if (e.avgHr && e.avgHr > 0 && bucket !== "other") {
      const f = e.avgHr / lthr;
      return { quelle: "puls", genau: false, anMin: f >= PCT_LTHR.z3 && f < PCT_LTHR.z4 ? dauer : 0, ueberMin: f >= PCT_LTHR.z4 ? dauer : 0 };
    }
  }
  return NICHT_MESSBAR;
}

// ── Verlauf: der letzte Reiz, fuer den Waechter (R-86) ─────────────────────

export type ReizPlanZeile = { date: string; sessionTyp?: string | null; arbeitMin?: number | null; outcome?: string | null; title?: string | null; detail?: string | null };

export type ReizVerlauf = {
  /** Der juengste Tag mit einem Reiz, der die Dosis erreicht (gemessen oder geplant und nicht ausgefallen). */
  letzterReiz: string | null;
  letzteQuelle: ReizMessung["quelle"] | "plan" | null;
  /** Tage seit dem letzten Reiz, oder seit Beginn des Fensters, wenn keiner darin liegt. */
  tageOhne: number | null;
  /** Einheiten im Fenster: messbar (Steuergroesse vorhanden) und gesamt. */
  messbar: number;
  einheiten: number;
  /** Ab hier traegt die Aufzeichnung: die erste Einheit, oder nach einer Luecke das Ende der Luecke. */
  datenSeit: string | null;
  /**
   * Bis zu diesem Tag im Fenster hat er trainiert, ohne alles aufzuzeichnen (`ohnePauseBis`). Was davor
   * fehlt, ist eine Luecke in den Daten und nie "kein Reiz"; gezaehlt wird erst ab dem Tag danach.
   */
  lueckeBis: string | null;
  /** Einheiten mit harter Zeit unter der Dosis im Fenster. */
  darunter: number;
  /**
   * Ist "kein Reiz" eine Aussage? Nur, wenn die Daten das ganze Fenster abdecken und
   * mindestens die Haelfte der Einheiten messbar war — sonst ist es "nicht messbar".
   */
  aussagekraeftig: boolean;
};

/** Mindestanteil messbarer Einheiten, damit "kein Reiz in X Wochen" eine Aussage ueber das Training ist. */
export const MESSBAR_MIN_ANTEIL = 0.5;

/**
 * Der letzte Reiz in `fensterTage`. Der Plan zaehlt mit, wo er reicht (vergangene
 * Planzeilen stehen PLAN_RUECKBLICK_TAGE): eine harte Zeile mit Dosis, als gemacht
 * bewertet. Sie belegt den Reiz, wo die Messung fehlt — eine messbare Aufzeichnung
 * desselben Tages ohne Reiz widerlegt sie, nie umgekehrt.
 */
export function reizVerlauf(a: {
  daten: readonly ReizDatenZeile[];
  plan?: readonly ReizPlanZeile[];
  schwellen: ReizSchwellen;
  heute: string;
  fensterTage: number;
  hauptSport?: string | null;
  /** Erste aufgezeichnete Einheit ueberhaupt (auch vor dem Fenster). */
  ersteEinheit?: string | null;
  /**
   * profile.fundament.ohnePauseBis: bis dahin hat er nach eigenen Worten trainiert, nur nicht alles
   * aufgezeichnet. Pflicht, damit kein Aufrufer es vergisst: am 28.12.2026 schickten beide Waechter
   * jemandem «seit zwoelf Wochen keine Einheit an der Schwelle», der das am Vortag klargestellt hatte.
   * Eine einzelne Fahrt aus dem Fruehling liess die Aufzeichnung lueckenlos aussehen.
   */
  ohnePauseBis: string | null;
}): ReizVerlauf {
  const ab = shiftIsoDate(a.heute, -(a.fensterTage - 1));
  const drin = a.daten.filter((e) => e.date >= ab && e.date <= a.heute && e.durationMin > 0);
  let letzter: string | null = null;
  let quelle: ReizVerlauf["letzteQuelle"] = null;
  let messbar = 0;
  let darunter = 0;
  // Tage mit messbarer Aufzeichnung: true, wenn an diesem Tag ein Reiz gemessen wurde.
  const gemessen = new Map<string, boolean>();
  for (const e of drin) {
    const m = messeEinheit(e, a.schwellen, a.hauptSport);
    if (m.quelle != null) messbar++;
    const u = urteilAusMessung(m);
    if (m.quelle != null) gemessen.set(e.date, (gemessen.get(e.date) ?? false) || u.zaehlt);
    if (u.darunter) darunter++;
    if (u.zaehlt && (letzter == null || e.date > letzter)) {
      letzter = e.date;
      quelle = m.quelle;
    }
  }
  for (const z of a.plan ?? []) {
    if (z.date < ab || z.date > a.heute) continue;
    // Der Plan belegt nur, was GEMACHT wurde: "teilweise" ist nicht die Dosis, und
    // "gemacht" heisst bei comparePlanToActual nur, dass eine Aufzeichnung dazu passt.
    // Zeigt eine messbare Aufzeichnung desselben Tages keinen Reiz, widerlegt sie den
    // Plan — der bestaetigte Fall war genau so eine "gemachte" VO2max-Einheit mit kaum
    // harter Zeit (Pruefer-Befund 11.11.2026).
    if (z.outcome !== "gemacht" || gemessen.get(z.date) === false) continue;
    const zaehlt =
      planDosis(z)?.dosis === "erreicht" ||
      (a.hauptSport === "mx" && istMxEinheit(z.title ?? "", z.detail ?? ""));
    if (zaehlt && (letzter == null || z.date > letzter)) {
      letzter = z.date;
      quelle = "plan";
    }
  }
  const tage = (von: string) => Math.round((Date.parse(`${a.heute}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
  const erste = a.ersteEinheit ?? (drin.length ? [...drin].map((e) => e.date).sort()[0] : null);
  const lueckeBis = a.ohnePauseBis && a.ohnePauseBis >= ab && a.ohnePauseBis <= a.heute ? a.ohnePauseBis : null;
  const datenSeit = erste && lueckeBis && lueckeBis > erste ? lueckeBis : erste;
  const deckt = datenSeit != null && datenSeit <= ab;
  return {
    letzterReiz: letzter,
    letzteQuelle: quelle,
    tageOhne: letzter ? tage(letzter) : deckt ? a.fensterTage : datenSeit ? tage(datenSeit) : null,
    messbar,
    einheiten: drin.length,
    datenSeit,
    lueckeBis,
    darunter,
    aussagekraeftig: deckt && drin.length > 0 && messbar >= drin.length * MESSBAR_MIN_ANTEIL,
  };
}
