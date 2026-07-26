// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import Anthropic from "@anthropic-ai/sdk";
import type { WatchSport, WatchStep } from "@/db/schema";
import { fullFrameworkDoc } from "./frameworkDoc";
import { WATCH_ELIGIBLE_SCHEMA, WATCH_SPORT_SCHEMA, WATCH_STEPS_ARRAY_SCHEMA } from "./watchStepSchema";

export type ExtractedWorkout = {
  date: string;
  day: string;
  title: string;
  detail: string;
  // Watch-Push (lib/garminWorkouts.ts): der Coach entscheidet PRO EINHEIT,
  // ob sie aufs Handgelenk gehört — nie pauschal. Ein fest verankertes
  // Vereinstraining ("Fussballtraining (fix)") oder ein Ruhetag ist nie
  // eligible; JEDE selbst designte Einheit dagegen schon, unabhängig von der
  // Trainingsart (Lauf/Rad/Schwimmen genauso wie Kraft, Cardio, HIIT, Yoga,
  // Rudern — siehe WATCH_SPORTS in db/schema.ts). watchSteps bildet ein
  // ECHTES strukturiertes Garmin-Workout nach (Warmup, ggf. wiederholter
  // Hauptsatz, Cooldown; durchgehende Einheiten wie ein Longrun dürfen ein
  // einzelner Schritt sein).
  watchEligible: boolean;
  watchSport?: WatchSport;
  watchSteps?: WatchStep[];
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
          // Geteilt mit lib/planEditTool.ts (lib/watchStepSchema.ts), damit
          // beide Wege exakt dieselbe Uhr-Struktur erzeugen. Vorher als
          // $defs/$ref formuliert — die geteilten Konstanten erzeugen als
          // wiederverwendete Objektreferenzen dieselbe Struktur inline.
          watchEligible: WATCH_ELIGIBLE_SCHEMA,
          watchSport: WATCH_SPORT_SCHEMA,
          watchSteps: WATCH_STEPS_ARRAY_SCHEMA,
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
        `Du bist ein erfahrener Trainingscoach. Erstelle aus dem gesamten Kontext über den Athleten unten (Profil, Gedächtnis-Einträge, letzte Trainings, Gesundheitsdaten/Readiness, Wettkämpfe) einen konkreten, datierten Trainingsplan für die nächsten 14 Tage ab ${todayIso} — jeder Tag (auch Ruhetage) braucht einen Eintrag.\n\n` +
        // Das VOLLE Referenzdokument, nicht nur die Kurzfassung: die
        // Planerstellung läuft selten, hier zählt Vollständigkeit mehr als
        // der Preis. Vorher plante das Modell aus einer ~15-zeiligen
        // Zusammenfassung plus eigenem Weltwissen — genau deshalb passte der
        // Plan nicht zum Dokument des Athleten.
        `Verbindliche fachliche Grundlage — halte dich daran, das ist das Trainingskonzept dieses Athleten:\n<trainingswissenschaft>\n${fullFrameworkDoc()}\n</trainingswissenschaft>\n\n` +
        "Regeln:\n" +
        "- Setze die Periodisierung, die Sport-Cocktails deiner Sportart, das Zonenmodell, die Tapering-Regeln und die adaptive Steuerung aus dem Dokument oben KONKRET um — nicht sinngemäss, sondern mit den dortigen Umfängen, Intensitäten und Verhältnissen.\n" +
        "- Nennt der Kontext feste, wiederkehrende Termine (z.B. \"Dienstag und Donnerstag Vereinstraining\") oder explizite Anweisungen, übernimm sie exakt an den passenden Wochentagen — das hat Vorrang vor allem anderen.\n" +
        "- Berücksichtige die aktuelle Readiness/Erholung, letzte Trainings und anstehende Wettkämpfe (Taper!) — nicht nur generische Prinzipien.\n" +
        "- Beschreibt der Kontext nur Prinzipien oder Phasen, leite daraus konkrete Tageseinheiten ab, die zum sportwissenschaftlichen Framework passen.\n" +
        "- Bleib nah am Kontext — erfinde nichts, was ihm klar widerspricht.\n" +
        "- Bestimme zusätzlich selbst, in welcher Trainingsphase/welchem Block sich der Athlet gerade befindet (currentPhase) — anhand von Trainingslast/Form (TSB), den letzten Blöcken, Zielen und Wettkampf-Nähe, NICHT anhand einer starren 4-Wochen-Rotation. label kurz (z.B. 'Regenerationswoche', 'Grundlagenblock'), focus 1-2 Sätze warum.\n" +
        "- Skizziere in macroOutlook grob (nur Label + Fokus, keine Tagesdetails) die 3 Wochen danach, konsistent mit dieser Phase und dem, was du über Ziele/Wettkämpfe des Athleten weisst.\n" +
        "- Für watchEligible-Einheiten: watchSteps muss ein ECHTES strukturiertes Workout sein, so wie es auf einer Sportuhr angezeigt würde. Nennt 'detail' eine Struktur wie \"45-50 Min locker, danach 6x100m Steigerungen mit vollständiger Erholung\", wird daraus exakt: ein warmup-Schritt (~45-50 Min, lockeres Ziel), ein repeat-Block (6x: interval-Schritt über 100m ohne enges Zeitziel + recovery-Schritt), optional cooldown falls genannt. Intervalle/Steigerungen/Sprints IMMER als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen; nur eine wirklich durchgehende Einheit ohne jede Struktur (Longrun, lockerer Dauerlauf) darf ein einzelner interval-Schritt über die Gesamtdauer sein.\n" +
        "- JEDE selbst geplante Einheit ist uhr-tauglich, nicht nur Ausdauer: wähle watchSport passend zur Trainingsart (running, cycling, swimming, walking, hiking, strength, cardio, hiit, yoga, pilates, rowing, elliptical, other). Kraft/Core/Cardio/HIIT/Yoga modellierst du als zeitbasierte Schritte MIT description je Übung, z.B. \"3x60s Plank, 60s Pause\" als repeat(3x: [interval 1 Min 'Plank', rest 1 Min 'Pause']) — die Uhr misst dann jede Halte- und Pausenzeit; reps-basierte Übungen als realistische Zeitschätzung mit der Wiederholungszahl in der description. NICHT uhr-tauglich sind nur Ruhetage und fest verankerte externe Termine (Vereins-/Mannschaftstraining).\n" +
        "- Pro Schritt GENAU EINE Mass-Angabe: entweder durationMinutes (Zeit) ODER distanceMeters (Distanz), nie beides und nie keines von beidem.\n" +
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
