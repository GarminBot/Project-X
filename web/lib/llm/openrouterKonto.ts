// Was OpenRouter fuer den Schluessel der App im laufenden Monat abgerechnet
// hat — die Gegenprobe zu api_usage auf /admin/marketing/finanzen
// (lib/finanzenRepo.ts). Kein Modellaufruf, nur lesend, ohne Kosten.
//
// Hier und nicht in lib/finanzenRepo.ts: Adressen von OpenRouter stehen nur
// in lib/llm/ (scripts/guard-llm.mjs).
//
// OpenRouter meldet den Verbrauch je Schluessel fuer den laufenden UTC-Monat
// (`usage_monthly`, GET /api/v1/key, openrouter.ai/docs/api/reference/limits).
// Er enthaelt jeden Aufruf mit diesem Schluessel — auch einen, auf dessen
// Antwort die App nicht mehr gewartet hat (der hinterlaesst in api_usage
// keine Zeile, CLAUDE.md), und einen aus der Entwicklung, falls dort
// derselbe Schluessel steht.

import { OPENROUTER_BASIS } from "./openrouterAdresse";

export type OpenRouterVerbrauch = { ok: true; monatUsd: number } | { ok: false; grund: string };

/** Wirft nie: eine Gegenprobe, die nicht geht, sagt warum. */
export async function leseOpenRouterVerbrauch(p: { fristMs?: number } = {}): Promise<OpenRouterVerbrauch> {
  const schluessel = process.env.OPENROUTER_API_KEY?.trim();
  if (!schluessel) return { ok: false, grund: "OpenRouter ist nicht eingerichtet (es fehlt OPENROUTER_API_KEY)." };
  try {
    const res = await fetch(`${OPENROUTER_BASIS}/key`, {
      headers: { Authorization: `Bearer ${schluessel}` },
      cache: "no-store",
      signal: AbortSignal.timeout(p.fristMs ?? 5_000),
    });
    if (!res.ok) return { ok: false, grund: `OpenRouter hat mit ${res.status} geantwortet.` };
    const json = (await res.json()) as { data?: { usage_monthly?: unknown } } | null;
    const monat = json?.data?.usage_monthly;
    if (typeof monat !== "number" || !Number.isFinite(monat) || monat < 0) return { ok: false, grund: "OpenRouter hat keinen Monatsverbrauch gemeldet." };
    return { ok: true, monatUsd: monat };
  } catch (err) {
    const zeit = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    const text = zeit ? "keine Antwort innert Frist" : err instanceof Error ? err.message : String(err);
    console.error("[OpenRouter] Verbrauch nicht lesbar:", text);
    return { ok: false, grund: `OpenRouter war nicht erreichbar: ${text}` };
  }
}
