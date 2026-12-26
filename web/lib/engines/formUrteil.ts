// Kein Urteil ueber Form und Oekonomie in den ersten vierzehn Tagen (lib/kalibrierung.ts, 26.12.2026).
//
// Die gerechneten Werte stehen in dieser Zeit nicht im Kontext. Das Modell kann aus zwei Laeufen aber
// selbst einen Trend lesen («dein Puls wird schon ruhiger, die Form kommt»), und genau das ist nach
// zwei Wochen nicht zu wissen. Geprueft wird der fertige Satz. Eine Frage, ein Ziel («damit deine Form
// besser wird») und die Technik einer Uebung sind kein Urteil. Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

const WAS = String.raw`(?:(?:deine?r?|die) (?:\w+ )?(?:form|formkurve|fitness|ermuedung|grundlagenausdauer|laufoekonomie|oekonomie|effizienz|laufeffizienz)|trainingsform|formkurve|laufoekonomie)`;
const WIE = String.raw`(?:steigt|gestiegen|sinkt|gesunken|faellt|gefallen|waechst|gewachsen|kommt|stimmt|besser|verbessert\w*|schlechter|verschlechtert\w*|gut|sehr gut|stark|schwach|tief|hoch|top|solide?|stabil|stagniert|auf dem weg|im keller|nach oben|nach unten|zugelegt|aufgebaut|abgebaut|nimmt (?:zu|ab)|zieht an)`;
const URTEIL = new RegExp(String.raw`\b${WAS}\b[^.!?;:\n]{0,40}\b${WIE}\b|\b(?:in|bei) (?:guter|sehr guter|starker|top|bester|schlechter) form\b|\b(?:gute|starke|schwache|bessere|schlechtere|steigende|sinkende) (?:form|fitness|laufoekonomie|oekonomie|laufeffizienz)\b|\b(?:fitter|formstaerker) (?:geworden|als (?:vor|letzte|am anfang))`);
/** Absicht, Bedingung, Technik oder die Auskunft, dass es noch zu frueh ist. */
const KEIN_URTEIL = /\b(?:damit|wenn|falls|sobald|um|ziel|soll|sollen|will|willst|wird|werden|kann|koennen|noch (?:nicht|kein\w*|zu frueh)|zu frueh|kein urteil|nach zwei wochen|uebung|uebungen|ausfuehrung|technik|kniebeuge\w*|wiederholung\w*|satz|saetze)\b/;

const istUrteil = (satz: string): boolean => {
  const t = normalisiere(satz.replace(/[*_]+/g, ""));
  return URTEIL.test(t) && !KEIN_URTEIL.test(t) && !/\?\W*$/.test(t);
};

/** `inKalibrierung` wird nur gelesen, wenn ein Satz so etwas behauptet. */
export async function pruefeFormUrteil(text: string, inKalibrierung: () => Promise<boolean>): Promise<Falschaussage[] | null> {
  const falsch = saetzeMitStelle(text).map((s) => s.satz).filter(istUrteil);
  if (falsch.length === 0 || !(await inKalibrierung())) return null;
  return falsch.map((satz) => ({
    art: "form",
    satz: satz.trim(),
    hinweis: `«${kurzZitat(satz)}»: In den ersten zwei Wochen gibt es kein Urteil ueber Form, Fitness oder Laufoekonomie, es fehlt der Vergleich. Lass es weg, oder sag, dass es dafuer noch zu frueh ist.`,
    ersatz: "Für ein Urteil über deine Form ist es noch zu früh. Nach den ersten zwei Wochen fasse ich zusammen, wo du stehst.",
  }));
}
