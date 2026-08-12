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
import { deleteGarminWorkoutById, pushWorkoutToWatch, removeWorkoutFromWatch } from "./garminWorkouts";
import { slotLabel } from "@/db/schema";
import { findePlannedWorkoutByGarminId, getPlannedWorkoutsByDate, updateWatchPushResult } from "./repo";

export const WATCH_PUSH_TOOL: Anthropic.Tool = {
  name: "push_workout_to_watch",
  description:
    "Training auf die Garmin-Uhr pushen oder entfernen. 'remove_by_id' loescht ein Workout direkt in Garmin — auch eines, das nicht aus dem Plan stammt (Altlast, Doppel).",
  input_schema: {
    type: "object",
    properties: {
      date: { type: "string", description: "YYYY-MM-DD der Einheit aus dem Trainingsplan. Nicht bei remove_by_id." },
      action: {
        type: "string",
        enum: ["push", "remove", "remove_by_id"],
        description:
          "push = auf die Uhr legen, remove = die Planeinheit von der Uhr nehmen, remove_by_id = ein Workout direkt in Garmin loeschen. remove_by_id NUR, wenn der Athlet genau dieses Workout genannt hat — vorher mit get_live_garmin_data (garmin_plan) die Liste zeigen. Loeschen in seinem Garmin-Konto ist endgueltig.",
      },
      garminWorkoutId: { type: "string", description: "Nur bei remove_by_id: die id aus der garmin_plan-Liste." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

export type WatchPushToolInput = {
  date?: string;
  action?: "push" | "remove" | "remove_by_id";
  slot?: "am" | "pm";
  garminWorkoutId?: string;
};

export async function executeWatchPushTool(userId: string, input: WatchPushToolInput): Promise<string> {
  // ── ALTLASTEN UND DOPPEL DIREKT IN GARMIN LOESCHEN ───────────────────────
  //
  // Die Luecke, die bis hierher bestand: der Coach konnte nur Uhr-Eintraege
  // entfernen, deren garminWorkoutId in planned_workouts steht. Ein Workout,
  // dessen ID wir NICHT (mehr) kennen, war unerreichbar — genau die Doppel aus
  // der Zeit vor dem Idempotenz-Fix, bei denen die alte ID beim Ueberschreiben
  // verlorenging. Der Athlet musste sie von Hand in Garmin Connect loeschen.
  //
  // Sehen konnte der Coach sie laengst (get_live_garmin_data, Kategorie
  // garmin_plan, liefert Name UND id) — nur nichts damit anfangen.
  //
  // Bewusst OHNE automatische Doppel-Erkennung: aus der Liste laesst sich
  // nicht zuverlaessig unterscheiden, ob ein Workout ein verwaistes Doppel von
  // uns ist oder etwas, das der Athlet selbst in Garmin angelegt hat. Deshalb
  // nur der gezielte Weg — er nennt die id, der Coach loescht sie.
  if (input.action === "remove_by_id") {
    const id = input.garminWorkoutId?.trim();
    if (!id) return "Ohne id kann ich nichts löschen. Zeig ihm zuerst die Liste (get_live_garmin_data, category garmin_plan).";

    // Gehoert die id zu einer Zeile aus unserem Plan, muss die Zeile mit
    // aufgeraeumt werden — sonst zeigt /plan weiter "auf der Uhr" fuer etwas,
    // das dort nicht mehr liegt.
    const eigene = await findePlannedWorkoutByGarminId(userId, id);
    const result = await deleteGarminWorkoutById(userId, id, eigene?.garminScheduleId ?? null);
    if (!result.ok) return `Löschen in Garmin fehlgeschlagen: ${result.error}`;

    if (eigene) {
      await updateWatchPushResult(eigene.id, {
        watchStatus: "none",
        garminWorkoutId: null,
        garminScheduleId: null,
        watchPushError: null,
      });
      return `Workout ${id} in Garmin gelöscht. Es gehörte zu "${eigene.title}" (${eigene.date}) — die Einheit steht weiter im Plan, aber nicht mehr auf der Uhr.`;
    }
    return `Workout ${id} in Garmin gelöscht. Es stammte nicht aus dem Trainingsplan (Altlast oder selbst angelegt).`;
  }

  const date = input.date?.trim();
  if (!date) return "Kein Datum angegeben — nichts unternommen.";

  // Mit Slot genau die gemeinte Einheit, ohne Slot die fruehere des Tages
  // (8.4). Gibt es an dem Tag zwei und der Coach nennt keinen Slot, wird das
  // in der Antwort ausdruecklich gesagt — sonst pusht er stillschweigend die
  // falsche.
  const alle = await getPlannedWorkoutsByDate(userId, date);
  const workout = input.slot ? alle.find((w) => w.slot === input.slot) : alle[0];
  if (!workout) {
    return input.slot
      ? `Für ${date} gibt es keine ${input.slot === "am" ? "Morgen" : "Abend"}-Einheit im aktuellen Trainingsplan.`
      : `Für ${date} gibt es keine geplante Einheit im aktuellen Trainingsplan.`;
  }
  const mehrdeutig = !input.slot && alle.length > 1;
  const slotHinweis = mehrdeutig
    ? ` (An dem Tag stehen zwei Einheiten — ich habe die ${slotLabel(workout.slot) || "erste"} genommen. Sag \"slot\" mit, wenn du die andere meinst.)`
    : "";

  if (input.action === "remove") {
    const result = await removeWorkoutFromWatch(userId, {
      id: workout.id,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
    });
    return result.ok
      ? `"${workout.title}" (${date}) wurde von der Uhr entfernt.${slotHinweis}`
      : `Entfernen von der Uhr fehlgeschlagen: ${result.error}`;
  }

  // Die Schrittfolge muss NICHT vorliegen — sie wird beim Push aus dem
  // detail-Text erzeugt, falls sie fehlt (lib/watchStepGen.ts). Geprüft wird
  // nur noch, ob die Einheit überhaupt aufs Handgelenk gehört.
  if (!workout.watchEligible) {
    return `"${workout.title}" (${date}) gehört nicht auf die Uhr — es ist ein Ruhetag oder ein fest verankerter externer Termin. Soll es doch dorthin, setz den Tag per edit_planned_workouts mit watchEligible und passendem watchSport neu (jede Trainingsart ist möglich, z.B. 'strength' für Kraft/Core, 'cardio', 'hiit', 'yoga', 'rowing').`;
  }

  const result = await pushWorkoutToWatch(userId, {
    id: workout.id,
    title: workout.title,
    detail: workout.detail,
    date: workout.date,
    watchEligible: workout.watchEligible,
    watchPlan: workout.watchPlan,
    garminWorkoutId: workout.garminWorkoutId,
    garminScheduleId: workout.garminScheduleId,
  });
  return result.ok
    ? `"${workout.title}" (${date}) wurde auf die Uhr gepusht.`
    : `Push auf die Uhr fehlgeschlagen: ${result.error}`;
}
