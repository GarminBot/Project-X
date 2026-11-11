// Die Zonen-Sekunden aller Laeufe der letzten 84 Tage fuer die Reiz-Bilanz
// (lib/reizBilanz.ts) — ein Lader fuer die Aufrufer von buildAthleteContext, wie
// ladeEigenePrognoseKontext.
//
// Warum ein eigener Abruf: getActivities laedt die Runden nur fuer die 20
// neuesten Zeilen. Die Bilanz braucht sie fuer JEDEN Lauf im Fenster — aber nicht
// die Runden selbst, nur ihre Summe je Zone. Die rechnet die Datenbank
// (lib/repo.ts getRundenZonenSeit): rund fuenfzig kleine Zeilen statt aller
// Runden.
//
// Wirft nie. null heisst: nicht ladbar — der Block sagt dann, dass er in diesem
// Zug fehlt, statt aus der unvollstaendigen Liste zu rechnen.

import type { PerformanceSettings } from "@/db/schema";
import type { RundenZonen } from "./reizBilanz";
import { getRundenZonenSeit } from "./repo";
import { sichtbareSchwellen } from "./thresholds";
import { shiftIsoDate } from "./time";
import { PACE_FAKTOR } from "./uhr/zielUmrechnung";

/** So weit reicht die Bilanz zurueck (lib/reizBilanz.ts TAGE_LANG). */
const FENSTER_TAGE = 84;

export async function ladeRundenZonen(
  userId: string,
  performanceSettings: PerformanceSettings | null | undefined,
  heute: string,
): Promise<Map<string, RundenZonen> | null> {
  const schwellenpace = sichtbareSchwellen(performanceSettings)?.thresholdPaceMinPerKm ?? null;
  // Ohne Schwellenpace gibt es keine Zonen — eine leere Karte, kein Fehler.
  if (!schwellenpace || schwellenpace <= 0) return new Map();
  try {
    const zeilen = await getRundenZonenSeit(userId, shiftIsoDate(heute, -(FENSTER_TAGE - 1)), schwellenpace, PACE_FAKTOR);
    return new Map(zeilen.map((z) => [z.id, { gedecktSek: z.gedecktSek, zonenSek: z.zonenSek }]));
  } catch (err) {
    console.warn(`Reiz-Bilanz fuer ${userId}: Runden-Zonen nicht ladbar:`, err);
    return null;
  }
}
