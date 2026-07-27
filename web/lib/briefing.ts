// Morgen-Briefing: eigener, schlanker Generator statt des vollen
// Chat-Pfads (askCoach).
//
// WARUM EIGENER PFAD: Bisher rief der Cron askCoach() auf — also den
// kompletten Chat inklusive aller sechs Tools und Tool-Use-Schleife (bis zu
// drei Modellrunden). Zusammen mit einem vorgeschalteten Geräte-Sync PRO
// NUTZER lief das in einer einzigen 60-Sekunden-Function für ALLE Nutzer
// nacheinander. Live beobachtet: der erste Nutzer bekam sein Briefing, der
// zweite nicht — dessen Durchlauf wurde vom Vercel-Timeout hart abgebrochen,
// ohne Fehlermeldung (dieselbe Fehlerklasse wie bei der Plan-Regenerierung,
// siehe lib/plan.ts). Ein Briefing braucht keine Tools: es ist eine einzige
// Textgenerierung aus vorhandenen Daten. Genau das macht diese Datei — ohne
// Tools, mit kompaktem Kontext und auf dem günstigen Hintergrund-Modell.

import Anthropic from "@anthropic-ai/sdk";
import { ensureCoachBrain } from "./brain";
import { buildAthleteContext, COACH_BACKGROUND_MODEL, coachSystemPrompt, HEALTH_CONTEXT_DAYS } from "./coach";
import { getExtendedPlan, getPlanAdherence } from "./plan";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  getConnection,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  markMorningBriefingSent,
} from "./repo";
import { todayRangeZurich } from "./time";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { getWeather, weatherToText } from "./weather";
import { sendWhatsAppMessage } from "./whatsapp";

const BRIEFING_INSTRUCTION =
  "Schreibe das Morgen-Briefing für heute: gestriges Training kurz einordnen, heutige Trainingsempfehlung aus dem Plan, Wetter berücksichtigen, anstehende Termine/Wettkämpfe nur falls relevant. Beziehe Schlaf und Erholung von heute Nacht mit ein, wenn Daten vorliegen. " +
  "Prüfe vor der Empfehlung die Form im Trainingslast-Block: ist er stark ermüdet (TSB unter -30) oder hat er gestern eine lange/harte Einheit absolviert, empfiehl heute nicht stur die geplante harte Einheit, sondern sprich die Ermüdung an und schlag vor, sie zu verschieben oder zu verkürzen. " +
  "Maximal 5 Sätze, Messenger-Stil, wie ein Mensch geschrieben, kein Markdown, keine Rückfrage.";

export type BriefingResult = { ok: true } | { ok: false; error: string };

// Erzeugt das Briefing, markiert es SOFORT nach dem bezahlten Modellaufruf
// als gesendet und stellt es danach best-effort zu — ein Zustellungsfehler
// darf nie einen erneuten (kostenpflichtigen) Versuch beim nächsten Cron-Tick
// auslösen (siehe dieselbe Reihenfolge in lib/sync.ts und lib/nutrition.ts).
export async function sendMorningBriefing(userId: string, todayIso: string): Promise<BriefingResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };

  const [telegramConn, whatsappConn] = await Promise.all([getConnection(userId, "telegram"), getConnection(userId, "whatsapp")]);
  if (!telegramConn?.externalId && !whatsappConn?.externalId) {
    return { ok: false, error: "Kein Messenger verbunden." };
  }

  const profile = await getAthleteProfile(userId);
  const [activities, healthDays, races, memory] = await Promise.all([
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
  ]);
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil } = await getExtendedPlan(userId, profile);
  const adherence = await getPlanAdherence(userId, activities);
  const brain = await ensureCoachBrain(userId, profile, memory);
  // Ohne mealsToday behauptet der Kontext-Block "Heute noch nichts erfasst",
  // obwohl Mahlzeiten vorliegen — im Morgen-Briefing meist harmlos, aber es
  // soll nicht falsch dastehen.
  const mealRange = todayRangeZurich();
  const mealsToday = await getMealsForDay(userId, mealRange.start, mealRange.end);
  const weather = weatherToText(await getWeather(profile.city));

  let text = "";
  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_BACKGROUND_MODEL,
      max_tokens: 400,
      system: [
        {
          type: "text",
          text: coachSystemPrompt + "\n- Dies ist eine proaktive Morgennachricht: kurz, konkret, kein Markdown.",
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `<athlete_context>\n${buildAthleteContext({ profile, memory, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, adherence, weather, compact: true, brain, mealsToday })}\n</athlete_context>`,
              cache_control: { type: "ephemeral" },
            },
            { type: "text", text: BRIEFING_INSTRUCTION },
          ],
        },
      ],
    });
    const block = response.content.find((b) => b.type === "text");
    text = block && block.type === "text" ? block.text.trim() : "";
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler beim Briefing-Aufruf." };
  }
  if (!text) return { ok: false, error: "Leere Antwort vom Modell." };

  await markMorningBriefingSent(userId, todayIso);

  try {
    await addCoachMessage(userId, "assistant", text);
  } catch (err) {
    console.error(`Morgen-Briefing: Speichern im Verlauf fehlgeschlagen für ${userId}:`, err);
  }
  try {
    if (telegramConn?.externalId) await sendTelegramMessage(Number(telegramConn.externalId), text);
    if (whatsappConn?.externalId) await sendWhatsAppMessage(whatsappConn.externalId, text);
  } catch (err) {
    console.error(`Morgen-Briefing: Zustellung fehlgeschlagen für ${userId}:`, err);
  }
  return { ok: true };
}
