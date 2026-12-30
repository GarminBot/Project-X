// Kein Satz, der ihm misstraut oder ihm seine Wahrnehmung abspricht (R-152, 24.12.2026).
//
// Der Fall: «RPE 1 zu diesem Puls nehme ich dir nicht ab.» Wie sich eine Einheit angefuehlt hat, weiss
// nur er. Passen Gefuehl und Messwert nicht zusammen, kann beides stimmen (Hitze, wenig Schlaf, ein
// loser Sensor, ein Vertipper), also fragt der Coach. Der Widerspruch selbst darf dastehen, wenn die
// Frage folgt.
//
// An allen echten Saetzen des Coachs mit diesen Woertern eingegrenzt. Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

const GEFUEHL = String.raw`(?:rpe|gefuehl|empfinden|wahrnehmung|einschaetzung|bewertung|anstrengung)`;
const MISSTRAUT = [
  // «Das kann ich dir nicht abnehmen» ist etwas anderes.
  /\b(?:nehme?|kaufe?)\b[^.!?]{0,40}\bdir\b[^.!?]{0,20}\bnicht (?:so ganz |ganz )?ab\b|\bdir\b[^.!?]{0,30}\bnicht abkaufen\b/,
  /\bglaube? (?:ich )?dir\b[^.!?]{0,40}\bnicht\b|\bdir glaube? ich\b[^.!?]{0,30}\bnicht\b|\bdir\b[^.!?]{0,20}\bnicht glauben\b/,
  /\b(?:bildest|redest) du dir\b(?:(?!\bnicht\b)[^.!?]){0,30}\bein\b|\bdu (?:redest|bildest) dir\b(?:(?!\bnicht\b)[^.!?]){0,40}\bein\b|\bdu machst dir (?:da |hier )?(?:et)?was vor\b|\bdu luegst\b/,
  new RegExp(String.raw`\b(?:dein|das|dieses) ${GEFUEHL} (?:truegt|taeuscht|stimmt nicht|luegt|ist falsch)\b|\bdeine ${GEFUEHL} (?:truegt|taeuscht|stimmt nicht|ist falsch|kann nicht stimmen)\b|\bdu (?:taeuschst|irrst) dich\b|\bda (?:taeuschst|irrst) du dich\b`),
  new RegExp(String.raw`\brpe ?\d{1,2}(?:/10)?\b[^.!?]{0,40}\b(?:kann nicht (?:sein|stimmen)|stimmt nicht|ist falsch|glaube ich nicht|war das nie(?:mals)?)\b|\bdas war (?:nie(?:mals)?|kein\w*) (?:ein\w* )?rpe\b`),
];
/** «RPE 2 passt nicht zu 18 Minuten bei 180»: nur mit der Frage danach. */
const WIDERSPRUCH = new RegExp(String.raw`\b${GEFUEHL}\b[^.!?]{0,90}\bpass(?:t|en) (?:\w+ ){0,3}?nicht (?:zu|zusammen|zueinander)\b|\b(?:nicht|kaum) (?:zu|zusammen)\b[^.!?]{0,40}\b${GEFUEHL}\b[^.!?]{0,20}\bpass`);

const klar = (s: string): string => normalisiere(s.replace(/[*_]/g, "")).replace(/\s+/g, " ").trim();
const FRAGE = /\?\W*$/;

/** Spricht der Satz ihm ab, was er gefuehlt oder gesagt hat? */
export const misstraut = (satz: string): boolean => !FRAGE.test(satz) && MISSTRAUT.some((r) => r.test(klar(satz)));

/** Alle Saetze, die im Ton nicht gehen. null, wenn keiner. */
export function pruefeTon(text: string): Falschaussage[] | null {
  const saetze = saetzeMitStelle(text).map((s) => s.satz);
  const falsch = saetze.filter((s, i) => misstraut(s) || (!FRAGE.test(s) && WIDERSPRUCH.test(klar(s)) && !saetze.slice(i + 1, i + 3).some((x) => FRAGE.test(x))));
  return falsch.length === 0
    ? null
    : falsch.map((satz) => ({
        art: "ton",
        satz: satz.trim(),
        hinweis:
          `Du schreibst ${kurzZitat(satz)}. Wie es sich angefühlt hat, weiss nur er: urteile nicht darüber und zweifle seine Angabe nicht an. ` +
          "Passt sie nicht zum Messwert, nenn beides und stell dazu EINE offene Frage.",
        ersatz: "Gefühl und Messwert liegen hier auseinander. Wie war es für dich?",
      }));
}
