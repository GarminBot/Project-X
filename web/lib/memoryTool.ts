// Coach-Werkzeug: Gedächtnis gezielt ergänzen und aufräumen — und den
// Chatverlauf auf Bitte des Athleten löschen.
//
// Schreiben konnte der Coach bisher nur als Nebenwirkung — update_training_plan
// legt seine Instruktion als Eintrag ab. Etwas gezielt merken ("ich arbeite ab
// September Schicht", "Knie ist wieder gut") oder etwas Überholtes entfernen
// ging gar nicht: veraltete Einträge blieben für immer stehen und flossen
// weiter in jede Planung ein. Genau das war mit "alles ändern oder löschen
// oder hinzufügen können" gemeint.
//
// ── WARUM DER CHATVERLAUF HIER MIT DRIN IST ────────────────────────────────
//
// Es sind zwei Speicher, aber eine Frage. Sagt der Athlet "vergiss das", kann
// er den gemerkten Fakt meinen, den Wortwechsel — oder beides. Läge das in
// zwei Werkzeugen, müsste das Modell erst das richtige finden; hier sieht es
// beide Möglichkeiten in einem Blick. (Und ein zurückgehaltenes Werkzeug
// findet es nur über Name und Beschreibung — in Session 43 waren 12 von 24
// Kategorien unauffindbar, weil dort nur der Singular stand.)
//
// GELÖSCHT WIRD, GEÄNDERT NIE. Eine bereits gefallene Aussage umzuschreiben
// wäre Geschichtsfälschung: der Coach könnte eine falsche Auskunft
// nachträglich verschwinden lassen, und niemand würde es merken. Ein Löschen
// ist sichtbar (die Nachricht ist weg), ein Umschreiben nicht. Deshalb gibt es
// hier bewusst kein "edit_chat".
//
// Der Athlet sieht und löscht dieselben Einträge weiterhin selbst auf /profil,
// und "Coach-Wissen löschen & neu starten" räumt dort alles auf einmal ab.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import {
  MEMO_SOURCE,
  addMemoryEntry,
  deleteCoachMessagesByIds,
  deleteMemoryEntry,
  getAthleteProfile,
  getCoachMessageRows,
  getMemoryEntries,
} from "./repo";
import { ortszeitZuDate } from "./scheduleTool";
import { zeitzoneOderZurich } from "./time";

export type MemoryToolInput = {
  action: "add" | "delete" | "list" | "list_chat" | "delete_chat";
  content?: string;
  id?: string;
  match?: string;
  letzte?: number;
  von?: string;
  bis?: string;
};

/**
 * Wie weit zurück der Verlauf überhaupt angeschaut wird.
 *
 * Grosszügiger als das Kontextfenster (4 Tage): der Athlet kann sich auf
 * etwas beziehen, das der Coach selbst gar nicht mehr sieht — "lösch das
 * Gespräch von letzter Woche".
 */
const VERLAUF_TAGE = 30;

/** Obergrenze pro Aufruf. Wer wirklich alles will, hat den Knopf auf /profil. */
const MAX_WORTWECHSEL = 50;

export const MEMORY_TOOL: Anthropic.Tool = {
  name: "manage_memory",
  description:
    "Gedaechtnis und Chatverlauf: etwas dauerhaft merken, Ueberholtes vergessen, Eintraege auflisten — " +
    "und auf ausdrueckliche Bitte Nachrichten/Unterhaltung/Gespraech aus dem Chatverlauf loeschen.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["add", "delete", "list", "list_chat", "delete_chat"],
        description:
          "add/delete/list betreffen das GEDAECHTNIS (dauerhafte Fakten). list_chat/delete_chat betreffen den CHATVERLAUF (was gesagt wurde).",
      },
      content: { type: "string", description: "Bei 'add': der Merksatz, kurz und für sich verständlich." },
      match: {
        type: "string",
        description:
          "Bei 'delete': ein charakteristisches Stück Text aus dem Eintrag, z.B. 'Knieschmerzen'. Passt es auf mehrere, bekommst du sie aufgelistet und fragst nach. Bei 'list' optional als Filter.",
      },
      id: { type: "string", description: "Bei 'delete': alternativ die id, z.B. aus einem vorherigen 'list'." },
      letzte: {
        type: "integer",
        description:
          "Bei 'delete_chat'/'list_chat': die letzten N Wortwechsel. Ein Wortwechsel ist eine Nachricht des Athleten samt allem, was du darauf geantwortet hast — gelöscht wird immer der ganze, nie eine halbe Unterhaltung.",
      },
      von: { type: "string", description: "Bei 'delete_chat'/'list_chat': erster Tag (YYYY-MM-DD, Ortszeit des Athleten)." },
      bis: { type: "string", description: "Bei 'delete_chat'/'list_chat': letzter Tag (YYYY-MM-DD, einschliesslich)." },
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

type Nachricht = { id: string; role: string; content: string; createdAt: Date };

/**
 * Ein Wortwechsel: eine Nachricht des Athleten samt allem, was darauf folgte.
 *
 * DAS IST DIE EINHEIT DES LÖSCHENS, und das hat einen technischen Grund. Die
 * Messages-API verlangt einen strengen Rollenwechsel; zwei gleiche Rollen
 * hintereinander lehnt sie ab. `toAlternatingMessages` (lib/conversation.ts)
 * fängt das ab, aber es ist besser, den Zustand gar nicht erst zu erzeugen:
 * löschte man nur die Frage, bliebe eine Antwort ohne Frage stehen — für den
 * Athleten unverständlich und für den Verlauf eine Stolperstelle.
 *
 * Eine proaktive Nachricht (Morgengruss, Post-Workout) hat gar keine Frage
 * davor. Sie bildet einen eigenen Wortwechsel, sonst wäre sie nicht löschbar.
 */
function wortwechsel(rows: Nachricht[]): { beginn: Date; ids: string[]; frage: string | null; antworten: number }[] {
  const bloecke: { beginn: Date; ids: string[]; frage: string | null; antworten: number }[] = [];
  for (const r of rows) {
    const neuerBlock = r.role === "user" || bloecke.length === 0;
    if (neuerBlock) {
      bloecke.push({
        beginn: r.createdAt,
        ids: [r.id],
        frage: r.role === "user" ? r.content : null,
        antworten: r.role === "user" ? 0 : 1,
      });
      continue;
    }
    const letzter = bloecke[bloecke.length - 1];
    letzter.ids.push(r.id);
    letzter.antworten++;
  }
  return bloecke;
}

function renderWortwechsel(w: { beginn: Date; ids: string[]; frage: string | null; antworten: number }, zone: string): string {
  const zeit = new Intl.DateTimeFormat("de-CH", {
    timeZone: zone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(w.beginn);
  const text = (w.frage ?? "(von dir aus geschrieben)").replace(/\s+/g, " ").trim();
  const anhang = w.antworten > 0 ? ` (+${w.antworten} Antwort${w.antworten > 1 ? "en" : ""})` : "";
  return `- ${zeit}: "${text.slice(0, 90)}${text.length > 90 ? "…" : ""}"${anhang}`;
}

/** Wählt die betroffenen Wortwechsel — oder sagt, warum die Auswahl leer ist. */
function waehle(
  alle: ReturnType<typeof wortwechsel>,
  input: MemoryToolInput,
  zone: string,
): { treffer: ReturnType<typeof wortwechsel> } | { fehler: string } {
  if (input.von || input.bis) {
    const vonD = input.von ? ortszeitZuDate(`${input.von}T00:00`, zone) : null;
    const bisD = input.bis ? ortszeitZuDate(`${input.bis}T23:59`, zone) : null;
    if (input.von && !vonD) return { fehler: `"${input.von}" konnte ich nicht als Datum lesen (Format YYYY-MM-DD).` };
    if (input.bis && !bisD) return { fehler: `"${input.bis}" konnte ich nicht als Datum lesen (Format YYYY-MM-DD).` };
    // Ein Wortwechsel zählt dazu, sobald er IM Zeitraum BEGINNT. Damit bleibt
    // die Einheit erhalten, auch wenn die Antwort erst nach Mitternacht kam.
    return {
      treffer: alle.filter(
        (w) => (!vonD || w.beginn >= vonD) && (!bisD || w.beginn <= bisD),
      ),
    };
  }
  if (input.letzte && input.letzte > 0) {
    return { treffer: alle.slice(-Math.min(input.letzte, MAX_WORTWECHSEL)) };
  }
  return {
    fehler:
      "Sag mir, was weg soll: 'letzte' (die letzten N Wortwechsel) oder 'von'/'bis' (ein Zeitraum). " +
      "Ohne Angabe lösche ich nichts.",
  };
}

export async function executeMemoryTool(userId: string, input: MemoryToolInput): Promise<string> {
  if (input.action === "list_chat" || input.action === "delete_chat") {
    const profile = await getAthleteProfile(userId);
    const zone = zeitzoneOderZurich(profile.timezone);
    const seit = new Date();
    seit.setDate(seit.getDate() - VERLAUF_TAGE);
    const alle = wortwechsel(await getCoachMessageRows(userId, seit));

    if (alle.length === 0) return `Im Chatverlauf der letzten ${VERLAUF_TAGE} Tage steht nichts.`;

    if (input.action === "list_chat") {
      const gewaehlt = waehle(alle, { ...input, letzte: input.letzte ?? 10 }, zone);
      if ("fehler" in gewaehlt) return gewaehlt.fehler;
      if (gewaehlt.treffer.length === 0) return "In dem Zeitraum steht nichts im Verlauf.";
      return (
        `${gewaehlt.treffer.length} Wortwechsel:\n` +
        gewaehlt.treffer.map((w) => renderWortwechsel(w, zone)).join("\n")
      );
    }

    const gewaehlt = waehle(alle, input, zone);
    if ("fehler" in gewaehlt) return gewaehlt.fehler;
    if (gewaehlt.treffer.length === 0) return "Dazu finde ich nichts im Verlauf — nichts gelöscht.";

    const ids = gewaehlt.treffer.flatMap((w) => w.ids);
    const vorschau = gewaehlt.treffer.map((w) => renderWortwechsel(w, zone)).join("\n");
    const weg = await deleteCoachMessagesByIds(userId, ids);
    revalidatePath("/coach");
    return (
      `${weg} Nachricht${weg === 1 ? "" : "en"} aus ${gewaehlt.treffer.length} Wortwechsel gelöscht:\n${vorschau}\n\n` +
      "Das Gedächtnis ist davon unberührt — was du dir dauerhaft gemerkt hast, steht weiter."
    );
  }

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

    // Über Text statt id auflösbar: im Chat sieht der Coach eine nach der
    // Frage AUSGEWÄHLTE Teilmenge des Gedächtnisses (lib/engines/memory.ts),
    // nicht alle Einträge mit ihren ids — eine id-Pflicht hätte das Löschen
    // dort unmöglich gemacht.
    let hit = input.id ? existing.find((e) => e.id === input.id) : undefined;
    if (!hit && input.match) {
      const needle = input.match.toLowerCase().trim();
      const matches = existing.filter((e) => e.content.toLowerCase().includes(needle));
      // Sackgasse vermeiden: bei null Treffern die Einträge gleich mitliefern,
      // statt das Modell mit "nichts gefunden" alleinzulassen. Ein Begriff aus
      // der Auswahl muss im Roheintrag gar nicht wörtlich vorkommen.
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
