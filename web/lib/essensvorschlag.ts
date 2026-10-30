// Wann eine Nachricht, die der Coach von sich aus schreibt, Essen und Trinken
// anspricht — EINE Regel fuer den Morgengruss (lib/briefing.ts) und die
// Nachricht nach dem Training (lib/sync.ts).
//
// ── DER ANLASS, 30.10.2026 ──────────────────────────────────────────────────
// Fynn: "essensvorschläge sollten nicht jeden tag und schon gar nicht jede
// nachricht kommen, das stört nur". Gemessen seit dem Modellwechsel am
// 25.10.: JEDE Morgennachricht JEDES Kontos hatte einen Essensvorschlag (37
// von 37), und fast jede Nachricht nach dem Training sagte, was und wie viel
// er jetzt trinken und essen soll. Der Grund stand in den Anweisungen: der
// Morgengruss machte den Vorschlag, sobald ein Tagesbedarf gerechnet war —
// das ist er bei jedem mit Koerperdaten —, und die Nachricht nach dem Training
// verlangte "genau einen praktischen Hinweis (Essen, Trinken, Dehnen, Schlaf)".
//
// Ein Hinweis lohnt sich, wenn das Essen HEUTE etwas aendert: eine lange oder
// harte Einheit, ein Spiel oder Wettkampf, zwei Einheiten am Tag. An einem
// lockeren Tag ist er Rauschen, und wer ihn jeden Tag liest, liest ihn an dem
// Tag nicht mehr, an dem er zaehlt.
//
// Importiert nur gating.ts (sessionTypAusText), damit briefing.ts und sync.ts
// ihn ohne neue Kanten laden.

import { sessionTypAusText } from "./gating";

/** Ab dieser geplanten Tagesdauer ist es ein langer Tag. */
export const LANGER_TAG_MIN = 90;
/** Ab dieser Dauer einer Einheit lohnt sich danach ein Hinweis zum Auffuellen. */
export const LANGE_EINHEIT_MIN = 75;

export type GeplanteEinheit = {
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
};

const typVon = (e: GeplanteEinheit) => e.sessionTyp ?? sessionTypAusText(e.title, e.detail ?? "");

/** Die Einheiten, die zaehlen — ein Ruhetag ist keine. */
function echte(einheiten: readonly GeplanteEinheit[]): GeplanteEinheit[] {
  return einheiten.filter((e) => typVon(e) !== "ruhe");
}

/**
 * Lohnt sich heute ein Essensvorschlag fuer den Tag (Morgengruss)? Mit dem
 * Grund, der in die Zeile fuer das Modell kommt.
 */
export function essensvorschlagHeute(
  heute: readonly GeplanteEinheit[],
  /**
   * Ein Wettkampf oder Match heute. Er steht NICHT als Planzeile, sondern
   * kommt aus `races` (CLAUDE.md: "Wettkämpfe werden aufgelöst, nicht
   * kopiert") — ohne diesen Schalter bekaeme ausgerechnet der Spieltag keinen
   * Vorschlag.
   */
  wettkampfHeute = false,
): { ja: boolean; grund: string } {
  if (wettkampfHeute) return { ja: true, grund: "Wettkampf oder Spiel heute" };
  const e = echte(heute);
  if (e.length === 0) return { ja: false, grund: "Ruhetag" };
  if (e.length >= 2) return { ja: true, grund: "zwei Einheiten heute" };
  const typ = typVon(e[0]);
  const dauer = e[0].durationMin ?? 0;
  if (typ === "wettkampf") return { ja: true, grund: "Wettkampf heute" };
  if (typ === "hit" || typ === "schwelle") return { ja: true, grund: "harte Einheit heute" };
  if (typ === "fix" && dauer >= 60) return { ja: true, grund: "Spiel oder Vereinstraining heute" };
  if (dauer >= LANGER_TAG_MIN) return { ja: true, grund: `lange Einheit heute (${dauer} Min)` };
  return { ja: false, grund: "lockerer Tag" };
}

/**
 * Lohnt sich in der Nachricht nach dem Training ein Hinweis zu Essen und
 * Trinken? Nach einer langen Einheit, oder wenn heute noch etwas kommt (der
 * zweite Teil eines Doppeltags, ein Spiel am Abend — dann zaehlt das
 * Auffuellen jetzt).
 */
export function ernaehrungNachEinheit(p: {
  dauerMin: number | null | undefined;
  /** Alle geplanten Einheiten von heute, inklusive der gerade gemachten. */
  heute: readonly GeplanteEinheit[];
  /** Ein Wettkampf oder Match heute (aus `races`, siehe essensvorschlagHeute). */
  wettkampfHeute?: boolean;
}): { ja: boolean; grund: string } {
  const dauer = p.dauerMin ?? 0;
  if (dauer >= LANGE_EINHEIT_MIN) return { ja: true, grund: `lange Einheit (${Math.round(dauer)} Min)` };
  if (echte(p.heute).length >= 2) return { ja: true, grund: "heute steht noch etwas an" };
  if (p.wettkampfHeute) return { ja: true, grund: "heute steht noch ein Wettkampf oder Spiel an" };
  return { ja: false, grund: `kurze Einheit (${Math.round(dauer)} Min), heute nichts mehr geplant` };
}
