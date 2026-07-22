// Gibt dem Coach ein echtes Werkzeug an die Hand, den Trainingsplan direkt
// aus dem Gespräch heraus anzupassen — die KI ist damit nicht nur
// Kommentator des generierten Plans, sondern kann ihn aktiv verändern, wenn
// der Athlet etwas Planungsrelevantes mitteilt (Verletzung, Zeitnot, neue
// Wettkampf-Anmeldung, expliziter Wunsch). Von app/api/coach/route.ts und
// lib/chatbot.ts gemeinsam genutzt, damit Web-Chat und Telegram/WhatsApp
// gleich funktionieren.

import type Anthropic from "@anthropic-ai/sdk";
import { addMemoryEntry } from "./repo";
import { regeneratePlanFromFullContext } from "./plan";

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
          "Was der Athlet mitgeteilt hat und wie sich das auf die Planung auswirken soll, in eigenen, vollständigen Worten (wird dauerhaft als Gedächtnis-Eintrag gespeichert).",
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
export async function executePlanTool(userId: string, instruction: string): Promise<string> {
  if (instruction.trim()) {
    await addMemoryEntry(userId, instruction.trim(), "chat");
  }
  try {
    const result = await regeneratePlanFromFullContext(userId, "vom Coach im Gespräch angepasst");
    return result.ok ? "Plan wurde aktualisiert." : `Plan konnte nicht aktualisiert werden: ${result.error}`;
  } catch (err) {
    // Ohne dieses try/catch würde ein unerwarteter Fehler hier die ganze
    // Tool-Use-Schleife (app/api/coach/route.ts, lib/chatbot.ts) crashen,
    // statt dass der Coach dem Athleten sauber mitteilen kann, dass die
    // Planänderung diesmal nicht geklappt hat.
    console.error(`executePlanTool: unerwarteter Fehler für User ${userId}:`, err);
    return `Plan konnte nicht aktualisiert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
