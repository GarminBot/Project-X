// Entscheidet, welcher Plan gerade gilt: ein hochgeladener Phasenplan
// (planned_workouts, siehe lib/phasePlan.ts) hat Vorrang vor dem generierten
// Standardplan (lib/planner.ts) — aber nur für den Zeitraum, den er
// tatsächlich abdeckt. Von ALLEN Stellen verwenden, die "den Plan" zeigen
// oder dem Coach mitgeben (Dashboard, /plan, /api/coach, /api/meal,
// lib/chatbot.ts), damit nirgends unterschiedliche Pläne angezeigt werden.

import { buildAthleteContext } from "./coach";
import type { Level, Sport } from "./framework";
import { generatePlanFromKnowledge } from "./phasePlan";
import { generateWeekPlan, type PlanDay } from "./planner";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getMemoryEntries,
  getPlannedWorkouts,
  getRaces,
  replacePlannedWorkouts,
} from "./repo";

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

export type PlanRegenerationResult = { ok: true } | { ok: false; error: string };

// Lässt den Coach den Plan aus ALLEM neu erstellen, was er über den
// Athleten weiss — Profil, Gedächtnis-Einträge, letzte Trainings,
// Gesundheitsdaten, Wettkämpfe (siehe lib/coach.ts buildAthleteContext).
// Wird aufgerufen, sobald sich das Wissen über den Athleten ändert
// (lib/actions.ts submitAthleteKnowledgeAction) oder wenn der Coach selbst
// im Chat entscheidet, den Plan anzupassen (app/api/coach/route.ts,
// lib/chatbot.ts, über das update_training_plan-Tool). So bestimmt die KI
// die Planung, nicht nur eine feste Sport/Level-Formel.
export async function regeneratePlanFromFullContext(userId: string, source: string): Promise<PlanRegenerationResult> {
  const [profile, activities, healthDays, races, memory] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId),
    getHealthMetrics(userId),
    getRaces(userId),
    getMemoryEntries(userId),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const { plan: currentPlan, isCustom, source: currentSource } = await getActivePlan(
    userId,
    profile.sport,
    profile.level,
    profile.mesocycleWeek,
  );

  const context = buildAthleteContext({
    profile,
    memory,
    activities,
    healthDays,
    races,
    plan: currentPlan,
    planIsCustom: isCustom,
    planSource: currentSource,
  });

  const result = await generatePlanFromKnowledge(context, today);
  if (!result.ok) return result;

  try {
    await replacePlannedWorkouts(
      userId,
      result.workouts.map((w) => ({
        date: w.date,
        day: w.day,
        title: w.title,
        detail: w.detail,
        status: w.date === today ? "heute" : "geplant",
        note: source,
      })),
    );
  } catch (err) {
    // Ohne dieses try/catch würde ein DB-Fehler hier unkontrolliert nach oben
    // durchschlagen (bis in die Tool-Use-Schleife von app/api/coach/route.ts /
    // lib/chatbot.ts, die diesen Aufruf NICHT absichert) statt als sauberes
    // {ok:false} zurückzukommen.
    console.error(`regeneratePlanFromFullContext: replacePlannedWorkouts fehlgeschlagen für User ${userId}:`, err);
    return { ok: false, error: err instanceof Error ? err.message : "Plan konnte nicht gespeichert werden." };
  }

  return { ok: true };
}
