// Übersetzt unsere Trainingsarten (db/schema.ts WATCH_SPORTS) in Garmins
// workout-sportType-Objekte.
//
// Warum eigenes Modul statt einer Konstanten in garminWorkouts.ts: das
// garmin-connect-sdk kennt typisiert NUR running/cycling/swimming
// (SPORT_TYPES in dist/index.js: running=1, cycling=2, swimming=4). Für alles
// andere (Kraft, Cardio, HIIT, Yoga, Rudern, ...) müssten wir die numerische
// sportTypeId raten — und eine falsche ID bedeutet entweder Ablehnung durch
// Garmin oder ein falsch beschriftetes Workout auf der Uhr.
//
// Deshalb der wichtigste Kniff hier: Garmin liefert seine Sportarten-Liste
// SELBST aus, über GET /workout-service/workout/types (im SDK als
// sdk.workouts.getTypes(), Feld workoutSportTypes: [{sportTypeId,
// sportTypeKey, ...}]). Wir fragen diese Liste einmal ab, cachen sie
// prozessweit und nehmen Garmins eigene ID/Objekt — geraten wird nur noch,
// wenn der Abruf fehlschlägt, und dann ausschliesslich mit den vier IDs, die
// durch das SDK selbst belegt sind (1/2/4) bzw. als Garmin-Standard gelten
// (3 = other). Für alles Übrige degradieren wir offline bewusst auf "other"
// statt eine Wunsch-ID zu erfinden: lieber ein korrekt gepushtes Workout mit
// generischer Sportart als ein abgelehnter Push oder eine falsche Beschriftung.

import type { GarminConnectSDK } from "garmin-connect-sdk";
import type { WatchSport } from "@/db/schema";

export type GarminSportType = { sportTypeId: number; sportTypeKey: string; displayOrder?: number };

type SportDefinition = {
  // Deutsches Label für Fehlermeldungen/Anzeige.
  label: string;
  // Bevorzugte Garmin-Schlüssel in Reihenfolge: der erste, den Garmins Liste
  // tatsächlich enthält, gewinnt. So landet z.B. HIIT auf einer echten
  // "hiit"-Sportart, falls Garmin sie führt, sonst auf Cardio, sonst generisch.
  garminKeys: string[];
  // Nur genutzt, wenn Garmins Liste nicht abrufbar ist. Ausschliesslich
  // belegte IDs (siehe Modul-Kommentar).
  offline: GarminSportType;
};

const OTHER: GarminSportType = { sportTypeId: 3, sportTypeKey: "other" };
const RUNNING: GarminSportType = { sportTypeId: 1, sportTypeKey: "running" };
const CYCLING: GarminSportType = { sportTypeId: 2, sportTypeKey: "cycling" };
const SWIMMING: GarminSportType = { sportTypeId: 4, sportTypeKey: "swimming" };

const SPORTS: Record<WatchSport, SportDefinition> = {
  running: { label: "Laufen", garminKeys: ["running"], offline: RUNNING },
  cycling: { label: "Radfahren", garminKeys: ["cycling"], offline: CYCLING },
  swimming: { label: "Schwimmen", garminKeys: ["swimming", "lap_swimming"], offline: SWIMMING },
  walking: { label: "Gehen", garminKeys: ["walking", "running"], offline: RUNNING },
  hiking: { label: "Wandern", garminKeys: ["hiking", "walking"], offline: OTHER },
  strength: { label: "Krafttraining", garminKeys: ["strength_training", "strength"], offline: OTHER },
  cardio: { label: "Cardio", garminKeys: ["cardio_training", "cardio"], offline: OTHER },
  hiit: { label: "HIIT", garminKeys: ["hiit", "cardio_training", "cardio"], offline: OTHER },
  yoga: { label: "Yoga", garminKeys: ["yoga"], offline: OTHER },
  pilates: { label: "Pilates", garminKeys: ["pilates", "yoga"], offline: OTHER },
  rowing: { label: "Rudern", garminKeys: ["rowing", "indoor_rowing", "cardio_training"], offline: OTHER },
  elliptical: { label: "Crosstrainer", garminKeys: ["elliptical", "cardio_training"], offline: OTHER },
  other: { label: "Sonstiges", garminKeys: ["other"], offline: OTHER },
};

export function sportLabel(sport: WatchSport): string {
  return SPORTS[sport]?.label ?? sport;
}

// Nur running/cycling/swimming kann das SDK typisiert bauen — für alle
// anderen muss garminWorkouts.ts den Roh-Payload-Weg gehen.
export function isSdkNativeSport(sport: WatchSport): sport is "running" | "cycling" | "swimming" {
  return sport === "running" || sport === "cycling" || sport === "swimming";
}

// Garmins Sportarten ändern sich praktisch nie — ein Tages-Cache pro Prozess
// reicht und hält den Zusatz-Request pro Push-Welle bei höchstens einem.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let cachedTypes: Map<string, GarminSportType> | null = null;
let cachedAt = 0;

export function resetGarminSportTypeCache(): void {
  cachedTypes = null;
  cachedAt = 0;
}

async function loadGarminSportTypes(sdk: GarminConnectSDK): Promise<Map<string, GarminSportType> | null> {
  if (cachedTypes && Date.now() - cachedAt < CACHE_TTL_MS) return cachedTypes;
  try {
    const types = await sdk.workouts.getTypes();
    const list = types.workoutSportTypes ?? [];
    const map = new Map<string, GarminSportType>();
    for (const entry of list) {
      // Beide Felder sind im SDK-Schema optional — ohne sie ist der Eintrag
      // für uns wertlos, also überspringen statt halb zu übernehmen.
      if (typeof entry.sportTypeId !== "number" || typeof entry.sportTypeKey !== "string") continue;
      map.set(entry.sportTypeKey, entry as GarminSportType);
    }
    if (map.size === 0) return null;
    cachedTypes = map;
    cachedAt = Date.now();
    return map;
  } catch (err) {
    // Kein Grund, den Push scheitern zu lassen — wir fallen auf die
    // Offline-Zuordnung zurück (siehe Modul-Kommentar).
    console.error("garminSportTypes: Abruf der Garmin-Sportartenliste fehlgeschlagen, nutze Offline-Zuordnung:", err);
    return null;
  }
}

// Liefert das sportType-Objekt, das so in Garmins Workout-Payload gehört.
export async function resolveGarminSportType(sdk: GarminConnectSDK, sport: WatchSport): Promise<GarminSportType> {
  const definition = SPORTS[sport] ?? SPORTS.other;
  const live = await loadGarminSportTypes(sdk);
  if (live) {
    for (const key of definition.garminKeys) {
      const match = live.get(key);
      if (match) return match;
    }
    // Garmin kennt keinen unserer Wunsch-Schlüssel — generisch, aber mit
    // Garmins eigener ID für "other", nicht mit unserer Annahme.
    const other = live.get("other");
    if (other) return other;
  }
  return definition.offline;
}
