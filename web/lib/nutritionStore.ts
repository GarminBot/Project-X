// Ernährungsspeicher: kumuliert alles, was der Athlet per Foto geloggt hat,
// zu Tages- und Wochensummen — und stellt sie den Tageszielen gegenüber.
//
// Datenquelle ist die bestehende meals-Tabelle (jede analysierte Mahlzeit
// steht dort bereits mit kcal/Kohlenhydraten/Protein/Fett). Es braucht also
// KEINE neue Tabelle: der "Speicher" ist eine Aggregation über den Zeitraum.
// Neu ist nur athlete_profiles.nutrition_targets für die Zielwerte.
//
// Zu den Zielwerten: die App speichert bewusst kein Körpergewicht (siehe
// CLAUDE.md), eine hart codierte Formel wie "6 g Kohlenhydrate pro kg" wäre
// deshalb frei erfunden. Die Ziele leitet stattdessen der Coach aus dem
// echten Kontext ab (Sportart, Level, Ziel, aktuelle Trainingslast) — einmal
// angefordert, danach gespeichert und jederzeit überschreibbar.

import Anthropic from "@anthropic-ai/sdk";
import type { NutritionTargets } from "@/db/schema";
import { ensureCoachBrain } from "./brain";
import { buildAthleteContext, COACH_BACKGROUND_MODEL } from "./coach";
import { getExtendedPlan } from "./plan";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getMealsForRange,
  getMemoryEntries,
  getRaces,
  updateAthleteProfile,
} from "./repo";
import { todayRangeZurich } from "./time";

export type NutritionTotals = { calories: number; carbs: number; protein: number; fat: number; entries: number };
export type DayTotals = { date: string; totals: NutritionTotals };

export type NutritionSummary = {
  today: NutritionTotals;
  week: NutritionTotals;
  days: DayTotals[];
  targets: NutritionTargets | null;
  // Was heute laut Ziel noch fehlt (negativ = bereits überschritten).
  remainingToday: { calories: number; carbs: number; protein: number; fat: number } | null;
};

const EMPTY: NutritionTotals = { calories: 0, carbs: 0, protein: 0, fat: 0, entries: 0 };

function add(a: NutritionTotals, m: { calories: number; carbs: number; protein: number; fat: number }): NutritionTotals {
  return {
    calories: a.calories + m.calories,
    carbs: a.carbs + m.carbs,
    protein: a.protein + m.protein,
    fat: a.fat + m.fat,
    entries: a.entries + 1,
  };
}

// Kalendertag in Europe/Zurich für einen Zeitstempel — damit eine Mahlzeit um
// 23:30 auch wirklich auf den heutigen Tag zählt und nicht per UTC auf morgen.
function zurichDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export async function getNutritionSummary(userId: string): Promise<NutritionSummary> {
  const { start: todayStart, end: todayEnd } = todayRangeZurich();
  // Woche = die letzten 7 Kalendertage einschliesslich heute.
  const weekStart = new Date(todayStart.getTime() - 6 * 24 * 3600_000);

  const [profile, meals] = await Promise.all([getAthleteProfile(userId), getMealsForRange(userId, weekStart, todayEnd)]);

  const byDay = new Map<string, NutritionTotals>();
  for (let i = 0; i < 7; i++) {
    byDay.set(zurichDay(new Date(weekStart.getTime() + i * 24 * 3600_000)), { ...EMPTY });
  }
  let week = { ...EMPTY };
  for (const m of meals) {
    const day = zurichDay(new Date(m.createdAt));
    byDay.set(day, add(byDay.get(day) ?? { ...EMPTY }, m));
    week = add(week, m);
  }

  const todayKey = zurichDay(todayStart);
  const today = byDay.get(todayKey) ?? { ...EMPTY };
  const targets = profile.nutritionTargets ?? null;

  return {
    today,
    week,
    days: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, totals]) => ({ date, totals })),
    targets,
    remainingToday: targets
      ? {
          calories: Math.round((targets.calories ?? 0) - today.calories),
          carbs: Math.round((targets.carbs ?? 0) - today.carbs),
          protein: Math.round((targets.protein ?? 0) - today.protein),
          fat: Math.round((targets.fat ?? 0) - today.fat),
        }
      : null,
  };
}

const TARGETS_SCHEMA = {
  type: "object",
  properties: {
    calories: { type: "integer", description: "Tagesziel Kalorien (kcal)" },
    carbs: { type: "integer", description: "Tagesziel Kohlenhydrate (g)" },
    protein: { type: "integer", description: "Tagesziel Protein (g)" },
    fat: { type: "integer", description: "Tagesziel Fett (g)" },
    rationale: { type: "string", description: "1-2 Sätze, warum diese Werte — mit Bezug auf Sportart, Umfang und Ziel des Athleten." },
  },
  required: ["calories", "carbs", "protein", "fat", "rationale"],
  additionalProperties: false,
} as const;

// Lässt den Coach die Tagesziele aus dem echten Athletenkontext ableiten.
// Bewusst ein bewertender Modellaufruf statt einer erfundenen Formel — ohne
// Körpergewicht wäre jede Faustformel Zahlenkosmetik.
export async function deriveNutritionTargets(userId: string): Promise<NutritionTargets | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;

  const profile = await getAthleteProfile(userId);
  const [activities, healthDays, races, memory] = await Promise.all([
    getActivities(userId, 200),
    getHealthMetrics(userId, 14),
    getRaces(userId),
    getMemoryEntries(userId),
  ]);
  const { plan, roughPlan, macroOutlook, isCustom, source } = await getExtendedPlan(userId, profile);
  const brain = await ensureCoachBrain(userId, profile, memory);

  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_BACKGROUND_MODEL,
      max_tokens: 500,
      system:
        "Du bist Sporternährungsberater. Leite realistische TAGESZIELE (Kalorien, Kohlenhydrate, Protein, Fett) für diesen Athleten ab — aus Sportart, Level, Trainingsumfang, aktueller Trainingslast und Saisonziel. Das Körpergewicht ist NICHT bekannt: gib deshalb bewusst gerundete Richtwerte für einen typischen Athleten dieses Profils und mach das in der Begründung transparent. Lieber ein ehrlicher Richtwert als eine Scheingenauigkeit.",
      output_config: { format: { type: "json_schema", schema: TARGETS_SCHEMA } },
      messages: [
        {
          role: "user",
          content: `<athlete_context>\n${buildAthleteContext({ profile, memory, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, compact: true, brain })}\n</athlete_context>\n\nLeite die Tagesziele ab.`,
        },
      ],
    });
    const text = response.content.find((b) => b.type === "text")?.text ?? "";
    if (!text) return null;
    const targets = JSON.parse(text) as NutritionTargets;
    await updateAthleteProfile(userId, { nutritionTargets: targets });
    return targets;
  } catch (err) {
    console.error(`deriveNutritionTargets fehlgeschlagen für User ${userId}:`, err);
    return null;
  }
}
