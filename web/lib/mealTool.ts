// Mahlzeiten aus dem GESPRÄCH erfassen und korrigieren — nicht nur aus Fotos.
//
// Bisher landete Essen ausschliesslich über die Foto-Analyse im Speicher
// (lib/meal.ts). Erzählte der Athlet im Chat oder per Telegram "ich habe zwei
// Teller Spaghetti gegessen", nickte der Coach das freundlich ab, und der
// Ernährungsspeicher wusste nichts davon — die Tagesbilanz und damit auch der
// abendliche Nährstoff-Check waren dadurch systematisch zu niedrig.
//
// Der Coach schätzt die Nährwerte aus der Beschreibung selbst (dasselbe, was
// er beim Foto tut) und schreibt sie SOFORT und synchron in dieselbe
// meals-Tabelle, aus der /ernaehrung seine Summen bildet. Es gibt also
// weiterhin nur EINE Wahrheit; der Speicher bleibt eine reine Aggregation.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { berechneNaehrwerte, ZUTATEN_SCHEMA, type Zutat } from "./foodDb";
import { addMeal, deleteMeal, getMealsForDay, updateMeal } from "./repo";
import { todayRangeZurich } from "./time";

export const MEAL_LOG_TOOL: Anthropic.Tool = {
  name: "log_meal",
  description:
    "Mahlzeit erfassen, korrigieren oder loeschen, die der Athlet im Gespraech erwaehnt. Bei 'add': die Mahlzeit in Zutaten zerlegen (Menge in Gramm + englischer Suchbegriff) — die Naehrwerte rechnet dann die USDA-Datenbank.",
  input_schema: {
    type: "object",
    properties: {
      operations: {
        type: "array",
        description: "Eine oder mehrere Änderungen am Ernährungsspeicher.",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["add", "update", "delete"] },
            id: { type: "string", description: "Nur bei 'update'/'delete': die id der Mahlzeit aus dem Ernährungs-Block." },
            dish: { type: "string", description: "Was gegessen wurde, inkl. Menge — z.B. 'Spaghetti Bolognese, 2 Teller'." },
            zutaten: ZUTATEN_SCHEMA,
            calories: { type: "integer", description: "Geschätzte Kalorien gesamt (kcal) — Rückfallebene, falls die Nährwertdatenbank nichts findet." },
            carbs: { type: "integer", description: "Geschätzte Kohlenhydrate gesamt (g)." },
            protein: { type: "integer", description: "Geschätztes Protein gesamt (g)." },
            fat: { type: "integer", description: "Geschätztes Fett gesamt (g)." },
            note: {
              type: "string",
              description:
                "Ein Satz zur Einordnung im Trainingskontext (passt es zur heutigen Belastung?) — erscheint im Speicher.",
            },
            assumption: {
              type: "string",
              description: "Womit du gerechnet hast, z.B. 'ca. 250 g gekochte Pasta pro Teller'. Macht die Schätzung nachvollziehbar.",
            },
            hoursAgo: {
              type: "number",
              description:
                "Nur falls die Mahlzeit erkennbar früher war ('heute Mittag', 'vor zwei Stunden'): wie viele Stunden vor jetzt. Weglassen = gerade eben.",
            },
          },
          required: ["action"],
          additionalProperties: false,
        },
      },
    },
    required: ["operations"],
  },
};

type Operation = {
  action?: "add" | "update" | "delete";
  id?: string;
  dish?: string;
  zutaten?: Zutat[];
  calories?: number;
  carbs?: number;
  protein?: number;
  fat?: number;
  note?: string;
  assumption?: string;
  hoursAgo?: number;
};
export type MealToolInput = { operations?: Operation[] };

function num(value: number | undefined): number {
  return Number.isFinite(value) && (value as number) >= 0 ? Math.round(value as number) : 0;
}

export async function executeMealTool(userId: string, input: MealToolInput): Promise<string> {
  const operations = input.operations ?? [];
  if (operations.length === 0) return "Keine Operationen angegeben — nichts unternommen.";

  const results: string[] = [];

  for (const op of operations) {
    if (op.action === "delete") {
      if (!op.id) {
        results.push("'delete' ohne id übersprungen.");
        continue;
      }
      const ok = await deleteMeal(userId, op.id);
      results.push(ok ? `Mahlzeit ${op.id.slice(0, 8)} gelöscht.` : `Mahlzeit ${op.id.slice(0, 8)} nicht gefunden.`);
      continue;
    }

    if (op.action === "update") {
      if (!op.id) {
        results.push("'update' ohne id übersprungen.");
        continue;
      }
      const patch: Record<string, string | number> = {};
      if (op.dish?.trim()) patch.dish = op.dish.trim();
      if (op.calories != null) patch.calories = num(op.calories);
      if (op.carbs != null) patch.carbs = num(op.carbs);
      if (op.protein != null) patch.protein = num(op.protein);
      if (op.fat != null) patch.fat = num(op.fat);
      if (op.note?.trim()) patch.verdict = op.note.trim();
      if (op.assumption?.trim()) patch.tip = op.assumption.trim();
      if (Object.keys(patch).length === 0) {
        results.push("'update' ohne Änderungen übersprungen.");
        continue;
      }
      const ok = await updateMeal(userId, op.id, patch);
      results.push(ok ? `Mahlzeit ${op.id.slice(0, 8)} korrigiert.` : `Mahlzeit ${op.id.slice(0, 8)} nicht gefunden.`);
      continue;
    }

    // add
    const dish = op.dish?.trim();
    if (!dish) {
      results.push("'add' ohne Beschreibung übersprungen.");
      continue;
    }
    // Nährwerte aus der Datenbank rechnen, wenn eine Zutatenliste vorliegt —
    // dieselbe Logik wie bei der Foto-Analyse (lib/foodDb.ts). Ohne Liste oder
    // ohne Treffer bleibt es bei der Schätzung des Modells.
    let werte = { calories: num(op.calories), carbs: num(op.carbs), protein: num(op.protein), fat: num(op.fat) };
    let quelle = "";
    if (op.zutaten && op.zutaten.length > 0) {
      try {
        const b = await berechneNaehrwerte(op.zutaten);
        if (b.ausDatenbank > 0) {
          werte = { calories: b.calories, carbs: b.carbs, protein: b.protein, fat: b.fat };
          quelle = ` (${b.ausDatenbank}/${b.gesamt} Zutaten aus der Nährwertdatenbank)`;
        }
      } catch (err) {
        console.error("log_meal: Nährwertberechnung fehlgeschlagen, nutze Schätzung:", err);
      }
    }

    // Ohne jeden Nährwert wäre der Eintrag für die Bilanz wertlos — dann
    // lieber ehrlich melden, statt eine Null-Mahlzeit zu speichern, die die
    // Tagessumme scheinbar bestätigt.
    if (werte.calories === 0 && werte.carbs === 0 && werte.protein === 0 && werte.fat === 0) {
      results.push(`"${dish}": keine Nährwerte geschätzt — nicht gespeichert. Schätze Kalorien und Makros und ruf das Tool erneut auf.`);
      continue;
    }
    const createdAt =
      op.hoursAgo != null && Number.isFinite(op.hoursAgo) && op.hoursAgo > 0
        ? new Date(Date.now() - Math.min(op.hoursAgo, 24) * 3600_000)
        : undefined;
    const id = await addMeal(
      userId,
      {
        dish,
        calories: werte.calories,
        carbs: werte.carbs,
        protein: werte.protein,
        fat: werte.fat,
        verdict: op.note?.trim() || "Aus dem Gespräch erfasst.",
        tip: op.assumption?.trim() || "Schätzung aus deiner Beschreibung — sag Bescheid, wenn die Portion anders war.",
      },
      createdAt,
    );
    results.push(
      `"${dish}" erfasst (${werte.calories} kcal, ${werte.carbs} g KH, ${werte.protein} g Protein, ${werte.fat} g Fett)${quelle}, id ${id.slice(0, 8)}.`,
    );
  }

  // Tagessumme nach der Änderung mitgeben: so kann der Coach in derselben
  // Antwort sagen, wo der Athlet jetzt steht, ohne raten zu müssen.
  const { start, end } = todayRangeZurich();
  const meals = await getMealsForDay(userId, start, end);
  const totals = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      carbs: acc.carbs + m.carbs,
      protein: acc.protein + m.protein,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, carbs: 0, protein: 0, fat: 0 },
  );

  revalidatePath("/ernaehrung");

  return (
    `${results.join(" ")}\n` +
    `Stand heute nach dieser Änderung: ${totals.calories} kcal, ${totals.carbs} g Kohlenhydrate, ${totals.protein} g Protein, ${totals.fat} g Fett aus ${meals.length} Einträgen.`
  );
}
