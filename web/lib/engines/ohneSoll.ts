// Keine Norm nennen, wo es keine gibt (24.12.2026).
//
// Fuer Bodenkontakt, Schrittlaenge, vertikale Bewegung und Links-rechts-Verteilung kennt das
// Trainingsdokument kein Soll. Das steht bei jedem dieser Werte dabei (OHNE_SOLL, lib/einheitWerte.ts),
// und trotzdem schrieb das Modell in der Probe «im normalen Bereich» und als «Faustregel» eine Grenze
// in Millisekunden. Vergleichen darf er sie mit den eigenen Einheiten des Athleten.
//
// Die Atmung fehlt hier mit Absicht: von ihr ist auch nachts und bei Krankheit die Rede. «40
// Bodenkontakte» sind Spruenge, keine Messung. Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

const WERT = /\bboden-?kontakt(?:zeit\w*|s)?\b|\bschrittlaengen?\b|\bvertikal\w* (?:bewegung|verhaeltnis|oszillation)\b|\blinks-?rechts\w*/;
/** «Alles unter 250 ms»: ohne das Wort Bodenkontakt nur, wenn die Antwort davon handelt und nicht die HRV meint. */
const MILLISEKUNDEN = /\b(?:1[6-9]|2\d|3\d)\d ?(?:ms|millisekunden)\b/;
const GUT = String.raw`(?:normal|ueblich|typisch|gesund|gut|ideal|optimal|solid|unauffaellig|gruen)\w*`;
const NORM = new RegExp(
  [
    String.raw`\b${GUT} (?:bereich|rahmen|mittelfeld|band|wert\w*|zone)\b`,
    String.raw`\b(?:mittelfeld|faustregel|faustformel|richtwert\w*|norm(?:al)?(?:wert|bereich)\w*|zielwert\w*|zielbereich\w*)\b`,
    // «unter 250 ms gilt als schnell», «ab 260 ms ist es zu lang»
    String.raw`\b(?:unter|ueber|ab|bis|zwischen) (?:etwa |rund |ca\.? |circa )?\d[\d.]*[^.!?]{0,40}\b(?:gilt|gelten|waer\w*|ist|sind)\b[^.!?]{0,30}\b(?:${GUT}|schnell|spritzig|stark|kurz|lang|traege|schwach|elite|profi\w*)\b`,
    String.raw`\b(?:zu (?:lang|kurz|hoch|tief|niedrig|gross|klein)|ideal|optimal|unauffaellig|normal)\b`,
  ].join("|"),
);
/** Gegen ihn selbst verglichen, oder er sagt, dass es keine Norm gibt. */
const EIGEN =
  /\bfuer dich\b|\bdein\w* (?:ueblich|normal|gewohnt|eigen|letzt|frueher|aehnlich|sonstig|schnitt|mittel)\w*|\b(?:als|wie|gegenueber) (?:sonst|bei|zuletzt|gestern|letzte\w*|im|in|am)\b|\bkein\w* (?:\w+ )?(?:soll|norm\w*|richtwert\w*|zielwert\w*|faustregel\w*|grenze|zahl)\b|\bgibt es\b[^.!?]{0,60}\b(?:nicht|kein\w*)\b/;

/** Beurteilt der Satz einen Wert, fuer den es kein Soll gibt? */
const beurteilt = (satz: string, handeltVon: boolean): boolean => {
  const t = normalisiere(satz.replace(/[*_]+/g, ""));
  return (WERT.test(t) || (handeltVon && MILLISEKUNDEN.test(t) && !/\bhrv\b|herzfrequenzvari/.test(t))) && NORM.test(t) && !EIGEN.test(t) && !/\?\W*$/.test(t);
};

/** Alle Saetze, die so einen Wert an einer Norm messen. null, wenn keiner. */
export function pruefeOhneSoll(text: string): Falschaussage[] | null {
  const handeltVon = WERT.test(normalisiere(text));
  const falsch = saetzeMitStelle(text).map((s) => s.satz).filter((s) => beurteilt(s, handeltVon));
  return falsch.length === 0
    ? null
    : falsch.map((satz) => ({
        art: "norm",
        satz: satz.trim(),
        hinweis: `${kurzZitat(satz)}: Für Bodenkontakt, Schrittlänge, vertikale Bewegung und Links-rechts-Verteilung gibt es kein Soll und keine Faustregel. Nenn den Wert ohne Urteil, oder vergleich ihn mit seinen eigenen, ähnlich schnellen Einheiten.`,
        ersatz: "Eine feste Norm gibt es dafür nicht. Vergleichen lässt sich der Wert nur mit deinen eigenen, ähnlich schnellen Einheiten.",
      }));
}
