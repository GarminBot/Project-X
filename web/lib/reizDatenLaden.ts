// Die Zahlen je Einheit fuer Reiz-Bilanz, Waechter und Fundamentphase — ein Lader
// fuer die Aufrufer von buildAthleteContext (beide Chat-Wege, Neuaufbau,
// Nachtlauf), wie ladeEigenePrognoseKontext.
//
// Warum ein eigener Abruf: getActivities laedt die Runden nur fuer die 20
// neuesten Zeilen. Die Rechnung braucht sie fuer JEDE Einheit der letzten zwoelf
// Wochen — aber nicht die Runden selbst, nur ihre Summen je Zone (lib/repo.ts
// getReizDatenSeit), und die Runden nur der langen Einheiten.
//
// Ersetzt lib/reizBilanzLaden.ts (11.11.2026): vorher lud er nur die Pace-Summen
// der Laeufe; jetzt kommen Rad (Leistung) und Puls in derselben Abfrage mit.
//
// Wirft nie. null heisst: nicht ladbar — die Bloecke sagen dann, dass sie in
// diesem Zug fehlen, statt aus der unvollstaendigen Liste zu rechnen.

import type { PerformanceSettings } from "@/db/schema";
import { entdoppleReizZeilen, reizSchwellenAus, type ReizDatenZeile, type ReizSchwellen } from "./reiz";
import { KRITERIEN_WOCHEN } from "./fundament";
import { getErsteEinheitDatum, getReizDatenSeit } from "./repo";
import { sichtbareSchwellen } from "./thresholds";
import { shiftIsoDate, wochenMontag } from "./time";
import { PACE_FAKTOR, PCT_LTHR } from "./uhr/zielUmrechnung";

/** So weit reichen Reiz-Bilanz und Waechter zurueck: zwoelf Wochen (R-86). */
export const REIZ_FENSTER_TAGE = 84;

export type ReizDaten = {
  zeilen: ReizDatenZeile[];
  schwellen: ReizSchwellen;
  /** Die erste aufgezeichnete Einheit ueberhaupt — reicht die Aufzeichnung ueber das Fenster? */
  ersteEinheit: string | null;
  heute: string;
};

export async function ladeReizDaten(
  userId: string,
  performanceSettings: PerformanceSettings | null | undefined,
  heute: string,
  /** Die Quellen-Reihenfolge des Athleten (athlete_profiles.source_priority) fuer die Entdopplung. */
  quellenFolge?: readonly string[] | null,
): Promise<ReizDaten | null> {
  // Dieselben Schwellen, die der Athlet sieht (lib/thresholds.ts) — nie ein verborgener Rohwert.
  const schwellen = reizSchwellenAus(sichtbareSchwellen(performanceSettings) ?? null);
  try {
    const [zeilen, ersteEinheit] = await Promise.all([
      getReizDatenSeit(userId, shiftIsoDate(heute, -(REIZ_FENSTER_TAGE - 1)), {
        schwellenpace: schwellen.schwellenpace,
        faktor: PACE_FAKTOR,
        lthrLauf: schwellen.lthrLauf,
        lthrRad: schwellen.lthrRad,
        puls: { an: PCT_LTHR.z3, ueber: PCT_LTHR.z4 },
        // Die Runden nur fuer das Fenster der Kriterien (Entkopplung, lib/fundament.ts).
        rundenAb: shiftIsoDate(wochenMontag(heute), -7 * KRITERIEN_WOCHEN),
      }),
      getErsteEinheitDatum(userId),
    ]);
    // Je reale Einheit eine Zeile: Garmin und Strava tragen sonst jeden Lauf zweimal.
    return { zeilen: entdoppleReizZeilen(zeilen, quellenFolge), schwellen, ersteEinheit, heute };
  } catch (err) {
    console.warn(`Reiz-Daten fuer ${userId} nicht ladbar:`, err);
    return null;
  }
}
