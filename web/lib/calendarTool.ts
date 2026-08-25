// Coach-Werkzeug: Termine im Kalender des Athleten anlegen, aendern, loeschen.
//
// Den Schreibweg gab es schon (lib/calendar/write.ts), aber nur als
// automatischen Plan-Spiegel: die naechsten 14 Tage Training wandern in den
// gewaehlten Kalender. Alles andere — "trag mir den Physio-Termin am
// Donnerstag ein", "der Lauftreff faellt aus" — ging nicht.
//
// ── DREI GRENZEN, DIE NICHT VERHANDELBAR SIND ──────────────────────────────
//
// 1. NUR IM AUSDRUECKLICH GESETZTEN SCHREIBZIEL. Es gibt hoechstens eines,
//    und der Athlet setzt es selbst auf /verbindungen. Ohne diese Freigabe
//    passiert gar nichts.
// 2. NUR TERMINE, DIE VON UNS STAMMEN. Erkennbar an der Kennung
//    (COACH_TERMIN_PRAEFIX). Ein fremder Termin wird nie geaendert und nie
//    geloescht — auch dann nicht, wenn das Modell seine Kennung nennt.
//    Geprueft wird gegen die Liste aus dem Kalender selbst, nicht gegen das,
//    was im Aufruf steht.
// 3. NUR CALDAV. Google und Microsoft sind mit reinem Lese-Scope angebunden;
//    ein Schreibrecht dort wuerde den Zustimmungsbildschirm fuer ALLE
//    Athleten aufblaehen, auch fuer die, die gar nicht schreiben lassen
//    wollen.
//
// Der Grund fuer die Strenge: ein Kalender ist oft geteilt. Was hier
// hineingeschrieben wird, sehen unter Umstaenden Kollegen oder die Familie.

import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { caldavLoeschen, caldavSchreiben } from "./calendar/caldav";
import { COACH_TERMIN_PRAEFIX, coachTermine, schreibZiel } from "./calendar/write";
import { getAthleteProfile } from "./repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "./time";

export type CalendarToolInput = {
  action: "list" | "add" | "update" | "delete";
  id?: string;
  titel?: string;
  datum?: string;
  von?: string;
  bis?: string;
  notiz?: string;
  tage?: number;
};

/** Vorgabe-Fenster fuer 'list'. Deckt den Plan-Horizont ab. */
const FENSTER_TAGE = 14;
/** Ohne Endzeit dauert ein Termin eine Stunde — geraten, aber ehrlich benannt. */
const STANDARD_DAUER_MIN = 60;

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const UHRZEIT = /^(\d{1,2}):(\d{2})$/;

export const CALENDAR_TOOL: Anthropic.Tool = {
  name: "manage_calendar",
  description:
    "Kalendertermine anlegen, aendern und loeschen — Termin eintragen, Kalendereintrag, Verabredung, Arzttermin, Physio, Sitzung, blocken, absagen. " +
    "Nur im Schreibkalender des Athleten und nur Termine, die ich selbst angelegt habe. Trainings landen automatisch dort, die gehoeren NICHT hierher.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["list", "add", "update", "delete"] },
      id: { type: "string", description: "Bei 'update'/'delete': die Kennung aus einem vorherigen 'list'." },
      titel: { type: "string", description: "Bei 'add'/'update': was im Kalender stehen soll. Kurz — andere lesen womoeglich mit." },
      datum: { type: "string", description: "YYYY-MM-DD." },
      von: { type: "string", description: "Startzeit HH:MM (Ortszeit). Ohne Angabe wird der Termin ganztaegig." },
      bis: { type: "string", description: "Endzeit HH:MM. Ohne Angabe eine Stunde nach 'von'." },
      notiz: { type: "string", description: "Optionaler Text im Termin." },
      tage: { type: "integer", description: "Bei 'list': wie viele Tage voraus (Vorgabe 14)." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

function minuten(hhmm: string): number | null {
  const m = UHRZEIT.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function alsUhrzeit(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

type Zeitfelder = { startDate: string; startTime: string | null; endDate: string; endTime: string | null };

/** Baut die Zeitfelder — oder sagt, was an der Eingabe nicht stimmt. */
function zeiten(input: CalendarToolInput, datum: string): Zeitfelder | { fehler: string } {
  if (!input.von) {
    // Ganztags-Ende ist EXKLUSIV (RFC 5545) — deshalb der Folgetag. Genau
    // dieser Off-by-one hat in diesem Projekt schon einmal jede Abwesenheit
    // einen Tag zu lang gemacht.
    return { startDate: datum, startTime: null, endDate: shiftIsoDate(datum, 1), endTime: null };
  }
  const start = minuten(input.von);
  if (start === null) return { fehler: `"${input.von}" ist keine Uhrzeit (Format HH:MM).` };
  const ende = input.bis ? minuten(input.bis) : start + STANDARD_DAUER_MIN;
  if (ende === null) return { fehler: `"${input.bis}" ist keine Uhrzeit (Format HH:MM).` };
  if (ende <= start) return { fehler: "Das Ende liegt vor dem Anfang — so wird das kein Termin." };
  // Ueber Mitternacht hinaus laeuft der Termin in den Folgetag.
  const ueberNacht = ende >= 24 * 60;
  return {
    startDate: datum,
    startTime: alsUhrzeit(start),
    endDate: ueberNacht ? shiftIsoDate(datum, 1) : datum,
    endTime: alsUhrzeit(ende),
  };
}

export async function executeCalendarTool(userId: string, input: CalendarToolInput): Promise<string> {
  const ziel = await schreibZiel(userId);
  if ("fehler" in ziel) return ziel.fehler;

  const profil = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));

  try {
    if (input.action === "list") {
      const tage = Math.min(Math.max(input.tage ?? FENSTER_TAGE, 1), 365);
      const meine = await coachTermine(ziel, shiftIsoDate(heute, -1), shiftIsoDate(heute, tage));
      if (meine.length === 0) {
        return `In ${ziel.name} steht in den naechsten ${tage} Tagen kein Termin, den ich angelegt habe. (Was der Athlet selbst eingetragen hat, siehst du im Kalender-Block deines Kontexts.)`;
      }
      return (
        `${meine.length} von mir angelegte Termine in ${ziel.name}:\n` +
        meine.map((t) => `- [${t.uid}] ${t.start}: ${t.titel}`).join("\n")
      );
    }

    if (input.action === "delete" || input.action === "update") {
      if (!input.id) return "Dafuer brauche ich die Kennung des Termins — hol sie dir mit action 'list'.";
      // GEGEN DEN KALENDER PRUEFEN, nicht gegen die Eingabe: eine Kennung im
      // Werkzeug-Aufruf ist Modellausgabe. Sie muss in der Liste UNSERER
      // Termine wirklich vorkommen, sonst wird nichts angefasst.
      const meine = await coachTermine(ziel, shiftIsoDate(heute, -365), shiftIsoDate(heute, 365));
      const treffer = meine.find((t) => t.uid === input.id);
      if (!treffer) {
        return (
          `Den Termin ${input.id} habe ich nicht angelegt — ich fasse ihn nicht an. ` +
          `Fremde Kalendereintraege aendere und loesche ich grundsaetzlich nicht; der Athlet macht das in seinem Kalender selbst.`
        );
      }

      if (input.action === "delete") {
        await caldavLoeschen(ziel.zugang, ziel.kalenderUrl, treffer.uid);
        return `Termin geloescht: "${treffer.titel}" (${treffer.start}) aus ${ziel.name}.`;
      }

      const datum = input.datum ?? treffer.start.slice(0, 10);
      if (!DATUM.test(datum)) return `"${datum}" ist kein Datum (Format YYYY-MM-DD).`;
      const z = zeiten(input, datum);
      if ("fehler" in z) return z.fehler;
      const titel = input.titel?.trim() || treffer.titel;
      await caldavSchreiben(ziel.zugang, ziel.kalenderUrl, {
        uid: treffer.uid,
        ...z,
        titel,
        beschreibung: input.notiz?.trim() || undefined,
      });
      return `Termin geaendert: "${titel}" am ${datum}${z.startTime ? ` um ${z.startTime}` : " (ganztaegig)"} in ${ziel.name}.`;
    }

    const titel = input.titel?.trim();
    if (!titel) return "Ohne Titel lege ich keinen Termin an.";
    const datum = input.datum?.trim();
    if (!datum || !DATUM.test(datum)) return `Fuer den Termin brauche ich ein Datum (YYYY-MM-DD), "${input.datum ?? ""}" ist keins.`;
    const z = zeiten(input, datum);
    if ("fehler" in z) return z.fehler;

    const uid = COACH_TERMIN_PRAEFIX + randomUUID();
    await caldavSchreiben(ziel.zugang, ziel.kalenderUrl, {
      uid,
      ...z,
      titel,
      beschreibung: input.notiz?.trim() || undefined,
    });
    return (
      `Termin eingetragen: "${titel}" am ${datum}${z.startTime ? ` von ${z.startTime} bis ${z.endTime}` : " (ganztaegig)"} in ${ziel.name}.` +
      (input.von ? "" : " Ganztaegig, weil keine Uhrzeit genannt war.")
    );
  } catch (err) {
    // Ein Kalender-Problem darf die Antwort nicht kippen — der Athlet soll
    // erfahren, was schiefging, statt einen Abbruch zu sehen.
    return `Der Kalender hat den Vorgang abgelehnt: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
