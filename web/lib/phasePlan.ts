// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import Anthropic from "@anthropic-ai/sdk";
import type { WatchStep } from "@/db/schema";

export type ExtractedWorkout = {
  date: string;
  day: string;
  title: string;
  detail: string;
  // Watch-Push (lib/garminWorkouts.ts): der Coach entscheidet PRO EINHEIT,
  // ob sie aufs Handgelenk gehört — nie pauschal. Ein fest verankertes
  // Vereinstraining ("Fussballtraining (fix)") oder ein Ruhetag ist nie
  // eligible; eine selbst designte strukturierte Lauf-/Rad-/Schwimmeinheit
  // i.d.R. schon. watchSteps bildet ein ECHTES strukturiertes Garmin-Workout
  // nach (Warmup, ggf. wiederholter Hauptsatz, Cooldown) — kein einzelner
  // Block über die Gesamtdauer.
  watchEligible: boolean;
  watchSport?: "running" | "cycling" | "swimming";
  watchSteps?: WatchStep[];
};
export type PlanPhase = { label: string; focus: string };
export type MacroOutlookWeek = { weekOffset: number; label: string; focus: string };

export type PhasePlanResult =
  | { ok: true; workouts: ExtractedWorkout[]; currentPhase: PlanPhase; macroOutlook: MacroOutlookWeek[] }
  | { ok: false; error: string };

const PLAN_SCHEMA = {
  type: "object",
  $defs: {
    watchStepTarget: {
      type: "object",
      description: "Ziel für einen Schritt. Weglassen (kein target-Feld), wenn der Schritt kein Ziel hat (z.B. freie Erholung).",
      properties: {
        type: { type: "string", enum: ["heart_rate", "power", "pace"] },
        min: { type: "number", description: "Untere Grenze: bpm bei heart_rate, Watt bei power, Min/km bei pace." },
        max: { type: "number", description: "Obere Grenze, gleiche Einheit wie min." },
      },
      required: ["type", "min", "max"],
      additionalProperties: false,
    },
    watchSingleStep: {
      type: "object",
      description: "Ein einzelner Workout-Schritt (kein Wiederholungsblock).",
      properties: {
        kind: { type: "string", enum: ["single"] },
        stepType: { type: "string", enum: ["warmup", "interval", "recovery", "cooldown", "rest"] },
        durationMinutes: { type: "number", description: "Dauer in Minuten, falls zeitbasiert (z.B. Warmup, Cooldown, Zeit-Erholung)." },
        distanceMeters: { type: "number", description: "Distanz in Metern, falls distanzbasiert (z.B. 100m-Steigerungen)." },
        target: { "$ref": "#/$defs/watchStepTarget" },
      },
      required: ["kind", "stepType"],
      additionalProperties: false,
    },
  },
  properties: {
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "ISO-Datum YYYY-MM-DD" },
          day: { type: "string", description: "Wochentag als Kürzel: Mo, Di, Mi, Do, Fr, Sa oder So" },
          title: { type: "string", description: "Kurztitel der Einheit, z.B. 'Schwelleneinheit' oder 'Ruhetag'" },
          detail: { type: "string", description: "Konkrete Ausführung (Umfang, Intensität, Struktur)" },
          watchEligible: {
            type: "boolean",
            description:
              "Soll diese Einheit als strukturiertes Workout auf die Garmin-Uhr gepusht werden? NUR true für selbst designte Lauf-/Rad-/Schwimm-Einheiten. IMMER false für Ruhetage, Krafttraining, und fest verankerte externe Termine (z.B. Vereinstraining, 'Fussballtraining (fix)') — die gehören nicht als Workout auf die Uhr.",
          },
          watchSport: { type: "string", enum: ["running", "cycling", "swimming"], description: "Nur wenn watchEligible true ist." },
          watchSteps: {
            type: "array",
            description:
              "Nur wenn watchEligible true ist: die VOLLSTÄNDIGE Workout-Struktur für die Uhr, wie ein echtes Garmin-Workout — Warmup, ggf. ein wiederholter Hauptsatz, Cooldown/Erholung. NIEMALS ein einzelner Block über die Gesamtdauer. Leite die Struktur aus 'detail' ab: z.B. '45-50 Min locker, danach 6x100m Steigerungen mit vollständiger Erholung' wird zu [warmup ~45-50min, repeat(6x: [interval 100m, recovery bis vollständig erholt])] — keine cooldown nötig, wenn detail keine nennt.",
            items: {
              anyOf: [
                { "$ref": "#/$defs/watchSingleStep" },
                {
                  type: "object",
                  description: "Ein Wiederholungsblock (z.B. '6x100m Steigerungen', '4x5min Schwelle').",
                  properties: {
                    kind: { type: "string", enum: ["repeat"] },
                    iterations: { type: "integer", description: "Anzahl Wiederholungen." },
                    steps: {
                      type: "array",
                      description: "Die Schritte, die pro Wiederholung durchlaufen werden (z.B. [Belastung, Erholung]) — KEINE weiteren Wiederholungsblöcke darin.",
                      items: { "$ref": "#/$defs/watchSingleStep" },
                    },
                  },
                  required: ["kind", "iterations", "steps"],
                  additionalProperties: false,
                },
              ],
            },
          },
        },
        required: ["date", "day", "title", "detail", "watchEligible"],
        additionalProperties: false,
      },
    },
    currentPhase: {
      type: "object",
      description:
        "Die aktuelle Trainingsphase/der Block, den dieser Plan gerade umsetzt — ersetzt eine starre Wochen-Rotation, muss zum echten Kontext (Trainingslast/Form, letzte Blöcke, Wettkämpfe, Ziele) passen.",
      properties: {
        label: { type: "string", description: "Kurzer Name, z.B. 'Regenerationswoche', 'Grundlagenblock', 'Formaufbau', 'Taper'" },
        focus: { type: "string", description: "1-2 Sätze: worauf diese Phase abzielt und warum, mit Bezug zum Kontext" },
      },
      required: ["label", "focus"],
      additionalProperties: false,
    },
    macroOutlook: {
      type: "array",
      description: "Grober Ausblick für die 3 Wochen NACH der aktuellen Phase (weekOffset 1, 2, 3) — nur Label + Fokus, keine Tagesgenauigkeit.",
      items: {
        type: "object",
        properties: {
          weekOffset: { type: "integer", description: "1, 2 oder 3" },
          label: { type: "string" },
          focus: { type: "string" },
        },
        required: ["weekOffset", "label", "focus"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts", "currentPhase", "macroOutlook"],
  additionalProperties: false,
} as const;

// athleteContext ist der volle Kontext-Text aus lib/coach.ts buildAthleteContext
// (Profil, Gedächtnis, letzte Trainings, Gesundheitsdaten/Readiness,
// Wettkämpfe, sportwissenschaftliches Framework) — dieselbe Grundlage, die
// auch der Chat sieht, damit die Planung nicht isoliert von allem anderen
// passiert, was der Coach über den Athleten weiss (Garmin/Strava-Daten,
// Gedächtnis-Einträge, Anweisungen etc. fliessen automatisch mit ein).
export async function generatePlanFromKnowledge(
  athleteContext: string,
  todayIso: string,
): Promise<PhasePlanResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };
  }

  try {
    const client = new Anthropic();
    // .stream().finalMessage() statt .create(): bei max_tokens: 16000 rät der
    // Anthropic-eigene Best-Practice-Hinweis explizit zu Streaming (vermeidet
    // SDK-seitige Anfrage-Timeouts) — behebt zwar nicht das eigentliche
    // Vercel-maxDuration-Problem (siehe lib/plan.ts deferPlanRegeneration für
    // den Hauptfix), ist aber eine sinnvolle zusätzliche Absicherung für
    // genau diesen Aufruf.
    const stream = client.messages.stream({
      model: "claude-sonnet-5",
      max_tokens: 16000,
      system:
        `Du bist ein erfahrener Trainingscoach. Erstelle aus dem gesamten Kontext über den Athleten unten (Profil, Gedächtnis-Einträge, letzte Trainings, Gesundheitsdaten/Readiness, Wettkämpfe, sportwissenschaftliches Framework) einen konkreten, datierten Trainingsplan für die nächsten 14 Tage ab ${todayIso} — jeder Tag (auch Ruhetage) braucht einen Eintrag.\n\n` +
        "Regeln:\n" +
        "- Nennt der Kontext feste, wiederkehrende Termine (z.B. \"Dienstag und Donnerstag Vereinstraining\") oder explizite Anweisungen, übernimm sie exakt an den passenden Wochentagen — das hat Vorrang vor allem anderen.\n" +
        "- Berücksichtige die aktuelle Readiness/Erholung, letzte Trainings und anstehende Wettkämpfe (Taper!) — nicht nur generische Prinzipien.\n" +
        "- Beschreibt der Kontext nur Prinzipien oder Phasen, leite daraus konkrete Tageseinheiten ab, die zum sportwissenschaftlichen Framework passen.\n" +
        "- Bleib nah am Kontext — erfinde nichts, was ihm klar widerspricht.\n" +
        "- Bestimme zusätzlich selbst, in welcher Trainingsphase/welchem Block sich der Athlet gerade befindet (currentPhase) — anhand von Trainingslast/Form (TSB), den letzten Blöcken, Zielen und Wettkampf-Nähe, NICHT anhand einer starren 4-Wochen-Rotation. label kurz (z.B. 'Regenerationswoche', 'Grundlagenblock'), focus 1-2 Sätze warum.\n" +
        "- Skizziere in macroOutlook grob (nur Label + Fokus, keine Tagesdetails) die 3 Wochen danach, konsistent mit dieser Phase und dem, was du über Ziele/Wettkämpfe des Athleten weisst.\n" +
        "- Für watchEligible-Einheiten: watchSteps muss ein ECHTES strukturiertes Workout sein, so wie es auf einer Sportuhr angezeigt würde — mehrere benannte Schritte (Warmup, Hauptsatz ggf. als Wiederholungsblock, Cooldown/Erholung), NIEMALS ein einzelner Schritt über die Gesamtdauer. Nennt 'detail' eine Struktur wie \"45-50 Min locker, danach 6x100m Steigerungen mit vollständiger Erholung\", wird daraus exakt: ein warmup-Schritt (~45-50 Min, lockeres Ziel), ein repeat-Block (6x: interval-Schritt über 100m ohne enges Zeitziel + recovery-Schritt), optional cooldown falls genannt. Intervalle/Steigerungen/Sprints IMMER als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen.\n" +
        "- Zielwerte (target) pro Schritt nur setzen, wenn aus den Leistungsschwellen im Kontext (FTP/LTHR/Stryd-CP/Schwellenpace) sinnvoll ableitbar — sonst weglassen (kein target-Feld). Steht dort \"Watt-Ziele bevorzugen\": bevorzuge type 'power' vor 'heart_rate'/'pace' für die jeweilige Sportart, wenn die passende Watt-Schwelle (FTP fürs Rad, Stryd-CP fürs Laufen) bekannt ist — sonst wie gehabt Puls/Pace.",
      output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
      messages: [
        {
          role: "user",
          content: `<athleten_kontext>\n${athleteContext}\n</athleten_kontext>\n\nErstelle den 14-Tage-Plan.`,
        },
      ],
    });
    const response = await stream.finalMessage();

    if (response.stop_reason === "refusal") {
      return { ok: false, error: "Die Verarbeitung wurde abgelehnt." };
    }

    const block = response.content.find((b) => b.type === "text");
    const raw = block && block.type === "text" ? block.text : "";
    let parsed: { workouts?: ExtractedWorkout[]; currentPhase?: PlanPhase; macroOutlook?: MacroOutlookWeek[] } | null = null;
    try {
      parsed = raw
        ? (JSON.parse(raw) as { workouts?: ExtractedWorkout[]; currentPhase?: PlanPhase; macroOutlook?: MacroOutlookWeek[] })
        : null;
    } catch (parseErr) {
      // Bewusst ausführlich loggen (nicht nur die Parse-Fehlermeldung): stop_reason
      // "max_tokens" + abgeschnittenes JSON würde sonst wie ein generischer Fehler
      // aussehen, obwohl die Ursache (Output-Limit zu knapp) sofort erkennbar wäre.
      console.error(
        `generatePlanFromKnowledge: JSON-Parse fehlgeschlagen (stop_reason=${response.stop_reason}, raw_length=${raw.length}):`,
        parseErr,
        "\nRaw (letzte 500 Zeichen):",
        raw.slice(-500),
      );
      return {
        ok: false,
        error: `Antwort konnte nicht als JSON gelesen werden (stop_reason=${response.stop_reason}): ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
      };
    }
    const workouts = parsed?.workouts ?? [];
    const currentPhase = parsed?.currentPhase;
    const macroOutlook = parsed?.macroOutlook ?? [];

    if (workouts.length === 0 || !currentPhase) {
      return { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." };
    }
    return { ok: true, workouts, currentPhase, macroOutlook };
  } catch (err) {
    console.error("generatePlanFromKnowledge fehlgeschlagen:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei der Planerstellung." };
  }
}
