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

import type Anthropic from "@anthropic-ai/sdk";
import { starteBatch, batchFertig, leseBatchErgebnisse } from "./llm/batch";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles } from "@/db/schema";
import { bauePlanRequest, planZuKurz, type PhasePlanResult } from "./phasePlan";
import { protokolliereNutzung } from "./usage";
import { routeFuerAthlet } from "./llm/modellWahl";
import { leseBudget } from "./budget";
import { mitStimmigerDauer } from "./planDauer";
import { sonntagDerWoche, VORSCHAU_TAGE, type PlanFenster } from "./planFenster";
import { shiftIsoDate, todayIsoZurich } from "./time";

/** Nach dieser Zeit gilt der Batch als zu langsam und wir rechnen direkt. */
export const BATCH_GEDULD_MS = 20 * 60 * 1000;
/** Ein Batch pro Athlet — die custom_id macht das Ergebnis zuordenbar. */
const CUSTOM_ID = "plan";

type BatchZustand = {
  batchId: string;
  gestartetUm: number;
  /** Der Kontext, mit dem der Batch losgeschickt wurde — fuer den Fallback. */
  todayIso: string;
  /**
   * Das Fenster des Auftrags (lib/planFenster.ts). Das Ergebnis kann Stunden
   * spaeter ankommen, auch am naechsten Tag: angewendet wird es auf die Tage, fuer
   * die es geplant wurde, nicht auf ein neu gerechnetes Fenster.
   */
  fenster: PlanFenster;
};

const istDatum = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

/**
 * Ein Zustand von vor den Kalenderwochen (12.11.2026) traegt nur das Datum. Sein
 * Plan reicht 14 Tage ab diesem Tag; genau ist er bis zum Sonntag jener Woche.
 */
function fensterAus(p: { todayIso?: unknown; fenster?: unknown }): PlanFenster {
  const f = p.fenster as Partial<PlanFenster> | undefined;
  if (f && istDatum(f.von) && istDatum(f.genauBis) && istDatum(f.bis)) return { von: f.von, genauBis: f.genauBis, bis: f.bis };
  const von = istDatum(p.todayIso) ? p.todayIso : todayIsoZurich();
  const genauBis = sonntagDerWoche(von);
  return { von, genauBis, bis: shiftIsoDate(genauBis, VORSCHAU_TAGE) };
}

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
  return { batchId: p.batchId, gestartetUm: p.gestartetUm, todayIso: String(p.todayIso ?? ""), fenster: fensterAus(p) };
}

/**
 * Zustand schreiben — aber nur, wenn kein FREMDER Batch dort steht.
 *
 * ── WARUM BEDINGT ──────────────────────────────────────────────────────────
 *
 * Hier stand ein bedingungsloses UPDATE. Legten zwei Laeufe kurz
 * hintereinander je einen Batch an, ueberschrieb der zweite die id des ersten:
 * der erste Job lief bei Anthropic weiter, wurde bezahlt, und niemand holte je
 * sein Ergebnis ab. Von aussen unsichtbar — der Athlet sah nur einen Banner,
 * der von "seit 18 Min" auf "seit 1 Min" zuruecksprang.
 *
 * `gibBatchFrei` (direkt darunter) hat genau diese Bedingung schon, und die
 * Begruendung dort gilt hier wortgleich: dieselben Laeufe, dieselbe Ursache,
 * nur die andere Richtung.
 */
async function merkeZustand(userId: string, z: BatchZustand | null, erwartet: string | null = null): Promise<boolean> {
  const treffer = await db
    .update(athleteProfiles)
    .set({ planBatch: z })
    .where(
      and(
        eq(athleteProfiles.userId, userId),
        erwartet
          ? sql`${athleteProfiles.planBatch}->>'batchId' = ${erwartet}`
          : sql`${athleteProfiles.planBatch} IS NULL`,
      ),
    )
    .returning({ id: athleteProfiles.userId });
  return treffer.length > 0;
}

/**
 * Den Batch freigeben — aber nur, wenn er noch UNSERER ist.
 *
 * ── WARUM BEDINGT ──────────────────────────────────────────────────────────
 * holePlanBatch wird aus JEDEM proaktiven Lauf aufgerufen, und die laufen alle
 * paar Minuten aus mehreren Quellen (Cron, App-Beruehrung, Webhook). Zwei
 * gleichzeitige Laeufe lasen bisher denselben Zustand, gaben ihn beide frei und
 * liefen beide weiter:
 *
 *  - auf dem Erfolgspfad rechnete JEDER von beiden das Ergebnis ab
 *    (protokolliereNutzung) und wendete den Plan an — der Plan ist der teuerste
 *    Einzelposten der Rechnung.
 *  - auf den beiden "zu-langsam"-Pfaden loeste JEDER von beiden einen
 *    vollstaendigen, bezahlten Direktaufruf aus (lib/plan.ts,
 *    holePlanBatchErgebnis).
 *
 * Das bedingte UPDATE macht daraus ein Wettrennen mit genau einem Gewinner.
 * Wer verliert, bekommt false und meldet "anderer-lauf"; der Aufrufer behandelt
 * das wie "laeuft" und ruft nichts auf.
 *
 * Dasselbe Muster wie beanspruecheTokenRefresh und claimNotification: ein
 * bedingtes UPDATE mit RETURNING, ohne zusaetzlichen Zustand.
 */
async function gibBatchFrei(userId: string, batchId: string): Promise<boolean> {
  const rows = await db
    .update(athleteProfiles)
    .set({ planBatch: null })
    .where(
      and(
        eq(athleteProfiles.userId, userId),
        sql`${athleteProfiles.planBatch}->>'batchId' = ${batchId}`,
      ),
    )
    .returning({ id: athleteProfiles.userId });
  return rows.length > 0;
}

/**
 * Legt den Batch-Job an. Gibt die batchId zurueck oder null, wenn Batch nicht
 * moeglich ist (kein Schluessel, Budget-Sperre, API-Fehler) — dann faellt der
 * Aufrufer auf den Direktweg zurueck.
 */
export async function startePlanBatch(
  userId: string,
  athleteContext: string,
  /** Das Fenster des Auftrags (lib/planFenster.ts) — es faehrt im Zustand mit. */
  fenster: PlanFenster,
): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const budget = await leseBudget(userId);

  // ── LAEUFT SCHON EINER? — VOR dem Routing (Review-Befund Phase 1) ────────
  //
  // Ohne diese Pruefung legte jeder Ausloeser einen weiteren Batch an, obwohl
  // fuer denselben Athleten schon einer unterwegs war — jeder davon bezahlt.
  //
  // Zurueckgegeben wird die BESTEHENDE id, nicht null: der Aufrufer
  // (lib/plan.ts) liest eine id als "Batch laeuft, der Athlet bekommt gleich
  // seinen Plan" und ist fertig. Bei null faellt er dagegen auf den DIREKTEN
  // Weg zurueck — also einen vollen, sofort bezahlten Aufruf, waehrend der
  // Batch weiterlaeuft. Das waere schlimmer als das Problem.
  //
  // Die Reihenfolge ist seit Phase 1 tragend: mit der GLM-Vorgabe gibt das
  // Routing `batch: false` zurueck, und stuende die Pruefung DANACH, wuerde
  // ein noch laufender Batch (z.B. aus einer vorherigen Sonnet-Wahl oder von
  // vor dem Deploy) nie mehr erkannt — der Direktweg zahlte parallel zum
  // laufenden, bereits bezahlten Job.
  const [zeile] = await db
    .select({ planBatch: athleteProfiles.planBatch })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  const laufend = zeile ? leseZustand(zeile) : null;
  if (laufend && Date.now() - laufend.gestartetUm < BATCH_GEDULD_MS) {
    console.log(
      `Plan-Batch fuer User ${userId} uebersprungen — ${laufend.batchId} laeuft seit ${Math.round((Date.now() - laufend.gestartetUm) / 60000)} Min.`,
    );
    return laufend.batchId;
  }

  // MIT fremdErlaubt (Phase 1): das Routing muss dasselbe Modell sehen wie
  // der Direktweg in lib/plan.ts — sonst hielte dieser Pfad die Vorgabe fuer
  // Sonnet, wuerde einen Batch anlegen und die GLM-Wahl des Kontos still
  // uebergehen. Faellt die Wahl auf ein fremdes Modell, ist r.batch false und
  // wir geben null zurueck: der Aufrufer nimmt den Direktweg, der fremde
  // Modelle ausfuehren kann. Einen Batch gibt es nur bei Anthropic.
  const r = await routeFuerAthlet(userId, "plan", budget, { fremdErlaubt: true });
  if (!r.batch) return null;

  try {
    const batchId = await starteBatch([
      {
        customId: CUSTOM_ID,
        // Derselbe Request wie beim Direktaufruf — inklusive Prompt-Caching.
        // Caching wirkt auch im Batch, und das Referenzdokument ist mit
        // Abstand der groesste Block darin.
        // denken: true — ein Batch-Job hat keine Frist. Siehe die
        // Begruendung am vierten Parameter von bauePlanRequest.
        params: bauePlanRequest(athleteContext, fenster, r.model, true),
      },
    ]);
    // `laufend?.batchId ?? null` als Erwartung: entweder war das Feld leer,
    // oder es stand ein ABGELAUFENER Batch drin, den wir gerade ersetzen. Ein
    // fremder, frischer Batch dagegen gewinnt — dann haben wir zwar einen Job
    // zu viel angelegt, aber der bestehende bleibt auffindbar.
    const gewonnen = await merkeZustand(userId, { batchId, gestartetUm: Date.now(), todayIso: fenster.von, fenster }, laufend?.batchId ?? null);
    if (!gewonnen) {
      // Laut loggen: dieser Job ist bezahlt und wird nie abgeholt. Das ist der
      // einzige verbleibende Weg zu einem verwaisten Batch, und er soll nicht
      // stillschweigend passieren.
      console.error(
        `Plan-Batch ${batchId} fuer User ${userId} angelegt, aber ein anderer Lauf war schneller — dieser Job verwaist.`,
      );
      return null;
    }
    console.log(`Plan-Batch ${batchId} fuer User ${userId} angelegt (${r.model}).`);
    return batchId;
  } catch (err) {
    console.error("Plan-Batch konnte nicht angelegt werden:", err);
    return null;
  }
}

export type BatchAbholung =
  | { status: "laeuft" }
  /** Ein anderer Lauf hat den Batch bereits uebernommen — nichts tun. */
  | { status: "anderer-lauf" }
  | { status: "kein-batch" }
  | { status: "zu-langsam"; todayIso: string }
  /** Mit dem Fenster, fuer das der Plan entstand — angewendet wird er genau darauf. */
  | { status: "fertig"; ergebnis: PhasePlanResult; fenster: PlanFenster };

/**
 * Prueft den laufenden Batch. Wird von den bestehenden Cron-Laeufen aufgerufen
 * — es braucht keinen eigenen Zeitplan, weil ohnehin alle paar Minuten einer
 * laeuft.
 */
export async function holePlanBatch(userId: string): Promise<BatchAbholung> {
  // Nur die eine Spalte: dieser Abruf laeuft bei JEDEM Cron-Tick fuer jeden
  // Athleten — ein `select()` ueber alle ~70 Profil-Spalten (rund 7 KB je
  // Zeile) nur fuer ein jsonb-Feld war der Egress-Posten, nicht der Batch.
  const [profil] = await db
    .select({ planBatch: athleteProfiles.planBatch })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId));
  const z = profil ? leseZustand(profil) : null;
  if (!z) return { status: "kein-batch" };

  let fertig: boolean;
  try {
    fertig = await batchFertig(z.batchId);
  } catch (err) {
    console.error(`Plan-Batch ${z.batchId} nicht abrufbar:`, err);
    if (!(await gibBatchFrei(userId, z.batchId))) return { status: "anderer-lauf" };
    return { status: "zu-langsam", todayIso: z.todayIso };
  }

  if (!fertig) {
    if (Date.now() - z.gestartetUm > BATCH_GEDULD_MS) {
      // Geduld am Ende: der Job laeuft weiter (Abbrechen waere ein zweiter
      // API-Aufruf ohne Nutzen), aber wir warten nicht laenger auf ihn.
      if (!(await gibBatchFrei(userId, z.batchId))) return { status: "anderer-lauf" };
      return { status: "zu-langsam", todayIso: z.todayIso };
    }
    return { status: "laeuft" };
  }

  // Der Gewinner dieses Wettrennens rechnet ab und wendet an — genau einer.
  if (!(await gibBatchFrei(userId, z.batchId))) return { status: "anderer-lauf" };
  try {
    for (const eintrag of await leseBatchErgebnisse(z.batchId)) {
      // Ergebnisse kommen in BELIEBIGER Reihenfolge — deshalb ueber die
      // custom_id zuordnen und nie ueber die Position.
      if (eintrag.customId !== CUSTOM_ID) continue;
      if (!eintrag.ok) {
        return {
          status: "fertig",
          ergebnis: { ok: false, error: `Batch-Ergebnis: ${eintrag.grund}` },
          fenster: z.fenster,
        };
      }
      const msg = eintrag.message;
      await protokolliereNutzung({
        userId,
        model: msg.model,
        label: "plan",
        usage: msg.usage,
        // Siehe lib/plan.ts: der Plan-Request sendet kein ttl:"1h".
        cacheTtl: "5m",
        batch: true,
      });
      return { status: "fertig", ergebnis: werteAus(msg, z.fenster), fenster: z.fenster };
    }
  } catch (err) {
    console.error(`Plan-Batch ${z.batchId}: Ergebnis nicht lesbar:`, err);
    return { status: "zu-langsam", todayIso: z.todayIso };
  }
  return { status: "zu-langsam", todayIso: z.todayIso };
}

/** Dieselbe Auswertung wie beim Direktaufruf. */
function werteAus(msg: Anthropic.Message, fenster: PlanFenster): PhasePlanResult {
  if (msg.stop_reason === "refusal") return { ok: false, error: "Die Verarbeitung wurde abgelehnt." };
  const block = msg.content.find((b) => b.type === "text");
  const raw = block && block.type === "text" ? block.text : "";

  // ABGESCHNITTEN, BEVOR UEBERHAUPT TEXT ENTSTAND — der Fall, der sechs Tage
  // lang unerkannt blieb.
  //
  // Mit adaptivem Denken kann das ganze Token-Budget in den Denk-Block
  // fliessen. Dann gibt es keinen Text-Block, `raw` ist leer, JSON.parse wird
  // gar nicht erst gerufen (der Ausdruck unten prueft auf raw) — und die
  // Auswertung landete im generischen "kein Trainingsplan erstellt". Von
  // aussen sah das aus wie ein inhaltliches Problem des Modells, war aber ein
  // zu knapper Deckel.
  //
  // Der wird jetzt in bauePlanRequest hoeher gesetzt. Die Meldung hier bleibt
  // trotzdem: trifft es wieder, soll es beim ersten Mal am Text erkennbar
  // sein und nicht erst an der Abrechnungstabelle.
  if (msg.stop_reason === "max_tokens") {
    console.error(
      `Plan-Batch: Antwort am Token-Limit abgeschnitten (out=${msg.usage?.output_tokens}, Text-Block ${raw ? `${raw.length} Zeichen` : "FEHLT"}).`,
    );
    return {
      ok: false,
      error: raw
        ? "Die Antwort wurde am Token-Limit abgeschnitten — der Plan war unvollständig."
        : "Die Antwort wurde am Token-Limit abgeschnitten, bevor der Plan geschrieben war (das Modell hat das ganze Budget zum Nachdenken gebraucht).",
    };
  }
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    const workouts = (parsed?.workouts ?? []).map(mitStimmigerDauer);
    const currentPhase = parsed?.currentPhase;
    if (workouts.length === 0 || !currentPhase) {
      return { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." };
    }
    // Dieselbe Untergrenze wie beim Direktaufruf (phasePlan.ts planZuKurz).
    const kurz = planZuKurz(workouts, fenster);
    if (kurz) return { ok: false, error: kurz };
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
