// Essens-Foto-Analyse — geteilte Logik zwischen dem Web-Upload (/ernaehrung,
// app/api/meal/route.ts) und dem Telegram-Foto-Handler (lib/telegram.ts).
// War bisher nur inline in der Route, jetzt extrahiert, damit Telegram
// dieselbe Analyse (inkl. Speicherung in der meals-Tabelle) ohne Duplikation
// nutzen kann.
//
// Referenzmass fürs Abschätzen der Portionsgrössen: der optionale
// calibrationCm-Parameter (Länge des Zeigefingers des Athleten in cm) — wird
// hier nur in den Prompt eingespeist, NICHT selbst abgefragt. Das
// Kalibrierungsgespräch (erstes Foto: ganze Hand + Nachfrage nach der Länge)
// führt lib/telegram.ts, das athleteProfiles.indexFingerCm einmalig setzt.

import Anthropic from "@anthropic-ai/sdk";
import { ensureCoachBrain } from "./brain";
import { buildAthleteContext, COACH_BACKGROUND_MODEL, HEALTH_CONTEXT_DAYS } from "./coach";
import { nutritionSections } from "./frameworkDoc";
import { getActivePlan } from "./plan";
import { addMeal, getActivities, getAthleteProfile, getHealthMetrics, getMealsForDay, getMemoryEntries, getRaces } from "./repo";
import { todayRangeZurich } from "./time";

export type MealAnalysis = {
  dish: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  verdict: string;
  tip: string;
  isMock?: boolean;
};

const MEAL_SCHEMA = {
  type: "object",
  properties: {
    dish: { type: "string", description: "Kurzer Name des Gerichts auf Deutsch" },
    calories: { type: "integer", description: "Geschätzte Kalorien (kcal)" },
    protein: { type: "integer", description: "Protein in Gramm" },
    carbs: { type: "integer", description: "Kohlenhydrate in Gramm" },
    fat: { type: "integer", description: "Fett in Gramm" },
    verdict: {
      type: "string",
      description: "1-2 Sätze: Wie gut passt das Essen zum heutigen Training des Athleten?",
    },
    tip: {
      type: "string",
      description: "Ein konkreter Tipp: was ergänzen oder weglassen, bezogen auf den Trainingsbedarf",
    },
  },
  required: ["dish", "calories", "protein", "carbs", "fat", "verdict", "tip"],
  additionalProperties: false,
} as const;

export const MOCK_MEAL_ANALYSIS: MealAnalysis = {
  dish: "Pasta mit Tomatensauce (Demo)",
  calories: 650,
  protein: 18,
  carbs: 95,
  fat: 16,
  verdict: "Gute Kohlenhydratbasis — aber es fehlt Protein für die Regeneration.",
  tip: "Ergänze ~150 g Hüttenkäse oder ein paar Eier, dann bist du bei den ~30 g Protein, die deine Muskeln jetzt brauchen. (Demo-Modus: setze ANTHROPIC_API_KEY für echte Analysen.)",
  isMock: true,
};

export async function analyzeMealPhoto(
  userId: string,
  image: string,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
  opts: { calibrationCm?: number } = {},
): Promise<MealAnalysis> {
  if (!process.env.ANTHROPIC_API_KEY) return MOCK_MEAL_ANALYSIS;

  const [profile, activities, healthDays, races, memory] = await Promise.all([
    getAthleteProfile(userId),
    // 200/14 statt Default 20/7 — dieselbe Grösse wie bei den anderen
    // planungsnahen Coach-Aufrufern (siehe lib/sync.ts sendPostWorkoutFeedback),
    // damit die Trainings-Einordnung nicht nur die letzte Woche kennt.
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
  ]);
  const { plan, isCustom, source, currentPhase, customCoverageUntil } = await getActivePlan(userId, profile);
  const brain = await ensureCoachBrain(userId, profile, memory);
  // Ohne mealsToday behauptet der Kontext-Block "Heute noch nichts erfasst",
  // obwohl schon Mahlzeiten vorliegen — ausgerechnet bei der Foto-Analyse,
  // die das nächste Essen des Tages beurteilen soll.
  const mealRange = todayRangeZurich();
  const mealsToday = await getMealsForDay(userId, mealRange.start, mealRange.end);

  const client = new Anthropic();
  const scaleHint = opts.calibrationCm
    ? ` Auf dem Foto ist zur Grössenabschätzung der Zeigefinger des Athleten zu sehen (${opts.calibrationCm} cm lang, von der Spitze bis zum untersten Fingerknick) — nutze das als Referenzmass für die Portionsgrössen.`
    : "";

  const response = await client.messages.create({
    model: COACH_BACKGROUND_MODEL,
    max_tokens: 2048,
    // Als Array statt Plain-String, damit dieser (über alle Nutzer und
    // Foto-Uploads hinweg identische) System-Prompt cachebar ist — die
    // Bild-Bytes im User-Content selbst können nicht sinnvoll gecacht
    // werden (jedes Foto ist anders und steht vor dem Kontext-Text, ein
    // Cache-Treffer bräuchte einen identischen Präfix).
    system: [
      {
        type: "text",
        text:
          "Du bist Sporternährungsberater. Analysiere Essensfotos: schätze Nährwerte realistisch und beurteile das Essen im Kontext von Trainingszyklus, Wettkampfnähe und Peri-Workout-Timing des Athleten. Deutsch, per Du, konkret statt belehrend.\n\n" +
          // Die Referenz-Abschnitte im VOLLTEXT statt eines Verweises auf sie:
          // vorher stand hier "siehe Framework-Kontext: Abschnitte 12-14" —
          // die dort aber gar nicht enthalten waren (buildAthleteContext
          // bettet nur Abschnitt 5 ein). Die Fueling-Zahlen kamen damit aus
          // allgemeinem Modellwissen, genau das soll dieses Projekt vermeiden.
          `Verbindliche Grundlage (aus dem Referenzdokument des Projekts):\n${nutritionSections()}`,
        cache_control: { type: "ephemeral" },
      },
    ],
    output_config: { format: { type: "json_schema", schema: MEAL_SCHEMA } },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          {
            type: "text",
            text:
              `Analysiere dieses Essen für den Athleten.${scaleHint}\n\n<athlete_context>\n${buildAthleteContext({ profile, memory, activities, healthDays, races, plan, planIsCustom: isCustom, planSource: source, planCoverageUntil: customCoverageUntil, currentPhase, compact: true, brain, mealsToday })}\n</athlete_context>`,
          },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Die Analyse wurde abgelehnt.");
  }

  const text = response.content.find((b) => b.type === "text")?.text ?? "{}";
  const analysis = JSON.parse(text) as MealAnalysis;
  await addMeal(userId, analysis);
  return analysis;
}
