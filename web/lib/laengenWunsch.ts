// «Fass dich bitte kürzer» wird gespeichert, ohne dass das Modell daran denken muss.
//
// Gemessen am 22.12.2026 mit einer echten Nachricht: das Modell setzte `replyLength` in 8 von 9
// Laeufen und schrieb im neunten nur "ab jetzt kurz" — am naechsten Tag waere das vergessen
// gewesen. Der Wunsch ist eine reine Einstellung, also liest ihn der Code.
//
// Gespeichert wird NUR die Mitteilung ans Modell (LAENGEN_TEXTE in lib/coachStil.ts), keine
// Token-Grenze und keine Satzzahl (Entscheid Fynn, 22.12.2026). Bewusst eng: "mach das Training
// kuerzer" oder "fass dich heute kurz" ist keiner. Was hier durchfaellt, bleibt wie bisher beim
// Modell (update_athlete_settings).

import type { TextVorliebe } from "@/db/schema";
import { ladeTextVorlieben, updateAthleteProfile } from "./repo";
import { erkenneVorlieben } from "./textVorlieben";

const KURZ = "(?:kuerzer|kurz|knapper|knapp|chuerzer|churz)";
const MUSTER = [
  new RegExp(`\\bfass(?:e|t)? (?:dich|di|euch)(?: [a-z]+){0,4} ${KURZ}\\b(?! (?:hin|ein|mal) )`),
  /\b(?:schreib|schrib|antworte|antwort)(?:e|st)?(?: (?:mir|mer|bitte|doch|mal|in|zukunft|kuenftig|ab|jetzt|immer|etwas|ein|bisschen|viel|deutlich|einfach))* (?:kuerzer|chuerzer|knapper)\b(?! [a-z]+(?:e|en|er)\b)/,
  /\b(?:k|ch)uerzer[ei]? (?:antworten|nachrichten|texte)\b/,
  /\b(?:antworten|nachrichten|texte)(?: [a-z]+){0,4} (?:zu lang|kuerzer)\b/,
];
/** Nur fuer diesen Moment, oder verneint: dann ist es keine Einstellung. */
const NICHT_DAUERHAFT = /\b(?:heute|diesmal|ausnahmsweise|dieses mal|nicht (?:so |zu |mehr )?(?:kuerzer|kurz|knapp))\b/;

/** Will er ab jetzt kuerzere Antworten? Rein. */
export function wuenschtKuerzer(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/[^a-z0-9.!?\n]+/g, " ");
  return t.split(/[.!?\n]+/).some((satz) => !NICHT_DAUERHAFT.test(satz) && MUSTER.some((m) => m.test(satz)));
}

/**
 * VOR dem Laden des Profils in beiden Chat-Wegen (lib/chatbot.ts, app/api/coach/route.ts): schon
 * diese Antwort ist dann kuerzer. Ein Fehler haelt den Zug nicht auf.
 */
export async function merkeLaengenWunsch(userId: string, text: string): Promise<boolean> {
  if (!wuenschtKuerzer(text)) return false;
  try {
    await updateAthleteProfile(userId, { replyLength: "kurz" });
    return true;
  } catch (err) {
    console.error(`Laengen-Wunsch fuer ${userId} nicht gespeichert:`, err);
    return false;
  }
}

/**
 * «Bitte keine Milliliter mehr» setzt die Vorliebe (lib/textVorlieben.ts, R-136), an denselben beiden
 * Stellen und dort, wo eine Notiz entsteht: als Notiz allein stand der Wunsch im Gedaechtnis, und der Coach
 * nannte weiter Mengen. Nur dazu, nie weg. Liefert, was neu gilt. Wirft nie.
 */
export async function merkeTextVorliebe(userId: string, text: string): Promise<TextVorliebe[]> {
  const gewuenscht = erkenneVorlieben(text);
  if (gewuenscht.length === 0) return [];
  try {
    const bisher = await ladeTextVorlieben(userId);
    const neu = gewuenscht.filter((v) => !bisher.includes(v));
    if (neu.length > 0) await updateAthleteProfile(userId, { textVorlieben: [...bisher, ...neu] });
    return neu;
  } catch (err) {
    console.error(`Textvorliebe fuer ${userId} nicht gespeichert:`, err);
    return [];
  }
}
