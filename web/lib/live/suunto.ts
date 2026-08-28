// Live-Werkzeuge fuer Suunto (Phase 10).
//
// EHRLICHE VORBEMERKUNG: Suunto hat als einziger Anbieter hier keine
// Selbstregistrierung. Es braucht eine Bewerbung uebers Partnerprogramm, und
// Privatnutzung ist ausdruecklich ausgeschlossen. Der Code ist fertig, aber
// bis zur Freigabe nicht nutzbar — genau der Zustand, in dem Garmins
// offizielle Anbindung monatelang lag.
//
// Deshalb ist der Rueckgabetext im Nicht-verbunden-Fall hier ausfuehrlicher
// als bei den anderen: "nicht verbunden" waere irrefuehrend, wenn der Athlet
// sich gar nicht verbinden KANN.

import type { LiveWerkzeug } from "./hilfe";
import { block, z } from "./hilfe";
import { suuntoRawGet } from "../suunto";

type Workout = {
  workoutId?: number | string;
  activityId?: number;
  startTime?: number;
  totalTime?: number;
  totalDistance?: number;
  totalAscent?: number;
  hrdata?: { workoutAvgHR?: number; workoutMaxHR?: number };
  energyConsumption?: number;
};

function tagAus(ms: number | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "?";
  return new Date(ms).toISOString().slice(0, 10);
}

const TRAININGS: LiveWerkzeug = {
  provider: "suunto",
  suchbegriffe:
    "Suunto, Suunto-Uhr, Suunto App, Trainings aus Suunto, Suunto Workouts, Suunto Aufstieg, suunto, workouts",
  definition: {
    name: "get_suunto_workouts",
    description:
      "Die zuletzt in Suunto aufgezeichneten Trainings mit Dauer, Distanz, Hoehenmetern und Puls. Aktivitaeten stehen in der Regel schon in deinem Kontext — hol das hier, wenn etwas fehlt oder es um Hoehenmeter und Energieverbrauch geht.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const a = await suuntoRawGet<{ payload?: Workout[] }>("/v3/workouts?limit=10", token);
    const liste = a?.payload ?? [];
    if (liste.length === 0) return "Suunto hat gerade keine Trainings.";
    return block(
      "Suunto-Trainings",
      liste.slice(0, 8).map((w) => {
        // Suunto liefert Dauer teils in Sekunden, teils in Millisekunden — ein
        // Wert ueber 50'000 ist bei einer Einheit nie eine Sekundenangabe.
        const sek = typeof w.totalTime === "number" ? (w.totalTime > 50_000 ? w.totalTime / 1000 : w.totalTime) : null;
        return `- ${tagAus(w.startTime)}: ${z(sek !== null ? sek / 60 : null, 0, " Min")}, ${z((w.totalDistance ?? 0) / 1000, 2, " km")}, ${z(w.totalAscent, 0, " Hm")}, Puls Ø ${z(w.hrdata?.workoutAvgHR, 0)}`;
      }),
    );
  },
};

export const SUUNTO_LIVE: LiveWerkzeug[] = [TRAININGS];
