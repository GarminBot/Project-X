// Was eine Aufzeichnung falsch gemessen hat, zaehlt nicht zur Last (R-128, 25.12.2026).
//
// ── DER ANLASS (R-128, Auftrag «Stabilisierung nach Audit») ─────────────────
// Die Lastpruefung laeuft auf bereinigten Daten: ohne Dubletten (lib/analyticsShaping.ts
// mergeDuplicateActivities), ohne vergessene Stopps, ohne unmoegliche Werte.
//
// ── WORAN EIN VERGESSENER STOPP ZU ERKENNEN IST ─────────────────────────────
// An der letzten Runde: sie dauert lange, kommt nicht vom Fleck, und der Puls ist tiefer. NICHT am
// Schnitt der ganzen Einheit. An 1155 echten Einheiten eines Jahres traf «halb so schnell wie sonst und
// tiefer Puls» fuenfmal, und jedes Mal war es Training: Lauf-ABC in der Halle, eine Alltagsfahrt, ein
// Tag mit langen Pausen. «Lange unter der ersten Pulszone» traf 19-mal, meist ruhige Ausfahrten. Eine
// stehende letzte Runde gab es in keiner der 626 Einheiten mit mehreren Runden: sie nimmt niemandem
// etwas weg, der trainiert hat.
//
// Ohne Weg (Kraft, Vereinstraining) laesst sich ein vergessener Stopp nicht erkennen; dort zaehlt die Dauer.
//
// ── EINE STELLE FUER ALLE RECHNUNGEN ────────────────────────────────────────
// Tageslast (activityLoad), Wochensprung, Wochenumfang und Last je Sportart (umfangsMinuten), die
// Wochenbalken (computeWeeklyVolume) und die Einheiten-Spitze: so steht in der App die Zahl, mit der die
// Pruefung rechnet. Die Einheit selbst zeigt weiter, was die Uhr aufgezeichnet hat.
//
// Rein. Der Typ aus trainingLoad.ts ist nur ein Typ: ein echter Import waere ein Kreis.

import { STARTWERTE } from "./startwerte";
import type { SportBucket } from "./trainingLoad";

const M = STARTWERTE.messfehler;

type Runde = { distanzM?: number | null; sekunden?: number | null; puls?: number | null };
export type Aufzeichnung = { durationMin: number; distanceKm?: number | null; avgHr?: number | null; garminDetail?: unknown };

/** Alle Runden stehen nur bei den neuesten Einheiten, die letzte bei jeder (lib/repo.ts GARMIN_SKALAR). */
function letzteRunde(detail: unknown): Runde | null {
  const d = detail as { runden?: Runde[] | null; letzteRunde?: Runde | null } | null | undefined;
  return (Array.isArray(d?.runden) ? d.runden.at(-1) : null) ?? d?.letzteRunde ?? null;
}

/** So viele Minuten lief die Uhr am Schluss im Stehen weiter. 0: nichts dergleichen. */
export function standAmEnde(e: Aufzeichnung): number {
  const runde = letzteRunde(e.garminDetail);
  const minuten = (runde?.sekunden ?? 0) / 60;
  if (!runde || minuten < M.standAbMin || minuten >= e.durationMin) return 0;
  const km = (runde.distanzM ?? 0) / 1000;
  // Ohne Weg davor sagt eine Runde ohne Weg nichts: Rolle, Halle, Kraft.
  const davorKmh = ((e.distanceKm ?? 0) - km) / ((e.durationMin - minuten) / 60);
  if (davorKmh < M.standVorherKmh || km / (minuten / 60) > M.standBisKmh) return 0;
  if (runde.puls != null && e.avgHr != null && runde.puls > e.avgHr * M.standPulsAnteil) return 0;
  return Math.round(minuten);
}

/** Die Minuten, die als Training zaehlen. */
export const trainierteMinuten = (e: Aufzeichnung): number => e.durationMin - standAmEnde(e);

/** Der Durchschnittspuls dieser Minuten; null, wenn keiner da ist oder der Sensor Unsinn gemessen hat. */
export function trainingsPuls(e: Aufzeichnung): number | null {
  if (e.avgHr == null || e.avgHr < M.pulsVon || e.avgHr > M.pulsBis) return null;
  const stand = standAmEnde(e);
  const puls = letzteRunde(e.garminDetail)?.puls;
  return stand > 0 && puls != null ? (e.avgHr * e.durationMin - puls * stand) / (e.durationMin - stand) : e.avgHr;
}

/** So schnell ist im Schnitt einer ganzen Einheit niemand: dann stimmt der Weg nicht (GPS-Sprung, Heimfahrt mit laufender Uhr). */
export function wegUnmoeglich(e: { durationMin?: number | null; distanceKm?: number | null }, sport: SportBucket): boolean {
  const hoechst = sport === "other" ? null : M.hoechstTempoKmh[sport];
  return hoechst != null && (e.distanceKm ?? 0) > 0 && (e.durationMin ?? 0) > 0 && e.distanceKm! / (e.durationMin! / 60) > hoechst;
}
