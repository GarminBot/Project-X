// Batch-Zugang zur Provider-Schicht.
//
// Die Message Batches API kostet den halben Preis, laeuft dafuer asynchron.
// Genutzt wird sie im Projekt an genau einer Stelle (lib/planBatch.ts, die
// Plan-Erstellung — der einzige Aufruf, der nicht zeitkritisch ist).
//
// Warum ein eigenes Modul und nicht direkt das SDK: dieselbe Regel wie fuer
// aufruf.ts, chatAufruf.ts und strukturiert.ts — das SDK wird ausschliesslich
// hier unter lib/llm/ instanziiert. Sonst gibt es wieder mehrere Stellen, an
// denen ein Aufruf entstehen kann, und genau das war der Auslöser dieses
// Aufraeumens.
//
// BEWUSST NUR ANTHROPIC: OpenRouter hat keine Batch-API. Ein fremdes Modell
// laeuft deshalb ueber den direkten Weg — die Entscheidung faellt in
// route() (Feld `batch`), nicht hier. pruefeAnthropic() ist der Riegel
// dahinter: kaeme eine fremde Modell-ID doch bis hierher, waere die Folge ein
// 404 in einem Hintergrund-Job, den niemand sieht.

import Anthropic from "@anthropic-ai/sdk";
import { sperreBeiGesamtbudget } from "../budget";
import { begrenzeChat } from "./eingabeGrenze";

export type BatchAnfrage = {
  /** Eindeutig innerhalb des Batches — die Ergebnisse kommen unsortiert zurueck. */
  customId: string;
  params: Anthropic.MessageCreateParamsNonStreaming;
};

export type BatchErgebnis =
  | { customId: string; ok: true; message: Anthropic.Message }
  | { customId: string; ok: false; grund: string };

function pruefeAnthropic(model: string): void {
  if (model.includes("/")) {
    throw new Error(
      `Batch-Aufruf mit Nicht-Anthropic-Modell "${model}" — dafuer gibt es keine Batch-API. ` +
        `route() haette batch:false liefern muessen.`,
    );
  }
}

/** Legt einen Batch an und gibt seine Kennung zurueck. */
export async function starteBatch(anfragen: BatchAnfrage[]): Promise<string> {
  for (const a of anfragen) pruefeAnthropic(a.params.model);
  // Derselbe Riegel wie in den drei Transporten (lib/budget.ts): der Batch war
  // bis zum 15.09.2026 der einzige Weg zum Modell ohne eigene Gesamtbudget-
  // Pruefung — gedeckt nur durch das darfProaktiv-Gate des Aufrufers.
  await sperreBeiGesamtbudget("plan");
  // Kein Aufruf ueber 100'000 Token Eingabe, fuer jede Aufgabe (lib/llm/eingabeGrenze.ts).
  anfragen = anfragen.map((a) => ({ ...a, params: begrenzeChat(a.params, "plan") }));
  const client = new Anthropic();
  const batch = await client.messages.batches.create({
    requests: anfragen.map((a) => ({ custom_id: a.customId, params: a.params })),
  });
  return batch.id;
}

/**
 * Ist der Batch fertig? `null` heisst "laeuft noch" — der Aufrufer entscheidet,
 * wie lange er wartet (lib/planBatch.ts: BATCH_GEDULD_MS).
 */
export async function batchFertig(batchId: string): Promise<boolean> {
  const client = new Anthropic();
  const batch = await client.messages.batches.retrieve(batchId);
  return batch.processing_status === "ended";
}

/** Ergebnisse eines abgeschlossenen Batches, normalisiert. */
export async function leseBatchErgebnisse(batchId: string): Promise<BatchErgebnis[]> {
  const client = new Anthropic();
  const raus: BatchErgebnis[] = [];
  for await (const eintrag of await client.messages.batches.results(batchId)) {
    if (eintrag.result.type === "succeeded") {
      raus.push({ customId: eintrag.custom_id, ok: true, message: eintrag.result.message });
    } else {
      raus.push({ customId: eintrag.custom_id, ok: false, grund: eintrag.result.type });
    }
  }
  return raus;
}
