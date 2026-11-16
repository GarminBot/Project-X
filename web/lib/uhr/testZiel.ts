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
// schreibt der Sammel-Push ab morgen neu (uhrNachbesserungNoetig).
//
// Es bleibt dieselbe Grenze wie im Text: ein Ziel im Einlaufen, Auslaufen und in den Pausen
// bleibt, ebenso in einem Schritt, den sein Name als Teil des Protokolls drumherum ausweist
// (Steigerung, Antritt, locker). Beim Rampen- und Stufentest bleiben die Ziele der Stufen,
// dort sind sie das Protokoll. Ein Zielwert im Schrittnamen faellt weg wie im Text.
//
// Reine Rechnung.

import type { WatchPlan, WatchSingleStep, WatchStep } from "@/db/schema";
import { istLeistungstest, istNebenteil, istStufentest, ohneZielteile } from "../testOhneZiel";
import type { Verlust } from "./abbildung";

/** Der Satz, wenn etwas wegfiel — er kann den Athleten erreichen (Einzel-Push, .fit). */
export const TEST_ZIEL_ENTFERNT = "Zielwert aus dem Test entfernt: ein Test läuft ohne Vorgabe, das Ergebnis setzt die neuen Zonen.";

export function uhrTestOhneZiel(plan: WatchPlan, titel: string): { plan: WatchPlan; verluste: Verlust[] } {
  if (!istLeistungstest({ title: titel })) return { plan, verluste: [] };
  const stufen = istStufentest(titel);
  let geaendert = 0;

  const einzeln = (step: WatchSingleStep, blockDrumherum: boolean): WatchSingleStep => {
    // Nur der Hauptteil: Einlaufen, Auslaufen, Pausen und die Schritte drumherum bleiben.
    if (step.stepType !== "interval" || blockDrumherum || istNebenteil(step.description ?? "")) return step;
    let kopie: WatchSingleStep | null = null;
    if (step.target && !stufen) {
      kopie = { ...step };
      delete kopie.target;
    }
    const name = step.description ? ohneZielteile(step.description, titel) : null;
    if (name != null) {
      kopie = kopie ?? { ...step };
      if (name) kopie.description = name;
      else delete kopie.description;
    }
    if (kopie) geaendert += 1;
    return kopie ?? step;
  };

  const steps: WatchStep[] = plan.steps.map((step) => {
    if (step.kind === "single") return einzeln(step, false);
    const drumherum = istNebenteil(step.description ?? "");
    const kinder = step.steps.map((k) => einzeln(k, drumherum));
    return kinder.every((k, j) => k === step.steps[j]) ? step : { ...step, steps: kinder };
  });

  if (geaendert === 0) return { plan, verluste: [] };
  return { plan: { ...plan, steps }, verluste: [{ art: "ziel-entfaellt", text: TEST_ZIEL_ENTFERNT }] };
}
