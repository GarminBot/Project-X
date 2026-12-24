// Ein Leistungstest hat auch auf der Uhr keinen Zielwert (Regel «Ein Leistungstest nennt
// keinen Zielwert», lib/testOhneZiel.ts).
//
// Den Plantext bereinigt seit dem 16.11.2026 das Netz. Die Schritte fuer die Uhr baut aber ein
// Modell, und das darf Ziele aus den Leistungsschwellen ableiten (WATCH_STRUCTURE_RULES in
// lib/watchStepGen.ts). Am selben Tag lagen so zwei Tests mit Ziel im Hauptteil auf der Uhr:
// ein Pulsband ueber den ganzen 20-Minuten-Test und ein festes Watt-Ziel ueber 20 Minuten
// Zeitfahren. Die Uhr meldet dann jede Abweichung, und das Ergebnis kann die Vorgabe nicht
// deutlich ueberschreiten — der Test wird zur Schwelleneinheit.
//
// Diese Datei ist die feste Nachpruefung auf JEDEM Weg zur Uhr (ensureWatchPlan → fertig,
// neben der Bergauf-Regel), auch fuer gespeicherte Strukturen. Was schon auf der Uhr liegt,
// schreibt der Sammel-Push ab morgen neu (uhrNachbesserungNoetig). Die Leseansicht auf /plan
// und im Messenger zeigt dieselbe bereinigte Fassung (lib/plan.ts, Aufbau).
//
// Was bleibt, liest dieselbe Grenze wie im Text:
//   - jedes Ziel im Einlaufen, Auslaufen und in den Pausen (Art des Schritts);
//   - ein Intervall-Schritt, dessen Name im ersten Satzteil ein Teil drumherum ist
//     (Steigerung, Antritt, locker …) und kein Hauptteil ("20 Min Zeitfahren ohne Pause" ist
//     der Hauptteil);
//   - ein Block mit so einem Namen, wenn alle seine Belastungen kurz sind (Steigerungen,
//     hoechstens eine Minute oder 400 m) — "2x10 Min mit 2 Min Pause" ist der Hauptteil;
//   - beim Rampen- und Stufentest das Ziel jeder Stufe, dort ist es das Protokoll.
// Ein Zielwert im Schritt- oder Blocknamen faellt weg wie im Text, auch in den Feldern
// `uebung` und `hinweis`: beide stehen in der Notiz auf der Uhr (lib/uhr/schrittText.ts),
// und normalisiereSchritte kopiert den Hinweis in den leeren Namen zurueck — die Nachbesserung
// schrieb den Test sonst bei jedem Lauf neu auf die Uhr (Pruefer, 16.11.2026).
//
// Reine Rechnung.

import type { WatchPlan, WatchRepeatStep, WatchSingleStep, WatchStep } from "@/db/schema";
import { istLeistungstest, istNebenteilName, istStufentest, ohneZielteile } from "../testOhneZiel";
import type { Verlust } from "./abbildung";
import { schrittText } from "./schrittText";

/**
 * Der Satz, wenn etwas wegfiel. Er erreicht den Athleten ueber die Rueckmeldung des Coach-
 * Werkzeugs zum Einzel-Push (lib/watchPushTool.ts); .fit, Intervals und der Knopf auf /plan
 * reichen die Verluste dieser Stufe nicht weiter.
 */
export const TEST_ZIEL_ENTFERNT = "Zielwert aus dem Test entfernt: ein Test läuft ohne Vorgabe, das Ergebnis setzt die neuen Zonen.";

/** Eine Steigerung oder ein Antritt: hoechstens eine Minute oder 400 m. */
const KURZ_MIN = 1;
const KURZ_M = 400;
const istKurz = (s: WatchSingleStep): boolean =>
  typeof s.durationMinutes === "number" ? s.durationMinutes <= KURZ_MIN : typeof s.distanceMeters === "number" && s.distanceMeters <= KURZ_M;

/** Der Text ohne Satzteile mit Zielwert — null, wenn nichts wegfaellt. */
function ohneWert(text: string | undefined, titel: string): string | null {
  return text?.trim() ? ohneZielteile(text, titel) : null;
}

export function uhrTestOhneZiel(plan: WatchPlan, titel: string): { plan: WatchPlan; verluste: Verlust[] } {
  if (!istLeistungstest({ title: titel })) return { plan, verluste: [] };
  const stufen = istStufentest(titel);
  let geaendert = 0;

  const einzeln = (step: WatchSingleStep, blockDrumherum: boolean): WatchSingleStep => {
    // Nur der Hauptteil: Einlaufen, Auslaufen, Pausen und die Schritte drumherum bleiben.
    if (step.stepType !== "interval" || blockDrumherum || istNebenteilName(schrittText(step) ?? "")) return step;
    let kopie: WatchSingleStep | null = null;
    if (step.target && !stufen) {
      kopie = { ...step };
      delete kopie.target;
    }
    for (const feld of ["uebung", "description", "hinweis"] as const) {
      const rest = ohneWert(step[feld], titel);
      if (rest == null) continue;
      kopie = kopie ?? { ...step };
      if (rest) kopie[feld] = rest;
      else delete kopie[feld];
    }
    if (kopie) geaendert += 1;
    return kopie ?? step;
  };

  const block = (step: WatchRepeatStep): WatchRepeatStep => {
    const drumherum = istNebenteilName(step.description ?? "") && step.steps.every((s) => s.stepType !== "interval" || istKurz(s));
    const kinder = step.steps.map((s) => einzeln(s, drumherum));
    let neu: WatchRepeatStep = kinder.every((s, j) => s === step.steps[j]) ? step : { ...step, steps: kinder };
    const name = drumherum ? null : ohneWert(step.description, titel);
    if (name != null) {
      neu = { ...neu };
      if (name) neu.description = name;
      else delete neu.description;
      geaendert += 1;
    }
    return neu;
  };

  const steps: WatchStep[] = plan.steps.map((step) => (step.kind === "single" ? einzeln(step, false) : block(step)));
  if (geaendert === 0) return { plan, verluste: [] };
  return { plan: { ...plan, steps }, verluste: [{ art: "ziel-entfaellt", text: TEST_ZIEL_ENTFERNT }] };
}
