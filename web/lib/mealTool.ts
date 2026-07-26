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
import { addMeal, deleteMeal, getMealsForDay, updateMeal } from "./repo";
import { todayRangeZurich } from "./time";

export const MEAL_LOG_TOOL: Anthropic.Tool = {
  name: "log_meal",
  description:
    "Erfasst, korrigiert oder löscht eine Mahlzeit im Ernährungsspeicher — SOFORT und synchron, die Zahlen auf /ernaehrung stimmen also, sobald du antwortest. Rufe das Tool IMMER auf, wenn der Athlet erwähnt, dass er etwas gegessen oder getrunken hat ('zwei Teller Spaghetti', 'ein Gel unterwegs', 'nur einen Kaffee zum Frühstück') — auch beiläufig, auch ohne Foto und ohne dass er darum bittet. Schätze Kalorien und Makronährstoffe selbst aus der Beschreibung, so wie du es bei einem Foto tätest, und rechne genannte Mengen ein ('zwei Teller' = doppelte Portion). Sag in deiner Antwort kurz, mit welcher Portionsgrösse du gerechnet hast, damit er dich korrigieren kann. Zum Korrigieren einer bereits erfassten Mahlzeit 'update' mit deren id nutzen (die ids stehen im Ernährungs-Block deines Kontexts), zum Entfernen 'delete'.",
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
            calories: { type: "integer", description: "Geschätzte Kalorien gesamt (kcal)." },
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
    // Ohne jeden Nährwert wäre der Eintrag für die Bilanz wertlos — dann
    // lieber ehrlich melden, statt eine Null-Mahlzeit zu speichern, die die
    // Tagessumme scheinbar bestätigt.
    if (num(op.calories) === 0 && num(op.carbs) === 0 && num(op.protein) === 0 && num(op.fat) === 0) {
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
        calories: num(op.calories),
        carbs: num(op.carbs),
        protein: num(op.protein),
        fat: num(op.fat),
        verdict: op.note?.trim() || "Aus dem Gespräch erfasst.",
        tip: op.assumption?.trim() || "Schätzung aus deiner Beschreibung — sag Bescheid, wenn die Portion anders war.",
      },
      createdAt,
    );
    results.push(
      `"${dish}" erfasst (${num(op.calories)} kcal, ${num(op.carbs)} g KH, ${num(op.protein)} g Protein, ${num(op.fat)} g Fett), id ${id.slice(0, 8)}.`,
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
