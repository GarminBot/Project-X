// Was die Antwort ueber Plan und Uhr sagt, muss dort stehen (R-145, 24.12.2026).
//
// ── DIE FAELLE ─────────────────────────────────────────────────────────────
// 1. «Liegt auf der Uhr»: gesendet war nichts.
// 2. «Morgen stehen 60 Min im Plan»: dort standen 40. «Heute ist Ruhetag»: dort stand ein Lauf.
// 3. «Das war schon so drin»: das Aenderungsprotokoll zeigt, dass es am Vortag anders war.
//
// Gelesen wird NACH den Werkzeugen dieses Zuges, also der Stand, den der Athlet gleich sieht.
//
// ── IM ZWEIFEL NICHTS MELDEN ───────────────────────────────────────────────
// Nur mit einem Tag im selben Satzteil, nur genau einer Dauer, nie bei Verneinung, Bedingung oder
// Vergangenheit. Rein, ohne Datenbank.

import { shiftIsoDate, weekdayShortZurich } from "../time";
import { uhrAbweichung } from "../uhr/zuruecklesen";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";
import { istAblehnung, type WerkzeugErgebnis } from "./speicherBehauptung";

export type PlanStand = {
  heute: string;
  /** Der Plan ab heute. */
  tage: readonly { date: string; title: string; detail?: string | null; sessionTyp?: string | null; durationMin?: number | null; watchStatus?: string | null; watchPushError?: string | null }[];
  /** Was sich in den letzten Tagen geaendert hat (lib/planProtokoll.ts), ohne neu angelegte Tage. */
  aenderungen: readonly { datum: string; text: string }[];
};

const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const TAG = new RegExp(`\\b(heute|uebermorgen|morgen|(?:${WOCHENTAGE.join("|")})(?=(?:morgen|frueh|vormittag|mittag|nachmittag|abend|nacht)?\\b))`, "g");

/** Die Tage, die ein Satzteil nennt, ab heute gerechnet. «Heute Morgen» ist heute, nicht morgen. */
function tageIm(t: string, heute: string): string[] {
  const out = new Set<string>();
  for (const [wort] of t.replace(/\b(heute|mittwoch|\w+tag) (?:am )?(?:morgen|frueh)\b/g, "$1").replace(/\b(?:am|jeden|guten) morgen\b|\bmorgens\b/g, "").matchAll(TAG)) {
    if (wort === "heute") out.add(heute);
    else if (wort === "morgen") out.add(shiftIsoDate(heute, 1));
    else if (wort === "uebermorgen") out.add(shiftIsoDate(heute, 2));
    else {
      const w = WOCHENTAGE.indexOf(wort);
      for (let i = 0; i < 7; i++) if (new Date(`${shiftIsoDate(heute, i)}T12:00:00Z`).getUTCDay() === w) out.add(shiftIsoDate(heute, i));
    }
  }
  return [...out];
}

const AUF_UHR = /\b(?:liegt|liegen|ist|sind|steht|stehen)\b(?: [^\s.!?]+){0,8} auf (?:der|deiner) uhr\b/;
const IM_PLAN = /\b(?:steht|stehen)\b[^.!?]{0,80}\bim plan\b|\bim plan (?:steht|stehen)\b/;
const NICHT_SICHER = /\b(?:nicht|nichts|nirgends|kein\w*|ohne|wenn|falls|sobald|dann|wird|werden|wuerde\w*|koennte\w*|soll|sollte|war|waren|gestern|letzte\w*|nur noch|naechste\w*|kommende\w*|statt|erledigt|tss|jede\w*|immer)\b/;
/** Eine Wochensumme ist keine Einheit: «8 Std 15 Min in 6 Einheiten». */
const WOCHENSUMME = /\b(?:wochen?|insgesamt|einheiten|std|stunden)\b/;
/** «Schon drin» sagt er auch zu Mahlzeiten, Schlaf und eingetragenen Trainings; und wer die Aenderung selbst nennt, behauptet nichts Falsches. */
const NICHT_DER_PLAN = /\b(?:fruehstueck|mittagessen|abendessen|mahlzeit\w*|essen|schlaf\w*|eintrag|eintraege|erfasst|bewertung|bilanz|gedaechtnis|wieder|eingesetzt|geaendert|verschoben|ersetzt|umgestellt|gekuerzt)\b/;
const SCHON_SO =
  /\b(?:war|waren|stand|standen)\b[^.!?]{0,30}\b(?:schon|bereits|von anfang an|immer|vorher)\b[^.!?]{0,30}\b(?:so|drin|geplant|im plan)\b|\b(?:habe|hab) ich (?:da(?:ran)? |dort )?(?:nichts|nicht) (?:geaendert|angefasst|umgestellt|verschoben)\b/;

const teile = (satz: string): string[] => normalisiere(satz.replace(/\*+/g, "")).split(/[;:]\s+|\s+[—–-]\s+/).filter((t) => t.trim());
const tagText = (iso: string): string => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Behauptet der Text ueberhaupt so etwas? Sonst wird nichts gelesen. */
export function behauptetPlanStand(text: string): boolean {
  const t = normalisiere(text.replace(/\*+/g, ""));
  return AUF_UHR.test(t) || IM_PLAN.test(t) || SCHON_SO.test(t);
}

const NOCH_NICHT = "Auf deiner Uhr liegt die Einheit noch nicht.";

function uhrBefund(teil: string, stand: PlanStand): { befund: string; ersatz: string } | null {
  if (!AUF_UHR.test(teil) || NICHT_SICHER.test(teil)) return null;
  const tage = tageIm(teil, stand.heute);
  const nah = shiftIsoDate(stand.heute, 7);
  const gemeint = stand.tage.filter((z) => z.sessionTyp !== "ruhe" && (tage.length > 0 ? tage.includes(z.date) : z.date <= nah));
  if (gemeint.length === 0 || gemeint.some((z) => z.watchStatus === "pushed" && !uhrAbweichung(z))) return null;
  const anders = gemeint.find((z) => uhrAbweichung(z));
  if (anders)
    return {
      befund: `Bei Garmin steht "${anders.title}" mit anderen Werten als im Plan: ${uhrAbweichung(anders)}. Sag das, und biet an, die Einheit neu zu senden.`,
      ersatz: "Auf deiner Uhr stehen für diese Einheit andere Werte als im Plan.",
    };
  const befund = `${tage.length > 0 ? `Von ${tage.map(tagText).join(" und ")}` : "Von den naechsten Tagen"} liegt laut Datenbank keine Einheit auf der Uhr. Sende sie jetzt mit push_workout_to_watch, oder sag, dass sie noch nicht dort ist.`;
  return { befund, ersatz: NOCH_NICHT };
}

function planBefund(teil: string, stand: PlanStand): string | null {
  if (!IM_PLAN.test(teil) || NICHT_SICHER.test(teil) || WOCHENSUMME.test(teil)) return null;
  const tage = tageIm(teil, stand.heute);
  if (tage.length !== 1) return null;
  const zeilen = stand.tage.filter((z) => z.date === tage[0]);
  if (zeilen.length === 0) return null;
  const steht = `Im Plan steht am ${tagText(tage[0])}: ${zeilen.map((z) => `"${z.title}"${z.durationMin ? ` (${z.durationMin} Min)` : ""}`).join(" und ")}. Nenn genau das, oder aendere zuerst den Plan.`;
  if (/\bruhetag\b/.test(teil)) return zeilen.some((z) => z.sessionTyp === "ruhe" || /ruhetag/i.test(z.title)) ? null : steht;
  const dauern = [...teil.matchAll(/(?<![\d.,x×–-])(\d{1,3}) ?min(?:uten)?\b/g)].map((m) => Number(m[1]));
  if (dauern.length !== 1) return null;
  const summe = zeilen.reduce((n, z) => n + (z.durationMin ?? 0), 0);
  const passt = (n: number) => Math.abs(n - dauern[0]) <= Math.max(3, n * 0.05);
  const imText = new RegExp(String.raw`(?<!\d)${dauern[0]}(?!\d)`);
  return zeilen.some((z) => passt(z.durationMin ?? 0) || imText.test(`${z.title} ${z.detail ?? ""}`)) || passt(summe) ? null : steht;
}

function schonBefund(satz: string, stand: PlanStand): string | null {
  if (!SCHON_SO.test(satz) || (NICHT_DER_PLAN.test(satz) && !/\bich (?:da(?:ran)? |dort )?(?:nichts|nicht)\b/.test(satz))) return null;
  const tage = tageIm(satz, stand.heute);
  const dazu = stand.aenderungen.filter((a) => (tage.length > 0 ? tage.includes(a.datum) : a.datum >= stand.heute));
  return dazu.length === 0 ? null : `Das Aenderungsprotokoll zeigt etwas anderes: ${dazu.slice(0, 3).map((a) => a.text).join(" ")} Sag, was sich geaendert hat und warum.`;
}

/** Was die Antwort ueber Plan und Uhr sagt und dort nicht steht. */
export async function pruefePlanAussagen(text: string, werkzeuge: readonly WerkzeugErgebnis[] | null, ladeStand: () => Promise<PlanStand>): Promise<Falschaussage[] | null> {
  if (!behauptetPlanStand(text)) return null;
  const stand = await ladeStand();
  // Eben gesendet, vielleicht fuer einen Tag ausserhalb der naechsten sieben. Eine Abweichung, die
  // das Zuruecklesen dabei fand, steht in der Zeile und wird unten gefunden.
  const gesendet = (werkzeuge ?? []).some((e) => e.name === "push_workout_to_watch" && !istAblehnung(e.text));
  const out: Falschaussage[] = [];
  for (const { satz } of saetzeMitStelle(text)) {
    // Eine Frage behauptet nichts, und in den Vorschlaegen steht, was ER antworten koennte.
    if (/\?[\s»"“”)*_]*$/.test(satz) || satz.trimStart().startsWith("[[")) continue;
    const t = teile(satz);
    const uhr = t.map((x) => uhrBefund(x, stand)).find((b) => b && !(gesendet && b.ersatz === NOCH_NICHT));
    const befund = uhr?.befund ?? t.map((x) => planBefund(x, stand)).find(Boolean) ?? schonBefund(normalisiere(satz), stand);
    if (!befund) continue;
    out.push({
      art: "plan",
      satz: satz.trim(),
      hinweis: `«${kurzZitat(satz)}» stimmt nicht mit dem ueberein, was gespeichert ist. ${befund}`,
      ersatz: uhr?.ersatz ?? "Schau für den genauen Stand kurz in deinen Plan.",
    });
  }
  return out.length > 0 ? out : null;
}
