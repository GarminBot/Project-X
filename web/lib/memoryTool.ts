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
import { MEMO_SOURCE, addMemoryEntry, deleteMemoryEntry, getMemoryEntries } from "./repo";

export type MemoryToolInput = { action: "add" | "delete" | "list"; content?: string; id?: string; match?: string };

export const MEMORY_TOOL: Anthropic.Tool = {
  name: "manage_memory",
  description:
    "Merkt sich dauerhaft etwas über den Athleten ('add'), entfernt einen überholten Eintrag ('delete') oder zeigt dir, was gespeichert ist ('list'). " +
    "Nutze 'add' für Dinge, die über dieses Gespräch hinaus gelten: Verletzungen und ihr Verlauf, feste Termine, Vorlieben und Abneigungen, Lebensumstände (Schichtarbeit, Ferien, Umzug), Ausrüstung, Ernährungsbesonderheiten. " +
    "NICHT für Tagesereignisse — ein einzelnes Training gehört in log_training, eine Mahlzeit in log_meal, eine Planänderung in edit_planned_workouts. " +
    "Nutze 'delete', sobald ein Eintrag nachweislich überholt ist (die Verletzung ist ausgeheilt, der Termin vorbei) — veraltete Einträge fliessen sonst weiter in jede Planung ein. " +
    "Nutze 'list', wenn ein 'delete' nichts gefunden hat oder du unsicher bist, wie ein Eintrag genau formuliert ist: du siehst im Gespräch nur eine verdichtete Zusammenfassung, nicht den Wortlaut. Erst auflisten, dann gezielt per id löschen — nicht raten und nicht den Athleten fragen, was du selbst nachsehen kannst. " +
    "Formuliere Einträge kurz, in einem Satz, und mit Datum, wenn es zeitlich relevant ist.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "delete", "list"] },
      content: { type: "string", description: "Bei 'add': der Merksatz, kurz und für sich verständlich." },
      match: {
        type: "string",
        description:
          "Bei 'delete': ein charakteristisches Stück Text aus dem Eintrag, z.B. 'Knieschmerzen'. Passt es auf mehrere, bekommst du sie aufgelistet und fragst nach. Bei 'list' optional als Filter.",
      },
      id: { type: "string", description: "Bei 'delete': alternativ die id, z.B. aus einem vorherigen 'list'." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

// Ein Roheintrag kann lang sein (PDF-Extrakt); für die Übersicht reicht der
// Anfang, die id ist das, was der Coach zum Löschen wirklich braucht.
function renderEntry(e: { id: string; source: string; content: string }): string {
  const text = e.content.replace(/\s+/g, " ").trim();
  return `- [id ${e.id} · ${e.source}] ${text.slice(0, 120)}${text.length > 120 ? "…" : ""}`;
}

export async function executeMemoryTool(userId: string, input: MemoryToolInput): Promise<string> {
  if (input.action === "list") {
    const existing = await getMemoryEntries(userId);
    const needle = input.match?.toLowerCase().trim();
    const shown = needle ? existing.filter((e) => e.content.toLowerCase().includes(needle)) : existing;
    if (shown.length === 0) {
      return needle
        ? `Kein Gedächtnis-Eintrag enthält "${input.match}". Insgesamt sind ${existing.length} Einträge gespeichert.`
        : "Das Gedächtnis ist leer.";
    }
    return `${shown.length} Gedächtnis-Eintrag/-Einträge:\n${shown.map(renderEntry).join("\n")}`;
  }

  if (input.action === "delete") {
    const existing = await getMemoryEntries(userId);

    // Über Text statt id auflösbar: im Chat sieht der Coach das verdichtete
    // Gehirn (lib/brain.ts), nicht die Einzeleinträge mit ihren ids — eine
    // id-Pflicht hätte das Löschen dort unmöglich gemacht.
    let hit = input.id ? existing.find((e) => e.id === input.id) : undefined;
    if (!hit && input.match) {
      const needle = input.match.toLowerCase().trim();
      const matches = existing.filter((e) => e.content.toLowerCase().includes(needle));
      // Sackgasse vermeiden: bei null Treffern die Einträge gleich mitliefern,
      // statt das Modell mit "nichts gefunden" alleinzulassen. Es sieht im
      // Gespräch nur das verdichtete Gehirn — ein Begriff von dort muss im
      // Roheintrag gar nicht wörtlich vorkommen.
      if (matches.length === 0) {
        const liste = existing.length > 0 ? `\nGespeichert ist:\n${existing.map(renderEntry).join("\n")}` : "";
        return `Kein Gedächtnis-Eintrag enthält "${input.match}" — nichts gelöscht.${liste}`;
      }
      if (matches.length > 1) {
        return (
          `Auf "${input.match}" passen ${matches.length} Einträge — frag den Athleten, welcher weg soll:\n` +
          matches.map(renderEntry).join("\n")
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
  // MEMO_SOURCE statt "chat": ein ausdrücklich gemerkter Fakt darf nicht in
  // derselben 25er-Quote landen wie jede Routine-Planinstruktion und dort
  // still verdrängt werden (siehe lib/repo.ts addMemoryEntry).
  await addMemoryEntry(userId, content, MEMO_SOURCE);
  revalidatePath("/profil");
  return `Gemerkt: "${content.slice(0, 80)}${content.length > 80 ? "…" : ""}"`;
}
