// Gemeinsame JSON-Schema-Bausteine für die strukturierte Uhr-Workout-Form
// (siehe db/schema.ts WatchStep) — von lib/phasePlan.ts (volle Neuplanung)
// UND lib/planEditTool.ts (gezielte Einzel-Tag-Änderung) genutzt, damit beide
// exakt dasselbe Format erzeugen. Bewusst OHNE $ref/$defs: für
// Tool-input_schema ist $ref-Unterstützung nicht dokumentiert bestätigt,
// wiederverwendete JS-Objektreferenzen erzeugen dieselbe JSON-Struktur ohne
// dieses Risiko.
//
// ZEIT/DISTANZ STRUKTURELL GETRENNT: der Bau für die Uhr verlangt pro Schritt
// GENAU EINE Angabe und wirft sonst (lib/uhr/garminGemeinsam.ts). Statt auf
// Prompt-Befolgung zu hoffen, gibt es hier zwei Varianten, die je ihr Feld
// als required führen und das andere gar nicht kennen — ein Schritt ohne
// oder mit beiden Angaben ist damit schema-seitig unmöglich.
//
// KURZ HALTEN: Diese Konstanten werden in die Tool-Definition eingebettet und
// gehen damit bei JEDER Chat-Nachricht als Input-Tokens mit. Ausführliche
// Prosa hier kostet dauerhaft Geld — Beschreibungen deshalb knapp halten
// (gemessen: eine frühere, ausführlichere Fassung lag allein bei ~1'900
// Tokens pro Nachricht).

import { WATCH_SPORTS, type WatchSport } from "@/db/schema";

export const WATCH_STEP_TARGET_SCHEMA = {
  type: "object",
  description: "Ziel des Schritts. Weglassen, wenn keins (z.B. freie Erholung, Kraftübung).",
  properties: {
    type: { type: "string", enum: ["heart_rate", "power", "pace"] },
    min: { type: "number", description: "Untergrenze: bpm / Watt / Min-pro-km." },
    max: { type: "number", description: "Obergrenze, gleiche Einheit." },
  },
  required: ["type", "min", "max"],
  additionalProperties: false,
} as const;

const STEP_TYPE_SCHEMA = { type: "string", enum: ["warmup", "interval", "recovery", "cooldown", "rest"] } as const;

const STEP_DESCRIPTION_SCHEMA = {
  type: "string",
  description: "Auf der Uhr sichtbarer Schrittname. Bei Kraft/Cardio/Yoga PFLICHT (z.B. 'Plank', '15 Liegestütze'), sonst optional.",
} as const;

// Variante A: zeitbasiert. Kennt distanceMeters bewusst nicht.
export const WATCH_TIME_STEP_SCHEMA = {
  type: "object",
  description: "Zeitbasierter Schritt. Normalfall für Warmup, Cooldown, Pausen, durchgehende Läufe und alle Kraft-/Cardio-/Yoga-Übungen.",
  properties: {
    kind: { type: "string", enum: ["single"] },
    stepType: STEP_TYPE_SCHEMA,
    description: STEP_DESCRIPTION_SCHEMA,
    durationMinutes: { type: "number", description: "Minuten, >0. Sekunden dezimal: 45s = 0.75. Bei Kraft die realistische Satzdauer." },
    target: WATCH_STEP_TARGET_SCHEMA,
    // Kraft auf der Garmin-Uhr (lib/uhr/garminKraft.ts): mit reps endet der
    // Schritt nach Wiederholungen, die Uhr zaehlt sie. Ohne reps (Plank,
    // Wandsitz, Halten) laeuft die Zeit.
    reps: { type: "integer", description: "Nur Kraft: Wiederholungen je Satz (bei '8-12' die 8). Weglassen bei Halteuebungen." },
    gewichtKg: { type: "number", description: "Nur Kraft: Gewicht in kg, wenn genannt." },
    // Leseansicht auf /plan (lib/uhr/aufbau.ts): Name und Hinweis getrennt,
    // statt sie aus der Uhr-Beschriftung zurueckzugewinnen.
    uebung: { type: "string", description: "Nur Kraft/Core/HIIT/Yoga: reiner Übungsname ohne Zahlen, z.B. 'Kniebeuge'." },
    hinweis: { type: "string", description: "Nur Kraft/Core/HIIT/Yoga: kurzer Ausführungshinweis ohne Zahlen, max. 60 Zeichen, z.B. 'kontrolliert absenken'." },
  },
  required: ["kind", "stepType", "durationMinutes"],
  additionalProperties: false,
} as const;

// Variante B: distanzbasiert. Kennt durationMinutes bewusst nicht.
export const WATCH_DISTANCE_STEP_SCHEMA = {
  type: "object",
  description: "Distanzbasierter Schritt, z.B. '100m Steigerung', '400m Intervall', Schwimmbahnen.",
  properties: {
    kind: { type: "string", enum: ["single"] },
    stepType: STEP_TYPE_SCHEMA,
    description: STEP_DESCRIPTION_SCHEMA,
    distanceMeters: { type: "number", description: "Meter, >0." },
    target: WATCH_STEP_TARGET_SCHEMA,
  },
  required: ["kind", "stepType", "distanceMeters"],
  additionalProperties: false,
} as const;

const WATCH_REPEAT_STEP_SCHEMA = {
  type: "object",
  description:
    "Wiederholungsblock, z.B. '6x100m' oder '3 Runden Zirkel'. Enthält die Schritte EINER Runde. Sätze × Wiederholungen ('3 Sätze à 8× 40/20'): ein Block je Satz mit allen Wiederholungen, nie mehrere Wiederholungen in einem Schritt.",
  properties: {
    kind: { type: "string", enum: ["repeat"] },
    iterations: { type: "integer", description: "Anzahl Runden, mind. 1." },
    description: { type: "string", description: "Optionaler Blockname, z.B. 'Zirkel A'." },
    steps: {
      type: "array",
      description: "Schritte einer Runde (z.B. Belastung + Erholung). Keine weiteren Wiederholungsblöcke darin.",
      items: { anyOf: [WATCH_TIME_STEP_SCHEMA, WATCH_DISTANCE_STEP_SCHEMA] },
    },
  },
  required: ["kind", "iterations", "steps"],
  additionalProperties: false,
} as const;

export const WATCH_STEPS_ARRAY_SCHEMA = {
  type: "array",
  description:
    "Vollständige Uhr-Struktur wie ein echtes Garmin-Workout: Warmup, ggf. Wiederholungsblock, Cooldown. Eine durchgehende Einheit (Longrun) darf ein einzelner Zeitschritt sein. Intervalle/Steigerungen immer als eigene Schritte, nie in die Gesamtdauer verrechnen. Kraft/Cardio/HIIT/Yoga: jede Übung ein Zeitschritt mit description, Pausen als 'rest' — '3x60s Plank mit 60s Pause' wird zu repeat(3x: [interval 1 Min 'Plank', rest 1 Min 'Pause']). Reps als Zeitschätzung angeben und die Wiederholungszahl in die description schreiben.",
  items: { anyOf: [WATCH_TIME_STEP_SCHEMA, WATCH_DISTANCE_STEP_SCHEMA, WATCH_REPEAT_STEP_SCHEMA] },
} as const;

export const WATCH_ELIGIBLE_SCHEMA = {
  type: "boolean",
  description:
    "Auf die Uhr pushbar. Regelfall true, false nur bei Ruhetag und fixem externem Termin.",
} as const;

export const WATCH_SPORT_SCHEMA = {
  type: "string",
  enum: [...WATCH_SPORTS],
  description: "Trainingsart auf der Uhr.",
} as const;

/**
 * Dasselbe Feld fuer ANTWORT-Schemata (`response_format`), nicht fuer
 * Werkzeuge.
 *
 * `strict: true` (lib/llm/strukturiert.ts) folgt OpenAIs Regel, nach der unter
 * `additionalProperties: false` JEDE Eigenschaft in `required` stehen muss —
 * ein wirklich optionales Feld gibt es dort nicht. Wer es weglaesst, riskiert
 * je nach Anbieter ein 400 oder ein stillschweigend verworfenes Feld, und
 * `allow_fallbacks` leitet im Zweifel genau an einen Anbieter weiter, bei dem
 * das nie geprueft wurde.
 *
 * Also nullable und in required. Die Auswertung verwirft null ohnehin
 * geraeuschlos, "keine Uhr-Sportart" ist damit weiterhin ausdrueckbar.
 */
export const WATCH_SPORT_SCHEMA_NULLABLE = {
  type: ["string", "null"],
  enum: [...WATCH_SPORTS, null],
  description: "Trainingsart auf der Uhr, null wenn nicht pushbar.",
} as const;

// ── Welche Uhr-Sportart passt zu einem Athleten? ────────────────────────────
//
// Gebraucht vom gesaeten Standardplan (lib/plan.ts): der erzeugt generische
// Einheiten ("Lockere Einheit (LIT)", "Schwelleneinheit"), und die Sportart
// dahinter ist die des Athleten. Bei der KI-Planung waehlt das Modell sie
// selbst pro Tag — hier gibt es niemanden, der das tut.
//
// BEWUSST NICHT VOLLSTAENDIG. Fuer laufsport, radsport, mtb und triathlon ist
// die Zuordnung eindeutig; fuer hyrox, fitness, fussball, mx und ski waere
// jeder Wert geraten. Sie bekommen deshalb null und bleiben nicht uhr-tauglich
// — genau wie vor der Saat. Lieber keine Uhr-Einheit als eine, die unter der
// falschen Trainingsart in Garmin landet und die Statistik des Athleten
// verfaelscht. Dieselbe Ueberlegung wie bei disziplinFuerSport
// (lib/mehrsport.ts), nur fuer einen anderen Zweck.
const SPORT_ZU_UHR: Record<string, WatchSport> = {
  laufsport: "running",
  radsport: "cycling",
  mtb: "cycling",
  // Der Standardplan eines Triathleten ist ueberwiegend Lauf; Rad und
  // Schwimmen kommen ueber die Zweitsportarten und die KI-Planung.
  triathlon: "running",
};

/**
 * Uhr-Sportart fuer eine Einheit des Standardplans — oder null, wenn sie nicht
 * auf die Uhr gehoert.
 *
 * R-35: pushbar ist der Regelfall. Die Ausnahmen sind Ruhetage und fest
 * verankerte externe Termine (Vereinstraining, Kurs) — beides erkennbar am
 * Session-Typ. Krafttraining ist ausdruecklich KEINE Ausnahme mehr, seit alle
 * Garmin-Trainingsarten pushbar sind.
 */
export function uhrSportFuerStandardplan(
  sport: string,
  sessionTyp: string | null | undefined,
): WatchSport | null {
  if (sessionTyp === "ruhe" || sessionTyp === "fix") return null;
  if (sessionTyp === "kraft") return "strength";
  return SPORT_ZU_UHR[sport] ?? null;
}
