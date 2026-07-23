// Gibt dem Coach ein Werkzeug, ein einzelnes Tageseinheit direkt aus dem
// Gespräch heraus auf die Garmin-Uhr zu pushen oder wieder zu entfernen —
// "der bot soll auch trainings auf die uhr pushen können" (Nutzerwunsch).
// Anders als das automatische Bulk-Push nach einer Regenerierung
// (lib/plan.ts pushEligibleWorkoutsToWatch, nur wenn der Nutzer Auto-Push
// aktiviert hat) ist ein expliziter Tool-Aufruf hier IMMER erlaubt — der
// Athlet bittet in diesem Moment selbst darum, das zählt als Freigabe,
// unabhängig von der /verbindungen-Einstellung. Analog zu lib/planTool.ts /
// lib/performanceTool.ts — von app/api/coach/route.ts und lib/chatbot.ts
// gemeinsam über lib/coachTools.ts genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import { pushWorkoutToWatch, removeWorkoutFromWatch } from "./garminWorkouts";
import { getPlannedWorkoutByDate } from "./repo";

export const WATCH_PUSH_TOOL: Anthropic.Tool = {
  name: "push_workout_to_watch",
  description:
    "Pusht die Tageseinheit eines bestimmten Datums auf die Garmin-Uhr des Athleten, oder entfernt sie wieder von der Uhr. Rufe es NUR auf explizite Bitte des Athleten auf (z.B. \"push mein heutiges Training auf die Uhr\", \"das brauche ich nicht auf der Uhr\") — niemals von dir aus ohne Nachfrage. Funktioniert nur für Einheiten, die der Coach bei der Planerstellung als uhr-tauglich markiert hat (strukturierte Lauf-/Rad-/Schwimmeinheiten) — für Ruhetage, Krafttraining oder fest verankerte externe Termine (z.B. Vereinstraining) gibt es kein Uhr-Workout zum Pushen, das Tool meldet das dann zurück.",
  input_schema: {
    type: "object",
    properties: {
      date: { type: "string", description: "ISO-Datum YYYY-MM-DD der betroffenen Einheit (aus dem aktuellen Trainingsplan-Kontext)." },
      action: { type: "string", enum: ["push", "remove"], description: "'push' = auf die Uhr legen, 'remove' = von der Uhr entfernen." },
    },
    required: ["date", "action"],
    additionalProperties: false,
  },
};

export type WatchPushToolInput = { date?: string; action?: "push" | "remove" };

export async function executeWatchPushTool(userId: string, input: WatchPushToolInput): Promise<string> {
  const date = input.date?.trim();
  if (!date) return "Kein Datum angegeben — nichts unternommen.";

  const workout = await getPlannedWorkoutByDate(userId, date);
  if (!workout) {
    return `Für ${date} gibt es keine geplante Einheit im aktuellen Trainingsplan.`;
  }

  if (input.action === "remove") {
    const result = await removeWorkoutFromWatch(userId, {
      id: workout.id,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
    });
    return result.ok
      ? `"${workout.title}" (${date}) wurde von der Uhr entfernt.`
      : `Entfernen von der Uhr fehlgeschlagen: ${result.error}`;
  }

  if (!workout.watchEligible || !workout.watchPlan) {
    return `"${workout.title}" (${date}) ist keine für die Uhr strukturierte Einheit (z.B. Ruhetag, Krafttraining oder fest verankerter externer Termin) — dafür gibt es kein Uhr-Workout zum Pushen.`;
  }

  const result = await pushWorkoutToWatch(userId, {
    id: workout.id,
    title: workout.title,
    date: workout.date,
    watchPlan: workout.watchPlan,
  });
  return result.ok
    ? `"${workout.title}" (${date}) wurde auf die Uhr gepusht.`
    : `Push auf die Uhr fehlgeschlagen: ${result.error}`;
}
