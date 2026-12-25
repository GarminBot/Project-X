// R-79 (Abschnitt 19.11): bergauf bekommt die Uhr nie ein Pace-Ziel.
//
// Am Berg sagt das Tempo nichts ueber die Anstrengung: die Kosten je Meter
// steigen mit der Steigung steil an (Minetti et al. 2002: bei +45 % das
// 5.6-Fache), ein Pace-Band piept also die ganze Wiederholung lang oder ist
// so weit, dass es nichts steuert. Der Puls aus den flachen Zonen gilt bergauf
// (Lemire et al. 2024), die Laufleistung bis etwa 10 % (Adejuwon et al. 2026),
// und fuer kurze Intervalle bleibt die RPE.
//
// Die Anweisung an den Generator steht in WATCH_STRUCTURE_RULES; diese Datei
// ist die feste Nachpruefung dahinter, auf JEDEM Weg zur Uhr (ensureWatchPlan
// → fertig, dieselbe Stelle wie die Zielwert-Bereinigung). Sie greift auch
// fuer gespeicherte Strukturen von vor dieser Regel.
//
// Ausnahme Laufband: dort ist die Steigung fest, und eine umgerechnete Pace
// (z.B. rund 68 % der flachen vVO2max bei 10 %, Ferley & Vukovich 2015) ist
// eine gueltige Vorgabe.

import type { WatchPlan, WatchSingleStep, WatchStep } from "@/db/schema";
import type { Verlust } from "./abbildung";

/** Woran ein Schritt oder eine Einheit bergauf erkennbar ist. "berg" allein nicht — das traefe "Bergab". */
export const BERGAUF = /(bergauf|berghoch|bergintervall|bergsprint|anstieg|steigung|h(?:ü|ue)gel|\buphill|\bhill|\bincline)/i;
const LAUFBAND = /laufband|treadmill/i;

/**
 * RPE-Vorgabe fuer die Schrittbeschreibung. Das Dokument nennt sie in der Skala 6-20 (lange Intervalle ~17,
 * kurze 18-19; Seiler & Sjursen 2004) — der Athlet kennt aus der App nur 1-10, dort ist das 8-9 und 9-10.
 */
function rpeFuer(step: WatchSingleStep): string {
  const min = step.durationMinutes ?? 0;
  return min >= 2 ? "RPE 8–9, Puls zählt ab der zweiten Hälfte" : "RPE 9–10";
}

/** Sagt der Schritt selbst, dass er bergauf geht? */
const nenntBerg = (step: WatchStep): boolean =>
  step.kind === "repeat"
    ? BERGAUF.test(step.description ?? "") || step.steps.some(nenntBerg)
    : step.stepType === "interval" && BERGAUF.test(step.description ?? "");

export function ohnePaceBergauf(plan: WatchPlan, titel: string): { plan: WatchPlan; verluste: Verlust[] } {
  if (LAUFBAND.test(titel)) return { plan, verluste: [] };
  // Der Titel gilt nur, wenn die Struktur ihren Anstieg nicht selbst nennt: «Lauf locker mit Hügelsprints» hat
  // eine flache Grundlage, und die verlor bis 25.12.2026 ihr Tempo und bekam die RPE eines Bergintervalls.
  const einheitBergauf = BERGAUF.test(titel) && !plan.steps.some(nenntBerg);
  let entfernt = 0;

  const einzeln = (step: WatchSingleStep, blockBergauf: boolean): WatchSingleStep => {
    if (step.target?.type !== "pace") return step;
    const text = step.description ?? "";
    if (LAUFBAND.test(text)) return step;
    const bergauf = BERGAUF.test(text) || (step.stepType === "interval" && (blockBergauf || einheitBergauf));
    if (!bergauf) return step;
    entfernt += 1;
    const kopie: WatchSingleStep = { ...step };
    delete kopie.target;
    if (step.stepType === "interval" && !/rpe/i.test(text)) {
      kopie.description = text ? `${text}, ${rpeFuer(step)}` : rpeFuer(step);
    }
    return kopie;
  };

  const steps: WatchStep[] = plan.steps.map((step) => {
    if (step.kind === "single") return einzeln(step, false);
    const blockBergauf = BERGAUF.test(step.description ?? "");
    const kinder = step.steps.map((k) => einzeln(k, blockBergauf));
    return kinder.every((k, j) => k === step.steps[j]) ? step : { ...step, steps: kinder };
  });

  if (entfernt === 0) return { plan, verluste: [] };
  return {
    plan: { ...plan, steps },
    verluste: [
      {
        art: "ziel-entfaellt",
        text: `${entfernt === 1 ? "1 Pace-Ziel" : `${entfernt} Pace-Ziele`} bergauf entfernt — am Berg sagt das Tempo nichts ueber die Anstrengung; die Vorgabe steht als RPE im Schrittnamen.`,
      },
    ],
  };
}
