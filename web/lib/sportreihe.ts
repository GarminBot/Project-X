// Sportart-Grenze fuer Reihen und Schwellen.
//
// Der Anlass (07.09.2026): auf /analytics lag in der Rad-Leistungsreihe ein
// Punkt "Morning Run" mit 310 W — und mit ihm 64 weitere Laeufe. Erich traegt
// einen Laufleistungsmesser (Stryd, CP 373 W), und Laufwatt landen in
// DENSELBEN Spalten wie Radwatt (activities.avg_watts/normalized_watts). Das
// ist richtig so: die Spalte ist sportneutral, ein Watt ist ein Watt. Falsch
// war die Reihe: sie las "alles mit Watt" und legte die Rad-FTP darunter.
//
// Gegen 180 W Rad-FTP sind 310 W Laufleistung "ueber der FTP im roten
// Bereich" — gegen 373 W Stryd-CP sind sie ein lockerer Grundlagenlauf. Die
// Zahl war nie falsch, nur ihr Massstab. Deshalb gibt es hier GENAU EINE
// Stelle, die sagt, welche Schwelle zu welcher Sportart gehoert, und eine,
// die eine Reihe auf eine Sportart begrenzt. Wer Watt gegen eine Schwelle
// stellt oder eine Watt-Reihe zeichnet, geht hier durch — der Test in
// tests/sportreihe.test.mjs haelt das fest.
//
// Was das NICHT ist: eine Korrektur gespeicherter Daten. Es gibt nichts zu
// korrigieren. Ein Lauf mit 310 W ist ein Lauf mit 310 W.

import type { PerformanceSettings } from "@/db/schema";
import { classifySport, type SportBucket } from "./trainingLoad";

export type Schwellenleistung = {
  watt: number | null;
  /** Welches Feld die Schwelle stellt — fuer Beschriftung und Erklaerung. */
  feld: "ftpWatts" | "strydCpWatts" | null;
  sport: SportBucket;
};

/**
 * Die Schwellenleistung, gegen die eine Einheit dieses Typs zu messen ist.
 *
 * Rad → FTP. Laufen → Stryd-CP (Critical Power). Alles andere → keine: fuer
 * Schwimmen, Kraft oder Fussball gibt es keine Watt-Schwelle, und eine
 * geliehene FTP waere genau der Fehler, den dieses Modul beseitigt. Ohne
 * passende Schwelle bleibt der Intensitaetsfaktor leer — lieber keine Zahl
 * als eine gegen den falschen Massstab.
 */
export function schwellenleistungFuer(type: string, settings: PerformanceSettings | null | undefined): Schwellenleistung {
  const sport = classifySport(type);
  const zahl = (v: number | undefined): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  if (sport === "ride") return { watt: zahl(settings?.ftpWatts), feld: "ftpWatts", sport };
  if (sport === "run") return { watt: zahl(settings?.strydCpWatts), feld: "strydCpWatts", sport };
  return { watt: null, feld: null, sport };
}

/**
 * Eine Reihe auf GENAU eine Sportart begrenzen. Trivial — und genau deshalb
 * als Funktion: die Analytics-Reihe hat sie vergessen, weil der Filter dort
 * ein Einzeiler zwischen zwanzig anderen war.
 */
export function nurSportart<T extends { type: string }>(activities: readonly T[], sport: SportBucket): T[] {
  return activities.filter((a) => classifySport(a.type) === sport);
}

/**
 * Welche Sportart-Reihe fuer die Hauptsportart des Profils gemeint ist —
 * fuer Trends, die nur EINE Sportart abbilden duerfen (aerobe Oekonomie,
 * VO2max-Abgleich). Fuer Sportarten ohne Ausdauer-Reihe (MX, Ski, Fitness)
 * gibt es keine Vorgabe; dann entscheidet die Mehrheit der Einheiten.
 */
export function hauptSportBucket(profileSport: string | null | undefined): "run" | "ride" | undefined {
  if (profileSport === "radsport" || profileSport === "mtb") return "ride";
  if (profileSport === "laufsport" || profileSport === "triathlon" || profileSport === "hyrox") return "run";
  return undefined;
}
