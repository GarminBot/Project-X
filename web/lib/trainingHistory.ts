// Liest ein hochgeladenes PDF (bisheriger Trainingsplan, Coach-Anweisungen,
// Trainingshistorie) und fasst es sachlich zusammen, damit der Coach direkt
// daran anknüpfen kann statt bei null anzufangen (siehe lib/coach.ts).
// Bewusst ein einzelner, seltener Aufruf (bei Upload) statt bei jeder
// Chat-Nachricht — Kosten fallen nur einmal pro Dokument an.

import Anthropic from "@anthropic-ai/sdk";

export async function extractTrainingHistoryFromPdf(base64Pdf: string): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return "(PDF konnte nicht gelesen werden — kein ANTHROPIC_API_KEY konfiguriert.)";
  }

  const client = new Anthropic();
  const response = await client.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 1024,
    system:
      "Du liest ein Dokument mit Trainingsinformationen eines Athleten (z.B. ein bisheriger Trainingsplan, Coach-Anweisungen, Trainingstagebuch). Fasse die für einen neuen Trainingscoach relevanten Fakten sachlich auf Deutsch zusammen: bisherige Trainingsstruktur/-methodik, Umfänge/Intensitäten, Verfügbarkeit, explizit genannte Vorlieben oder Einschränkungen. Nenne nur, was tatsächlich im Dokument steht — erfinde nichts und interpretiere nicht über den Text hinaus.",
    messages: [
      {
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64Pdf } },
          { type: "text", text: "Fasse dieses Dokument für den Trainingscoach zusammen." },
        ],
      },
    ],
  });

  const block = response.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text.trim() : "";
}
