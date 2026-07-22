// Entscheidet, welcher Plan gerade gilt: ein hochgeladener Phasenplan
// (planned_workouts, siehe lib/phasePlan.ts) hat Vorrang vor dem generierten
// Standardplan (lib/planner.ts) — aber nur für den Zeitraum, den er
// tatsächlich abdeckt. Von ALLEN Stellen verwenden, die "den Plan" zeigen
// oder dem Coach mitgeben (Dashboard, /plan, /api/coach, /api/meal,
// lib/chatbot.ts), damit nirgends unterschiedliche Pläne angezeigt werden.

import type { Level, Sport } from "./framework";
import { generateWeekPlan, type PlanDay } from "./planner";
import { getPlannedWorkouts } from "./repo";

export type ActivePlan = { plan: PlanDay[]; isCustom: boolean; source: string | null };

export async function getActivePlan(
  userId: string,
  sport: Sport,
  level: Level,
  mesocycleWeek: 1 | 2 | 3 | 4,
): Promise<ActivePlan> {
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date();
  end.setDate(end.getDate() + 6);
  const endIso = end.toISOString().slice(0, 10);

  const custom = await getPlannedWorkouts(userId);
  const relevant = custom.filter((w) => w.date >= today && w.date <= endIso);

  if (relevant.length > 0) {
    const sorted = [...relevant].sort((a, b) => a.date.localeCompare(b.date));
    const plan: PlanDay[] = sorted.map((w) => ({
      date: w.date,
      day: w.day,
      title: w.title,
      detail: w.detail,
      status: w.date === today ? "heute" : "geplant",
    }));
    return { plan, isCustom: true, source: sorted[0]?.note ?? null };
  }

  return { plan: generateWeekPlan(sport, level, mesocycleWeek), isCustom: false, source: null };
}
