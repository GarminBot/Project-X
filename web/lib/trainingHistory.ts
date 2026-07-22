// Liest ein hochgeladenes PDF (bisheriger Trainingsplan, Coach-Anweisungen,
// Trainingshistorie) und fasst es sachlich zusammen, damit der Coach direkt
// daran anknüpfen kann statt bei null anzufangen (siehe lib/coach.ts).
// Bewusst ein einzelner, seltener Aufruf (bei Upload) statt bei jeder
// Chat-Nachricht — Kosten fallen nur einmal pro Dokument an.
//
// Gibt IMMER ein Ergebnisobjekt zurück statt zu werfen: ein einzelnes
// fehlerhaftes PDF (ungültiger/fehlender API-Key, Netzwerkfehler, Rate
// Limit) darf nicht den ganzen Upload-Vorgang abbrechen und andere, bereits
// erfolgreich verarbeitete Angaben mitreissen (siehe lib/actions.ts).

import Anthropic from "@anthropic-ai/sdk";

export type PdfExtractionResult = { ok: true; summary: string } | { ok: false; error: string };

export async function extractTrainingHistoryFromPdf(base64Pdf: string): Promise<PdfExtractionResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };
  }

  try {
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
    const summary = block && block.type === "text" ? block.text.trim() : "";
    return summary ? { ok: true, summary } : { ok: false, error: "Keine lesbare Antwort erhalten." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler beim Lesen des PDFs." };
  }
}
