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
    "Aktualisiert den Trainingsplan des Athleten in der Datenbank, ausgehend von allem, was du über ihn weisst (Profil, Gedächtnis, Trainings, Gesundheitsdaten, Wettkämpfe) plus dem, was er dir gerade im Gespräch mitgeteilt hat. Rufe dieses Tool aktiv auf, wenn der Athlet etwas mitteilt, das den Plan ändern sollte — z.B. eine Verletzung, Zeitmangel an bestimmten Tagen, eine neue Wettkampf-Anmeldung, oder einen expliziten Wunsch, den Plan anzupassen. Nicht bei rein informativen Fragen aufrufen.",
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
  const result = await regeneratePlanFromFullContext(userId, "vom Coach im Gespräch angepasst");
  return result.ok ? "Plan wurde aktualisiert." : `Plan konnte nicht aktualisiert werden: ${result.error}`;
}
