// Mahlzeiten fuer den Athletenkontext: das Screening-Fenster UND der heutige
// Tag, aus EINER Abfrage.
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// Bis hierher holte jeder Kontext-Aufrufer nur den heutigen Tag
// (getMealsForDay). Fuer den Block "Ernaehrung heute" reicht das, fuer das
// Energieverfuegbarkeits-Screening (Abschnitt 6.1) nicht: signalZufuhr zaehlt
// Defizit-Tage in einem 7-Tage-Fenster und vergleicht mit dem Fenster davor.
// Mit einem einzigen Tag konnte die Domaene "energie" nie beurteilbar werden —
// lib/coach.ts uebergab dem Screening dauerhaft eine leere Reihe.
//
// ── WARUM EINE ABFRAGE UND NICHT ZWEI ──────────────────────────────────────
//
// Der heutige Tag ist eine Teilmenge des Fensters. Ihn getrennt zu holen waere
// nicht nur eine Abfrage mehr, sondern eine zweite Wahrheit: zwei Abfragen zu
// verschiedenen Zeitpunkten koennen unterschiedliche Zeilen sehen, und dann
// steht im selben Prompt eine andere Tagessumme als in der Reihe. Genau diese
// Klasse Widerspruch hat dieses Projekt bei den Mahlzeiten schon einmal
// beschaeftigt (Cronometer-Teilbilanz gegen Einzeleintraege).
//
// Kosten: rund 45 statt 3 Zeilen fuer einen Athleten, auf einer Tabelle mit
// Index auf user_id (Migration 0056).

import { getMealsForRange } from "./repo";
import { ZUFUHR_FENSTER_TAGE } from "./reds";
import { lastDaysZurich, zurichDayKey } from "./time";

export type MahlzeitZeile = Awaited<ReturnType<typeof getMealsForRange>>[number];

export type MahlzeitenFenster = {
  /** Alle Zeilen des Fensters, aelteste zuerst (Reihenfolge der Abfrage). */
  fenster: MahlzeitZeile[];
  /** Nur die von heute — dieselbe Menge, die getMealsForDay geliefert haette. */
  heute: MahlzeitZeile[];
};

/**
 * Wie viele Tage das Screening braucht: der laufende Tag plus zwei
 * 7-Tage-Fenster (signalZufuhr vergleicht das aktuelle mit dem vorherigen).
 */
export const MAHLZEITEN_FENSTER_TAGE = 1 + 2 * ZUFUHR_FENSTER_TAGE;

export async function ladeMahlzeitenFenster(userId: string): Promise<MahlzeitenFenster> {
  const tage = lastDaysZurich(MAHLZEITEN_FENSTER_TAGE);
  const heuteKey = tage.days[tage.days.length - 1];
  const fenster = await getMealsForRange(userId, tage.start, tage.end);
  return {
    fenster,
    heute: fenster.filter((m) => zurichDayKey(m.createdAt) === heuteKey),
  };
}
