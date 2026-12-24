// Das Schlafdetail einer Nacht (health_metrics.sleep_detail): Phasen, Score und
// Nachtwerte, nicht nur die Summe. Garmin, WHOOP, Polar und Apple Health
// schreiben dieselben Felder; hier wird gelesen und in eine Zeile gefasst.

export type SchlafDetail = {
  /** Minuten je Phase. Null heisst: Garmin hat dazu nichts geliefert. */
  tiefMin: number | null;
  leichtMin: number | null;
  remMin: number | null;
  wachMin: number | null;
  /** Garmins eigener Schlafscore (0-100) und sein Label. */
  score: number | null;
  scoreLabel: string | null;
  /** Weitere Nachtwerte, die im selben Datensatz stehen. */
  atmungProMin: number | null;
  spo2Prozent: number | null;
  stressSchnitt: number | null;
  unruhigeMomente: number | null;
  /**
   * Handgelenktemperatur waehrend der Nacht in °C (Apple Watch ab Series 8,
   * Oura). Optional, weil Garmin, WHOOP und Polar das Feld nicht fuellen und
   * ihre Konstruktionen sonst brechen wuerden. Der Absolutwert (rund 35-36 °C)
   * sagt fuer sich wenig — die Aussage ist die Abweichung von der eigenen Norm
   * (lib/alerts.ts, Handgelenk-Hinweis). Geschrieben seit der Sync-App, gelesen
   * bis zum 08.09.2026 nirgends: das Rendern fehlte.
   */
  handgelenkTempC?: number | null;
  /** Apples "Atmungsstoerungen" je Nacht (Watch Series 10, Schlafapnoe-Screening). */
  atemstoerungen?: number | null;
};

/** Der Schlafscore aus einem gespeicherten sleep_detail. */
export function schlafScoreAus(detail: unknown): { score: number; label: string | null } | null {
  if (!detail || typeof detail !== "object") return null;
  const d = detail as Record<string, unknown>;
  if (typeof d.score === "number" && Number.isFinite(d.score)) {
    return { score: Math.round(d.score), label: typeof d.scoreLabel === "string" ? d.scoreLabel : null };
  }
  return null;
}

/** Eine Zeile fuer den Coach-Kontext bzw. die Werkzeug-Antwort. */
export function renderSchlafDetail(d: SchlafDetail | null): string {
  if (!d) return "";
  const teile: string[] = [];
  if (d.tiefMin != null) teile.push(`Tief ${d.tiefMin} Min`);
  if (d.remMin != null) teile.push(`REM ${d.remMin} Min`);
  if (d.leichtMin != null) teile.push(`Leicht ${d.leichtMin} Min`);
  if (d.wachMin != null) teile.push(`Wach ${d.wachMin} Min`);
  if (d.score != null) teile.push(`Score ${d.score}${d.scoreLabel ? ` (${d.scoreLabel.toLowerCase()})` : ""}`);
  if (d.atmungProMin != null) teile.push(`Atmung ${d.atmungProMin}/min`);
  if (d.spo2Prozent != null) teile.push(`SpO2 ${d.spo2Prozent}%`);
  if (d.unruhigeMomente != null) teile.push(`${d.unruhigeMomente} unruhige Momente`);
  if (d.handgelenkTempC != null) teile.push(`Handgelenk ${d.handgelenkTempC.toFixed(2)} °C`);
  if (d.atemstoerungen != null) teile.push(`${d.atemstoerungen} Atmungsstoerungen`);
  return teile.join(", ");
}

/**
 * Den gespeicherten Wert aus health_metrics.sleepDetail lesen.
 *
 * Geprueft statt gecastet: in einer jsonb-Spalte kann alles stehen, auch
 * Altbestand aus einer frueheren Fassung. Ein einzelnes unerwartetes Feld darf
 * hoechstens sich selbst kosten, nie die ganze Nacht.
 */
export function leseSchlafDetail(gespeichert: unknown): SchlafDetail | null {
  if (!gespeichert || typeof gespeichert !== "object" || Array.isArray(gespeichert)) return null;
  const alt = gespeichert as Record<string, unknown>;
  const z = (k: string): number | null => {
    const v = alt[k];
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const d: SchlafDetail = {
    tiefMin: z("tiefMin"),
    leichtMin: z("leichtMin"),
    remMin: z("remMin"),
    wachMin: z("wachMin"),
    score: z("score"),
    scoreLabel: typeof alt.scoreLabel === "string" ? alt.scoreLabel : null,
    atmungProMin: z("atmungProMin"),
    spo2Prozent: z("spo2Prozent"),
    stressSchnitt: z("stressSchnitt"),
    unruhigeMomente: z("unruhigeMomente"),
  };
  // Nur ablegen, wenn vorhanden — die Nicht-Apple-Quellen kennen das Feld
  // nicht, und ein ausdrueckliches `null` saehe fuer sie wie ein Wert aus.
  const hand = z("handgelenkTempC");
  if (hand != null) d.handgelenkTempC = hand;
  const atem = z("atemstoerungen");
  if (atem != null) d.atemstoerungen = atem;
  // Ein Objekt, in dem KEIN einziges Feld lesbar war, ist kein Detail — sonst
  // stuende in der Anzeige eine Zeile mit lauter Gedankenstrichen.
  return Object.values(d).some((v) => v != null) ? d : null;
}
