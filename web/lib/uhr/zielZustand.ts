// Auf welchen Geraeten liegt eine geplante Einheit — fuer die Anzeige.
//
// Der Zustand liegt an zwei Stellen: Garmin in den Spalten von
// `planned_workouts`, alle anderen Ziele in `watch_ziele` (die Aufteilung und
// ihr Grund stehen in db/schema.ts). Wer „wo liegt diese Einheit" beantworten
// will, fuehrt beide zusammen — und das gehoert an EINE Stelle, nicht in jede
// Seite, die es anzeigt.
//
// Garmin kommt hier bewusst NICHT vor: seine Zeile auf /plan hat eigene
// Knoepfe (pushen, entfernen, erneut versuchen) und bleibt, wie sie ist. Hier
// steht nur, was DANEBEN noch bedient wird.

import type { ZielKennung } from "./faehigkeiten";
import { INTERVALS } from "./intervalsText";
import { WAHOO } from "./wahooPlan";
import { leseZiele, type ZielZeile } from "./zielSpeicher";

export type ZielAnzeige = {
  ziel: ZielKennung;
  label: string;
  status: "gesetzt" | "fehler" | "offen";
  fehler: string | null;
};

const LABEL: Partial<Record<ZielKennung, string>> = { intervals: INTERVALS.label, wahoo: WAHOO.label };

function anzeige(z: ZielZeile): ZielAnzeige {
  return { ziel: z.ziel, label: LABEL[z.ziel] ?? z.ziel, status: z.status, fehler: z.fehler };
}

/**
 * Der Ziel-Zustand zu einer Menge geplanter Einheiten, fertig fuer die
 * Anzeige — Kennung je Einheit.
 *
 * Eine Einheit ohne Eintrag fehlt in der Karte. Das ist Absicht: „fuer dieses
 * Ziel noch nichts passiert" ist keine Aussage, die eine Zeile verdient.
 */
export async function zielZustaende(
  userId: string,
  plannedWorkoutIds: string[],
): Promise<Map<string, ZielAnzeige[]>> {
  const karte = new Map<string, ZielAnzeige[]>();
  if (plannedWorkoutIds.length === 0) return karte;
  for (const z of await leseZiele(userId, plannedWorkoutIds)) {
    if (!z.plannedWorkoutId) continue;
    const liste = karte.get(z.plannedWorkoutId) ?? [];
    liste.push(anzeige(z));
    karte.set(z.plannedWorkoutId, liste);
  }
  return karte;
}
