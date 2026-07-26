// Gibt dem Coach ein echtes Werkzeug an die Hand, den Trainingsplan direkt
// aus dem Gespräch heraus anzupassen — die KI ist damit nicht nur
// Kommentator des generierten Plans, sondern kann ihn aktiv verändern, wenn
// der Athlet etwas Planungsrelevantes mitteilt (Verletzung, Zeitnot, neue
// Wettkampf-Anmeldung, expliziter Wunsch). Von app/api/coach/route.ts und
// lib/chatbot.ts gemeinsam genutzt, damit Web-Chat und Telegram/WhatsApp
// gleich funktionieren.

import type Anthropic from "@anthropic-ai/sdk";
import { addMemoryEntry } from "./repo";
import { deferPlanRegeneration } from "./plan";

export const PLAN_TOOL: Anthropic.Tool = {
  name: "update_training_plan",
  description:
    "Aktualisiert den Trainingsplan des Athleten in der Datenbank, ausgehend von allem, was du über ihn weisst (Profil, Gedächtnis, Trainings, Gesundheitsdaten, Wettkämpfe) plus dem, was er dir gerade im Gespräch mitgeteilt hat. WICHTIG: Der auf dem Dashboard/unter Trainingsplan angezeigte Plan aktualisiert sich NUR, wenn du dieses Tool aufrufst — es reicht NICHT, im Chat nur zu bestätigen oder zu wiederholen, was der Athlet gesagt hat. Rufe es in JEDEM dieser Fälle auf: der Athlet nennt eine Verletzung/Beschwerde, Zeitmangel oder feste Termine (z.B. Vereinstraining an bestimmten Tagen), eine neue Wettkampf-Anmeldung, seine aktuelle Wochenplanung/Verfügbarkeit, oder einen expliziten Anpassungswunsch — auch wenn er nur informativ klingt (\"ich habe heute Fussballtraining\" IST ein Grund, das Tool aufzurufen, damit der Plan das ab sofort berücksichtigt). Rufe es NICHT auf bei reinen Rückfragen zu bereits Bekanntem (z.B. \"was steht heute an\").",
  input_schema: {
    type: "object",
    properties: {
      instruction: {
        type: "string",
        description:
          "Was der Athlet mitgeteilt hat und wie es die Planung beeinflusst — KURZ, 1-3 Sätze, nur das dauerhaft Merkenswerte. Wird als Gedächtnis-Eintrag gespeichert und bei Überlänge gekürzt; wiederhole nicht den bisherigen Plan oder deine Begründung.",
      },
    },
    required: ["instruction"],
  },
};

// Die Instruktion wird als Gedächtnis-Eintrag gespeichert (nicht nur
// flüchtig verwendet) — was der Athlet im Chat mitteilt, soll genauso
// dauerhaft bekannt bleiben wie Angaben über /profil. Die eigentliche
// Neuplanung nutzt danach wieder den VOLLEN Kontext (nicht nur diese eine
// Instruktion), siehe lib/plan.ts regeneratePlanFromFullContext.
//
// WICHTIG: regeneratePlanFromFullContext (ein weiterer Sonnet-Aufruf mit bis
// zu 16000 Tokens) wird NICHT mehr synchron abgewartet — zusammen mit dem
// ersten (tool-erkennenden) und dem abschliessenden (bestätigenden) Claude-
// Aufruf der Tool-Use-Schleife hat das reale FUNCTION_INVOCATION_TIMEOUT
// ausgelöst (Vercel killt die Function nach maxDuration=60s, siehe
// app/api/coach/route.ts). Die Neuplanung läuft jetzt über Next.js' after()
// im Hintergrund, NACH dem die Chat-Antwort schon beim Athleten ist — die
// sichtbare Antwort besteht nur noch aus einem schnellen, festen Status
// (kein weiterer teurer Claude-Aufruf dafür nötig). Der tatsächliche
// Erfolg/Misserfolg bleibt trotzdem nachvollziehbar über
// athlete_profiles.plan_last_regeneration(_at|_error), sichtbar auf /plan.
export async function executePlanTool(userId: string, instruction: string): Promise<string> {
  if (instruction.trim()) {
    await addMemoryEntry(userId, instruction.trim(), "chat");
  }

  // forcePush=true: der Athlet passt gerade selbst und live im Gespräch an
  // — das zählt als Freigabe für die Uhr, unabhängig von der Auto-Push-
  // Einstellung auf /verbindungen (sagt er z.B. "morgen kein Training",
  // muss die abgesagte Einheit auch wirklich von der Uhr verschwinden,
  // nicht nur aus dem angezeigten Plan).
  deferPlanRegeneration(userId, "vom Coach im Gespräch angepasst", true);

  return "Auftrag angenommen — der Plan wird jetzt im Hintergrund neu erstellt (dauert ca. 30–60 Sekunden) und danach automatisch mit der Uhr abgeglichen (alte Einträge entfernt, neue je nach Eignung gepusht). Der Athlet sieht das Ergebnis (oder eine Fehlermeldung) gleich auf /plan, noch nicht in dieser Antwort.";
}
