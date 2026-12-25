// Zwei Tage eines GESPEICHERTEN Plans tauschen, ohne Zutun des Athleten: die Lastpruefung
// (lib/lastpruefungAblauf.ts), der Abstand harter Tage (lib/wochenvertragNetz.ts) und die festen
// Regeln (lib/festeRegelnNetz.ts) gehen denselben Weg.
//
// Gerechnet wurde auf einem Stand, der inzwischen ueberholt sein kann (ein Neuaufbau, eine Aenderung
// im Chat). Darum wird frisch gelesen, und getauscht wird nur, wenn die gemeinte Einheit noch so
// dasteht und keine der beteiligten vereinbart ist. Was auf der Uhr liegt, wird dort zuerst entfernt.

import type { PlanOperation } from "./planAenderung";
import { mitPlanProtokoll, type Vorgang } from "./planProtokoll";
import { tauschZiele } from "./planTausch";
import { getPlannedWorkoutsByDate, tauschePlannedWorkouts } from "./repo";

/** True, wenn getauscht wurde. `zeile`: die Einheit, um die es geht, wie sie beim Rechnen dastand. */
export async function tauscheImPlan(userId: string, op: PlanOperation & { date: string; toDate: string }, zeile: { id?: string | null; title: string }, vorgang: Vorgang): Promise<boolean> {
  const jetzt = (await Promise.all([op.date, op.toDate].map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
  const t = tauschZiele(
    jetzt.map((w) => ({
      id: w.id,
      date: w.date,
      title: w.title,
      detail: w.detail ?? "",
      sessionTyp: w.sessionTyp,
      durationMin: w.durationMin,
      arbeitMin: w.arbeitMin,
      slot: w.slot,
      startTime: w.startTime,
      pinned: w.pinned,
      outcome: w.outcome,
      roh: w,
    })),
    op,
  );
  if ("fehlt" in t || t.ziele.some((x) => x.zeile.pinned) || !t.ziele.some((x) => x.zeile.id === zeile.id && x.zeile.title === zeile.title)) return false;
  const { bestEffortRemoveFromWatch } = await import("./planEditTool");
  for (const x of t.ziele) await bestEffortRemoveFromWatch(userId, x.zeile.roh);
  await mitPlanProtokoll(userId, vorgang, () =>
    tauschePlannedWorkouts(userId, t.ziele.map((x) => ({ id: x.zeile.id, vonDate: x.zeile.date, date: x.date, slot: x.slot, startTime: x.startTime, vereinbart: false }))),
  );
  return true;
}
