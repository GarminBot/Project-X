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
import { bilanzHinweis, wirksameTagesMahlzeiten } from "./mahlzeitenBilanz";
import { addMeal, deleteMeal, getMealById, getMealsForDay, updateMeal } from "./repo";
import { FRISCH_MINUTEN, istFrisch, willLoeschen } from "./engines/essAbsicht";
import { todayRangeZurich } from "./time";
import { listeAusEingabe } from "./werkzeugListe";

export const MEAL_LOG_TOOL: Anthropic.Tool = {
  name: "log_meal",
  description:
    "Mahlzeit erfassen, korrigieren oder loeschen, die der Athlet im Gespraech erwaehnt. " +
    "Bei 'add': die Mahlzeit in Zutaten zerlegen (Menge in Gramm + englischer Suchbegriff) — die Naehrwerte rechnet dann die USDA-Datenbank. " +
    "NUR ein Aufruf aendert die Bilanz: eine Aufzaehlung im Text speichert nichts. " +
    "Die Tagessumme steht im Ergebnis — nenne sie NUR von dort, rechne sie nie selbst hoch. " +
    "'delete' und ein 'update', das den Namen der Mahlzeit austauscht, gehen nur, wenn der Athlet es ausdruecklich verlangt " +
    "(oder der Eintrag gerade erst entstanden ist). Eine weitere Mahlzeit ist IMMER 'add' — nie 'update' auf eine bestehende.",
  input_schema: {
    type: "object",
    properties: {
      operations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["add", "update", "delete"] },
            id: { type: "string", description: "Bei update/delete: id aus dem Ernaehrungs-Block." },
            dish: { type: "string", description: "Was gegessen wurde, inkl. Menge, z.B. 'Spaghetti Bolognese, 2 Teller'." },
            zutaten: ZUTATEN_SCHEMA,
            calories: { type: "integer", description: "Geschaetzt gesamt (kcal) — Rueckfall, falls die Datenbank nichts findet." },
            carbs: { type: "integer", description: "g gesamt." },
            protein: { type: "integer", description: "g gesamt." },
            fat: { type: "integer", description: "g gesamt." },
            note: { type: "string", description: "Ein Satz Einordnung im Trainingskontext." },
            assumption: { type: "string", description: "Womit du gerechnet hast, z.B. '250 g Pasta pro Teller'." },
            hoursAgo: { type: "number", description: "Nur wenn die Mahlzeit frueher war: Stunden vor jetzt." },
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

/**
 * Der Riegel: darf diese Mahlzeit ueberhaupt verschwinden?
 *
 * ── DER AUFTRAG (Betreiber, 17.09.2026) ────────────────────────────────────
 * "Das darf nicht passieren, ausser der Nutzer sagt es ausdruecklich."
 *
 * Bis hierher entschied das allein das Modell: es konnte jede Mahlzeit des
 * Tages loeschen oder mit einer anderen ueberschreiben, ohne dass der Athlet
 * das verlangt haette. Eine Prompt-Regel dagegen waere genau das, was bei der
 * Erfassung schon zweimal nicht gereicht hat.
 *
 * Erlaubt ist eine Loeschung in zwei Faellen:
 *   1. Der Athlet hat sie verlangt (lib/engines/essAbsicht.ts, willLoeschen).
 *   2. Der Eintrag ist keine 15 Minuten alt — dann ist es eine gerade
 *      entstandene Doppelerfassung, die der Coach selbst aufraeumen darf.
 *      Diese Ausnahme gibt es, weil genau das am 11.09. richtig war.
 */
async function darfWeg(
  userId: string,
  mealId: string,
  athletenText: string | undefined,
): Promise<{ ok: true; dish: string } | { ok: false; grund: string }> {
  const meal = await getMealById(userId, mealId);
  if (!meal) return { ok: false, grund: `Mahlzeit ${mealId.slice(0, 8)} nicht gefunden.` };
  if (willLoeschen(athletenText ?? "")) return { ok: true, dish: meal.dish };
  if (istFrisch(meal.createdAt)) return { ok: true, dish: meal.dish };
  return {
    ok: false,
    grund:
      `"${meal.dish}" wurde NICHT angetastet: der Athlet hat in dieser Nachricht nicht darum gebeten, ` +
      `sie zu loeschen oder zu ersetzen, und sie ist aelter als ${FRISCH_MINUTEN} Minuten. ` +
      `Willst du sie wirklich weghaben, frag ihn zuerst. Eine NEUE Mahlzeit traegst du mit action add ein — ` +
      `die alte bleibt dabei stehen.`,
  };
}

export async function executeMealTool(
  userId: string,
  input: MealToolInput,
  /** Die Nachricht, die diesen Zug ausgeloest hat — Grundlage des Loesch-Riegels. */
  athletenText?: string,
): Promise<string> {
  const operations = listeAusEingabe<Operation>(input.operations);
  if (operations.length === 0) return "Keine Operationen angegeben — nichts unternommen.";

  const results: string[] = [];

  for (const op of operations) {
    if (op.action === "delete") {
      if (!op.id) {
        results.push("'delete' ohne id übersprungen.");
        continue;
      }
      const erlaubt = await darfWeg(userId, op.id, athletenText);
      if (!erlaubt.ok) {
        results.push(erlaubt.grund);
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
      // Ein update, das das GERICHT austauscht, ist fuer den Athleten dasselbe
      // wie loeschen und neu anlegen — und war der zweite Weg, auf dem eine
      // Mahlzeit ungefragt verschwinden konnte. Reine Wertkorrekturen
      // (Portion war kleiner) bleiben frei.
      if (op.dish?.trim()) {
        const erlaubt = await darfWeg(userId, op.id, athletenText);
        if (!erlaubt.ok) {
          results.push(erlaubt.grund);
          continue;
        }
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
        // Ohne diese Angabe griff der Spalten-Default "Foto": im Log vom
        // 29.08. war dadurch nicht unterscheidbar, welche Eintraege aus dem
        // Gespraech und welche vom Foto-Upload stammten — genau die Frage,
        // an der die Duplikat-Diagnose haengt.
        source: "Chat",
      },
      createdAt,
    );
    results.push(
      `"${dish}" erfasst (${werte.calories} kcal, ${werte.carbs} g KH, ${werte.protein} g Protein, ${werte.fat} g Fett)${quelle}, id ${id.slice(0, 8)}.`,
    );
  }

  // Tagessumme nach der Änderung mitgeben: so kann der Coach in derselben
  // Antwort sagen, wo der Athlet jetzt steht, ohne raten zu müssen.
  //
  // Über die GETEILTE Auflösung (lib/mahlzeitenBilanz.ts), nicht roh summiert:
  // vorher zählte diese Summe eine Cronometer-Tagesbilanz ZUSÄTZLICH zu den
  // Einzeleinträgen — eine dritte, von /ernaehrung und dem Nährstoff-Check
  // abweichende Zahl in derselben App.
  const { start, end } = todayRangeZurich();
  const meals = await getMealsForDay(userId, start, end);
  const aufloesung = wirksameTagesMahlzeiten(meals);
  const totals = aufloesung.wirksam.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      carbs: acc.carbs + m.carbs,
      protein: acc.protein + m.protein,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, carbs: 0, protein: 0, fat: 0 },
  );

  revalidatePath("/ernaehrung");

  const hinweis = bilanzHinweis(aufloesung);
  return (
    `${results.join(" ")}\n` +
    `Stand heute nach dieser Änderung: ${totals.calories} kcal, ${totals.carbs} g Kohlenhydrate, ${totals.protein} g Protein, ${totals.fat} g Fett aus ${aufloesung.wirksam.length} Einträgen.` +
    (hinweis ? `\n${hinweis}` : "")
  );
}
