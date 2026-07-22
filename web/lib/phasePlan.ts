// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import Anthropic from "@anthropic-ai/sdk";

export type ExtractedWorkout = { date: string; day: string; title: string; detail: string };

export type PhasePlanResult = { ok: true; workouts: ExtractedWorkout[] } | { ok: false; error: string };

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "ISO-Datum YYYY-MM-DD" },
          day: { type: "string", description: "Wochentag als Kürzel: Mo, Di, Mi, Do, Fr, Sa oder So" },
          title: { type: "string", description: "Kurztitel der Einheit, z.B. 'Schwelleneinheit' oder 'Ruhetag'" },
          detail: { type: "string", description: "Konkrete Ausführung (Umfang, Intensität, Struktur)" },
        },
        required: ["date", "day", "title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts"],
  additionalProperties: false,
} as const;

export async function generatePlanFromKnowledge(
  knowledgeText: string,
  frameworkContext: string,
  todayIso: string,
): Promise<PhasePlanResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };
  }

  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 8192,
      system:
        `Du bist ein erfahrener Trainingscoach. Erstelle aus dem Hintergrundwissen über den Athleten einen konkreten, datierten Trainingsplan für die nächsten 14 Tage ab ${todayIso} — jeder Tag (auch Ruhetage) braucht einen Eintrag.\n\n` +
        "Regeln:\n" +
        "- Nennt das Hintergrundwissen feste, wiederkehrende Termine (z.B. \"Dienstag und Donnerstag Vereinstraining\"), übernimm sie exakt an den passenden Wochentagen — das hat Vorrang vor allem anderen.\n" +
        "- Beschreibt es nur Prinzipien, Phasen oder allgemeine Vorgaben (z.B. \"Aufbauphase mit steigendem Umfang\"), leite daraus konkrete Tageseinheiten ab, die zum sportwissenschaftlichen Framework passen.\n" +
        "- Bleib nah am Hintergrundwissen — erfinde nichts, was ihm klar widerspricht.",
      output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
      messages: [
        {
          role: "user",
          content:
            `<hintergrundwissen_ueber_athleten>\n${knowledgeText}\n</hintergrundwissen_ueber_athleten>\n\n` +
            `<trainingswissenschafts_framework>\n${frameworkContext}\n</trainingswissenschafts_framework>\n\n` +
            "Erstelle den 14-Tage-Plan.",
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return { ok: false, error: "Die Verarbeitung wurde abgelehnt." };
    }

    const block = response.content.find((b) => b.type === "text");
    const raw = block && block.type === "text" ? block.text : "";
    const parsed = raw ? (JSON.parse(raw) as { workouts?: ExtractedWorkout[] }) : null;
    const workouts = parsed?.workouts ?? [];

    return workouts.length > 0
      ? { ok: true, workouts }
      : { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei der Planerstellung." };
  }
}
