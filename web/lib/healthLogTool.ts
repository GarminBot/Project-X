// Coach-Werkzeug: Gesundheitswerte von Hand nachtragen.
//
// Die zweite Hälfte von "Trainings und Gesundheitsdaten nicht nachtragbar".
// Für Aktivitäten gab es log_training, für Schlaf/Ruhepuls/HRV bisher gar
// nichts: upsertHealthMetrics hatte ausschliesslich automatische Aufrufer
// (Apple Health, Garmin, Whoop, Oura). Sagt der Athlet "hab miserabel
// geschlafen, vielleicht fünf Stunden", war das nirgends festhaltbar —
// obwohl computeReadiness und die Überlastungs-Prüfung (lib/overload.ts)
// zwingend Schlaf und HRV brauchen und ohne sie schlicht "keine Daten"
// melden. Ironischerweise stand der Default "Manuell" seit jeher in
// db/schema.ts, gesetzt hat ihn nur nie jemand.
//
// Ein von Hand eingetragener Wert ERSETZT die Gerätequelle nicht, er ergänzt
// sie pro Feld (siehe lib/repo.ts getHealthMetrics): der getippte Schlafwert
// gilt, gemessene HRV und Ruhepuls desselben Tages bleiben erhalten.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { addManualHealthMetric, deleteManualHealthMetric } from "./repo";
import { todayIsoZurich } from "./time";

export type HealthLogToolInput = {
  action: "add" | "delete";
  date?: string;
  sleepHours?: number;
  restingHr?: number;
  hrv?: number;
  weightKg?: number;
  stressScore?: number;
};

export const HEALTH_LOG_TOOL: Anthropic.Tool = {
  name: "log_health_metric",
  description:
    "Schlaf, Ruhepuls, HRV, Gewicht oder subjektiven Stress von Hand nachtragen.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "delete"] },
      date: { type: "string", description: "Datum YYYY-MM-DD. Ohne Angabe heute. Schlaf gehört auf den Tag des Aufwachens." },
      sleepHours: { type: "number", description: "Schlafdauer in Stunden, z.B. 6.5." },
      restingHr: { type: "integer", description: "Ruhepuls in Schlägen pro Minute." },
      hrv: { type: "integer", description: "Herzratenvariabilität in Millisekunden." },
      weightKg: { type: "number", description: "Körpergewicht in kg, z.B. 72.4. Auch beiläufig erwähnt eintragen — daran haengen Ernaehrungsbedarf und RED-S-Screening." },
      stressScore: {
        type: "integer",
        description:
          "Subjektiver Stress heute, 1-10 (1 = entspannt, 10 = extrem). Trage ihn ein, sobald der Athlet von Druck, schlechtem Schlaf durch Sorgen, Pruefungen oder einer harten Arbeitswoche erzaehlt — schaetze dabei selbst und nenne die Zahl, die du eintraegst. Er ist ein EIGENES Steuersignal neben HRV und Ruhepuls: mentaler Stress schlaegt nicht immer sofort auf die Messwerte durch, senkt aber die Vertraeglichkeit harter Einheiten.",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

// Grobe Plausibilitätsgrenzen — sie sollen Tippfehler und Einheiten-
// Verwechslungen abfangen (Minuten statt Stunden), nicht Medizin betreiben.
const LIMITS = {
  sleepHours: { min: 0, max: 24, unit: "Stunden" },
  restingHr: { min: 25, max: 120, unit: "bpm" },
  hrv: { min: 5, max: 250, unit: "ms" },
  weightKg: { min: 25, max: 300, unit: "kg" },
  // 5.2: "Subjektiver Stress-Score (1-10, analog Session-RPE)". Die Grenze ist
  // hier nicht Plausibilitaet, sondern Skalentreue: eine 40 waere Garmins
  // 0-100-Wert, und der ist eine andere Groesse (siehe db/schema.ts).
  stressScore: { min: 1, max: 10, unit: "Punkte" },
} as const;

export async function executeHealthLogTool(userId: string, input: HealthLogToolInput): Promise<string> {
  const date = input.date ?? todayIsoZurich();
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }

  if (input.action === "delete") {
    const ok = await deleteManualHealthMetric(userId, date);
    revalidatePath("/");
    revalidatePath("/analytics");
    return ok
      ? `Selbst eingetragene Gesundheitswerte für ${date} entfernt. Gemessene Gerätewerte bleiben unberührt.`
      : `Für ${date} gibt es keinen selbst eingetragenen Wert — nichts entfernt. (Gemessene Gerätewerte kann ich nicht löschen.)`;
  }

  const fields = {
    sleepHours: input.sleepHours,
    restingHr: input.restingHr,
    hrv: input.hrv,
    weightKg: input.weightKg,
    stressScore: input.stressScore,
  };
  const gesetzt = Object.entries(fields).filter(([, v]) => v != null) as [keyof typeof LIMITS, number][];
  if (gesetzt.length === 0) {
    return "Ohne mindestens einen Wert (Schlaf, Ruhepuls, HRV, Gewicht oder Stress) gibt es nichts einzutragen.";
  }
  for (const [key, value] of gesetzt) {
    const { min, max, unit } = LIMITS[key];
    if (value < min || value > max) {
      return `${value} ${unit} für ${key} ist unplausibel (erwartet ${min}–${max}). Frag nochmal nach, bevor ich das eintrage.`;
    }
  }

  await addManualHealthMetric(userId, { date, ...fields });
  revalidatePath("/");
  revalidatePath("/analytics");

  const LABELS: Record<keyof typeof LIMITS, (v: number) => string> = {
    sleepHours: (v) => `${v} h Schlaf`,
    restingHr: (v) => `Ruhepuls ${v}`,
    weightKg: (v) => `${v} kg`,
    hrv: (v) => `HRV ${v} ms`,
    stressScore: (v) => `Stress ${v}/10`,
  };
  const beschreibung = gesetzt.map(([key, value]) => LABELS[key](value)).join(", ");
  return `Für ${date} eingetragen: ${beschreibung}. Zählt ab jetzt in Readiness und Überlastungs-Prüfung mit.`;
}
