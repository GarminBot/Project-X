// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import Anthropic from "@anthropic-ai/sdk";

export type WatchTargetType = "heart_rate" | "power" | "pace";

export type ExtractedWorkout = {
  date: string;
  day: string;
  title: string;
  detail: string;
  // Watch-Push (lib/garminWorkouts.ts): der Coach entscheidet PRO EINHEIT,
  // ob sie aufs Handgelenk gehört — nie pauschal. Ein fest verankertes
  // Vereinstraining ("Fussballtraining (fix)") oder ein Ruhetag ist nie
  // eligible; eine selbst designte strukturierte Lauf-/Rad-/Schwimmeinheit
  // i.d.R. schon. watchTargetType/Min/Max nur gesetzt, wenn aus den
  // Leistungsschwellen im Kontext ein sinnvolles Ziel ableitbar ist.
  watchEligible: boolean;
  watchSport?: "running" | "cycling" | "swimming";
  watchDurationMinutes?: number;
  watchTargetType?: WatchTargetType;
  // Einheit je nach Typ: heart_rate = bpm, power = Watt, pace = Min/km.
  watchTargetMin?: number;
  watchTargetMax?: number;
};
export type PlanPhase = { label: string; focus: string };
export type MacroOutlookWeek = { weekOffset: number; label: string; focus: string };

export type PhasePlanResult =
  | { ok: true; workouts: ExtractedWorkout[]; currentPhase: PlanPhase; macroOutlook: MacroOutlookWeek[] }
  | { ok: false; error: string };

const PLAN_SCHEMA = {
  type: "object",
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
          watchDurationMinutes: { type: "number", description: "Gesamtdauer der Einheit in Minuten. Nur wenn watchEligible true ist." },
          watchTargetType: {
            type: "string",
            enum: ["heart_rate", "power", "pace"],
            description: "Nur setzen, wenn aus den Leistungsschwellen im Kontext (FTP/LTHR/Schwellenpace) ein sinnvolles Ziel ableitbar ist — sonst weglassen.",
          },
          watchTargetMin: { type: "number", description: "Untere Zielgrenze: bpm bei heart_rate, Watt bei power, Min/km bei pace." },
          watchTargetMax: { type: "number", description: "Obere Zielgrenze, gleiche Einheit wie watchTargetMin." },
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
    const response = await client.messages.create({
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
        "- Skizziere in macroOutlook grob (nur Label + Fokus, keine Tagesdetails) die 3 Wochen danach, konsistent mit dieser Phase und dem, was du über Ziele/Wettkämpfe des Athleten weisst.",
      output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
      messages: [
        {
          role: "user",
          content: `<athleten_kontext>\n${athleteContext}\n</athleten_kontext>\n\nErstelle den 14-Tage-Plan.`,
        },
      ],
    });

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
