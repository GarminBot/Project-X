/**
 * Pace-Zonen (Laufen): die Grenzen aus der Schwellenpace und die Zeit je
 * Zone ueber einen Zeitraum — aus den Runden der Uhr, ersatzweise aus der
 * Ø-Pace der Einheit.
 *
 * WARUM RUNDEN: Garmin liefert je Einheit die Zeit je PULS- und je
 * LEISTUNGSzone (garminDetail.zonenMinuten, leistungsZonenMinuten), aber
 * keine Zeit je Pace-Zone. Was je Einheit vorliegt, sind die Runden
 * (garminDetail.runden: Sekunden und Pace je Runde — Garmins Splits oder die
 * Kilometerrunden aus dem Apple-Health-Verlauf, lib/healthkit/workoutDetail.ts).
 * Jede Runde wandert mit ihren Sekunden in die Zone ihrer Pace. Das ist eine
 * echte Messung der Zeit je Tempo, nur so grob wie die Runden sind (ein
 * Kilometer, ein Intervall) — und die Pace ist NICHT hoehenkorrigiert: eine
 * Runde bergauf zaehlt langsamer, als sie sich angefuehlt hat.
 *
 * Decken die Runden weniger als RUNDEN_MINDESTDECKUNG der Einheit ab
 * (Altbestand ohne Splits, Runden ohne Tempo, ein Datensatz mit nur den
 * Intervallen), sagt ihre Summe nichts mehr ueber die Einheit. Dann zaehlt
 * die GANZE Einheit in die Zone ihrer Ø-Pace — als Schaetzung gezaehlt, wie
 * bei den Pulszonen ohne Zonenminuten (app/analytics/page.tsx zonenGruppen).
 * Ohne Ø-Pace fehlt die Einheit ganz.
 *
 * Reine Rechnung, keine Datenbank: die Tabelle der Zonen liegt in
 * lib/uhr/zielUmrechnung.ts (PACE_FAKTOR), hier wird sie nur angewendet.
 */

import type { GarminRunde } from "@/db/schema";
import { classifySport } from "./trainingLoad";
import { PACE_FAKTOR, paceZone } from "./uhr/zielUmrechnung";
import { paceMinSek } from "./zeitformat";

/** Die Pace, ab der jede Zone beginnt (min/km), von langsam nach schnell. */
export type PaceZonenGrenzen = { z1: number; z2: number; z3: number; z4: number };

export function paceZonenGrenzen(schwellenpace: number | null | undefined): PaceZonenGrenzen | null {
  if (!schwellenpace || !Number.isFinite(schwellenpace) || schwellenpace <= 0) return null;
  return {
    z1: schwellenpace * PACE_FAKTOR.z1,
    z2: schwellenpace * PACE_FAKTOR.z2,
    z3: schwellenpace * PACE_FAKTOR.z3,
    z4: schwellenpace * PACE_FAKTOR.z4,
  };
}

/**
 * Die fuenf Bereiche als Text, Z1 zuerst: ">5:48", "5:08–5:48", …, "<4:27".
 * Bei Pace heisst "groesser" LANGSAMER — Z1 ist also die groesste Zahl.
 * `einheit` wird angehaengt ("/km"), damit eine Zelle nicht wie eine
 * Pulszelle gelesen wird.
 */
export function paceBereiche(g: PaceZonenGrenzen, einheit = ""): string[] {
  const t = (v: number) => paceMinSek(v);
  return [`>${t(g.z1)}${einheit}`, `${t(g.z2)}–${t(g.z1)}${einheit}`, `${t(g.z3)}–${t(g.z2)}${einheit}`, `${t(g.z4)}–${t(g.z3)}${einheit}`, `<${t(g.z4)}${einheit}`];
}

export type PaceZonenEinheit = {
  type: string;
  durationMin: number;
  avgPaceMinPerKm: number | null | undefined;
  runden?: GarminRunde[] | null;
};

export type PaceZonenZeit = {
  /** Minuten je Zone 1-5. */
  minuten: number[];
  /** Laeufe, deren Runden gezaehlt wurden. */
  gemessen: number;
  /** Laeufe, die als Ganzes nach ihrer Ø-Pace eingeordnet wurden. */
  geschaetzt: number;
  /** Laeufe ohne Runden UND ohne Ø-Pace — fehlen in der Summe. */
  ohne: number;
};

/** Anteil der Einheit, den Runden mit Tempo mindestens abdecken muessen, damit sie zaehlen. */
export const RUNDEN_MINDESTDECKUNG = 2 / 3;

/** Nur Laeufe zaehlen — andere Sportarten werden hier uebersprungen, nicht vom Aufrufer. */
export function paceZonenZeit(einheiten: PaceZonenEinheit[], schwellenpace: number): PaceZonenZeit {
  const minuten = [0, 0, 0, 0, 0];
  let gemessen = 0;
  let geschaetzt = 0;
  let ohne = 0;
  for (const e of einheiten) {
    if (classifySport(e.type) !== "run") continue;
    const ausRunden = [0, 0, 0, 0, 0];
    let gedeckt = 0;
    for (const r of e.runden ?? []) {
      if (!(r.sekunden != null && r.sekunden > 0 && r.paceMinProKm != null && r.paceMinProKm > 0)) continue;
      ausRunden[paceZone(r.paceMinProKm, schwellenpace) - 1] += r.sekunden / 60;
      gedeckt += r.sekunden;
    }
    if (e.durationMin > 0 && gedeckt >= e.durationMin * 60 * RUNDEN_MINDESTDECKUNG) {
      gemessen++;
      for (let i = 0; i < 5; i++) minuten[i] += ausRunden[i];
      continue;
    }
    if (e.avgPaceMinPerKm != null && e.avgPaceMinPerKm > 0 && e.durationMin > 0) {
      geschaetzt++;
      minuten[paceZone(e.avgPaceMinPerKm, schwellenpace) - 1] += e.durationMin;
      continue;
    }
    ohne++;
  }
  return { minuten, gemessen, geschaetzt, ohne };
}
