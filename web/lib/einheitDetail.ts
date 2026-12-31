// Was im Detail einer Einheit steht (activities.garmin_detail): die ausgewertete
// Aufzeichnung, oder erst die Eckwerte aus der Meldung der Uhr.
//
// Garmin meldet eine Einheit zweimal: zuerst die Eckwerte (Dauer, Puls, Geraet),
// Sekunden bis Minuten spaeter die Aufzeichnung mit Runden, Zonen und Strecke.
// Die Eckwerte stehen sofort im selben Feld, gekennzeichnet mit
// `nurZusammenfassung`. Wer am blossen Vorhandensein abliest, ob eine Einheit
// ausgewertet ist, fragt hier: sonst gaelte eine Meldung ohne Trainingseffekt als
// "gemessen locker", und die Eckwerte der Uhr verdeckten die Runden, die eine
// andere Quelle zu derselben Einheit hat.
//
// Rein, ohne Datenbank: Server, Browser und Tests lesen dieselbe Regel.

import type { GarminActivityDetail } from "@/db/schema";
import { hmBereich } from "./hoehenmeter";
import { classifySport } from "./trainingLoad";

/** Ist die Aufzeichnung ausgewertet? */
export function hatAufzeichnung(detail: unknown): boolean {
  return detail != null && typeof detail === "object" && (detail as { nurZusammenfassung?: unknown }).nurZusammenfassung !== true;
}

/**
 * Die Eckwerte einer Meldung in das Gespeicherte legen. Ist die Aufzeichnung
 * schon ausgewertet, gilt sie: dazu kommt nur das Geraet, falls es fehlt. Null,
 * wenn sich nichts aendert.
 */
export function mitMeldung(gespeichert: GarminActivityDetail | null | undefined, eckwerte: GarminActivityDetail): GarminActivityDetail | null {
  const bisher: GarminActivityDetail = { ...gespeichert };
  // Der Zaehler vergeblicher Abrufe (Garmin bis Ende 2026, COROS) ist kein Inhalt.
  delete bisher.versuche;
  if (Object.keys(bisher).length > 0 && hatAufzeichnung(bisher)) {
    return eckwerte.geraet && !bisher.geraet ? { ...bisher, geraet: eckwerte.geraet } : null;
  }
  return { ...bisher, ...eckwerte };
}

/** Das Detail derselben Einheit aus zwei Quellen: eine Aufzeichnung geht vor Eckwerten, sonst gilt das eigene. */
export function reicheresDetail<T>(eigenes: T, anderes: T): T {
  if (eigenes == null) return anderes ?? eigenes;
  return !hatAufzeichnung(eigenes) && hatAufzeichnung(anderes) ? anderes : eigenes;
}

/**
 * Wie die mittlere Frequenz (`trittfrequenz`) bei dieser Sportart heisst. Das
 * Feld ist fuer alle dasselbe: Schritte, Umdrehungen oder Armzuege je Minute.
 */
export function frequenzName(typ: string): "Schrittfrequenz" | "Trittfrequenz" | "Zugfrequenz" | "Schlagfrequenz" | "Frequenz" {
  return FREQUENZ[frequenzArt(typ)][0];
}

/** Eine Frequenz mit ihrer Einheit: "178 Schritte/min", "88 U/min". */
export function frequenzText(wert: number, typ: string): string {
  return `${Math.round(wert)}${FREQUENZ[frequenzArt(typ)][1]}`;
}

const FREQUENZ = {
  fuss: ["Schrittfrequenz", " Schritte/min"],
  rad: ["Trittfrequenz", " U/min"],
  wasser: ["Zugfrequenz", " Züge/min"],
  rudern: ["Schlagfrequenz", " Schläge/min"],
  andere: ["Frequenz", "/min"],
} as const;

function frequenzArt(typ: string): keyof typeof FREQUENZ {
  if (hmBereich(typ) === "fuss") return "fuss";
  const sport = classifySport(typ);
  if (sport === "swim") return "wasser";
  if (sport === "ride") return "rad";
  return /rowing|ruder/i.test(typ) ? "rudern" : "andere";
}
