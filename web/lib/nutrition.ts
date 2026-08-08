// Proaktiver Nährstoff-Check — vergleicht die per Foto geloggten Mahlzeiten
// des heutigen Tages mit dem Trainingskontext des Athleten und meldet sich
// von sich aus, wenn die Werte für das heutige Training zu knapp wirken
// (z.B. zu wenig Kohlenhydrate vor/nach einem langen Lauf). Ausgelöst von
// app/api/cron/nutrition-check, einmal täglich am Abend (Europe/Zurich).
//
// Bewusst KEINE eigene, hart codierte Formel (g Kohlenhydrate/kg Körper-
// gewicht o.ä.) — die App speichert kein Körpergewicht (siehe /analytics-
// Notizen in CLAUDE.md), eine erfundene Formel ohne diese Grundlage wäre
// unseriös. Stattdessen beurteilt Claude die Tageswerte im vollen Kontext
// (Plan, Framework-Fueling-Abschnitte, bisherige Trainingslast) — dieselbe
// Art Urteil, die app/api/meal/route.ts schon für einzelne Mahlzeiten trifft.

import type { GarminSnapshot } from "./garminMetrics";
import Anthropic from "@anthropic-ai/sdk";
import { entscheideErnaehrung } from "./engines/decision";
import { ladeEngineSettings } from "./engines/settings";
import { buildAthleteContext, COACH_PROACTIVE_MODEL, HEALTH_CONTEXT_DAYS } from "./coach";
import { nutritionSections } from "./frameworkDoc";
import { refreshDailyNutritionTarget } from "./nutritionStore";
import { getExtendedPlan } from "./plan";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  getConnection,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  getLatestGarminSnapshot,
} from "./repo";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { todayRangeZurich } from "./time";
import { sendWhatsAppMessage } from "./whatsapp";

const SUFFICIENCY_SCHEMA = {
  type: "object",
  properties: {
    sufficient: {
      type: "boolean",
      description: "true, wenn die bisherige Nahrungsaufnahme für das heutige Training ausreicht/ausgereicht hat",
    },
    message: {
      type: "string",
      description:
        "Nur falls sufficient=false: eine kurze, konkrete Nachricht (2-3 Sätze, Messenger-Stil, Du-Form) direkt an den Athleten, WAS fehlt (z.B. Kohlenhydrate, Fett) und WANN er es nachholen soll (vor/nach dem Training). Leerer String falls sufficient=true.",
    },
  },
  required: ["sufficient", "message"],
  additionalProperties: false,
} as const;

/**
 * Ergebnis des Naehrstoff-Checks.
 *
 * WARUM DAS NOETIG WURDE: die Funktion gab vorher `void` zurueck und hat fuenf
 * Abbruchpfade, die alle "nichts gesendet" bedeuten. Der Aufrufer reservierte
 * den Tag trotzdem und markierte ihn als erledigt — wer erst um 19:30 isst und
 * fotografiert, bekam deshalb NIE einen Hinweis, weil um 18:00 noch nichts
 * geloggt war. Im Versandprotokoll stand dennoch taeglich eine Zeile
 * "nutrition", die es so nie gab.
 *
 * `bezahlt` unterscheidet die beiden Sorten Fehlschlag: war der Modellaufruf
 * schon draussen, darf der Tag NICHT freigegeben werden (sonst zahlt der
 * naechste Tick dasselbe erneut — die Kostenschleife aus Session 19). War er
 * es nicht, ist ein spaeterer Versuch gratis und soll stattfinden.
 */
export type NutritionCheckResult = { gesendet: boolean; grund: string; bezahlt: boolean };

export async function checkNutritionSufficiency(userId: string): Promise<NutritionCheckResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { gesendet: false, grund: "Kein ANTHROPIC_API_KEY", bezahlt: false };

  const { start, end } = todayRangeZurich();
  const meals = await getMealsForDay(userId, start, end);
  // Ohne geloggte Mahlzeiten gibt es nichts zu vergleichen — das heisst NICHT
  // "nichts gegessen", sondern nur "nichts fotografiert". Ein Athlet, der das
  // Foto-Feature (noch) nicht nutzt, soll deshalb NIE eine "zu wenig
  // gegessen"-Nachricht bekommen — das wäre eine unbelegte Unterstellung.
  if (meals.length === 0) return { gesendet: false, grund: "Heute noch keine Mahlzeit erfasst", bezahlt: false };

  const [telegramConn, whatsappConn] = await Promise.all([
    getConnection(userId, "telegram"),
    getConnection(userId, "whatsapp"),
  ]);
  if (!telegramConn?.externalId && !whatsappConn?.externalId)
    return { gesendet: false, grund: "Kein Messenger verbunden", bezahlt: false };

  const [profile, activities, healthDays, races, memory, garminRow] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
  ]);
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil } = await getExtendedPlan(userId, profile);

  const totals = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

  // Den Tagesbedarf vor der Beurteilung an das tatsächliche Training des
  // Tages anpassen — sonst würde abends gegen einen Wert geprüft, der von
  // heute Morgen stammt und die inzwischen absolvierte Einheit nicht kennt.
  const dayTarget = await refreshDailyNutritionTarget(userId).catch(() => null);

  // ── DECISION ENGINE ──────────────────────────────────────────────────────
  // Deckt das Gegessene den berechneten Bedarf, gibt es nichts zu sagen — und
  // erst recht nichts zu bezahlen. Vorher lief hier jeden Abend ein
  // Modellaufruf pro Athlet, auch für die Antwort "passt".
  const cfg = await ladeEngineSettings();
  const urteil = entscheideErnaehrung(
    { calories: totals.calories, carbs: totals.carbs },
    dayTarget ? { calories: dayTarget.calories, carbs: dayTarget.carbs } : null,
    { kalorienAnteil: cfg.ernaehrungKalorienAnteil, kohlenhydratAnteil: cfg.ernaehrungKohlenhydratAnteil },
  );
  if (!urteil.needsLlm)
    return { gesendet: false, grund: `Regel: ${urteil.message || urteil.kind}`, bezahlt: false };

  const client = new Anthropic();
  // mealsToday MUSS mit: ohne das schrieb der Kontext-Block "Heute noch
  // nichts erfasst", während dieselbe Anfrage weiter unten die Mahlzeiten-
  // Summe im Nutzertext mitschickte — ausgerechnet der Aufruf, der über
  // Ernährung urteilt, bekam zwei widersprüchliche Angaben.
  const contextBlock = buildAthleteContext({ profile, memory, garmin, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, compact: true, mealsToday: meals });
  const response = await client.messages.create({
    model: COACH_PROACTIVE_MODEL,
    max_tokens: 1500,
    system: [
      {
        type: "text",
        text:
          "Du bist Sporternährungsberater. Beurteile, ob die bisher HEUTE geloggten Mahlzeiten für das heutige Training des Athleten ausreichen (Kohlenhydrate/Protein/Fett/Kalorien gesamt). Sei grosszügig: setze sufficient=false NUR bei einer klaren, relevanten Lücke (z.B. hartes/langes Training heute, aber kaum Kohlenhydrate geloggt) — nicht bei jeder kleinen Abweichung. Der Athlet hat womöglich noch nicht jede Mahlzeit fotografiert, das ist kein Grund zur Sorge.\n\n" +
          // Siehe lib/meal.ts: der frühere Verweis auf Framework-Abschnitte
          // ging ins Leere, weil diese nie im Kontext standen.
          `Verbindliche Grundlage (aus dem Referenzdokument des Projekts):\n${nutritionSections()}`,
        cache_control: { type: "ephemeral" },
      },
    ],
    output_config: { format: { type: "json_schema", schema: SUFFICIENCY_SCHEMA } },
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `<athlete_context>\n${contextBlock}\n</athlete_context>`,
            cache_control: { type: "ephemeral" },
          },
          {
            type: "text",
            text:
              `Heute bisher per Foto geloggte Mahlzeiten (${meals.length}): insgesamt ~${totals.calories} kcal, ${totals.carbs} g Kohlenhydrate, ${totals.protein} g Protein, ${totals.fat} g Fett.\n` +
              (dayTarget
                ? `Bedarf für HEUTE (aus dem Training dieses Tages abgeleitet): ${dayTarget.calories} kcal, ${dayTarget.carbs} g Kohlenhydrate, ${dayTarget.protein} g Protein, ${dayTarget.fat} g Fett.\n` +
                  `Grundlage: ${dayTarget.trainingSummary.replace(/\n/g, " ")}\n`
                : "") +
              "Reicht das für das heutige Training? Falls nicht, formuliere eine kurze Nachricht direkt an den Athleten.",
          },
        ],
      },
    ],
  });

  const text = response.content.find((b) => b.type === "text")?.text ?? "{}";
  let result: { sufficient: boolean; message: string };
  try {
    result = JSON.parse(text);
  } catch {
    // Bezahlt, aber unbrauchbar — nicht erneut versuchen, sonst zahlt jeder
    // weitere Tick bis Mitternacht dasselbe noch einmal.
    return { gesendet: false, grund: "Antwort des Modells nicht lesbar", bezahlt: true };
  }
  const message = result.message?.trim();
  if (result.sufficient || !message)
    return { gesendet: false, grund: "Ernaehrung reicht heute — kein Hinweis noetig", bezahlt: true };

  // Der teure Claude-Aufruf ist bereits erfolgt und bezahlt — Zustellung ist
  // best-effort und darf bei einem Fehler die Funktion NICHT werfen lassen,
  // sonst überspringt der Aufrufer (app/api/cron/nutrition-check)
  // markNutritionCheckSent und derselbe Check wird noch stündlich bis
  // Tagesende erneut abgerechnet (dieselbe Fehlerklasse wie in
  // lib/sync.ts sendPostWorkoutFeedback, dort mit deutlich grösserem Schaden).
  try {
    if (telegramConn?.externalId) await sendTelegramMessage(Number(telegramConn.externalId), message);
    if (whatsappConn?.externalId) await sendWhatsAppMessage(whatsappConn.externalId, message);
    await addCoachMessage(userId, "assistant", message);
  } catch (err) {
    console.error(`Nährstoff-Check: Zustellung fehlgeschlagen für ${userId}:`, err);
  }
  return { gesendet: true, grund: "Hinweis verschickt", bezahlt: true };
}
