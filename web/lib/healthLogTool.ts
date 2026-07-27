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
};

export const HEALTH_LOG_TOOL: Anthropic.Tool = {
  name: "log_health_metric",
  description:
    "Trägt Schlaf, Ruhepuls oder HRV von Hand nach ('add') oder entfernt einen selbst eingetragenen Wert wieder ('delete'). " +
    "Rufe 'add' auf, sobald der Athlet so etwas erwähnt und kein Gerät es geliefert hat: 'hab nur 5 Stunden geschlafen', 'Ruhepuls war heute 52', 'die Uhr war über Nacht leer'. " +
    "Ohne Schlaf- und HRV-Werte bleiben Readiness und Überlastungs-Prüfung leer — ein nachgetragener Wert ist dort deutlich besser als gar keiner. " +
    "Er ersetzt die Uhr nicht, sondern ergänzt sie für die genannten Felder an diesem Tag. " +
    "Trage nur ein, was der Athlet selbst gesagt hat — schätze nichts.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "delete"] },
      date: { type: "string", description: "Datum YYYY-MM-DD. Ohne Angabe heute. Schlaf gehört auf den Tag des Aufwachens." },
      sleepHours: { type: "number", description: "Schlafdauer in Stunden, z.B. 6.5." },
      restingHr: { type: "integer", description: "Ruhepuls in Schlägen pro Minute." },
      hrv: { type: "integer", description: "Herzratenvariabilität in Millisekunden." },
      weightKg: { type: "number", description: "Körpergewicht in kg, z.B. 72.4. Auch beiläufig erwähnt eintragen — daran haengen Ernaehrungsbedarf und RED-S-Screening." },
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

  const fields = { sleepHours: input.sleepHours, restingHr: input.restingHr, hrv: input.hrv, weightKg: input.weightKg };
  const gesetzt = Object.entries(fields).filter(([, v]) => v != null) as [keyof typeof LIMITS, number][];
  if (gesetzt.length === 0) {
    return "Ohne mindestens einen Wert (Schlaf, Ruhepuls oder HRV) gibt es nichts einzutragen.";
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

  const beschreibung = gesetzt
    .map(([key, value]) =>
      key === "sleepHours" ? `${value} h Schlaf` : key === "restingHr" ? `Ruhepuls ${value}` : key === "weightKg" ? `${value} kg` : `HRV ${value} ms`,
    )
    .join(", ");
  return `Für ${date} eingetragen: ${beschreibung}. Zählt ab jetzt in Readiness und Überlastungs-Prüfung mit.`;
}
