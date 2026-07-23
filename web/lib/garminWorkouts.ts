// Pusht einzelne Plan-Tage als strukturierte Workouts auf die Garmin-Uhr,
// über dieselbe unoffizielle Login-Anbindung wie lib/garminConnect.ts (siehe
// dort für den Kontext zum Sicherheits-Trade-off). Nutzt garmin-connect-sdks
// experimentelle workouts.create/schedule/unschedule/delete-Endpunkte —
// Garmins Zonen/Watt-Ziele (heart_rate/power/pace) werden aus den
// Leistungsschwellen des Athleten abgeleitet, die der Coach bereits kennt
// (siehe lib/coach.ts "## Aktuelle Leistungsschwellen").
//
// UNGETESTET mit einem echten Garmin-Konto (wie garminConnect.ts) — die
// workouts-Endpunkte sind laut SDK-Doku "experimentell" (Garmins Verhalten
// kann abweichen), deshalb wird jeder Push/Delete-Fehler dem Nutzer als
// klarer Text angezeigt statt stillschweigend zu verschwinden.

import { GarminRateLimitError, type CreateWorkoutInput, type WorkoutStepTarget } from "garmin-connect-sdk";
import type { GarminConnectSDK } from "garmin-connect-sdk";
import type { WatchPlan } from "@/db/schema";
import { restoreGarminSession } from "./garminConnect";
import { getPlannedWorkouts, updateWatchPushResult } from "./repo";

// Garmins Pace-Ziele sind Geschwindigkeit (m/s), unsere WatchPlan-Werte sind
// Min/km (verständlicher für den Coach beim Formulieren) — schnelleres Tempo
// (kleinerer Min/km-Wert) entspricht höherer Geschwindigkeit, daher die
// vertauschte min/max-Zuordnung unten.
function paceMinPerKmToMps(minPerKm: number): number {
  return 1000 / (minPerKm * 60);
}

function buildWorkoutTarget(target: WatchPlan["target"]): WorkoutStepTarget {
  if (!target) return { type: "no_target" };
  if (target.type === "power") return { type: "power", min: target.min, max: target.max };
  if (target.type === "heart_rate") return { type: "heart_rate", min: target.min, max: target.max };
  return {
    type: "pace",
    minMetersPerSecond: paceMinPerKmToMps(target.max),
    maxMetersPerSecond: paceMinPerKmToMps(target.min),
  };
}

function buildCreateWorkoutInput(title: string, plan: WatchPlan): CreateWorkoutInput {
  const durationSeconds = Math.round(plan.durationMinutes * 60);
  return {
    name: title.slice(0, 80),
    sport: plan.sport,
    steps: [
      {
        type: "interval",
        description: title.slice(0, 200),
        durationSeconds,
        target: buildWorkoutTarget(plan.target),
      },
    ],
    estimatedDurationSeconds: durationSeconds,
  };
}

function watchErrorMessage(err: unknown): string {
  if (err instanceof GarminRateLimitError) {
    return "Garmin hat zu viele Anfragen kurz hintereinander blockiert — bitte später erneut versuchen.";
  }
  return err instanceof Error ? err.message : "Unbekannter Fehler beim Watch-Push.";
}

export type WatchPushResult = { ok: true } | { ok: false; error: string; rateLimited?: boolean };

async function pushWorkoutWithSdk(
  sdk: GarminConnectSDK,
  workout: { id: string; title: string; date: string; watchPlan: WatchPlan },
): Promise<WatchPushResult> {
  try {
    const created = await sdk.workouts.create(buildCreateWorkoutInput(workout.title, workout.watchPlan));
    const schedule = await sdk.workouts.schedule({ workoutId: created.workoutId, date: workout.date });
    await updateWatchPushResult(workout.id, {
      watchStatus: "pushed",
      garminWorkoutId: String(created.workoutId),
      garminScheduleId: schedule.workoutScheduleId != null ? String(schedule.workoutScheduleId) : null,
      watchPushError: null,
    });
    return { ok: true };
  } catch (err) {
    const rateLimited = err instanceof GarminRateLimitError;
    const error = watchErrorMessage(err);
    await updateWatchPushResult(workout.id, { watchStatus: "push_failed", watchPushError: error });
    return { ok: false, error, rateLimited };
  }
}

// Manueller Einzel-Push — von /plan (regeneratePlanFromFullContext-Button je
// Zeile) und vom Coach-Tool (lib/watchPushTool.ts) genutzt.
export async function pushWorkoutToWatch(
  userId: string,
  workout: { id: string; title: string; date: string; watchPlan: WatchPlan },
): Promise<WatchPushResult> {
  const restored = await restoreGarminSession(userId);
  if ("error" in restored) {
    await updateWatchPushResult(workout.id, { watchStatus: "push_failed", watchPushError: restored.error });
    return { ok: false, error: restored.error };
  }
  return pushWorkoutWithSdk(restored.sdk, workout);
}

// Entfernt ein Workout wieder von der Uhr (unschedule + delete) und setzt den
// Zeilen-Status zurück auf "pending_approval" — die Zeile bleibt im Plan
// bestehen, nur die Uhr-Kopie verschwindet.
export async function removeWorkoutFromWatch(
  userId: string,
  workout: { id: string; garminWorkoutId: string | null; garminScheduleId: string | null },
): Promise<WatchPushResult> {
  if (!workout.garminWorkoutId && !workout.garminScheduleId) {
    await updateWatchPushResult(workout.id, {
      watchStatus: "pending_approval",
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
    });
    return { ok: true };
  }

  const restored = await restoreGarminSession(userId);
  if ("error" in restored) {
    // Status bleibt "pushed" (Uhr-Eintrag existiert vermutlich noch) — der
    // Fehler wird trotzdem gespeichert, damit die Zeile ihn anzeigen kann.
    await updateWatchPushResult(workout.id, { watchStatus: "pushed", watchPushError: restored.error });
    return { ok: false, error: restored.error };
  }

  try {
    if (workout.garminScheduleId) await restored.sdk.workouts.unschedule(workout.garminScheduleId);
    if (workout.garminWorkoutId) await restored.sdk.workouts.delete(workout.garminWorkoutId);
    await updateWatchPushResult(workout.id, {
      watchStatus: "pending_approval",
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
    });
    return { ok: true };
  } catch (err) {
    const error = watchErrorMessage(err);
    await updateWatchPushResult(workout.id, { watchStatus: "pushed", watchPushError: error });
    return { ok: false, error, rateLimited: err instanceof GarminRateLimitError };
  }
}

// Vor einer Plan-Regenerierung aufgerufen (siehe lib/plan.ts), BEVOR die
// alten planned_workouts-Zeilen gelöscht werden — sonst wären die darauf
// abgelegten garminWorkoutId/garminScheduleId verloren, bevor die
// zugehörigen Uhr-Einträge entfernt werden konnten. Best effort: eine
// liegen gebliebene Uhr-Kopie ist ein kleines Ärgernis, kein Grund, die
// ganze Regenerierung scheitern zu lassen.
export async function removeStaleWatchEntries(
  userId: string,
  oldWorkouts: { garminWorkoutId: string | null; garminScheduleId: string | null }[],
): Promise<void> {
  const withSchedule = oldWorkouts.filter((w) => w.garminWorkoutId || w.garminScheduleId);
  if (withSchedule.length === 0) return;

  const restored = await restoreGarminSession(userId);
  if ("error" in restored) return;

  for (const w of withSchedule) {
    try {
      if (w.garminScheduleId) await restored.sdk.workouts.unschedule(w.garminScheduleId);
      if (w.garminWorkoutId) await restored.sdk.workouts.delete(w.garminWorkoutId);
    } catch (err) {
      if (err instanceof GarminRateLimitError) break;
      console.error(`removeStaleWatchEntries: Löschen fehlgeschlagen für User ${userId}:`, err);
    }
  }
}

// Nach einer erfolgreichen Regenerierung aufgerufen, wenn der Nutzer
// Auto-Push aktiviert hat (siehe repo.ts getGarminAutoPush, /verbindungen).
// Pusht alle watch-eligible Einheiten im genauen 7-Tage-Fenster — die groben
// Tage 8-14 kommen NIE auf die Uhr (siehe CLAUDE.md/Nutzeranweisung).
export async function pushEligibleWorkoutsToWatch(userId: string): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date();
  end.setDate(end.getDate() + 6);
  const endIso = end.toISOString().slice(0, 10);

  const workouts = await getPlannedWorkouts(userId);
  const eligible = workouts.filter(
    (w) => w.watchEligible && w.watchPlan && w.date >= today && w.date <= endIso && w.watchStatus !== "pushed",
  );
  if (eligible.length === 0) return;

  const restored = await restoreGarminSession(userId);
  if ("error" in restored) {
    for (const w of eligible) {
      await updateWatchPushResult(w.id, { watchStatus: "push_failed", watchPushError: restored.error });
    }
    return;
  }

  for (const w of eligible) {
    if (!w.watchPlan) continue;
    const result = await pushWorkoutWithSdk(restored.sdk, { id: w.id, title: w.title, date: w.date, watchPlan: w.watchPlan });
    if (!result.ok && result.rateLimited) break;
  }
}
