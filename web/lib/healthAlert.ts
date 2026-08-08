// Schickt EINE Nachricht, wenn lib/alerts.ts einen echten Ausreisser findet.
//
// Die Reihenfolge ist bewusst: erst rechnen (kostenlos), dann entscheiden,
// dann erst das Modell fragen. Ohne Auffälligkeit passiert hier gar nichts —
// keine Tokens, kein Netzwerk. Genau so vom Nutzer gefordert: "einen manuellen
// Check einbauen, welcher stark abweichende Werte erkennt und erst dann eine
// AI-Bot-Nachricht auslöst, damit wir Token sparen können".

import Anthropic from "@anthropic-ai/sdk";
import { detectHealthAlerts, hatAlarm, type HealthAlert } from "./alerts";
import { ladeEngineSettings } from "./engines/settings";
import { loadAthleteState, type AthleteState } from "./engines/state";
import { COACH_PROACTIVE_MAX_TOKENS, kappeAmSatzende, buildAthleteContext, COACH_PROACTIVE_MODEL, coachSystemBlocks, HEALTH_CONTEXT_DAYS } from "./coach";
import { addCoachMessage, claimNotification, getConnection, getHealthMetrics, releaseNotification } from "./repo";
import { sendMessage as sendTelegramMessage } from "./telegram";
import { sendWhatsAppMessage } from "./whatsapp";

export type AlertResult =
  | { sent: false; grund: "kein-alarm" | "kein-messenger" | "schon-gesendet" | "kein-key" }
  | { sent: true; alerts: HealthAlert[] }
  | { sent: false; grund: "fehler"; error: string };

/**
 * `state` durchreichen, wenn der Aufrufer den Tresor-Zustand ohnehin schon
 * geladen hat (lib/proactive.ts tut das). Spart nicht nur Abfragen: die
 * Alarmliste kommt dann garantiert aus DERSELBEN Rechnung wie die, die auf
 * /admin und in der Decision Engine steht. Vorher wurde sie hier ein zweites
 * Mal erzeugt — mit dem Risiko, dass beide Seiten unterschiedlich urteilen.
 */
export async function checkHealthAlerts(userId: string, state?: AthleteState): Promise<AlertResult> {
  const alerts =
    state?.alerts ??
    (await (async () => {
      const [healthDays, cfg] = await Promise.all([getHealthMetrics(userId, HEALTH_CONTEXT_DAYS), ladeEngineSettings()]);
      return detectHealthAlerts(
        healthDays.map((h) => ({ date: h.date, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, sleepHours: h.sleepHours })),
        cfg,
      );
    })());

  // DER Punkt der ganzen Datei: ohne Alarm endet es hier — kein Modellaufruf.
  if (!hatAlarm(alerts)) return { sent: false, grund: "kein-alarm" };

  const alarme = alerts.filter((a) => a.level === "alarm");
  // ── EIN Alarm pro Tag, nicht einer pro Alarm-KOMBINATION ─────────────────
  //
  // Der Schluessel war vorher die Verkettung aller ausgeloesten Alarme
  // (`alarme.map(a => a.key).join("|")`). Der aendert sich aber im Lauf des
  // Tages: morgens greift nur die HRV-Regel, mittags kommt der Ruhepuls dazu.
  // Jede neue Kombination ist ein neuer Schluessel, gewinnt eine neue
  // Reservierung und erzeugt eine weitere Nachricht — bei zwei Alarmarten also
  // bis zu vier am selben Tag, alle im Kern ueber dasselbe Thema
  // ("dein Ruhepuls ist erhoeht"), jeweils mit einem Detail mehr.
  //
  // Der Tag ist die richtige Einheit: einmal gewarnt ist gewarnt. Alles
  // Weitere steht ohnehin im Morgengruss und im Chat-Kontext.
  const tag = alarme[0]?.key.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? new Date().toISOString().slice(0, 10);
  const schluessel = `tag-${tag}`;

  const [telegramConn, whatsappConn] = await Promise.all([getConnection(userId, "telegram"), getConnection(userId, "whatsapp")]);
  if (!telegramConn?.externalId && !whatsappConn?.externalId) return { sent: false, grund: "kein-messenger" };
  if (!process.env.ANTHROPIC_API_KEY) return { sent: false, grund: "kein-key" };

  // Reservierung in der DATENBANK, nicht im Prozessspeicher.
  //
  // Vorher stand hier ein Set — das sieht nur die eigene Invocation. Live
  // belegt: zwei gleichzeitig laufende Hintergrund-Läufe schickten dieselbe
  // Alarm-Nachricht in DERSELBEN Sekunde (05:04:15), weil keiner der beiden
  // Prozesse vom anderen wusste.
  if (!(await claimNotification(userId, "alert", schluessel))) {
    return { sent: false, grund: "schon-gesendet" };
  }

  try {
    // Ist der Zustand schon geladen, wird er benutzt — sonst nachgeladen.
    const s = state ?? (await loadAthleteState(userId));
    const { profile, activities, races, memory, healthDays } = s;
    const ext = {
      plan: s.plan,
      roughPlan: s.roughPlan,
      macroOutlook: s.macroOutlook,
      isCustom: s.planIsCustom,
      source: s.planSource,
      roughIsCustom: s.planRoughIsCustom,
      customCoverageUntil: s.planCoverageUntil,
      currentPhase: s.currentPhase,
    };
    const adherence = s.adherence;

    const client = new Anthropic();
    const response = await client.messages.create({
      model: COACH_PROACTIVE_MODEL,
      max_tokens: COACH_PROACTIVE_MAX_TOKENS,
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
                "Zahlen als Ziffern (45 bpm), korrekte Gross- und Kleinschreibung, Schweizer Rechtschreibung (ss). " +
                "Kommen mehrere Anzeichen zusammen oder hält es an, empfiehl ärztliche Abklärung.",
            },
          ],
        },
      ],
    });

    const block = response.content.find((b) => b.type === "text");
    let text = block && block.type === "text" ? block.text.trim() : "";
    // Nie einen halben Satz verschicken (stop_reason max_tokens).
    if (response.stop_reason === "max_tokens" && text) {
      console.warn(`Alarm-Nachricht ${userId}: abgeschnitten trotz ${COACH_PROACTIVE_MAX_TOKENS} Tokens — am Satzende gekappt.`);
      text = kappeAmSatzende(text);
    }
    if (!text) {
      // Reservierung BEWUSST NICHT freigeben: der Aufruf ist bereits bezahlt,
      // und eine leere Antwort ist so gut wie nie ein Zufall (in Session 37
      // war es systematisch ein zu knappes max_tokens). Freigeben hiesse, dass
      // jeder Hintergrund-Tick denselben teuren Aufruf mit demselben Ergebnis
      // wiederholt — genau der Kostenlauf, der in Session 19 bei drei anderen
      // Jobs behoben wurde. Hier wurde er beim Aufraeumen uebersehen und ist
      // ausserdem der einzige Aufruf, der bei Misserfolg GAR KEINE Spur in der
      // Datenbank hinterlaesst: kein Alarm-Eintrag, keine Coach-Nachricht,
      // nichts — nur eine Zeile in der Anthropic-Abrechnung.
      console.error(`Alarm-Nachricht ${userId}: leere Antwort (stop_reason ${response.stop_reason}) — Reservierung bleibt, kein zweiter Versuch heute.`);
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
    await releaseNotification(userId, "alert", schluessel);
    return { sent: false, grund: "fehler", error: err instanceof Error ? err.message : String(err) };
  }
}
