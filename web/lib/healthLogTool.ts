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
import { grenzeText, istPlausibel } from "./healthLimits";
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

// Die Grenzen standen hier — und NUR hier, also ausgerechnet auf dem Weg mit
// der geringsten Fehlerquote (im Chat liest ein Mensch mit). Seit sie in
// lib/healthLimits.ts liegen, gelten sie auch fuer jeden Sync und beide
// Apple-Health-Ingest-Pfade. Der Unterschied hier: das Werkzeug LEHNT AB und
// fragt zurueck, statt das Feld still zu verwerfen — im Gespraech ist die
// Rueckfrage moeglich, bei einem Ingest ist sie es nicht.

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
  const gesetzt = Object.entries(fields).filter(([, v]) => v != null) as [keyof typeof fields, number][];
  if (gesetzt.length === 0) {
    return "Ohne mindestens einen Wert (Schlaf, Ruhepuls, HRV, Gewicht oder Stress) gibt es nichts einzutragen.";
  }
  for (const [key, value] of gesetzt) {
    if (!istPlausibel(key, value)) {
      return `${value} für ${key} ist unplausibel (erwartet ${grenzeText(key)}). Frag nochmal nach, bevor ich das eintrage.`;
    }
  }

  await addManualHealthMetric(userId, { date, ...fields });
  revalidatePath("/");
  revalidatePath("/analytics");

  const LABELS: Record<keyof typeof fields, (v: number) => string> = {
    sleepHours: (v) => `${v} h Schlaf`,
    restingHr: (v) => `Ruhepuls ${v}`,
    weightKg: (v) => `${v} kg`,
    hrv: (v) => `HRV ${v} ms`,
    stressScore: (v) => `Stress ${v}/10`,
  };
  const beschreibung = gesetzt.map(([key, value]) => LABELS[key](value)).join(", ");
  return `Für ${date} eingetragen: ${beschreibung}. Zählt ab jetzt in Readiness und Überlastungs-Prüfung mit.`;
}
