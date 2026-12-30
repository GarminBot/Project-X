// «Warum steht da jetzt etwas anderes?» — die Antwort kommt aus dem Aenderungsprotokoll, nicht aus
// dem Modell (R-145, 24.12.2026).
//
// Bis dahin erfand der Coach eine Begruendung: sie klang gut und stimmte nicht, denn geaendert hatte
// ein Nachtlauf, von dem er nichts wusste. Jetzt steht bei einer solchen Frage im Kontext, was
// wann woraus wurde und warum. Steht nichts da, sagt er, dass er es nicht nachvollziehen kann.

import { aenderungInWorten } from "./planMeldung";
import { aenderungenSeit, type PlanAenderung } from "./planProtokoll";
import { verfallAus } from "./reizVerfall";
import { STARTWERTE } from "./startwerte";

const WARUM = /(?<![a-zäöüß])(?:warum|wieso|weshalb|weswegen|wie\s?so|how come|was ist (?:da )?passiert)(?![a-zäöüß])/i;
const GEAENDERT =
  /(?:hast du|wurde|wurden|ist|sind|steht|stehen)[^.!?\n]{0,80}(?:ge(?:ä|ae)ndert|verschoben|gek(?:ü|ue)rzt|gestrichen|ersetzt|weg|raus|anders|umgestellt|umgeplant)(?![a-zäöüß])/i;
const PLAN =
  /(?<![a-zäöüß])(?:plan\w*|einheit\w*|training\w*|lauf\w*|l(?:ä|ae)ufe\w*|long ?run\w*|ride\w*|rad\w*|velo\w*|kraft\w*|intervall\w*|schwelle\w*|ruhetag\w*|test\w*|tempo\w*|pace\w*|watt\w*|puls\w*|min(?:uten)?|km|woche|heute|morgen|(?:mon|diens|donners|frei|sams|sonn)tag\w*|mittwoch\w*)(?![a-zäöüß])/i;

/** Fragt er nach dem Grund fuer etwas im Plan? */
export function fragtWarumZumPlan(text: string): boolean {
  return PLAN.test(text) && (WARUM.test(text) || (GEAENDERT.test(text) && text.includes("?")));
}

const zeit = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const knapp = (t: string): string => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 180 ? `${s.slice(0, 177)}…` : s;
};

/**
 * Bis zum 24.12.2026 stand dieser Satz bei jeder Beschwerden-Sperre, auch wenn er nichts gemeldet
 * hatte (lib/beschwerdenAblauf.ts). Er erklaert nichts, also gibt ihn der Coach auch nicht weiter.
 */
const ALTER_SATZ = "Du hast eine Beschwerde gemeldet. Was sie belastet, fällt vorerst weg.";
const grundVon = (grund: string): string => (grund === ALTER_SATZ ? "eine Sperre wegen seiner Beschwerden. Den genauen Anlass hält das Protokoll nicht fest, er steht beim Block zu den Beschwerden" : grund.replace(/\.$/, ""));

/** Eine Aenderung in einer Zeile: was, wann, warum. null, wenn sich nur Unsichtbares aenderte. */
export function aenderungsZeile(a: Pick<PlanAenderung, "vorher" | "nachher" | "grund" | "createdAt"> & Partial<Pick<PlanAenderung, "konflikt">>): string | null {
  const was =
    aenderungInWorten(a.vorher, a.nachher) ??
    (a.vorher && a.nachher && a.vorher.detail !== a.nachher.detail && a.nachher.sessionTyp !== "ruhe"
      ? `${a.nachher.date}: «${a.nachher.title}», neuer Text: «${knapp(a.nachher.detail ?? "")}» (vorher: «${knapp(a.vorher.detail ?? "")}»)`
      : null);
  // Verfiel dabei ein Reiz, steht der Grund dafuer in derselben Zeile (lib/reizVerfall.ts).
  const verfall = verfallAus(a.konflikt);
  return was ? `${was}. Geändert am ${zeit.format(a.createdAt)}. Grund: ${grundVon(a.grund)}.${verfall ? ` ${verfall}` : ""}` : null;
}

/** Die sichtbaren Aenderungen der letzten Tage, das Neueste zuerst. */
export async function ladeAenderungen(userId: string): Promise<{ datum: string; text: string }[]> {
  const seit = new Date(Date.now() - STARTWERTE.planProtokoll.erklaerenTage * 86_400_000);
  const rows = await aenderungenSeit(userId, seit).catch((err) => {
    console.error(`Planprotokoll ${userId}: nicht lesbar:`, err);
    return [];
  });
  return rows.flatMap((a) => {
    const text = aenderungsZeile(a);
    return text ? [{ datum: a.datum, text }] : [];
  });
}

/** Der Block fuer den Kontext dieses Zuges; "" ohne eine solche Frage. */
export async function planWarumText(userId: string, athletenText: string): Promise<string> {
  if (!fragtWarumZumPlan(athletenText)) return "";
  const zeilen = (await ladeAenderungen(userId)).slice(0, STARTWERTE.planProtokoll.erklaerenZeilen);
  return (
    "## Er fragt nach dem Grund für etwas im Plan\n" +
    (zeilen.length > 0
      ? `Das Änderungsprotokoll der letzten ${STARTWERTE.planProtokoll.erklaerenTage} Tage:\n${zeilen.map((z) => `- ${z.text}`).join("\n")}\n` +
        "Erklär eine frühere Änderung nur daraus. Steht dazu nichts da, sag ehrlich, dass du nicht mehr nachvollziehen kannst, warum es so war, und biete an, es jetzt richtigzustellen."
      : `Das Änderungsprotokoll zeigt in den letzten ${STARTWERTE.planProtokoll.erklaerenTage} Tagen keine Änderung an seinem Plan. Behaupte keine und erfinde keinen Grund. Fragt er, warum etwas früher anders war, sag, dass du es nicht nachvollziehen kannst. Den Sinn einer Einheit darfst du erklären.`)
  );
}
