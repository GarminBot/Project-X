import { ANGEBOT, KNOPF, ohne } from "./gemeinsamDaten";

/**
 * Titelbilder der Reel-Serie «Gleiche Frage» und ihre Schlusskarte (KARUSSELL.md),
 * 1080×1920, ohne Foto. Sie ersetzen die Titelbilder vom 25.10.2026, deren Fotos
 * seit dem 09.11. gesperrt sind (CLAUDE.md «Jedes Foto nur einmal»). Kein React hier.
 *
 * Die Fragen sind die, die in den Reels gestellt werden (video/GLEICHE-FRAGE.md).
 * Neutral «Ein Chatbot»: kein Name, kein Logo.
 * Alles Wichtige steht im mittleren 3:4-Ausschnitt (y 240 bis 1680), den das
 * Profilraster zeigt.
 */
export const TITEL = {
  kicker: ["Gleiche Frage", "zwei Antworten"],
  a: "Ein Chatbot",
  b: "Sniixx Coach",
  oder: "oder",
  unter: "Ein Chatbot oder Sniixx Coach? Fair verglichen.",
  // Reihenfolge = Nummer der Folge (gedreht), nicht des Postens
  fragen: [
    "«Was steht|nächste Woche|*an?»*",
    "«5 Stunden|geschlafen.|*Intervalle?»*",
    "«Am Samstag|kam ein Turnier|*dazu.»*",
    "«Wie viele km|waren es diese|*Woche?»*",
    "«Warum soll|ich so viel|*locker laufen?»*",
  ],
  ende: { gross: "Gleiche Frage.|*Du entscheidest.*", angebot: ANGEBOT, knopf: KNOPF },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  return [...TITEL.kicker, TITEL.a, TITEL.b, TITEL.oder, TITEL.unter, ...TITEL.fragen.map(ohne), ohne(TITEL.ende.gross), ohne(TITEL.ende.angebot), TITEL.ende.knopf];
}
