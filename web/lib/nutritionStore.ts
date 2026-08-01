// Ernährungsspeicher: kumuliert alles, was der Athlet per Foto geloggt hat,
// zu Tages- und Wochensummen — und stellt sie dem Bedarf DIESES Tages
// gegenüber.
//
// Datenquelle ist die bestehende meals-Tabelle (jede analysierte Mahlzeit
// steht dort bereits mit kcal/Kohlenhydraten/Protein/Fett). Es braucht also
// KEINE neue Tabelle: der "Speicher" ist eine Aggregation über den Zeitraum.
//
// Zum Bedarf: die App speichert bewusst kein Körpergewicht (siehe CLAUDE.md),
// eine hart codierte Formel wie "6 g Kohlenhydrate pro kg" wäre deshalb frei
// erfunden. Stattdessen leitet der Coach zwei Dinge ab: einen BASISWERT für
// einen ruhigen Tag und — darauf aufbauend — den Bedarf für den konkreten
// heutigen Tag, abhängig davon, was bereits absolviert wurde und was laut
// Plan noch aussteht. Der Tageswert wird neu berechnet, sobald sich das
// Training des Tages ändert (Fingerabdruck `trainingKey`).

import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import type { NutritionDayTarget, NutritionTargets } from "@/db/schema";
import { buildAthleteContext, COACH_PROACTIVE_MODEL, HEALTH_CONTEXT_DAYS } from "./coach";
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
import { lastDaysZurich, todayIsoZurich, zurichDayKey } from "./time";

export type NutritionTotals = { calories: number; carbs: number; protein: number; fat: number; entries: number };
export type DayTotals = { date: string; totals: NutritionTotals };

export type NutritionSummary = {
  today: NutritionTotals;
  week: NutritionTotals;
  days: DayTotals[];
  // Basiswerte (ruhiger Tag) — nur noch als Referenz sichtbar.
  baseTargets: NutritionTargets | null;
  // Der tatsächlich geltende Bedarf für heute. Fehlt er, gibt es nur Summen.
  todayTarget: NutritionDayTarget | null;
  // true, wenn Basiswerte existieren, der Tageswert aber fehlt oder zu einem
  // anderen Trainingstag gehört — dann lohnt eine Neuberechnung.
  todayTargetStale: boolean;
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

// Beschreibt das Training des heutigen Tages im Klartext — einmal für den
// Prompt, einmal (gehasht) als Erkennungsmerkmal für Änderungen.
export async function describeTrainingToday(userId: string): Promise<{ text: string; key: string }> {
  const today = todayIsoZurich();
  const profile = await getAthleteProfile(userId);
  const [activities, { plan }] = await Promise.all([getActivities(userId, 30), getExtendedPlan(userId, profile)]);

  const done = activities.filter((a) => a.date === today);
  const planned = plan.find((p) => p.date === today);

  const doneText =
    done.length > 0
      ? done
          .map((a) => `${a.title} (${a.type}, ${a.distanceKm > 0 ? `${a.distanceKm} km, ` : ""}${a.durationMin} Min${a.avgHr ? `, Ø Puls ${a.avgHr}` : ""})`)
          .join("; ")
      : "bisher nichts absolviert";
  const plannedText = planned ? `${planned.title} — ${planned.detail}` : "keine Einheit im Plan";

  return {
    text: `Heute bereits absolviert: ${doneText}.\nLaut Plan heute vorgesehen: ${plannedText}.`,
    // Der Fingerabdruck enthält bewusst Dauer und Distanz: wird eine geplante
    // Einheit tatsächlich absolviert, ändert sich der Bedarf, und der
    // Tageswert muss neu bestimmt werden.
    key: createHash("sha256")
      .update(JSON.stringify({ today, done: done.map((a) => [a.id, a.durationMin, a.distanceKm]), planned: planned?.title ?? null }))
      .digest("hex")
      .slice(0, 16),
  };
}

export async function getNutritionSummary(userId: string): Promise<NutritionSummary> {
  const { days: dayKeys, start, end } = lastDaysZurich(7);

  const [profile, meals, training] = await Promise.all([
    getAthleteProfile(userId),
    getMealsForRange(userId, start, end),
    describeTrainingToday(userId),
  ]);

  // DOPPELZAEHLUNG VERHINDERN: Ein Eintrag aus einer externen Ernaehrungs-App
  // (Cronometer ueber Apple Health) ist die SUMME des ganzen Tages, kein
  // einzelnes Essen. Fuer Tage mit so einem Eintrag gilt AUSSCHLIESSLICH er —
  // die per Foto/Chat geschaetzten Einzeleintraege desselben Tages waeren
  // sonst zusaetzlich drin, und die Bilanz zeigte fast das Doppelte.
  const externeQuellen = new Set(["Cronometer"]);
  const tageMitTagesbilanz = new Set(
    meals.filter((m) => externeQuellen.has(m.source)).map((m) => zurichDayKey(new Date(m.createdAt))),
  );

  const byDay = new Map<string, NutritionTotals>(dayKeys.map((d) => [d, { ...EMPTY }]));
  let week = { ...EMPTY };
  for (const m of meals) {
    const day = zurichDayKey(new Date(m.createdAt));
    if (tageMitTagesbilanz.has(day) && !externeQuellen.has(m.source)) continue;
    byDay.set(day, add(byDay.get(day) ?? { ...EMPTY }, m));
    week = add(week, m);
  }

  const todayKey = dayKeys[dayKeys.length - 1];
  const today = byDay.get(todayKey) ?? { ...EMPTY };
  const baseTargets = profile.nutritionTargets ?? null;
  const storedDay = baseTargets?.day ?? null;
  const dayIsCurrent = storedDay != null && storedDay.date === todayKey && storedDay.trainingKey === training.key;
  const todayTarget = dayIsCurrent ? storedDay : null;

  return {
    today,
    week,
    days: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, totals]) => ({ date, totals })),
    baseTargets,
    todayTarget,
    todayTargetStale: Boolean(baseTargets) && !dayIsCurrent,
    remainingToday: todayTarget
      ? {
          calories: Math.round(todayTarget.calories - today.calories),
          carbs: Math.round(todayTarget.carbs - today.carbs),
          protein: Math.round(todayTarget.protein - today.protein),
          fat: Math.round(todayTarget.fat - today.fat),
        }
      : null,
  };
}

const TARGETS_SCHEMA = {
  type: "object",
  properties: {
    base: {
      type: "object",
      description: "Bedarf an einem ruhigen Tag ohne nennenswertes Training.",
      properties: {
        calories: { type: "integer" },
        carbs: { type: "integer" },
        protein: { type: "integer" },
        fat: { type: "integer" },
        rationale: { type: "string", description: "1-2 Sätze mit Bezug auf Sportart, Umfang und Ziel." },
      },
      required: ["calories", "carbs", "protein", "fat", "rationale"],
      additionalProperties: false,
    },
    today: {
      type: "object",
      description: "Bedarf für HEUTE, abgeleitet aus dem bereits absolvierten und dem noch ausstehenden Training.",
      properties: {
        calories: { type: "integer" },
        carbs: { type: "integer" },
        protein: { type: "integer" },
        fat: { type: "integer" },
        rationale: {
          type: "string",
          description:
            "2-3 Sätze, direkt an den Athleten (Du-Form): warum heute mehr oder weniger als an einem ruhigen Tag, und WANN er was essen sollte (vor/nach der noch ausstehenden Einheit).",
        },
      },
      required: ["calories", "carbs", "protein", "fat", "rationale"],
      additionalProperties: false,
    },
  },
  required: ["base", "today"],
  additionalProperties: false,
} as const;

const DAY_ONLY_SCHEMA = {
  type: "object",
  properties: TARGETS_SCHEMA.properties.today.properties,
  required: TARGETS_SCHEMA.properties.today.required,
  additionalProperties: false,
} as const;

const SYSTEM =
  "Du bist Sporternährungsberater. Der Tagesbedarf eines Ausdauersportlers schwankt stark: ein Ruhetag und ein Tag mit 60 km Rad oder einem Longrun brauchen deutlich unterschiedliche Mengen, vor allem an Kohlenhydraten. Leite deshalb IMMER aus dem konkreten Training des Tages ab — was schon absolviert wurde UND was noch aussteht. Das Körpergewicht ist NICHT bekannt: gib bewusst gerundete Richtwerte für einen typischen Athleten dieses Profils und mach das in der Begründung transparent. Lieber ein ehrlicher Richtwert als eine Scheingenauigkeit.";

async function buildContext(userId: string): Promise<string> {
  const profile = await getAthleteProfile(userId);
  const [activities, healthDays, races, memory] = await Promise.all([
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
  ]);
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase } = await getExtendedPlan(userId, profile);
  return buildAthleteContext({
    profile,
    memory,
    activities,
    healthDays,
    races,
    plan,
    roughPlan,
    macroOutlook,
    planIsCustom: isCustom,
    planSource: source,
    planRoughIsCustom: roughIsCustom,
    currentPhase,
    compact: true,
  });
}

// Erstberechnung: Basiswert für einen ruhigen Tag UND der Bedarf für heute,
// in einem einzigen Aufruf.
export async function deriveNutritionTargets(userId: string): Promise<NutritionTargets | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;

  try {
    const [context, training] = await Promise.all([buildContext(userId), describeTrainingToday(userId)]);
    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_PROACTIVE_MODEL,
      max_tokens: 2000,
      system: SYSTEM,
      output_config: { format: { type: "json_schema", schema: TARGETS_SCHEMA } },
      messages: [
        {
          role: "user",
          content: `<athlete_context>\n${context}\n</athlete_context>\n\n<heute>\n${training.text}\n</heute>\n\nLeite den Basisbedarf (ruhiger Tag) und den Bedarf für heute ab.`,
        },
      ],
    });
    const text = response.content.find((b) => b.type === "text")?.text ?? "";
    if (!text) return null;
    const parsed = JSON.parse(text) as {
      base: { calories: number; carbs: number; protein: number; fat: number; rationale: string };
      today: { calories: number; carbs: number; protein: number; fat: number; rationale: string };
    };
    const targets: NutritionTargets = {
      ...parsed.base,
      day: { ...parsed.today, date: todayIsoZurich(), trainingSummary: training.text, trainingKey: training.key },
    };
    await updateAthleteProfile(userId, { nutritionTargets: targets });
    return targets;
  } catch (err) {
    console.error(`deriveNutritionTargets fehlgeschlagen für User ${userId}:`, err);
    return null;
  }
}

// Nur den Tagesbedarf neu bestimmen — läuft, sobald sich das Training des
// Tages geändert hat (neue Einheit absolviert, Plan angepasst) oder ein neuer
// Tag begonnen hat. Deutlich billiger als die Erstberechnung.
export async function refreshDailyNutritionTarget(userId: string): Promise<NutritionDayTarget | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;

  const profile = await getAthleteProfile(userId);
  const base = profile.nutritionTargets;
  // Ohne Basiswerte gibt es nichts abzuleiten — dann ist die Erstberechnung
  // dran (der Athlet hat sie noch nie angefordert).
  if (!base?.calories) return null;

  try {
    const [context, training] = await Promise.all([buildContext(userId), describeTrainingToday(userId)]);
    if (base.day?.date === todayIsoZurich() && base.day.trainingKey === training.key) return base.day;

    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_PROACTIVE_MODEL,
      max_tokens: 1500,
      system: SYSTEM,
      output_config: { format: { type: "json_schema", schema: DAY_ONLY_SCHEMA } },
      messages: [
        {
          role: "user",
          content:
            `<athlete_context>\n${context}\n</athlete_context>\n\n<heute>\n${training.text}\n</heute>\n\n` +
            `Basisbedarf an einem ruhigen Tag: ${base.calories} kcal, ${base.carbs} g Kohlenhydrate, ${base.protein} g Protein, ${base.fat} g Fett.\n` +
            "Wie sieht der Bedarf HEUTE aus?",
        },
      ],
    });
    const text = response.content.find((b) => b.type === "text")?.text ?? "";
    if (!text) return null;
    const parsed = JSON.parse(text) as { calories: number; carbs: number; protein: number; fat: number; rationale: string };
    const day: NutritionDayTarget = {
      ...parsed,
      date: todayIsoZurich(),
      trainingSummary: training.text,
      trainingKey: training.key,
    };
    await updateAthleteProfile(userId, { nutritionTargets: { ...base, day } });
    return day;
  } catch (err) {
    console.error(`refreshDailyNutritionTarget fehlgeschlagen für User ${userId}:`, err);
    return null;
  }
}
