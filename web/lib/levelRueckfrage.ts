// Das Level eines Athleten aendert sich nur mit seiner Antwort.
//
// ── DER ANLASS (Analyse aller Konten, 15.11.2026; Entscheid 17.11.2026 ueber die Koordination) ─
// Ein Laeufer steht seit der Einrichtung als Einsteiger da, mit zwoelf Jahren regelmaessigem
// Training im Profil. Die Stufe entscheidet ueber Fundamentphase, Zyklus, Tests und die Zahl
// der harten Einheiten (lib/levelRule.ts). Entscheid: nie still umstellen. Ein Einsteiger mit
// mehreren Trainingsjahren bekommt EINMAL eine Rueckfrage, und umgestellt wird nur mit seiner
// Antwort.
//
// ── WIE ──────────────────────────────────────────────────────────────────────
//   - Die Rueckfrage ist ein fester Text ohne Modell (`levelFrageText`), aus dem Planlauf
//     (`pflegeLevelFrage`), einmal je Konto (sent_notifications, Art "level-frage"), nur
//     tagsueber und nur, wenn proaktiv gemeldet werden darf. Mit zwei Antwort-Knoepfen.
//   - Die Antwort beantwortet der Coach im Chat; das Werkzeug stellt das Level nur um, wenn
//     der Athlet im selben Zug eine Stufe nennt oder einer Frage zustimmt, die sie nennt
//     (`levelZugestimmt`, geprueft in dispatchCoachTool). Eine ungefragte Nachricht hat keinen
//     Athletentext und stellt deshalb nie um.

import type { Level } from "./framework";

/** Ab so vielen Jahren regelmaessigem Training passt "Einsteiger" vielleicht nicht ("mehrere"). */
export const LEVEL_FRAGE_AB_JAHREN = 2;

export const LEVEL_FRAGE = { kind: "level-frage", dedupKey: "einsteiger" } as const;

export function levelFrageFaellig(p: { level: string | null | undefined; trainingAgeYears: number | null | undefined; setupCompletedAt: Date | string | null | undefined }): boolean {
  return p.setupCompletedAt != null && p.level === "einsteiger" && p.trainingAgeYears != null && p.trainingAgeYears >= LEVEL_FRAGE_AB_JAHREN;
}

export const LEVEL_FRAGE_ANTWORTEN = ["Amateur passt besser", "Einsteiger passt"] as const;

/** Die Rueckfrage, fest formuliert. */
export function levelFrageText(vorname: string | null, jahre: number): string {
  const anrede = vorname ? `${vorname}, kurze Frage zu deiner Einstufung: ` : "Kurze Frage zu deiner Einstufung: ";
  return (
    `${anrede}Du bist bei mir als Einsteiger eingetragen, trainierst aber seit ${jahre} Jahren regelmässig. ` +
    "Als Einsteiger plane ich vorsichtiger: zuerst eine Grundlagenphase mit wenig Intensität. " +
    "Als Amateur plane ich mit regelmässigen harten Einheiten und Leistungstests.\n\n" +
    "Was passt besser zu dir? Ich stelle nichts um, bevor du antwortest.\n\n" +
    `[[antworten: ${LEVEL_FRAGE_ANTWORTEN.join("|")}]]`
  );
}

const JA = /^\s*(?:ja|jo|jap|jep|gern|gerne|passt|genau|ok|okay|einverstanden|stimmt|klar|mach(?: das| es)?|bitte)(?![a-zäöüß])/i;
const NEIN = /(?<![a-zäöüß])(?:nein|nicht|lieber nicht|lass)(?![a-zäöüß])/i;
const LABEL: Record<Level, RegExp> = {
  einsteiger: /einsteiger|anf(?:ä|ae)nger|neuling/i,
  amateur: /amateur|fortgeschritten/i,
  elite: /elite/i,
};
/** «kein Anfaenger», «nicht mehr Einsteiger»: das meint die Stufe darueber. */
const KEIN_EINSTEIGER = /(?:kein|keine|keiner|nicht)\s+(?:mehr\s+)?(?:ein\s+|eine\s+)?(?:einsteiger|anf(?:ä|ae)nger|neuling)/i;

/**
 * Darf das Werkzeug das Level auf `ziel` stellen? Ja, wenn der Athlet in DIESEM Zug selbst
 * genau diese Stufe nennt («Amateur passt besser», «ich bin kein Anfaenger» fuer Amateur),
 * oder wenn er einer Frage des Coachs zustimmt, die genau diese Stufe nennt («Soll ich dich
 * als Amateur fuehren?» — «Ja»). «Einsteiger passt» erlaubt also nie Amateur. Ohne
 * Athletentext (eine ungefragte Nachricht) nie.
 */
export function levelZugestimmt(athletenText: string, vorigeCoachNachricht: string | null | undefined, ziel: Level): boolean {
  const t = (athletenText ?? "").trim();
  if (!t) return false;
  const keinEinsteiger = KEIN_EINSTEIGER.test(t);
  if (ziel === "einsteiger") {
    if (keinEinsteiger) return false;
    if (LABEL.einsteiger.test(t)) return true;
  } else if (LABEL[ziel].test(t) || (ziel === "amateur" && keinEinsteiger)) {
    return true;
  }
  return JA.test(t) && !NEIN.test(t) && LABEL[ziel].test(vorigeCoachNachricht ?? "");
}

export function levelAbgelehnt(ziel: string): string {
  return (
    `Level NICHT umgestellt (auf «${ziel}»): das Level änderst du nur, wenn der Athlet in diesem Zug selbst eine Stufe nennt ` +
    "oder deiner Frage zustimmt, die sie nennt. Frag ihn, bevor du es noch einmal setzt."
  );
}
