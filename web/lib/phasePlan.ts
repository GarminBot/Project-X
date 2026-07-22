// Liest einen fertigen Phasenplan (z.B. vom bisherigen Coach) aus einem PDF
// und übersetzt ihn in konkrete, datierte Tageseinheiten — das ist der Weg,
// wie ein hochgeladener Plan den tatsächlich angezeigten und vom Coach
// verwendeten Trainingsplan bestimmt (siehe lib/plan.ts getActivePlan),
// statt nur als Kontext im Chat erwähnt zu werden.

import Anthropic from "@anthropic-ai/sdk";

export type ExtractedWorkout = { date: string; day: string; title: string; detail: string };

export type PhasePlanExtractionResult =
  | { ok: true; workouts: ExtractedWorkout[] }
  | { ok: false; error: string };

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
          detail: { type: "string", description: "Konkrete Ausführung laut Dokument (Umfang, Intensität, Struktur)" },
        },
        required: ["date", "day", "title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts"],
  additionalProperties: false,
} as const;

export async function extractPhasePlanFromPdf(
  base64Pdf: string,
  todayIso: string,
): Promise<PhasePlanExtractionResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };
  }

  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 4096,
      system:
        `Du liest einen Trainingsplan (Phasenplan) eines Athleten aus einem Dokument und übersetzt ihn in konkrete, datierte Tageseinheiten. Heute ist ${todayIso}. ` +
        "Nennt das Dokument feste Daten, verwende genau diese. Beschreibt es nur ein wiederkehrendes Wochenmuster (z.B. 'montags Ruhetag, mittwochs Intervalle'), wende dieses Muster ab dem nächsten Montag für mindestens 14 Tage an — wiederhole dabei nur das beschriebene Muster, erfinde keine neuen Trainingsinhalte. Gib ausschliesslich wieder, was im Dokument steht oder direkt durch Wiederholung des dort beschriebenen Musters folgt.",
      output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64Pdf } },
            { type: "text", text: "Extrahiere den Trainingsplan als datierte Tagesliste." },
          ],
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
      : { ok: false, error: "Es konnte kein datierbarer Trainingsplan aus dem Dokument extrahiert werden." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler beim Lesen des Plans." };
  }
}
