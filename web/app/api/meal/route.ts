import Anthropic from "@anthropic-ai/sdk";
import { requireUser } from "@/lib/auth";
import { buildAthleteContext } from "@/lib/coach";
import { getActivePlan } from "@/lib/plan";
import { addMeal, getActivities, getAthleteProfile, getHealthMetrics, getMemoryEntries, getRaces } from "@/lib/repo";

export const runtime = "nodejs";
export const maxDuration = 60;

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

const mockAnalysis: MealAnalysis = {
  dish: "Pasta mit Tomatensauce (Demo)",
  calories: 650,
  protein: 18,
  carbs: 95,
  fat: 16,
  verdict:
    "Gute Kohlenhydratbasis — aber es fehlt Protein für die Regeneration.",
  tip: "Ergänze ~150 g Hüttenkäse oder ein paar Eier, dann bist du bei den ~30 g Protein, die deine Muskeln jetzt brauchen. (Demo-Modus: setze ANTHROPIC_API_KEY für echte Analysen.)",
  isMock: true,
};

export async function POST(req: Request) {
  const user = await requireUser();
  const { image, mediaType } = (await req.json()) as {
    image: string; // base64 ohne data:-Prefix
    mediaType: "image/jpeg" | "image/png" | "image/webp";
  };

  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json(mockAnalysis);
  }

  const [profile, activities, healthDays, races, memory] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivities(user.sub),
    getHealthMetrics(user.sub),
    getRaces(user.sub),
    getMemoryEntries(user.sub),
  ]);
  const { plan, isCustom, source } = await getActivePlan(user.sub, profile.sport, profile.level, profile.mesocycleWeek);

  const client = new Anthropic();

  try {
    const response = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 2048,
      system:
        "Du bist Sporternährungsberater. Analysiere Essensfotos: schätze Nährwerte realistisch und beurteile das Essen im Kontext von Trainingszyklus, Wettkampfnähe und Peri-Workout-Timing des Athleten (siehe Framework-Kontext: Abschnitte 12-14 zu Fueling, Peri-Workout-Nutrition und Hydration/Elektrolyte). Deutsch, per Du, konkret statt belehrend.",
      output_config: { format: { type: "json_schema", schema: MEAL_SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType, data: image },
            },
            {
              type: "text",
              text: `Analysiere dieses Essen für den Athleten.\n\n<athlete_context>\n${buildAthleteContext({ profile, memory, activities, healthDays, races, plan, planIsCustom: isCustom, planSource: source })}\n</athlete_context>`,
            },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return Response.json({ error: "Die Analyse wurde abgelehnt." }, { status: 422 });
    }

    const text = response.content.find((b) => b.type === "text")?.text ?? "{}";
    const analysis = JSON.parse(text) as MealAnalysis;
    await addMeal(user.sub, analysis);
    return Response.json(analysis);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Analyse fehlgeschlagen" },
      { status: 500 },
    );
  }
}
