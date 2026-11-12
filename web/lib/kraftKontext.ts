// Kraft- und Plyometrie-Lage fuer die Sanity-Checks (R-66/R-67/R-68).
//
// Mehrere Aufrufer pruefen den Plan (Chat-Kontext, /plan, Neuaufbau, Netz) und
// alle brauchen dieselbe Antwort auf "welche Kraftphase gilt, welche
// Plyo-Stufe ist erlaubt". Eine Stelle statt drei Rechnungen, die
// auseinanderlaufen koennten — dieselbe Regel wie bei lib/redsLage.ts.
//
// Die Taper-Frage wird hier aus den Wettkaempfen abgeleitet, weil der Aufrufer
// sie meist nicht schon gerechnet hat; wer sie hat (buildAthleteContext),
// gibt seine Kraftlage direkt weiter.

import { computeTaper, istTaper, taperAnkerRennen, type Level, type Race, type Sport } from "./framework";
import { kraftphase, type KraftLage } from "./kraftphase";
import { plyoRahmen, type PlyoRahmen } from "./plyometrie";
import { wochenSeit } from "./zyklus";
import { shiftIsoDate } from "./time";

export type KraftPruefKontext = {
  sport: Sport;
  kraftphase: KraftLage["phase"];
  plyo: PlyoRahmen;
};

/** Das Alter aus dem Geburtsjahr; null, wenn es nicht hinterlegt ist. */
export function alterAus(birthYear: number | null | undefined): number | null {
  return birthYear != null ? new Date().getUTCFullYear() - birthYear : null;
}

export function kraftLageAus(a: {
  level: Level;
  memberSince: Date | null | undefined;
  races: Race[];
  today: string;
  /** Abschnitt 11: Wiedereinstieg nach einer Pause — der Aufrufer weiss es, hier nicht ableitbar. */
  wiedereinstieg?: boolean;
}): KraftLage {
  const anker = taperAnkerRennen(a.races, a.level, a.today);
  const tage = anker ? tageBis(a.today, anker.date) : null;
  const taper = anker && tage != null ? istTaper(computeTaper(tage, anker.priority, a.level).phase) : false;
  return kraftphase({
    level: a.level,
    wochenSeitStart: a.memberSince ? wochenSeit(a.memberSince, a.today) : 0,
    wiedereinstieg: a.wiedereinstieg ?? false,
    // Der Abstand gilt nur fuer A/B — ein C-Rennen ist kein Anlass fuer die
    // Erhaltungsdosis (8.5: "Wettkampfphase").
    tageBisWettkampf: anker && anker.priority !== "C" ? tage : null,
    taper,
    termineIn21Tagen: a.races.filter(
      (r) => r.kind !== "trainingslager" && r.date >= a.today && r.date <= shiftIsoDate(a.today, 21),
    ).length,
  });
}

/** Die drei Felder fuer PruefKontext (lib/planSanity.ts) in einem Zug. */
export function kraftPruefKontext(a: {
  sport: Sport;
  level: Level;
  memberSince: Date | null | undefined;
  birthYear: number | null | undefined;
  races: Race[];
  today: string;
  wiedereinstieg?: boolean;
}): KraftPruefKontext {
  return {
    sport: a.sport,
    kraftphase: kraftLageAus(a).phase,
    plyo: plyoRahmen({ level: a.level, alter: alterAus(a.birthYear) }),
  };
}

function tageBis(heute: string, ziel: string): number {
  return Math.round((Date.parse(`${ziel}T00:00:00Z`) - Date.parse(`${heute}T00:00:00Z`)) / 86_400_000);
}
