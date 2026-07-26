// Coach-Werkzeug: Gedächtnis gezielt ergänzen und aufräumen.
//
// Schreiben konnte der Coach bisher nur als Nebenwirkung — update_training_plan
// legt seine Instruktion als Eintrag ab. Etwas gezielt merken ("ich arbeite ab
// September Schicht", "Knie ist wieder gut") oder etwas Überholtes entfernen
// ging gar nicht: veraltete Einträge blieben für immer stehen und flossen
// weiter in jede Planung ein. Genau das war mit "alles ändern oder löschen
// oder hinzufügen können" gemeint.
//
// Der Athlet sieht und löscht dieselben Einträge weiterhin selbst auf /profil.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { addMemoryEntry, deleteMemoryEntry, getMemoryEntries } from "./repo";

export type MemoryToolInput = { action: "add" | "delete"; content?: string; id?: string; match?: string };

export const MEMORY_TOOL: Anthropic.Tool = {
  name: "manage_memory",
  description:
    "Merkt sich dauerhaft etwas über den Athleten ('add') oder entfernt einen überholten Eintrag ('delete'). " +
    "Nutze 'add' für Dinge, die über dieses Gespräch hinaus gelten: Verletzungen und ihr Verlauf, feste Termine, Vorlieben und Abneigungen, Lebensumstände (Schichtarbeit, Ferien, Umzug), Ausrüstung, Ernährungsbesonderheiten. " +
    "NICHT für Tagesereignisse — ein einzelnes Training gehört in log_training, eine Mahlzeit in log_meal, eine Planänderung in edit_planned_workouts. " +
    "Nutze 'delete', sobald ein Eintrag nachweislich überholt ist (die Verletzung ist ausgeheilt, der Termin vorbei) — veraltete Einträge fliessen sonst weiter in jede Planung ein. " +
    "Formuliere Einträge kurz, in einem Satz, und mit Datum, wenn es zeitlich relevant ist.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "delete"] },
      content: { type: "string", description: "Bei 'add': der Merksatz, kurz und für sich verständlich." },
      match: {
        type: "string",
        description:
          "Bei 'delete': ein charakteristisches Stück Text aus dem Eintrag, z.B. 'Knieschmerzen'. Passt es auf mehrere, bekommst du sie aufgelistet und fragst nach.",
      },
      id: { type: "string", description: "Bei 'delete': alternativ die id, falls sie dir bekannt ist." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

export async function executeMemoryTool(userId: string, input: MemoryToolInput): Promise<string> {
  if (input.action === "delete") {
    const existing = await getMemoryEntries(userId);

    // Über Text statt id auflösbar: im Chat sieht der Coach das verdichtete
    // Gehirn (lib/brain.ts), nicht die Einzeleinträge mit ihren ids — eine
    // id-Pflicht hätte das Löschen dort unmöglich gemacht.
    let hit = input.id ? existing.find((e) => e.id === input.id) : undefined;
    if (!hit && input.match) {
      const needle = input.match.toLowerCase().trim();
      const matches = existing.filter((e) => e.content.toLowerCase().includes(needle));
      if (matches.length === 0) return `Kein Gedächtnis-Eintrag enthält "${input.match}" — nichts gelöscht.`;
      if (matches.length > 1) {
        return (
          `Auf "${input.match}" passen ${matches.length} Einträge — frag den Athleten, welcher weg soll:\n` +
          matches.map((m) => `- [id ${m.id}] ${m.content.slice(0, 80)}`).join("\n")
        );
      }
      hit = matches[0];
    }
    if (!hit) return "Zum Löschen brauche ich entweder eine id oder ein Textstück aus dem Eintrag (match).";

    await deleteMemoryEntry(userId, hit.id);
    revalidatePath("/profil");
    return `Eintrag gelöscht: "${hit.content.slice(0, 60)}${hit.content.length > 60 ? "…" : ""}"`;
  }

  const content = input.content?.trim();
  if (!content) return "Ohne Inhalt kann ich nichts merken.";
  await addMemoryEntry(userId, content, "chat");
  revalidatePath("/profil");
  return `Gemerkt: "${content.slice(0, 80)}${content.length > 80 ? "…" : ""}"`;
}
