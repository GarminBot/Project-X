// Der lange Lauf je Woche (Entscheid vom 17.11.2026, Koordination im Auftrag von Fynn:
// "ja, für die Laufsportarten … als gezählte Wochenabmachung im Wochenvertrag").
//
// Lokaler Teil, nicht aus Fynns Master-Fassung: bis hier verlangte kein Code einen langen Lauf.
// Fynn lief vom 28.09. bis 15.11.2026 keinen Lauf über 60 Minuten; die Median-Dauer (43 Min)
// hielt jeden lockeren Lauf und den Sonntag bei rund 40 Minuten (Bericht
// .local/analyse-longrun-velo-2026-11-15.md).
//
// WAS "LANG" IST, kommt aus der bestehenden Rechnung, keine neue feste Minutenzahl: die
// Trainingsrealitaet (lib/trainingsRealitaet.ts) nennt "laengste" ab dem 1.15-Fachen des
// Medians einer Zeile, und die lange Einheit waechst von der laengsten aus hoechstens um 10 %
// (Laengengrenze, R-81). Ein Lauf zaehlt hier als lang ab dem 1.15-Fachen des Medians seiner
// Laeufe der letzten acht Wochen — gerechnet ueber alle Laeufe (ohne Puls-Band: der
// Pruef-Kontext traegt die Schwellen nicht, und lange Laeufe liegen ohnehin im lockeren Band).
//
// WIE ES ZAEHLT: weich wie eine fehlende Qualitaet — eine Warnung auf /plan in den Worten des
// Athleten und ein zweiter Versuch im Neuaufbau, kein Netz, das selbst einen Lauf eintraegt.
// Nicht verlangt in Entlastung, Taper, Wettkampfwoche, Lager, Rennserie, Krankheit,
// Beschwerde und Wiedereinstieg — und nicht in der Fundamentphase, die ihre eigenen Regeln hat.

import { berechneTrainingsRealitaet } from "./trainingsRealitaet";
import type { AusnahmeArt } from "./wochenvertrag";

/** Die Hauptsportarten, fuer die eine lange Einheit je Woche gilt. */
export const LANGER_LAUF_SPORTARTEN: ReadonlySet<string> = new Set(["laufsport", "triathlon"]);

/** Ab dem 1.15-Fachen des Medians ist ein Lauf lang — dieselbe Schwelle wie "laengste" in der Trainingsrealitaet. */
export const LANG_FAKTOR = 1.15;

/** Was den langen Lauf in einer Woche ruhen laesst — aus Struktur, nie aus dem Phasen-Label. */
export const LANGER_LAUF_RUHT: ReadonlySet<AusnahmeArt> = new Set<AusnahmeArt>([
  "deload",
  "taper",
  "wettkampf",
  "lager",
  "rennserie",
  "krank",
  "beschwerde",
  "wiedereinstieg",
]);

export type LangerLaufSoll = {
  /** Ein Lauf ab so vielen Minuten zaehlt als lang. */
  abMin: number;
  /** Der laengste Lauf der letzten acht Wochen — von dort waechst der lange Lauf (R-81). */
  laengsteMin: number;
  /** Der Median, aus dem die Schwelle kommt (fuer die Texte). */
  medianMin: number;
};

/**
 * Die Schwelle des langen Laufs aus den aufgezeichneten Einheiten. null, wenn die
 * Hauptsportart keinen verlangt oder zu wenige Laeufe da sind (unter drei in acht Wochen):
 * dann ist "lang" nicht zu rechnen, und eine erfundene Zahl gibt es nicht.
 */
export function langerLaufSoll(
  sport: string | null | undefined,
  aktivitaeten: readonly { date: string; type: string; durationMin: number; distanceKm?: number | null }[],
  heute: string,
): LangerLaufSoll | null {
  if (!sport || !LANGER_LAUF_SPORTARTEN.has(sport)) return null;
  const r = berechneTrainingsRealitaet(
    aktivitaeten.map((a) => ({ date: a.date, type: a.type, title: null, durationMin: a.durationMin, distanceKm: a.distanceKm ?? 0, avgHr: null, avgPaceMinPerKm: null })),
    null,
    heute,
  );
  const g = r.gruppen.find((x) => x.sport === "run");
  if (!g || g.medianDauer <= 0) return null;
  return { abMin: Math.ceil(g.medianDauer * LANG_FAKTOR), laengsteMin: Math.round(g.maxDauer), medianMin: g.medianDauer };
}
