// Coach-Werkzeug: die eigenen Zeitangaben des Athleten — Arbeit, Termine,
// wiederkehrende Belegung.
//
// WARUM DAS FEHLTE: "Ich arbeite heute bis 17 Uhr, um 18:30 habe ich einen
// Termin" konnte der Coach nur zur Kenntnis nehmen. Es gab keine Zeile, die
// das haelt — hoechstens eine Gedaechtnis-Notiz, also Prosa, die beim Planen
// nicht als belegte Zeit auftauchte und auf der Tagesachse gar nicht. Der
// Coach plante also eine Einheit um 18:00, waehrend der Athlet ihm zwei
// Nachrichten vorher gesagt hatte, dass er dann keine Zeit hat.
//
// Jetzt ist es eine Tabelle (db/schema.ts tagesbloecke), und dieses Werkzeug
// der einzige Schreibweg aus dem Gespraech. Was hier landet, sehen die
// Tagesachse, der Coach-Kontext und die Planung ueber DIESELBE Aufloesung
// (lib/tagesbloecke.ts).
//
// Die Regel, die hier gilt: das Werkzeug SPEICHERT, es plant nicht. Kollidiert
// ein neuer Block mit einer geplanten Einheit, sagt das Ergebnis das — die
// Einheit verschiebt der Coach dann mit edit_planned_workouts, nicht dieses
// Werkzeug im Stillen.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import {
  addTagesblock,
  deleteTagesblock,
  getAthleteProfile,
  getTagesbloecke,
  setzeTagesblockAusnahme,
  updateTagesblock,
} from "./repo";
import {
  WOCHENTAGE,
  istUhrzeit,
  loeseTagesbloecke,
  normalisiereUhrzeit,
  parseWochentage,
  stundeAusUhr,
  wochentageText,
  wochentagIso,
} from "./tagesbloecke";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "./time";

export type DayBlockToolInput = {
  action: "add" | "update" | "delete" | "skip" | "list";
  id?: string;
  title?: string;
  date?: string;
  weekdays?: string[];
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  note?: string;
};

export const DAY_BLOCK_TOOL: Anthropic.Tool = {
  name: "manage_day_blocks",
  description:
    "Eigene Zeitangaben des Athleten speichern: wann er arbeitet, wann er einen Termin hat, wann er keine Zeit hat — " +
    "einmalig (date) oder wiederkehrend (weekdays, z.B. jeden Werktag). Sie gelten als belegt und erscheinen auf der " +
    "Tagesachse und in der Planung. Sagt er 'ich arbeite heute bis 17', 'um 18:30 habe ich einen Termin', 'jeden Werktag bis " +
    "17 Uhr', 'am Freitag den ganzen Tag weg': hier eintragen, nicht nur merken. " +
    "Suchbegriffe: Arbeit, Arbeitszeit, Termin, Termine, keine Zeit, beschaeftigt, belegt, frei ab, Zeitfenster, Tagesplan, " +
    "wiederkehrend, jeden Tag, Werktag, Wochentag, Buero, Schicht, Feierabend, Tagesachse.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["add", "update", "delete", "skip", "list"],
        description:
          "add = neu (einmalig mit date ODER Regel mit weekdays). update = Zeiten/Titel aendern; bei einer Regel MIT date wird " +
          "nur dieser Tag anders (Ausnahme). skip = eine Regel gilt an einem Tag nicht (id + date). delete = Zeile weg " +
          "(bei einer Regel samt Ausnahmen). list = alle mit id.",
      },
      id: { type: "string", description: "Bei update/delete/skip: id aus dem Kontext-Block oder aus list." },
      title: { type: "string", description: "Kurz, wie er es sagt: 'Arbeit', 'Zahnarzt', 'Familie'." },
      date: { type: "string", description: "YYYY-MM-DD in seiner Ortszeit (das heutige Datum steht unter '## Heute')." },
      weekdays: {
        type: "array",
        items: { type: "string" },
        description: "Nur fuer Regeln: ['Mo','Di'], ['werktags'], ['wochenende'], ['täglich']. Nicht zusammen mit date.",
      },
      startTime: { type: "string", description: "HH:MM Ortszeit. Sagt er nur 'bis 17', frag nach dem Beginn oder nimm den ueblichen Arbeitsbeginn und sag es dazu." },
      endTime: { type: "string", description: "HH:MM Ortszeit; 24:00 fuer 'bis Mitternacht'." },
      allDay: { type: "boolean", description: "Ganzer Tag belegt ('am Freitag bin ich weg'). Dann keine Uhrzeiten." },
      note: { type: "string" },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

function tagLabel(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${WOCHENTAGE[wochentagIso(iso) - 1]} ${t}.${m}.`;
}

function istIsoDatum(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [j, m, t] = v.split("-").map(Number);
  const d = new Date(Date.UTC(j, m - 1, t));
  return d.getUTCFullYear() === j && d.getUTCMonth() === m - 1 && d.getUTCDate() === t;
}

/** Zeiten pruefen — Fehlertext oder die normalisierten Werte. */
function pruefeZeiten(
  input: { startTime?: string; endTime?: string; allDay?: boolean },
): { ok: true; startTime: string | null; endTime: string | null; allDay: boolean } | { ok: false; text: string } {
  if (input.allDay) return { ok: true, startTime: null, endTime: null, allDay: true };
  if (!istUhrzeit(input.startTime) || !istUhrzeit(input.endTime)) {
    return { ok: false, text: "Ich brauche startTime und endTime als HH:MM (oder allDay: true fuer den ganzen Tag)." };
  }
  const von = normalisiereUhrzeit(input.startTime);
  const bis = normalisiereUhrzeit(input.endTime);
  if (stundeAusUhr(bis) <= stundeAusUhr(von)) {
    return { ok: false, text: `Das Ende (${bis}) liegt nicht nach dem Beginn (${von}) — nichts gespeichert.` };
  }
  return { ok: true, startTime: von, endTime: bis, allDay: false };
}

function spanne(b: { startTime: string | null; endTime: string | null; allDay: boolean }): string {
  return b.allDay ? "ganztaegig" : `${b.startTime}-${b.endTime}`;
}

/** "STAND JETZT" fuer einen Tag — damit die Antwort den neuen Zustand nennt, nicht den alten aus dem Kontext. */
async function standFuer(userId: string, datum: string): Promise<string> {
  const zeilen = await getTagesbloecke(userId);
  const heute = loeseTagesbloecke(zeilen, datum);
  if (heute.length === 0) return `STAND JETZT ${tagLabel(datum)}: keine eigenen Zeitangaben.`;
  return `STAND JETZT ${tagLabel(datum)}: ${heute
    .map((b) => `${spanne(b)} ${b.title}${b.wiederkehrend ? (b.ausnahme ? " (Ausnahme)" : " (Regel)") : ""}`)
    .join(", ")}.`;
}

const KOLLISIONS_HINWEIS =
  " Pruef den Trainingsplan-Block: liegt an diesem Tag eine geplante Einheit in dieser Zeit, verschieb sie mit " +
  "edit_planned_workouts (startTime setzen) — dieses Werkzeug aendert den Plan nicht.";

export async function executeDayBlockTool(userId: string, input: DayBlockToolInput): Promise<string> {
  const profile = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(profile.timezone));

  if (input.action === "list") {
    const zeilen = await getTagesbloecke(userId);
    const regeln = zeilen.filter((z) => !z.date && z.weekdays && z.weekdays.length > 0);
    const einmalig = zeilen.filter((z) => z.date && !z.regelId && z.date >= heute).sort((a, b) => a.date!.localeCompare(b.date!));
    const ausnahmen = zeilen.filter((z) => z.date && z.regelId && z.date >= heute).sort((a, b) => a.date!.localeCompare(b.date!));
    if (regeln.length + einmalig.length + ausnahmen.length === 0) return "Keine eigenen Zeitangaben hinterlegt.";
    const teile: string[] = [];
    if (regeln.length) {
      teile.push(
        `Regeln:\n${regeln.map((r) => `- ${r.title}, ${wochentageText(r.weekdays ?? [])}, ${spanne(r)} [id ${r.id}]`).join("\n")}`,
      );
    }
    if (einmalig.length) {
      teile.push(
        `Einmalig (ab heute):\n${einmalig.map((e) => `- ${tagLabel(e.date!)} ${spanne(e)} ${e.title} [id ${e.id}]`).join("\n")}`,
      );
    }
    if (ausnahmen.length) {
      teile.push(
        `Ausnahmen von Regeln:\n${ausnahmen
          .map((a) => `- ${tagLabel(a.date!)}: ${a.entfaellt ? "entfaellt" : `${spanne(a)} ${a.title}`} [id ${a.id}, Regel ${a.regelId}]`)
          .join("\n")}`,
      );
    }
    return teile.join("\n");
  }

  if (input.action === "delete") {
    if (!input.id) return "Zum Loeschen brauche ich die id (steht im Kontext-Block oder ueber list).";
    const ok = await deleteTagesblock(userId, input.id);
    if (!ok) return "Keine Zeitangabe mit dieser id gefunden — nichts geloescht.";
    revalidatePath("/");
    return "Geloescht. Eine Regel nimmt ihre Ausnahmen mit; die Tagesachse zeigt es sofort.";
  }

  if (input.action === "skip") {
    if (!input.id || !istIsoDatum(input.date)) return "skip braucht die id der Regel und das Datum (YYYY-MM-DD), an dem sie nicht gilt.";
    const row = await setzeTagesblockAusnahme(userId, input.id, input.date, { entfaellt: true });
    if (!row) return "Das ist keine Regel (oder nicht seine) — fuer einen einmaligen Block nimm delete.";
    revalidatePath("/");
    return `Am ${tagLabel(input.date)} gilt die Regel nicht. ${await standFuer(userId, input.date)}`;
  }

  if (input.action === "update") {
    if (!input.id) return "Zum Aendern brauche ich die id.";
    const zeilen = await getTagesbloecke(userId);
    const zeile = zeilen.find((z) => z.id === input.id);
    if (!zeile) return "Keine Zeitangabe mit dieser id gefunden.";
    const istRegel = !zeile.date && !!zeile.weekdays?.length;

    // Kommen Uhrzeiten, ist der Block nicht mehr ganztaegig — sonst verwarf
    // "der Termin ist doch nur 14-16 Uhr" die Zeiten still und meldete
    // trotzdem "Geaendert".
    const zeitenGenannt = input.startTime !== undefined || input.endTime !== undefined;
    const allDaySoll = input.allDay ?? (zeitenGenannt ? false : zeile.allDay);

    // Eine AUSNAHME-Zeile aendern heisst: die Ausnahme neu setzen. Dann faellt
    // auch ein "entfaellt" weg ("am Montag arbeite ich doch, nur bis 12"),
    // und ein Datumswechsel erzeugt keine zweite Ausnahme fuer denselben Tag.
    const istAusnahme = !!zeile.regelId && !!zeile.date;
    if (istAusnahme || (istRegel && input.date)) {
      const regelId = istAusnahme ? (zeile.regelId as string) : zeile.id;
      const datum = input.date ?? (zeile.date as string);
      if (!istIsoDatum(datum)) return "date muss YYYY-MM-DD sein.";
      const regel = istAusnahme ? zeilen.find((z) => z.id === regelId) : zeile;
      if (!regel) return "Die Regel zu dieser Ausnahme gibt es nicht mehr.";
      // Eine Ausnahme an einem Tag, den die Regel gar nicht abdeckt, gaelte
      // nie — "am Samstag arbeite ich ausnahmsweise" braucht einen eigenen
      // einmaligen Block.
      if (!regel.weekdays?.includes(wochentagIso(datum))) {
        return `Die Regel gilt am ${tagLabel(datum)} nicht — trag dafuer einen einmaligen Block mit add (date) ein.`;
      }
      const basis = istAusnahme && !zeile.entfaellt ? zeile : regel;
      const zeiten =
        zeitenGenannt || input.allDay !== undefined
          ? pruefeZeiten({
              startTime: input.startTime ?? basis.startTime ?? undefined,
              endTime: input.endTime ?? basis.endTime ?? undefined,
              allDay: allDaySoll,
            })
          : ({ ok: true, startTime: basis.startTime, endTime: basis.endTime, allDay: basis.allDay } as const);
      if (!zeiten.ok) return zeiten.text;
      const row = await setzeTagesblockAusnahme(userId, regelId, datum, {
        title: input.title?.trim() || (istAusnahme ? zeile.title : undefined),
        startTime: zeiten.startTime,
        endTime: zeiten.endTime,
        allDay: zeiten.allDay,
      });
      if (!row) return "Ausnahme konnte nicht gesetzt werden.";
      revalidatePath("/");
      return `Ausnahme gesetzt: am ${tagLabel(datum)} ${spanne(row)} ${row.title}. Die Regel selbst bleibt. ${await standFuer(userId, datum)}${KOLLISIONS_HINWEIS}`;
    }

    const werte: Parameters<typeof updateTagesblock>[2] = {};
    if (input.title !== undefined) {
      if (!input.title.trim()) return "Ein leerer Titel geht nicht.";
      werte.title = input.title.trim();
    }
    if (input.note !== undefined) werte.note = input.note.trim() || null;
    if (input.weekdays !== undefined) {
      if (!istRegel) return "weekdays gibt es nur bei einer Regel — fuer einen einmaligen Block lege eine neue Regel mit add an.";
      const wd = parseWochentage(input.weekdays);
      if (!wd) return "Die Wochentage habe ich nicht verstanden. Moeglich: Mo Di Mi Do Fr Sa So, werktags, wochenende, täglich.";
      werte.weekdays = wd;
    }
    if (input.date !== undefined) {
      if (!istIsoDatum(input.date)) return "date muss YYYY-MM-DD sein.";
      werte.date = input.date;
    }
    if (zeitenGenannt || input.allDay !== undefined) {
      const zeiten = pruefeZeiten({
        startTime: input.startTime ?? zeile.startTime ?? undefined,
        endTime: input.endTime ?? zeile.endTime ?? undefined,
        allDay: allDaySoll,
      });
      if (!zeiten.ok) return zeiten.text;
      werte.startTime = zeiten.startTime;
      werte.endTime = zeiten.endTime;
      werte.allDay = zeiten.allDay;
    }
    if (Object.keys(werte).length === 0) return "Nichts zu aendern angegeben.";
    const row = await updateTagesblock(userId, zeile.id, werte);
    if (!row) return "Aendern fehlgeschlagen.";
    revalidatePath("/");
    const wann = row.date ? tagLabel(row.date) : wochentageText(row.weekdays ?? []);
    return `Geaendert: ${row.title}, ${wann}, ${spanne(row)}.${row.date ? ` ${await standFuer(userId, row.date)}` : ""}${KOLLISIONS_HINWEIS}`;
  }

  // ── add ──────────────────────────────────────────────────────────────────
  const title = input.title?.trim();
  if (!title) return "Ich brauche einen Titel (z.B. 'Arbeit', 'Termin').";
  const hatDatum = input.date !== undefined && input.date !== "";
  const hatWochentage = Array.isArray(input.weekdays) && input.weekdays.length > 0;
  if (hatDatum === hatWochentage) {
    return "Entweder date (einmalig) ODER weekdays (Regel) — genau eines von beiden.";
  }
  const zeiten = pruefeZeiten(input);
  if (!zeiten.ok) return zeiten.text;

  if (hatDatum) {
    if (!istIsoDatum(input.date)) return "date muss YYYY-MM-DD sein.";
    // Vergangenes hat keinen Nutzen mehr: weder Achse noch Planung schauen
    // zurueck. Gestern eingetragen waere nur eine Zeile, die nie jemand liest.
    if (input.date < shiftIsoDate(heute, -1)) return `${tagLabel(input.date)} liegt in der Vergangenheit — nicht eingetragen.`;
    const row = await addTagesblock(userId, {
      title,
      date: input.date,
      startTime: zeiten.startTime,
      endTime: zeiten.endTime,
      allDay: zeiten.allDay,
      note: input.note?.trim() || null,
    });
    revalidatePath("/");
    return `Eingetragen: ${tagLabel(row.date!)} ${spanne(row)} ${row.title} [id ${row.id}]. ${await standFuer(userId, row.date!)}${KOLLISIONS_HINWEIS}`;
  }

  const wd = parseWochentage(input.weekdays);
  if (!wd) return "Die Wochentage habe ich nicht verstanden. Moeglich: Mo Di Mi Do Fr Sa So, werktags, wochenende, täglich.";
  const row = await addTagesblock(userId, {
    title,
    weekdays: wd,
    startTime: zeiten.startTime,
    endTime: zeiten.endTime,
    allDay: zeiten.allDay,
    note: input.note?.trim() || null,
  });
  revalidatePath("/");
  return `Regel eingetragen: ${row.title}, ${wochentageText(wd)}, ${spanne(row)} [id ${row.id}]. Gilt ab sofort in jeder Woche; einzelne Tage mit skip oder update+date abweichen lassen. ${await standFuer(userId, heute)}${KOLLISIONS_HINWEIS}`;
}
