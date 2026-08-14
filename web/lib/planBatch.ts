// Trainingsplaene ueber die Message Batches API — halber Preis auf Input UND
// Output.
//
// WARUM DAS HIER PASST UND SONST NIRGENDS: Batch ist asynchron. Die meisten
// Batches sind innerhalb einer Stunde fertig, garantiert sind 24 Stunden. Fuer
// eine Chat-Antwort ist das unbrauchbar — fuer einen 14-Tage-Plan nicht: der
// Athlet wartet ohnehin, und bisher wartete er auf eine Invocation, die
// zweimal in der Projektgeschichte am 60-Sekunden-Deckel gestorben ist
// (Sessions 20, 31). Der Batch hat dieses Problem strukturell nicht.
//
// ABLAUF:
//   1. Athlet loest eine Neuplanung aus.
//   2. Sofortige Antwort: "Dein Plan wird erstellt, kommt in wenigen Minuten."
//   3. Batch-Job anlegen, batchId am Profil merken.
//   4. Die bestehenden Cron-Laeufe pollen; ist er fertig, wird der Plan
//      angewendet und per Telegram/WhatsApp nachgeliefert.
//   5. Ist er nach BATCH_GEDULD_MS nicht fertig, faellt der Job auf einen
//      normalen (teureren, aber sofortigen) Aufruf zurueck.

import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles } from "@/db/schema";
import { bauePlanRequest, type PhasePlanResult } from "./phasePlan";
import { protokolliereNutzung } from "./usage";
import { routeFuerAthlet } from "./llm/modellWahl";
import { leseBudget } from "./budget";

/** Nach dieser Zeit gilt der Batch als zu langsam und wir rechnen direkt. */
export const BATCH_GEDULD_MS = 20 * 60 * 1000;
/** Ein Batch pro Athlet — die custom_id macht das Ergebnis zuordenbar. */
const CUSTOM_ID = "plan";

type BatchZustand = {
  batchId: string;
  gestartetUm: number;
  /** Der Kontext, mit dem der Batch losgeschickt wurde — fuer den Fallback. */
  todayIso: string;
};

/**
 * Zustand im bestehenden Fehlertext-Feld ablegen?  Nein — eigenes Feld waere
 * sauberer, aber `plan_last_regeneration_error` ist ein ANZEIGE-Feld, das der
 * Athlet auf /plan liest. Ein technischer Batch-Zustand gehoert da nicht rein.
 * Deshalb faehrt der Zustand im vorhandenen jsonb `coach_last_turn`-Nachbarn
 * `plan_macro_outlook` NICHT mit, sondern in einem eigenen, klar benannten
 * Schluessel innerhalb von `engine`-freiem JSON: siehe unten.
 */
function leseZustand(profil: { planBatch?: unknown }): BatchZustand | null {
  const p = profil.planBatch as Partial<BatchZustand> | null | undefined;
  if (!p || typeof p.batchId !== "string" || typeof p.gestartetUm !== "number") return null;
  return { batchId: p.batchId, gestartetUm: p.gestartetUm, todayIso: String(p.todayIso ?? "") };
}

async function merkeZustand(userId: string, z: BatchZustand | null): Promise<void> {
  await db.update(athleteProfiles).set({ planBatch: z }).where(eq(athleteProfiles.userId, userId));
}

/**
 * Legt den Batch-Job an. Gibt die batchId zurueck oder null, wenn Batch nicht
 * moeglich ist (kein Schluessel, Budget-Sperre, API-Fehler) — dann faellt der
 * Aufrufer auf den Direktweg zurueck.
 */
export async function startePlanBatch(
  userId: string,
  athleteContext: string,
  todayIso: string,
): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const budget = await leseBudget(userId);
  // OHNE fremdErlaubt: der Batch-Weg ist Anthropic-eigen. Waehlt jemand fuer
  // den Plan ein fremdes Modell, faellt r.batch auf false und der Aufrufer
  // nimmt den Direktweg — dort greift die Wahl dann ebenfalls nicht, weil auch
  // lib/phasePlan.ts das SDK direkt ruft. Das ist ehrlicher als ein Batch-Job,
  // den es fuer diesen Anbieter gar nicht gibt.
  const r = await routeFuerAthlet(userId, "plan", budget);
  if (!r.batch) return null;

  try {
    const client = new Anthropic();
    const batch = await client.messages.batches.create({
      requests: [
        {
          custom_id: CUSTOM_ID,
          // Derselbe Request wie beim Direktaufruf — inklusive Prompt-Caching.
          // Caching wirkt auch im Batch, und das Referenzdokument ist mit
          // Abstand der groesste Block darin.
          params: bauePlanRequest(athleteContext, todayIso, r.model),
        },
      ],
    });
    await merkeZustand(userId, { batchId: batch.id, gestartetUm: Date.now(), todayIso });
    console.log(`Plan-Batch ${batch.id} fuer User ${userId} angelegt (${r.model}).`);
    return batch.id;
  } catch (err) {
    console.error("Plan-Batch konnte nicht angelegt werden:", err);
    return null;
  }
}

export type BatchAbholung =
  | { status: "laeuft" }
  | { status: "kein-batch" }
  | { status: "zu-langsam"; todayIso: string }
  | { status: "fertig"; ergebnis: PhasePlanResult };

/**
 * Prueft den laufenden Batch. Wird von den bestehenden Cron-Laeufen aufgerufen
 * — es braucht keinen eigenen Zeitplan, weil ohnehin alle paar Minuten einer
 * laeuft.
 */
export async function holePlanBatch(userId: string): Promise<BatchAbholung> {
  const [profil] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
  const z = profil ? leseZustand(profil) : null;
  if (!z) return { status: "kein-batch" };

  const client = new Anthropic();
  let batch;
  try {
    batch = await client.messages.batches.retrieve(z.batchId);
  } catch (err) {
    console.error(`Plan-Batch ${z.batchId} nicht abrufbar:`, err);
    await merkeZustand(userId, null);
    return { status: "zu-langsam", todayIso: z.todayIso };
  }

  if (batch.processing_status !== "ended") {
    if (Date.now() - z.gestartetUm > BATCH_GEDULD_MS) {
      // Geduld am Ende: der Job laeuft weiter (Abbrechen waere ein zweiter
      // API-Aufruf ohne Nutzen), aber wir warten nicht laenger auf ihn.
      await merkeZustand(userId, null);
      return { status: "zu-langsam", todayIso: z.todayIso };
    }
    return { status: "laeuft" };
  }

  await merkeZustand(userId, null);
  try {
    for await (const eintrag of await client.messages.batches.results(z.batchId)) {
      // Ergebnisse kommen in BELIEBIGER Reihenfolge — deshalb ueber die
      // custom_id zuordnen und nie ueber die Position.
      if (eintrag.custom_id !== CUSTOM_ID) continue;
      if (eintrag.result.type !== "succeeded") {
        return {
          status: "fertig",
          ergebnis: { ok: false, error: `Batch-Ergebnis: ${eintrag.result.type}` },
        };
      }
      const msg = eintrag.result.message;
      await protokolliereNutzung({
        userId,
        model: msg.model,
        label: "plan",
        usage: msg.usage,
        // Siehe lib/plan.ts: der Plan-Request sendet kein ttl:"1h".
        cacheTtl: "5m",
        batch: true,
      });
      return { status: "fertig", ergebnis: werteAus(msg) };
    }
  } catch (err) {
    console.error(`Plan-Batch ${z.batchId}: Ergebnis nicht lesbar:`, err);
    return { status: "zu-langsam", todayIso: z.todayIso };
  }
  return { status: "zu-langsam", todayIso: z.todayIso };
}

/** Dieselbe Auswertung wie beim Direktaufruf. */
function werteAus(msg: Anthropic.Message): PhasePlanResult {
  if (msg.stop_reason === "refusal") return { ok: false, error: "Die Verarbeitung wurde abgelehnt." };
  const block = msg.content.find((b) => b.type === "text");
  const raw = block && block.type === "text" ? block.text : "";
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    const workouts = parsed?.workouts ?? [];
    const currentPhase = parsed?.currentPhase;
    if (workouts.length === 0 || !currentPhase) {
      return { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." };
    }
    return { ok: true, workouts, currentPhase, macroOutlook: parsed?.macroOutlook ?? [] };
  } catch (err) {
    console.error(`Plan-Batch: JSON-Parse fehlgeschlagen (stop_reason=${msg.stop_reason}, len=${raw.length}):`, err);
    return {
      ok: false,
      error: `Antwort konnte nicht als JSON gelesen werden (stop_reason=${msg.stop_reason}).`,
    };
  }
}

/**
 * Laeuft gerade ein Batch fuer diesen Athleten, und seit wann?
 *
 * Rein lesend und synchron — /plan ruft das beim Rendern auf, um einen
 * LAUFENDEN Batch von einem FEHLGESCHLAGENEN Anstoss zu unterscheiden. Vorher
 * gab es diesen Unterschied in der Anzeige nicht: `deferPlanRegeneration`
 * schreibt beim Anstossen "ist aber (noch) nicht zurueckgekommen" in
 * `plan_last_regeneration_error`, und weil der Batch-Weg diesen Text nie
 * ueberschreibt (er ist ja noch nicht fertig), stand waehrend der ganzen
 * Batch-Laufzeit ein roter Fehler-Banner da, obwohl alles nach Plan lief.
 */
export async function laufenderBatch(userId: string): Promise<{ gestartetUm: number; minuten: number } | null> {
  // Eigene, schmale Abfrage statt eines Felds auf AthleteProfile: der
  // Batch-Zustand ist rein technisch und wird genau an dieser einen Stelle
  // angezeigt — ihn in den Typ zu heben, der auf jeder angemeldeten Seite
  // geladen wird, waere teurer als diese eine Spalte.
  const [row] = await db
    .select({ planBatch: athleteProfiles.planBatch })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId));
  const z = row ? leseZustand(row) : null;
  if (!z) return null;
  // Ueber der Geduldsgrenze ist der Batch nicht mehr "laufend", sondern faellig
  // fuer den direkten Rueckfall — dann soll die Anzeige auch nicht mehr
  // beruhigen.
  const seit = Date.now() - z.gestartetUm;
  if (seit > BATCH_GEDULD_MS) return null;
  // Minuten gleich hier: /plan ist eine Server-Komponente, und Date.now() im
  // Render ist unrein (der Linter faengt das auch ab).
  return { gestartetUm: z.gestartetUm, minuten: Math.max(1, Math.round(seit / 60_000)) };
}
