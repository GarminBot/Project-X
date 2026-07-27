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
import {
  deletePlannedWorkoutByDate,
  getPlannedWorkoutByDate,
  markPlannedWorkoutOutcome,
  setPlannedWorkout,
} from "./repo";
import { todayIsoZurich, weekdayShortZurich } from "./time";
import { WATCH_ELIGIBLE_SCHEMA, WATCH_SPORT_SCHEMA, WATCH_STEPS_ARRAY_SCHEMA } from "./watchStepSchema";

export const PLAN_EDIT_TOOL: Anthropic.Tool = {
  name: "edit_planned_workouts",
  description:
    "DAS Standard-Werkzeug für Plan-Änderungen. Ändert Tage im Trainingsplan SOFORT und synchron (sichtbar, sobald du antwortest): verschieben, löschen, hinzufügen, inhaltlich anpassen. Du kannst in EINEM Aufruf beliebig viele Tage ändern — also auch eine ganze Woche umbauen, wenn z.B. Spiele, Matches oder Termine dazukommen. Nimm dieses Tool auch dann, wenn die Änderung gross wirkt; update_training_plan ist nur für einen ausdrücklich verlangten kompletten Neuaufbau da und läuft unzuverlässig im Hintergrund. Verschieben = zwei Operationen: 'clear' am alten Datum, 'set' am neuen — und den Tag, der am Zieldatum stand, sinnvoll neu einordnen (oft ein Tausch). Gib bei 'set' für jede echte Trainingseinheit watchEligible, watchSport und watchSteps mit (jede Trainingsart, auch Kraft/Core/Yoga) — ohne diese Felder ist die Einheit nicht auf die Uhr pushbar. Ausnahme: Ruhetage und fixe externe Termine (Vereinstraining). " +
    "'mark' hält für einen VERGANGENEN Tag (oder heute) fest, was wirklich war: erledigt, ausgefallen oder teilweise, mit Grund in 'outcomeNote'. Nutze es, sobald der Athlet so etwas erwähnt ('den Longrun hab ich nicht gemacht, war krank', 'hab abgebrochen nach 20 Minuten'). Das ist wichtig, weil der Abgleich sonst nur übers Datum geht: irgendeine Bewegung an dem Tag zählt automatisch als 'geplante Einheit gemacht' — auch 20 Minuten Ausrollen statt 25 km. Vergangene Tage lassen sich NUR so korrigieren, 'set' und 'clear' sind dort gesperrt.",
  input_schema: {
    type: "object",
    properties: {
      operations: {
        type: "array",
        description: "Eine oder mehrere Operationen, die zusammen die gewünschte Änderung ergeben.",
        items: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["set", "clear", "mark"],
              description: "'set' = Tag (neu) belegen, 'clear' = Tag leeren/löschen, 'mark' = für einen vergangenen Tag festhalten, was wirklich war.",
            },
            date: { type: "string", description: "ISO-Datum YYYY-MM-DD des betroffenen Tages." },
            day: { type: "string", description: "Wochentag als Kürzel (Mo/Di/Mi/Do/Fr/Sa/So) — nur bei 'set' nötig." },
            title: { type: "string", description: "Kurztitel der Einheit — nur bei 'set' nötig." },
            detail: { type: "string", description: "Konkrete Ausführung (Umfang, Intensität) — nur bei 'set' nötig." },
            outcome: {
              type: "string",
              enum: ["erledigt", "ausgefallen", "teilweise", "offen"],
              description: "Nur bei 'mark'. 'offen' nimmt eine frühere Rückmeldung zurück und lässt wieder automatisch ableiten.",
            },
            outcomeNote: {
              type: "string",
              description: "Nur bei 'mark': warum ausgefallen oder was anders war, kurz und in den Worten des Athleten.",
            },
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
  action?: "set" | "clear" | "mark";
  date?: string;
  day?: string;
  title?: string;
  detail?: string;
  outcome?: "erledigt" | "ausgefallen" | "teilweise" | "offen";
  outcomeNote?: string;
  watchEligible?: boolean;
  watchSport?: WatchSport;
  watchSteps?: WatchStep[];
};
export type PlanEditToolInput = { operations?: Operation[] };

// Nicht nur das Format prüfen, sondern ob der Tag wirklich existiert:
// "2026-02-31" passt auf das Muster, ist aber kein Datum.
function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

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
    // Datum prüfen statt blind schreiben: ein Tippfehler oder eine
    // Halluzination wie "2026-13-45" landete sonst als Textwert in der
    // Tabelle und der Tag tauchte in keinem Plan-Fenster je wieder auf —
    // die Änderung wäre stillschweigend verpufft, obwohl das Werkzeug
    // Erfolg gemeldet hat.
    if (!isValidIsoDate(date)) {
      results.push(`"${date}" ist kein gültiges Datum (erwartet YYYY-MM-DD) — übersprungen.`);
      continue;
    }
    // 'mark' ist die EINZIGE Operation für Vergangenes: sie schreibt das Soll
    // nicht um, sondern hält daneben fest, was tatsächlich passiert ist.
    if (op.action === "mark") {
      if (date > todayIsoZurich()) {
        results.push(`${date} liegt in der Zukunft — was dort passiert, steht noch nicht fest.`);
        continue;
      }
      const outcome = op.outcome === "offen" ? null : (op.outcome ?? null);
      if (op.outcome && !outcome && op.outcome !== "offen") {
        results.push(`${date}: unbekanntes outcome "${op.outcome}" — übersprungen.`);
        continue;
      }
      const ok = await markPlannedWorkoutOutcome(userId, date, outcome, op.outcomeNote?.trim() || null);
      if (!ok) {
        results.push(`${date}: für diesen Tag steht keine geplante Einheit im Plan — nichts festgehalten.`);
        continue;
      }
      results.push(
        outcome === null
          ? `${date}: Rückmeldung zurückgenommen, wird wieder aus den Aktivitäten abgeleitet.`
          : `${date}: als "${outcome}" festgehalten${op.outcomeNote ? ` (${op.outcomeNote.trim()})` : ""}.`,
      );
      continue;
    }

    // Vergangene Tage sind die Aufzeichnung des Solls (Soll-Ist-Vergleich,
    // siehe lib/plan.ts) und dürfen nicht nachträglich umgeschrieben werden —
    // korrigieren lässt sich dort nur über 'mark' (s.o.).
    if (date < todayIsoZurich()) {
      results.push(
        `${date} liegt in der Vergangenheit — das Soll wird nicht mehr umgeschrieben. Nutze 'mark', um festzuhalten, was wirklich war.`,
      );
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

      // Uhr-tauglich braucht nur noch die Sportart. Die Schrittfolge darf
      // mitgeliefert werden, MUSS aber nicht — fehlt sie, entsteht sie beim
      // Push aus dem detail-Text (lib/watchStepGen.ts). Das nimmt genau den
      // Brocken aus dem Werkzeug-Aufruf, der ihn früher über die Token-Grenze
      // getrieben und dadurch die ganze Änderung wirkungslos gemacht hat.
      const eligible = op.watchEligible === true && !!op.watchSport;
      const steps = op.watchSteps && op.watchSteps.length > 0 ? op.watchSteps : [];
      await setPlannedWorkout(userId, date, {
        // Vorher stand hier bei fehlender Angabe das ganze ISO-Datum als
        // "Wochentag" — auf /plan las sich das als "2026-08-01" in der
        // Spalte, in der Mo/Di/Mi stehen sollte.
        day: op.day?.trim() || weekdayShortZurich(date),
        title: op.title.trim(),
        detail: op.detail.trim(),
        watchPlan: eligible ? { sport: op.watchSport!, steps } : null,
      });
      if (op.watchEligible === true && !eligible) {
        results.push(`${date}: "${op.title.trim()}" gesetzt — aber ohne watchSport, daher nicht auf die Uhr pushbar.`);
      } else {
        results.push(`${date}: "${op.title.trim()}" gesetzt${eligible ? " (bereit für die Uhr)" : ""}.`);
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
