// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import Anthropic from "@anthropic-ai/sdk";

export type ExtractedWorkout = { date: string; day: string; title: string; detail: string };

export type PhasePlanResult = { ok: true; workouts: ExtractedWorkout[] } | { ok: false; error: string };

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
        },
        required: ["date", "day", "title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts"],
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
        "- Bleib nah am Kontext — erfinde nichts, was ihm klar widerspricht.",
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
    let parsed: { workouts?: ExtractedWorkout[] } | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as { workouts?: ExtractedWorkout[] }) : null;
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

    return workouts.length > 0
      ? { ok: true, workouts }
      : { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." };
  } catch (err) {
    console.error("generatePlanFromKnowledge fehlgeschlagen:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei der Planerstellung." };
  }
}
