// Schickt EINE Nachricht, wenn lib/alerts.ts einen echten Ausreisser findet.
//
// Die Reihenfolge ist bewusst: erst rechnen (kostenlos), dann entscheiden,
// dann erst das Modell fragen. Ohne Auffälligkeit passiert hier gar nichts —
// keine Tokens, kein Netzwerk. Genau so vom Nutzer gefordert: "einen manuellen
// Check einbauen, welcher stark abweichende Werte erkennt und erst dann eine
// AI-Bot-Nachricht auslöst, damit wir Token sparen können".

import Anthropic from "@anthropic-ai/sdk";
import { detectHealthAlerts, hatAlarm, type HealthAlert } from "./alerts";
import { ensureCoachBrain } from "./brain";
import { buildAthleteContext, COACH_PROACTIVE_MODEL, coachSystemBlocks, HEALTH_CONTEXT_DAYS } from "./coach";
import { getExtendedPlan, getPlanAdherence } from "./plan";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  getConnection,
  getHealthMetrics,
  getMemoryEntries,
  getRaces,
} from "./repo";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { sendWhatsAppMessage } from "./whatsapp";

export type AlertResult =
  | { sent: false; grund: "kein-alarm" | "kein-messenger" | "schon-gesendet" | "kein-key" }
  | { sent: true; alerts: HealthAlert[] }
  | { sent: false; grund: "fehler"; error: string };

// Merkt sich pro Prozess, welcher Alarm schon raus ist. Bewusst KEINE eigene
// Datenbankspalte: die Schlüssel enthalten das Datum, ein Neustart schickt
// höchstens eine Nachricht doppelt, und dafür lohnt keine Migration.
const gesendet = new Set<string>();

export async function checkHealthAlerts(userId: string): Promise<AlertResult> {
  const healthDays = await getHealthMetrics(userId, HEALTH_CONTEXT_DAYS);
  const alerts = detectHealthAlerts(
    healthDays.map((h) => ({ date: h.date, restingHr: h.restingHr, hrv: h.hrv, sleepHours: h.sleepHours })),
  );

  // DER Punkt der ganzen Datei: ohne Alarm endet es hier — kein Modellaufruf.
  if (!hatAlarm(alerts)) return { sent: false, grund: "kein-alarm" };

  const alarme = alerts.filter((a) => a.level === "alarm");
  const schluessel = `${userId}:${alarme.map((a) => a.key).join("|")}`;
  if (gesendet.has(schluessel)) return { sent: false, grund: "schon-gesendet" };

  const [telegramConn, whatsappConn] = await Promise.all([getConnection(userId, "telegram"), getConnection(userId, "whatsapp")]);
  if (!telegramConn?.externalId && !whatsappConn?.externalId) return { sent: false, grund: "kein-messenger" };
  if (!process.env.ANTHROPIC_API_KEY) return { sent: false, grund: "kein-key" };

  gesendet.add(schluessel);

  try {
    const profile = await getAthleteProfile(userId);
    const [activities, races, memory] = await Promise.all([
      getActivities(userId, 200),
      getRaces(userId),
      getMemoryEntries(userId),
    ]);
    const ext = await getExtendedPlan(userId, profile);
    const adherence = await getPlanAdherence(userId, activities);
    const brain = await ensureCoachBrain(userId, profile, memory);

    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_PROACTIVE_MODEL,
      max_tokens: 500,
      system: coachSystemBlocks("\n- Dies ist eine kurze Warnmeldung im Messenger: kein Markdown, keine Ueberschriften."),
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `<athlete_context>\n${buildAthleteContext({
                profile,
                memory,
                activities,
                healthDays,
                races,
                plan: ext.plan,
                roughPlan: ext.roughPlan,
                macroOutlook: ext.macroOutlook,
                planIsCustom: ext.isCustom,
                planSource: ext.source,
                planRoughIsCustom: ext.roughIsCustom,
                planCoverageUntil: ext.customCoverageUntil,
                currentPhase: ext.currentPhase,
                adherence,
                compact: true,
                brain,
              })}\n</athlete_context>`,
              cache_control: { type: "ephemeral" },
            },
            {
              type: "text",
              text:
                `Beim automatischen Abgleich seiner Messwerte ist Folgendes aufgefallen:\n${alarme
                  .map((a) => `- ${a.titel}: ${a.detail}`)
                  .join("\n")}\n\n` +
                "Melde dich kurz von dir aus. Zwei bis vier Sätze: was auffällt, was das für das heute geplante Training bedeutet (Plan-Block im Kontext), und was er jetzt konkret tun soll. " +
                "Keine Diagnose und keine Panik — ein erhöhter Ruhepuls kann von Krankheit, Alkohol, Hitze, Stress oder schlechtem Schlaf kommen. Frag, wie er sich fühlt. " +
                "Kommen mehrere Anzeichen zusammen oder hält es an, empfiehl ärztliche Abklärung.",
            },
          ],
        },
      ],
    });

    const block = response.content.find((b) => b.type === "text");
    const text = block && block.type === "text" ? block.text.trim() : "";
    if (!text) {
      gesendet.delete(schluessel);
      return { sent: false, grund: "fehler", error: "Leere Antwort vom Modell." };
    }

    try {
      await addCoachMessage(userId, "assistant", text);
    } catch (err) {
      console.error(`Alarm-Nachricht: Speichern fehlgeschlagen für ${userId}:`, err);
    }
    try {
      if (telegramConn?.externalId) await sendTelegramMessage(Number(telegramConn.externalId), text);
      if (whatsappConn?.externalId) await sendWhatsAppMessage(whatsappConn.externalId, text);
    } catch (err) {
      console.error(`Alarm-Nachricht: Zustellung fehlgeschlagen für ${userId}:`, err);
    }
    return { sent: true, alerts: alarme };
  } catch (err) {
    gesendet.delete(schluessel);
    return { sent: false, grund: "fehler", error: err instanceof Error ? err.message : String(err) };
  }
}
