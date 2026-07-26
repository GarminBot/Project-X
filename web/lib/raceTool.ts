// Coach-Werkzeug: Wettkämpfe anlegen, ändern, löschen.
//
// WARUM DAS FEHLTE: Der Saisonkalender (A-B-C-Wettkämpfe) ist im Framework
// tief verankert — Tapering, Formaufbau und die Priorisierung ganzer Blöcke
// hängen daran (computeTaper/nextRace in lib/framework.ts). Nur konnte ein
// Wettkampf bis jetzt NIRGENDS eingetragen werden: addRace war toter Code,
// es gab kein Formular und kein Werkzeug. Damit lief die gesamte Tapering-
// Logik seit jeher ins Leere, und der Coach-Kontext meldete dauerhaft "Keine
// Wettkämpfe im Kalender" — auch bei einem Athleten, der auf einen Marathon
// hintrainiert und es im Gespräch erwähnt hat.
//
// Erwähnt der Athlet also einen Termin, soll der Coach ihn hier eintragen,
// statt ihn nur zur Kenntnis zu nehmen.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { SPORTS, type RacePriority, type Sport } from "./framework";
import { addRace, deleteRace, getAthleteProfile, getRaces, updateRace } from "./repo";
import { deferPlanRegeneration } from "./plan";

export type RaceToolInput = {
  action: "add" | "update" | "delete";
  id?: string;
  name?: string;
  date?: string;
  priority?: RacePriority;
  sport?: Sport;
  note?: string;
};

export const RACE_TOOL: Anthropic.Tool = {
  name: "manage_races",
  description:
    "Trägt Wettkämpfe/Termine des Athleten in den Saisonkalender ein, ändert oder löscht sie. " +
    "Rufe das auf, sobald der Athlet einen Wettkampf, ein Rennen oder einen sportlichen Termin erwähnt — auch beiläufig und ohne ausdrückliche Bitte. " +
    "Das ist wichtig, weil daran Tapering, Formaufbau und die Priorisierung ganzer Trainingsblöcke hängen: ein nicht eingetragener Wettkampf existiert für die Planung nicht. " +
    "Priorität A = Saisonhöhepunkt (volles Tapering), B = wichtig (kurzes Tapering), C = Trainingswettkampf (kein Tapering, wird aus dem Training heraus mitgenommen). " +
    "Frage im Zweifel kurz nach der Priorität, wenn der Athlet sie nicht selbst nennt — Datum und Name reichen sonst.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "update", "delete"] },
      id: { type: "string", description: "Nur bei update/delete: die id aus dem Saisonkalender im Kontext." },
      name: { type: "string", description: "Name des Wettkampfs, z.B. 'Zürich Marathon'." },
      date: { type: "string", description: "Datum im Format YYYY-MM-DD." },
      priority: { type: "string", enum: ["A", "B", "C"], description: "A = Saisonhöhepunkt, B = wichtig, C = Trainingswettkampf." },
      sport: { type: "string", enum: SPORTS.map((s) => s.id), description: "Sportart des Wettkampfs. Ohne Angabe die Hauptsportart des Athleten." },
      note: { type: "string", description: "Optional: Distanz, Zielzeit, Ort oder sonstiger Hinweis." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

export async function executeRaceTool(userId: string, input: RaceToolInput): Promise<string> {
  if (input.action === "delete") {
    if (!input.id) return "Zum Löschen brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    const ok = await deleteRace(userId, input.id);
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts gelöscht.";
    revalidatePath("/plan");
    // Ein wegfallender A-Wettkampf ändert die gesamte Blockplanung.
    deferPlanRegeneration(userId, "Wettkampf entfernt", true);
    return "Wettkampf gelöscht. Der Plan wird im Hintergrund entsprechend neu ausgerichtet.";
  }

  if (input.action === "update") {
    if (!input.id) return "Zum Ändern brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
    }
    const ok = await updateRace(userId, input.id, {
      ...(input.name ? { name: input.name } : {}),
      ...(input.date ? { date: input.date } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
      ...(input.sport ? { sport: input.sport } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
    });
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    revalidatePath("/plan");
    deferPlanRegeneration(userId, "Wettkampf geändert", true);
    return "Wettkampf aktualisiert. Der Plan wird im Hintergrund darauf ausgerichtet.";
  }

  // add
  if (!input.name || !input.date) return "Zum Eintragen brauche ich mindestens Name und Datum (YYYY-MM-DD).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }
  const existing = await getRaces(userId);
  const duplicate = existing.find((r) => r.date === input.date && r.name.toLowerCase() === input.name!.toLowerCase());
  if (duplicate) return `"${input.name}" am ${input.date} steht bereits im Kalender (id ${duplicate.id}).`;

  // Sportart nur nachschlagen, wenn das Werkzeug wirklich läuft — günstiger,
  // als sie durch den gesamten Dispatch zu reichen.
  const sport = input.sport ?? (await getAthleteProfile(userId)).sport;
  await addRace(userId, {
    name: input.name,
    date: input.date,
    priority: input.priority ?? "B",
    sport,
    note: input.note,
  });
  revalidatePath("/plan");
  deferPlanRegeneration(userId, `Wettkampf "${input.name}" eingetragen`, true);
  return (
    `"${input.name}" am ${input.date} als ${input.priority ?? "B"}-Wettkampf eingetragen. ` +
    "Der Plan wird im Hintergrund darauf ausgerichtet (Tapering, Blockstruktur)."
  );
}
