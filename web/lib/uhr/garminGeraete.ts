// Welche Garmin-Uhr nimmt ein Training mit zwei Sportarten an?
//
// Eine Uhr, die es nicht kann, meldet beim Synchronisieren «nicht kompatibel»,
// und das ganze Training fehlt (Nutzerberichte zu Forerunner 255, 265 und 965,
// fēnix 7 und Epix Pro). Wir erfahren davon nichts. Eine gekoppelte Einheit
// (lib/uhr/koppel.ts) geht deshalb nur dann mit beiden Sportarten hinaus, wenn
// JEDES Geraet, mit dem der Athlet zuletzt aufgezeichnet hat, auf dieser Liste
// steht. Sonst, und solange wir seine Uhr nicht kennen, bleibt es bei einer
// Sportart mit benannten Teilen.
//
// Die Liste nennt Garmins Forenteam (gelesen am 23.12.2026):
// https://forums.garmin.com/sports-fitness/running-multisport/f/forerunner-265-series/439668/multisport
//
// REINE FUNKTION: kein Netz, keine Datenbank.
import type { WatchPlan } from "@/db/schema";
import { abschnitte } from "./koppel";

const MIT_MEHRSPORT = [
  /\bfenix ?(?:8|e)\b/,
  /\bforerunner ?(?:570|970)\b/,
  /\bvenu ?(?:4|x1)\b/,
  /\benduro ?3\b/,
  /\bquatix ?8\b/,
  /\btactix ?8\b/,
  /\bd2 ?mach ?2\b/,
];
/** Programme, die ihre Einheiten ueber Garmin Connect mitschicken: sie sagen nichts ueber die Uhr. */
const KEIN_GERAET = /^(?:unknown|zwift|tacx|rouvy|mywhoosh|trainerroad|peloton)\b/;

/** `geraete`: die Namen aus den Aufzeichnungen der letzten Wochen (getGarminGeraeteSeit in lib/repo.ts). */
export function nimmtMehrsport(geraete: readonly string[], plan: Pick<WatchPlan, "sport" | "steps">): boolean {
  const namen = geraete
    // "Garmin fēnix® 8 Pro" → "fenix 8 pro"
    .map((g) => g.toLowerCase().normalize("NFD").replace(/\p{M}|[®™]/gu, "").replace(/^\s*garmin\s+/, "").trim())
    .filter((g) => g && !KEIN_GERAET.test(g));
  // Ein Radcomputer braucht nur, was auf dem Rad stattfindet. Eine Einheit aus
  // Lauf und Kraft fehlt dort niemandem.
  const mitRad = abschnitte(plan).some((t) => t.sport === "cycling");
  const zaehlen = namen.filter((g) => mitRad || !/\bedge\b/.test(g));
  return zaehlen.length > 0 && zaehlen.every((g) => MIT_MEHRSPORT.some((m) => m.test(g)));
}
