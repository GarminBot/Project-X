// Coach-Werkzeug: Ernährungsziele lesen, setzen und nachziehen.
//
// Das Loch war gross: /ernaehrung zeigte konkrete Zahlen, der Chat konnte sie
// weder ändern noch überhaupt anstossen. Beide Rechenwege
// (deriveNutritionTargets für die Basiswerte, refreshDailyNutritionTarget für
// den Tagesbedarf) hingen ausschliesslich an einem Klick auf /ernaehrung bzw.
// am abendlichen Cron. Ein Athlet, der die Seite nie öffnet, hatte NIRGENDS
// Ziele — und weil refreshDailyNutritionTarget ohne Basiswerte abbricht,
// konnte auch der Cron keine erzeugen. Eine Sackgasse, aus der der Coach
// nicht herausführen konnte, obwohl er im Gespräch ständig über Essen redet.
//
// Bewusst KEINE eigene Formel (kein g/kg Körpergewicht): die App speichert
// kein Körpergewicht, eine erfundene Formel wäre unseriös. 'refresh' lässt
// dieselbe Ableitung laufen, die auch die Seite nutzt; 'set' schreibt einen
// vom Athleten ausdrücklich genannten Wert direkt.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import type { NutritionTargets } from "@/db/schema";
import { deriveNutritionTargets, refreshDailyNutritionTarget } from "./nutritionStore";
import { getAthleteProfile, updateAthleteProfile } from "./repo";

export type NutritionToolInput = {
  action: "set" | "refresh";
  calories?: number;
  carbs?: number;
  protein?: number;
  fat?: number;
  rationale?: string;
};

export const NUTRITION_TOOL: Anthropic.Tool = {
  name: "manage_nutrition_targets",
  description:
    "Setzt die Ernährungs-Basiswerte des Athleten ('set') oder lässt Basiswerte und Tagesbedarf neu ableiten ('refresh'). " +
    "Nutze 'set', wenn der Athlet selbst eine Zahl vorgibt oder korrigiert ('ich will auf 3000 kcal', 'mehr Protein, sag 160 g') — schreib dann auch kurz in 'rationale', warum. " +
    "Nutze 'refresh', wenn im Kontext noch kein Bedarf steht, oder nachdem sich das Training des Tages geändert hat (Einheit nachgetragen, Plan verschoben) — der Tagesbedarf hängt am Training dieses Tages und zieht sonst nicht nach. " +
    "Die Basiswerte gelten für einen ruhigen Tag; der Tagesbedarf wird daraus plus dem Training des Tages abgeleitet. " +
    "Erfinde keine Werte auf Verdacht — 'refresh' rechnet sie sauber aus.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["set", "refresh"] },
      calories: { type: "integer", description: "Bei 'set': Kalorien für einen ruhigen Tag." },
      carbs: { type: "integer", description: "Bei 'set': Kohlenhydrate in Gramm." },
      protein: { type: "integer", description: "Bei 'set': Protein in Gramm." },
      fat: { type: "integer", description: "Bei 'set': Fett in Gramm." },
      rationale: { type: "string", description: "Bei 'set': ein Satz, warum diese Werte gelten." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

function describe(t: NutritionTargets): string {
  return `${t.calories ?? "?"} kcal, ${t.carbs ?? "?"} g KH, ${t.protein ?? "?"} g Protein, ${t.fat ?? "?"} g Fett`;
}

export async function executeNutritionTool(userId: string, input: NutritionToolInput): Promise<string> {
  if (input.action === "set") {
    const profile = await getAthleteProfile(userId);
    const vorher = profile.nutritionTargets ?? {};
    const neu: NutritionTargets = {
      ...vorher,
      ...(input.calories != null ? { calories: input.calories } : {}),
      ...(input.carbs != null ? { carbs: input.carbs } : {}),
      ...(input.protein != null ? { protein: input.protein } : {}),
      ...(input.fat != null ? { fat: input.fat } : {}),
      ...(input.rationale ? { rationale: input.rationale } : {}),
    };
    if (neu.calories == null) {
      return "Ohne Kalorienwert kann ich keine Basiswerte setzen — nenne mindestens die Kalorien für einen ruhigen Tag.";
    }
    // Der bisherige Tagesbedarf stammt aus den ALTEN Basiswerten und wäre
    // danach falsch. Verwerfen und gleich neu ableiten, statt eine veraltete
    // Zahl stehen zu lassen.
    delete neu.day;
    await updateAthleteProfile(userId, { nutritionTargets: neu });
    const day = await refreshDailyNutritionTarget(userId);
    revalidatePath("/ernaehrung");
    return (
      `Basiswerte gesetzt: ${describe(neu)}.` +
      (day ? ` Bedarf für heute daraus abgeleitet: ${day.calories} kcal, ${day.carbs} g KH, ${day.protein} g Protein, ${day.fat} g Fett.` : "")
    );
  }

  // refresh: erst der billige Tagesbedarf. Kommt nichts zurück, fehlen die
  // Basiswerte — dann die vollständige Erstberechnung nachziehen. Genau diese
  // Reihenfolge löst die Sackgasse für Athleten, die /ernaehrung nie öffnen.
  const day = await refreshDailyNutritionTarget(userId);
  if (day) {
    revalidatePath("/ernaehrung");
    return (
      `Bedarf für heute: ${day.calories} kcal, ${day.carbs} g KH, ${day.protein} g Protein, ${day.fat} g Fett. ` +
      `Grundlage: ${day.trainingSummary}`
    );
  }

  const targets = await deriveNutritionTargets(userId);
  if (!targets) {
    return "Die Ernährungsziele konnten nicht berechnet werden. Sag dem Athleten, er soll es gleich nochmal versuchen.";
  }
  revalidatePath("/ernaehrung");
  return (
    `Ernährungsziele neu berechnet. Ruhiger Tag: ${describe(targets)}.` +
    (targets.day
      ? ` Heute: ${targets.day.calories} kcal, ${targets.day.carbs} g KH, ${targets.day.protein} g Protein, ${targets.day.fat} g Fett (${targets.day.trainingSummary}).`
      : "")
  );
}
