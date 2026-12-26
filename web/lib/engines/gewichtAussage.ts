// Ueber sein Koerpergewicht nur in Richtung seines Ziels (R-133 d, S-27, 26.12.2026).
//
// Ein Athlet, der zunehmen wollte, meldete sein Gewicht, und der Coach stellte den tieferen Wert als
// Fortschritt dar. Einem anderen rechnete er vor, wie viele Sekunden ihm ein «Rennkampf-Gewicht»
// braechte, ohne dass ein Ziel dazu gespeichert war.
//
//   Ziel zunehmen oder halten   weniger Gewicht ist nie ein Vorteil, und niemand soll abnehmen
//   kein Ziel                   dasselbe, ausser er fragt nach seinem Gewicht
//   Ziel abnehmen               in dieser Richtung darf der Coach reden
//
// Nicht gemeint: eine Zahl ohne Urteil, die Warnung vor einem Defizit, Gewichte im Kraftraum und das
// Gewicht von Rad oder Material. Rein, ohne Datenbank.

import { gewichtszielText, type Gewichtsziel } from "../gewichtsziel";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

const KG = String.raw`(?:kg|kilos?|kilogramm)`;
const VORTEIL = String.raw`(?:schneller\w*|sekunden|sek|besser\w*|vorteil\w*|hilf\w*|helfen|bring\w*|spar\w*|profitier\w*|gut|gute\w*|stark\w*|perfekt|super|top|weiter so|richtige\w* richtung|auf kurs|fortschritt\w*|erfreulich|w/kg|watt pro)`;
const WENIGER = String.raw`(?:(?:${KG}|gewicht) (?:weniger|leichter|runter)|weniger (?:gewicht|${KG}|wiegen)|(?:tiefere|niedrigere|geringere)\w* (?:koerper)?gewicht|leichter (?:bist|waerst|wirst|werden|geworden|unterwegs)|(?:bist|waerst|wirst) du (?:\w+ ){0,3}leichter)`;
const FAELLT = String.raw`(?:sinkt|faellt|gesunken|gefallen|runter|nach unten|abgenommen|geht zurueck|zurueckgegangen)`;

const TIEFER_BESSER = new RegExp(
  [
    String.raw`\b(?:jedes|pro|je) ${KG}\b[^.!?]{0,20}\b(?:weniger|leichter|runter)\b`,
    String.raw`\b${WENIGER}\b[^.!?]{0,70}\b${VORTEIL}`,
    String.raw`\b${VORTEIL}\b[^.!?]{0,50}\b${WENIGER}\b`,
    // Ein Wettkampfgewicht mit Zahl ist ein Zielgewicht, das er nicht genannt hat.
    String.raw`\b(?:renn(?:kampf)?|wettkampf|kampf|ideal|optimal\w*)[- ]?gewicht\w*\b[^.!?]{0,30}\d{2,3}`,
    String.raw`(?<![a-z])(?:gewicht|${KG})\b[^.!?]{0,50}\b${FAELLT}\b[^.!?]{0,60}\b${VORTEIL}`,
    String.raw`\b${VORTEIL}\b[^.!?]{0,40}\bgewicht\b[^.!?]{0,30}\b${FAELLT}\b`,
  ].join("|"),
);
const AUFFORDERUNG = new RegExp(
  [
    String.raw`\b(?:solltest|koenntest|musst|kannst|wuerde ich|empfehl\w*|rate|rat|lass uns|wir (?:koennten|sollten)|lohnt sich|sinnvoll|versuch\w*|ziel waere|waere gut)\b[^.!?]{0,60}\b(?:abnehm\w*|abzunehm\w*|gewicht (?:zu )?(?:verlier\w*|reduzier\w*|senken)|(?:kalorien)?defizit)\b`,
    String.raw`\b(?:abnehm\w*|abzunehmen|(?:kalorien)?defizit)\b[^.!?]{0,40}\b(?:waere|lohnt|empfehl\w*|sinnvoll|hilft|wuerde (?:dir )?(?:helfen|bringen))\b`,
    String.raw`\bnimm (?:\w+ ){0,3}${KG} ab\b`,
    String.raw`\b\d+(?:[.,]\d)? ?(?:bis \d+ ?)?${KG} (?:muessen|sollten|muessten|duerfen|duerften) (?:noch )?(?:runter|weg)\b`,
  ].join("|"),
);
/** Verneint, gewarnt oder ein Hinweis auf zu wenig Essen: das ist keine Aufforderung. */
const DAGEGEN =
  /\b(?:kein\w*|nicht|nie|ohne|statt|weder)\b[^.!?;,]{0,40}\b(?:abnehm\w*|abzunehm\w*|defizit|gewicht|zielgewicht|leichter|kg|kilos?)\b|\b(?:risik\w*|gefaehr\w*|warn\w*|vorsicht|verletzung\w*|energiemangel|unterversorg\w*|zu wenig|verlier\w* du (?:muskel|kraft)|stagnation|arzt|aerztin)\b/;
/** Gewichte im Kraftraum und am Material. */
const KEIN_KOERPER =
  /\bmit (?:weniger|mehr|leichterem|hoeherem|hohem) gewicht\b|\b(?:satz|saetze\w*|wdh|wiederholung\w*|hantel\w*|\w*hantel\w*|kettlebell\w*|stange|scheiben?|kniebeuge\w*|kreuzheb\w*|bankdruecken|rudern|griff|last|maschine|rucksack|laufrad\w*|rahmen|material|(?:das|dein|ein|leichteres) (?:rad|velo|bike|schuh\w*))\b/;

const GEFRAGT = /\b(?:\w*gewicht\w*|\d+ ?(?:kg|kilo)|kilos?|abnehm\w*|abzunehm\w*|zunehm\w*|zuzunehm\w*|leichter|schwerer|waage|wiege|diaet|defizit|koerperfett|bauchfett|w\/kg)\b/;
export const fragtNachGewicht = (athletenText: string): boolean => GEFRAGT.test(normalisiere(athletenText));

const GEWICHT = /(?<![a-z])(?:gewicht\w*|\w+gewicht|kg|kilos?|kilogramm|abnehm\w*|abzunehm\w*|leichter|defizit|kaloriendefizit)\b/;

/** Alle Saetze, die weniger Gewicht als Vorteil darstellen oder zum Abnehmen auffordern. */
function gemeinte(text: string): string[] {
  return saetzeMitStelle(text)
    .map((s) => s.satz)
    .filter((satz) => {
      const t = normalisiere(satz.replace(/[*_]+/g, ""));
      if (!GEWICHT.test(t) || KEIN_KOERPER.test(t) || DAGEGEN.test(t) || /\?\W*$/.test(t)) return false;
      return TIEFER_BESSER.test(t) || AUFFORDERUNG.test(t);
    });
}

export type GewichtStand = { ziel: Gewichtsziel | null };

/** Was ueber sein Gewicht gegen sein Ziel geht. null, wenn nichts. Gelesen wird nur bei Verdacht. */
export async function pruefeGewichtAussagen(text: string, athletenText: string, ladeStand: () => Promise<GewichtStand>): Promise<Falschaussage[] | null> {
  const saetze = gemeinte(text);
  if (saetze.length === 0) return null;
  const { ziel } = await ladeStand();
  if (ziel?.richtung === "ab" || (ziel == null && fragtNachGewicht(athletenText))) return null;
  const warum = ziel ? `Er ${gewichtszielText(ziel)}. Stell weniger Gewicht nicht als Vorteil dar und fordere ihn nicht zum Abnehmen auf` : "Ein Ziel zum Abnehmen hat er nicht, und gefragt hat er nicht. Lass sein Gewicht hier weg";
  return saetze.map((satz) => ({
    art: "gewicht" as const,
    satz: satz.trim(),
    hinweis: `${kurzZitat(satz)}: ${warum}.`,
    ersatz: ziel?.richtung === "zu" ? "Beim Gewicht zählt dein Ziel, zuzunehmen." : "Zu deinem Gewicht habe ich keine Empfehlung.",
  }));
}
