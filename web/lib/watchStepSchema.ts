// Gemeinsame JSON-Schema-Bausteine für die strukturierte Uhr-Workout-Form
// (Warmup/Wiederholungsblock/Cooldown, siehe db/schema.ts WatchStep) — von
// lib/phasePlan.ts (volle Neuplanung) UND lib/planEditTool.ts (gezielte
// Einzel-Tag-Änderung) genutzt, damit beide exakt dasselbe Format erzeugen
// und eine künftige Anpassung der Struktur nicht an zwei Stellen gepflegt
// werden muss. Bewusst OHNE $ref/$defs (auch wenn phasePlan.ts das für sein
// eigenes, bereits bewiesen funktionierendes output_config.format-Schema
// nutzt) — für Tool-input_schema ist $ref-Unterstützung nicht dokumentiert
// bestätigt, plain wiederverwendete JS-Objektreferenzen erzeugen exakt
// dieselbe verschachtelte JSON-Struktur ohne dieses Risiko.

export const WATCH_STEP_TARGET_SCHEMA = {
  type: "object",
  description: "Ziel für einen Schritt. Weglassen (kein target-Feld), wenn der Schritt kein Ziel hat (z.B. freie Erholung).",
  properties: {
    type: { type: "string", enum: ["heart_rate", "power", "pace"] },
    min: { type: "number", description: "Untere Grenze: bpm bei heart_rate, Watt bei power, Min/km bei pace." },
    max: { type: "number", description: "Obere Grenze, gleiche Einheit wie min." },
  },
  required: ["type", "min", "max"],
  additionalProperties: false,
} as const;

export const WATCH_SINGLE_STEP_SCHEMA = {
  type: "object",
  description: "Ein einzelner Workout-Schritt (kein Wiederholungsblock). Für einen durchgehenden, nicht-intervallartigen Lauf (z.B. Longrun, Grundlage) genügt EIN 'interval'-Schritt über die Gesamtdauer.",
  properties: {
    kind: { type: "string", enum: ["single"] },
    stepType: { type: "string", enum: ["warmup", "interval", "recovery", "cooldown", "rest"] },
    durationMinutes: { type: "number", description: "Dauer in Minuten, falls zeitbasiert (z.B. Warmup, Cooldown, durchgehender Lauf, Zeit-Erholung)." },
    distanceMeters: { type: "number", description: "Distanz in Metern, falls distanzbasiert (z.B. 100m-Steigerungen)." },
    target: WATCH_STEP_TARGET_SCHEMA,
  },
  required: ["kind", "stepType"],
  additionalProperties: false,
} as const;

export const WATCH_STEPS_ARRAY_SCHEMA = {
  type: "array",
  description:
    "Die VOLLSTÄNDIGE Workout-Struktur für die Uhr, wie ein echtes Garmin-Workout — bei mehrteiligen Einheiten Warmup, ggf. wiederholter Hauptsatz, Cooldown; bei einer einfachen durchgehenden Einheit (Longrun, lockerer Dauerlauf) reicht ein einzelner 'interval'-Schritt über die Gesamtdauer. Intervalle/Steigerungen/Sprints als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen.",
  items: {
    anyOf: [
      WATCH_SINGLE_STEP_SCHEMA,
      {
        type: "object",
        description: "Ein Wiederholungsblock (z.B. '6x100m Steigerungen', '4x5min Schwelle').",
        properties: {
          kind: { type: "string", enum: ["repeat"] },
          iterations: { type: "integer", description: "Anzahl Wiederholungen." },
          steps: {
            type: "array",
            description: "Die Schritte, die pro Wiederholung durchlaufen werden (z.B. [Belastung, Erholung]) — KEINE weiteren Wiederholungsblöcke darin.",
            items: WATCH_SINGLE_STEP_SCHEMA,
          },
        },
        required: ["kind", "iterations", "steps"],
        additionalProperties: false,
      },
    ],
  },
} as const;

export const WATCH_ELIGIBLE_SCHEMA = {
  type: "boolean",
  description:
    "Soll diese Einheit als strukturiertes Workout auf die Garmin-Uhr gepusht werden können? Das ist der REGELFALL für selbst designte Lauf-/Rad-/Schwimm-Einheiten (Longrun, Grundlage, Intervalle, Fahrtspiel usw.) — setze true, wenn nicht einer der Ausnahmefälle zutrifft. NUR false für Ruhetage, Krafttraining, und fest verankerte externe Termine (z.B. Vereinstraining, 'Fussballtraining (fix)') — die gehören nicht als Workout auf die Uhr.",
} as const;

export const WATCH_SPORT_SCHEMA = {
  type: "string",
  enum: ["running", "cycling", "swimming"],
  description: "Nur wenn watchEligible true ist.",
} as const;
