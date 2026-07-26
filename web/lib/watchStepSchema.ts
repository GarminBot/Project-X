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
//
// WICHTIG zur Zeit/Distanz-Trennung: garmin-connect-sdks validateStep()
// verlangt pro Schritt GENAU EINE Angabe — weder beides noch keines, sonst
// wirft der Push einen englischen TypeError. Statt darauf zu hoffen, dass
// das Modell die Prosa-Anweisung befolgt, ist das hier STRUKTURELL erzwungen:
// es gibt zwei getrennte Einzelschritt-Varianten (Zeit ODER Distanz), die je
// ihr Feld als required deklarieren und das andere gar nicht erst kennen
// (additionalProperties: false). Ein Schritt ohne oder mit beiden Angaben
// ist damit schon schema-seitig unmöglich.

import { WATCH_SPORTS } from "@/db/schema";

export const WATCH_STEP_TARGET_SCHEMA = {
  type: "object",
  description: "Ziel für einen Schritt. Weglassen (kein target-Feld), wenn der Schritt kein Ziel hat (z.B. freie Erholung, Kraftübung).",
  properties: {
    type: { type: "string", enum: ["heart_rate", "power", "pace"] },
    min: { type: "number", description: "Untere Grenze: bpm bei heart_rate, Watt bei power, Min/km bei pace." },
    max: { type: "number", description: "Obere Grenze, gleiche Einheit wie min." },
  },
  required: ["type", "min", "max"],
  additionalProperties: false,
} as const;

const STEP_TYPE_SCHEMA = { type: "string", enum: ["warmup", "interval", "recovery", "cooldown", "rest"] } as const;

const STEP_DESCRIPTION_SCHEMA = {
  type: "string",
  description:
    "Kurzname/Anweisung des Schritts, auf der Uhr sichtbar. Bei Kraft-/Cardio-/Yoga-Einheiten IMMER angeben (z.B. 'Plank', 'Liegestütze', 'Seitstütz links', 'Herabschauender Hund') — sonst sieht der Athlet nur 'Interval 60s' ohne zu wissen, welche Übung dran ist. Bei Laufschritten optional (z.B. 'Steigerung, locker beginnen').",
} as const;

// Variante A: zeitbasierter Schritt. Kennt distanceMeters bewusst NICHT.
export const WATCH_TIME_STEP_SCHEMA = {
  type: "object",
  description:
    "Ein zeitbasierter Einzelschritt (Dauer in Minuten). Der Normalfall für Warmup, Cooldown, Erholung, durchgehende Läufe und ALLE Kraft-/Cardio-/Yoga-Übungen (Haltezeiten, Sätze, Pausen).",
  properties: {
    kind: { type: "string", enum: ["single"] },
    stepType: STEP_TYPE_SCHEMA,
    description: STEP_DESCRIPTION_SCHEMA,
    durationMinutes: {
      type: "number",
      description: "Dauer in Minuten, grösser als 0. Sekunden als Dezimalzahl: 45 Sekunden = 0.75, 90 Sekunden = 1.5.",
    },
    target: WATCH_STEP_TARGET_SCHEMA,
  },
  required: ["kind", "stepType", "durationMinutes"],
  additionalProperties: false,
} as const;

// Variante B: distanzbasierter Schritt. Kennt durationMinutes bewusst NICHT.
export const WATCH_DISTANCE_STEP_SCHEMA = {
  type: "object",
  description:
    "Ein distanzbasierter Einzelschritt (Distanz in Metern) — z.B. '100m Steigerungen', '400m Intervall', Schwimm-Bahnen. Nur nutzen, wenn die Distanz das Mass ist; sonst die zeitbasierte Variante.",
  properties: {
    kind: { type: "string", enum: ["single"] },
    stepType: STEP_TYPE_SCHEMA,
    description: STEP_DESCRIPTION_SCHEMA,
    distanceMeters: { type: "number", description: "Distanz in Metern, grösser als 0." },
    target: WATCH_STEP_TARGET_SCHEMA,
  },
  required: ["kind", "stepType", "distanceMeters"],
  additionalProperties: false,
} as const;

const WATCH_REPEAT_STEP_SCHEMA = {
  type: "object",
  description:
    "Ein Wiederholungsblock (z.B. '6x100m Steigerungen', '4x5min Schwelle', '3 Runden Kraftzirkel'). Enthält die Schritte EINER Runde — die Uhr wiederholt sie iterations-mal.",
  properties: {
    kind: { type: "string", enum: ["repeat"] },
    iterations: { type: "integer", description: "Anzahl Wiederholungen/Runden, mindestens 1." },
    description: { type: "string", description: "Optionaler Blockname auf der Uhr, z.B. 'Zirkel A' oder 'Hauptsatz'." },
    steps: {
      type: "array",
      description: "Die Schritte, die pro Wiederholung durchlaufen werden (z.B. [Belastung, Erholung]) — KEINE weiteren Wiederholungsblöcke darin.",
      items: { anyOf: [WATCH_TIME_STEP_SCHEMA, WATCH_DISTANCE_STEP_SCHEMA] },
    },
  },
  required: ["kind", "iterations", "steps"],
  additionalProperties: false,
} as const;

export const WATCH_STEPS_ARRAY_SCHEMA = {
  type: "array",
  description:
    "Die VOLLSTÄNDIGE Workout-Struktur für die Uhr, wie ein echtes Garmin-Workout. Mehrteilige Einheiten: Warmup, ggf. wiederholter Hauptsatz, Cooldown. Eine einfache durchgehende Einheit (Longrun, lockerer Dauerlauf) darf ein einzelner zeitbasierter Schritt über die Gesamtdauer sein. Intervalle/Steigerungen/Sprints IMMER als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen. Kraft/Cardio/HIIT/Yoga: jede Übung ein eigener zeitbasierter Schritt MIT description, Pausen als 'rest'-Schritte — z.B. '3x60s Plank mit 60s Pause' wird zu repeat(3x: [interval 1 Min 'Plank', rest 1 Min 'Pause']); die Uhr misst dann jede Halte- und Pausenzeit. Reps-basierte Übungen als realistische Zeitschätzung angeben (z.B. '15 Liegestütze' ≈ 0.75 Min) und die Wiederholungszahl in die description schreiben.",
  items: { anyOf: [WATCH_TIME_STEP_SCHEMA, WATCH_DISTANCE_STEP_SCHEMA, WATCH_REPEAT_STEP_SCHEMA] },
} as const;

export const WATCH_ELIGIBLE_SCHEMA = {
  type: "boolean",
  description:
    "Soll diese Einheit als strukturiertes Workout auf die Garmin-Uhr gepusht werden können? Das ist der REGELFALL für JEDE selbst designte Trainingseinheit — Laufen, Rad, Schwimmen, Gehen, Wandern, Krafttraining, Core/Stabi, Cardio, HIIT, Yoga, Pilates, Rudern, Crosstrainer. NUR false für Ruhetage (nichts zu tracken) und fest verankerte externe Termine, bei denen der Athlet ohnehin nicht nach der Uhr trainiert (z.B. Vereins-/Mannschaftstraining, 'Fussballtraining (fix)').",
} as const;

export const WATCH_SPORT_SCHEMA = {
  type: "string",
  enum: [...WATCH_SPORTS],
  description:
    "Nur wenn watchEligible true ist. Die Trainingsart, als die das Workout auf der Uhr erscheint: running, cycling, swimming, walking, hiking, strength (Kraft/Core/Stabi), cardio (allgemeines Cardio-/Zirkeltraining), hiit, yoga, pilates, rowing (Rudern/Ergometer), elliptical (Crosstrainer), other (alles andere, z.B. selbst geplantes Ski-/Technik-Training).",
} as const;
