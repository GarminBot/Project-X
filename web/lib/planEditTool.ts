// Direktes, SYNCHRONES Werkzeug, um EINZELNE Tage im Trainingsplan
// (planned_workouts — der "Tresor", den /plan nur anzeigt) zu verschieben,
// zu löschen oder neu zu setzen — ohne einen zweiten, separaten Claude-
// Aufruf und ohne Hintergrund-Wartezeit. Für gezielte, schmale Änderungen
// ("verschieb den Longrun auf morgen", "streich das Training am Montag")
// ist das die richtige, verlässliche Wahl: eine normale, sofortige
// Datenbank-Schreiboperation innerhalb DERSELBEN Tool-Use-Runde, die
// bereits läuft — kein zweiter Sonnet-Aufruf, kein after()/Hintergrund-
// Dispatch, keine 30-60 Sekunden Wartezeit, kein Risiko eines Vercel-
// Timeouts mitten in einer separaten Neuplanung (siehe lib/plan.ts
// deferPlanRegeneration für die ausführliche Vorgeschichte — genau diese
// Kette aus Hintergrund-Dispatch + zweitem Claude-Aufruf blieb auch nach
// einem ersten Reparaturversuch in Produktion unzuverlässig).
//
// update_training_plan (lib/planTool.ts, volle Neuerstellung über einen
// zweiten Claude-Aufruf) bleibt daneben bestehen für GROSSE, ganzheitliche
// Umplanungen (z.B. eine mehrwöchige Verletzung, ein komplett neues
// Trainingskonzept) — dort lohnt sich eine echte Neuableitung aus dem
// vollen Kontext, das leistet dieses Tool bewusst NICHT.
//
// Direkt vom Nutzer eingefordert: "es gibt eine interne bank, mit allen
// daten und trainingsplänen... der ai coach kann diesen tresor sehen,
// bearbeiten und sachen löschen und hinzufügen, die /plan seite ist
// eigentlich nur eine anzeige vom tresor" — genau das bildet dieses Tool
// jetzt wörtlich ab: planned_workouts IST der Tresor, /plan liest ihn nur
// (lib/plan.ts getActivePlan), und dieses Tool schreibt direkt hinein.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import type { WatchSport, WatchStep } from "@/db/schema";
import { removeWorkoutFromWatch } from "./garminWorkouts";
import { deletePlannedWorkoutByDate, getPlannedWorkoutByDate, setPlannedWorkout } from "./repo";
import { WATCH_ELIGIBLE_SCHEMA, WATCH_SPORT_SCHEMA, WATCH_STEPS_ARRAY_SCHEMA } from "./watchStepSchema";

export const PLAN_EDIT_TOOL: Anthropic.Tool = {
  name: "edit_planned_workouts",
  description:
    "Ändert den Trainingsplan DIREKT UND SOFORT (keine Wartezeit, sofort sichtbar unter Trainingsplan) für einzelne, konkrete Tage — verschieben, löschen, hinzufügen oder inhaltlich anpassen. Nutze dieses Tool für gezielte, auf einen oder wenige Tage begrenzte Änderungen (z.B. \"verschieb den Longrun von Sonntag auf Montag\", \"streich das Training am Mittwoch\", \"füge morgen einen lockeren Lauf ein\"). NICHT für grosse, ganzheitliche Umplanungen (z.B. eine mehrwöchige Verletzung, ein komplett neues Trainingskonzept) — dafür ist update_training_plan richtig. Eine Verschiebung besteht i.d.R. aus ZWEI Operationen: 'clear' für das alte Datum, 'set' für das neue Datum — denk daran, auch den ursprünglich für das Zieldatum geplanten Tag sinnvoll neu einzuordnen, falls dort schon etwas anderes stand (z.B. tauscht ein verschobener Longrun oft mit dem direkt folgenden Tag). WICHTIG für die Uhr: gib bei 'set' für JEDE echte Trainingseinheit watchEligible, watchSport und watchSteps mit — unabhängig von der Trainingsart (Laufen, Rad, Schwimmen, Kraft, Core, Cardio, HIIT, Yoga, Pilates, Rudern, Crosstrainer, Wandern ...). Ausgenommen sind nur Ruhetage und fest verankerte externe Termine wie Vereinstraining. Ohne diese drei Felder kann die Einheit danach NICHT auf die Garmin-Uhr gepusht werden, weder von dir noch vom Athleten über die Trainingsplan-Seite.",
  input_schema: {
    type: "object",
    properties: {
      operations: {
        type: "array",
        description: "Eine oder mehrere Operationen, die zusammen die gewünschte Änderung ergeben.",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["set", "clear"], description: "'set' = Tag (neu) belegen, 'clear' = Tag leeren/löschen." },
            date: { type: "string", description: "ISO-Datum YYYY-MM-DD des betroffenen Tages." },
            day: { type: "string", description: "Wochentag als Kürzel (Mo/Di/Mi/Do/Fr/Sa/So) — nur bei 'set' nötig." },
            title: { type: "string", description: "Kurztitel der Einheit — nur bei 'set' nötig." },
            detail: { type: "string", description: "Konkrete Ausführung (Umfang, Intensität) — nur bei 'set' nötig." },
            watchEligible: WATCH_ELIGIBLE_SCHEMA,
            watchSport: WATCH_SPORT_SCHEMA,
            watchSteps: WATCH_STEPS_ARRAY_SCHEMA,
          },
          required: ["action", "date"],
          additionalProperties: false,
        },
      },
    },
    required: ["operations"],
  },
};

type Operation = {
  action?: "set" | "clear";
  date?: string;
  day?: string;
  title?: string;
  detail?: string;
  watchEligible?: boolean;
  watchSport?: WatchSport;
  watchSteps?: WatchStep[];
};
export type PlanEditToolInput = { operations?: Operation[] };

export async function executePlanEditTool(userId: string, input: PlanEditToolInput): Promise<string> {
  const operations = input.operations ?? [];
  if (operations.length === 0) return "Keine Operationen angegeben — nichts unternommen.";

  const results: string[] = [];

  for (const op of operations) {
    const date = op.date?.trim();
    if (!date) {
      results.push("Operation ohne Datum übersprungen.");
      continue;
    }

    if (op.action === "clear") {
      const existing = await getPlannedWorkoutByDate(userId, date);
      if (!existing) {
        results.push(`${date}: nichts zu löschen, war bereits leer.`);
        continue;
      }
      await bestEffortRemoveFromWatch(userId, existing);
      await deletePlannedWorkoutByDate(userId, date);
      results.push(`${date}: "${existing.title}" gelöscht.`);
      continue;
    }

    if (op.action === "set") {
      if (!op.title?.trim() || !op.detail?.trim()) {
        results.push(`${date}: 'set' braucht title und detail — übersprungen.`);
        continue;
      }
      // War an diesem Datum vorher etwas anderes gepusht, ist der Uhr-
      // Eintrag jetzt inhaltlich falsch (anderer Tag-Inhalt) — best effort
      // entfernen, BEVOR die Zeile überschrieben wird (danach wären
      // garminWorkoutId/garminScheduleId nicht mehr auffindbar).
      const existing = await getPlannedWorkoutByDate(userId, date);
      if (existing) await bestEffortRemoveFromWatch(userId, existing);

      // Uhr-tauglich nur, wenn die Struktur auch wirklich vollständig ist —
      // watchEligible ohne Sportart/Schritte könnte nachher gar nicht
      // gepusht werden (pushWorkoutToWatch braucht den watchPlan).
      const watchComplete = op.watchEligible === true && !!op.watchSport && !!op.watchSteps && op.watchSteps.length > 0;
      await setPlannedWorkout(userId, date, {
        day: op.day?.trim() || date,
        title: op.title.trim(),
        detail: op.detail.trim(),
        watchPlan: watchComplete ? { sport: op.watchSport!, steps: op.watchSteps! } : null,
      });
      if (op.watchEligible === true && !watchComplete) {
        results.push(`${date}: "${op.title.trim()}" gesetzt — aber OHNE Uhr-Struktur (watchSport/watchSteps fehlten), daher nicht auf die Uhr pushbar.`);
      } else {
        results.push(`${date}: "${op.title.trim()}" gesetzt${watchComplete ? " (bereit für die Uhr)" : ""}.`);
      }
      continue;
    }

    results.push(`${date}: unbekannte Aktion "${op.action}" — übersprungen.`);
  }

  revalidatePath("/");
  revalidatePath("/plan");

  return `Direkt im Trainingsplan geändert, ab sofort sichtbar unter Trainingsplan: ${results.join(" ")}`;
}

async function bestEffortRemoveFromWatch(
  userId: string,
  workout: { id: string; garminWorkoutId: string | null; garminScheduleId: string | null },
): Promise<void> {
  if (!workout.garminWorkoutId && !workout.garminScheduleId) return;
  try {
    await removeWorkoutFromWatch(userId, {
      id: workout.id,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
    });
  } catch (err) {
    console.error(`executePlanEditTool: Watch-Entfernung fehlgeschlagen für Workout ${workout.id} (User ${userId}):`, err);
  }
}
