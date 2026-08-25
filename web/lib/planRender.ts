// Phase 3 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: EIN Renderer, zwei
// Ausgabeformen.
//
// Der Plan-Block fuer das Modell (lib/coach.ts) und die Plan-Anzeige der Seite
// (app/plan/page.tsx) entstehen aus derselben Sicht — aber solange jeder
// selbst entscheidet, WELCHE Felder er zeigt, koennen sie trotzdem
// auseinanderlaufen. Genau das war der Fall: der Kontext nannte Dauer und
// Session-Typ jeder Einheit, die Seite zeigte beides nicht. Auf "wie lang ist
// der Longrun am Freitag?" sagte der Coach "90 Min", waehrend auf der Seite
// nur "Longrun Zone 1-2" stand.
//
// Die Fakten pro Tag entstehen deshalb hier, an einer Stelle. Wie sie
// dargestellt werden — Textzeile oder Abzeichen — bleibt Sache des jeweiligen
// Renderers; WAS dargestellt wird, nicht mehr.
//
// Der Gleichheits-Test (tests/planGleichheit.test.mjs) haelt das fest: er
// vergleicht die Fakten beider Seiten und scheitert, sobald eine mehr oder
// weniger behauptet als die andere.

import type { SessionTyp } from "./gating";

/**
 * Umgangssprachliche Bezeichnung eines Session-Typs.
 *
 * "z1z2" ist eine interne Kennung — auf der Seite gehoert etwas hin, das der
 * Athlet lesen kann. Im Kontext bleibt die Kennung bewusst stehen: dort liest
 * ein Modell mit, fuer das "z1z2" praeziser ist als "Grundlage" (die
 * Gate-Matrix in lib/gating.ts spricht dieselbe Sprache).
 */
export const SESSION_TYP_LABEL: Record<SessionTyp, string> = {
  z1z2: "Grundlage",
  schwelle: "Schwelle",
  hit: "Intervalle",
  kraft: "Kraft",
  wettkampf: "Wettkampf",
  ruhe: "Ruhetag",
  fix: "Fixtermin",
};

export type PlanTagFakten = {
  /** Geplante Dauer in Minuten. 0 = Ruhetag, null = nicht angegeben. */
  dauerMin: number | null;
  /** Interne Kennung — fuer den Kontext. */
  typ: string | null;
  /** Lesbare Bezeichnung — fuer die Seite. */
  typLabel: string | null;
};

/**
 * Die Kennzahlen einer Plan-Einheit, wie sie BEIDE Ausgaben zeigen muessen.
 *
 * Eine Dauer von 0 ist eine Aussage ("Ruhetag"), kein fehlender Wert — sie
 * wird deshalb nicht wie null behandelt, sondern gar nicht erst als Dauer
 * ausgegeben. Das war schon einmal eine Fehlerquelle: `p.durationMin ? ... `
 * verschluckt die 0 stillschweigend.
 */
export function planTagFakten(p: {
  durationMin?: number | null;
  sessionTyp?: string | null;
}): PlanTagFakten {
  const dauer = p.durationMin ?? null;
  const typ = p.sessionTyp ?? null;
  return {
    dauerMin: dauer,
    typ,
    typLabel: typ && typ in SESSION_TYP_LABEL ? SESSION_TYP_LABEL[typ as SessionTyp] : typ,
  };
}

/** Kennzahlen als Textzeile — die Form, die im Coach-Kontext steht. */
export function kennzahlenText(p: { durationMin?: number | null; sessionTyp?: string | null }): string {
  const f = planTagFakten(p);
  const teile = [f.dauerMin ? `${f.dauerMin} Min` : null, f.typ].filter(Boolean);
  return teile.length > 0 ? ` [${teile.join(", ")}]` : "";
}
