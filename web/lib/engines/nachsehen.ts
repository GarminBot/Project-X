// Sagt der Coach, ein Messwert einer Einheit liege ihm nicht vor, ohne nachgesehen zu haben?
//
// Fynn, 24.12.2026: "der coach soll es holen koennen, wenn ich nachfrage oder wenn der coach
// selber denkt, er muss nachsehen." Im Kontext steht zur neuesten Einheit eine kurze Zeile
// (werteKurz, lib/einheitWerte.ts), zu den aelteren fast nichts: den Rest holt er mit
// get_live_garmin_data. Laesst er das aus und schreibt "die Kadenz liefert mir deine Uhr nicht
// mit", ist das eine Auskunft ohne Grundlage. Ob er nachgesehen hat, weiss der Code.
//
// BEWUSST ENG: der Messwert steht im selben Teilsatz wie die Verneinung, oder der Athlet hat
// nach ihm gefragt. Ein Fehlalarm kostet eine kurze Runde ([unveraendert],
// lib/engines/nachfassen.ts).
//
// Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle } from "./aussagen";

const WERKZEUG = "get_live_garmin_data";

// Alles auf normalisiertem Text: klein, "ae" statt "ä", ohne Auszeichnung.
const MESSWERT =
  "(?:(?:schritt|tritt|zug|schlag|atem)frequenz|kadenz|bodenkontakt|schrittlaenge|laufdynamik)(?:en|zeit(?:en)?|werte?|daten|verlauf|balance)?" +
  "|schritte (?:pro|je) minute|vertikale[a-z]* (?:bewegung|oszillation)|laufleistung|leistungsdaten|leistungswerte|swolf|splits?|zwischenzeiten" +
  "|pulsverlauf|pulskurve|pulszonen|zonen(?:verteilung|auswertung|zeiten|minuten)?|trainingseffekt" +
  "|(?:watt|runden|abschnitts)-?(?:daten|werte|zahlen|zeiten)|(?:peloton-|rad-|lauf-)?watt|runden";
const DATEN = "daten|werte?|angaben?|zahl(?:en)?|messwerte?|details?";
const WORT = "(?:[a-z0-9'/%.,-]+ )";
const ICH = "(?:(?:sehe?|finde|habe?|bekomme|kriege) ich|ich (?:sehe?|finde|habe?|bekomme|kriege))";
const ENDE = "(?= ?(?:[.,!?]|$))";

const NENNT = new RegExp(`(?<![a-z-])(?:${MESSWERT})(?![a-z-])`);
const VERNEINT = [
  // "sehe ich hier nicht", "ich habe die Runden nicht"
  `${ICH} ${WORT}{0,8}(?:nicht|nichts)${ENDE}`,
  // "sehe ich keine Watt", "ich habe dazu keine Werte", "ich sehe weder Kadenz noch Watt"
  `${ICH} ${WORT}{0,12}(?:keine?[nrms]?|weder) ${WORT}?(?:${MESSWERT}|${DATEN})(?![a-z-])`,
  // "liegt mir nicht vor", "sind keine hinterlegt", "wird mir nicht angezeigt"
  `(?:liegt|liegen|steht|stehen|ist|sind|wird|werden|wurden?) ${WORT}{0,8}(?:nicht|keine?[nrms]?|nichts) ${WORT}{0,3}(?:vor|drin|dabei|hinterlegt|gespeichert|aufgezeichnet|uebertragen|uebermittelt|erfasst|mitgeschickt|angezeigt|verfuegbar|enthalten)(?![a-z])`,
  // "kann ich nicht auslesen"
  `(?:kann|konnte) ich ${WORT}{0,6}nicht ${WORT}{0,2}(?:sehen|einsehen|auslesen|ablesen|abrufen|nachsehen|pruefen|gegenpruefen|nachpruefen|auswerten|beurteilen|sagen)(?![a-z])`,
  // "liefert mir deine Uhr nicht mit", "gibt die Uhr nicht her"
  `(?:liefert|gibt|schickt|uebermittelt|uebertraegt|zeigt|zeichnet) ${WORT}{0,8}nicht (?:mit|her|an|auf|weiter|raus)(?![a-z])`,
  // "mir fehlen die Runden", "darauf habe ich keinen Zugriff", "da komme ich nicht ran"
  `(?:fehl(?:t|en) (?:mir|bei mir)|mir fehl(?:t|en)|kein(?:en)? zugriff|komme ich ${WORT}{0,5}(?:nicht|an keine))(?![a-z])`,
].map((m) => new RegExp(`(?<![a-z])${m}`));

const glatt = (s: string): string => normalisiere(s).replace(/[*_`]+/g, "").replace(/\s+/g, " ").trim();
/** "Die Watt fehlen mir, aber der Puls passt": die Verneinung gilt nur fuer den ersten Teil. */
const TEILE = / [—–-] |[;:()]|,? (?:aber|und|sondern|denn|weil) /;

/** Der Satz, der einen Messwert fuer nicht vorhanden erklaert, oder null. */
export function verneintMesswert(antwort: string, frage = ""): string | null {
  const gefragt = NENNT.test(glatt(frage));
  // Antwort-Knoepfe sind Worte des Athleten.
  for (const { satz } of saetzeMitStelle(antwort.replace(/\[\[[\s\S]*?\]\]/g, " "))) {
    if (glatt(satz).split(TEILE).some((t) => (gefragt || NENNT.test(t)) && VERNEINT.some((r) => r.test(t)))) return kurzZitat(satz);
  }
  return null;
}

export type NichtNachgesehen = { satz: string };

/** Der Coach haette nachsehen koennen und hat es nicht getan. `werkzeuge`: was er in diesem Zug zur Hand hatte. */
export function nichtNachgesehen(p: {
  athletenText: string;
  antwortText: string;
  werkzeuge: readonly { name: string }[];
  gelaufeneWerkzeuge: readonly string[];
}): NichtNachgesehen | null {
  if (p.gelaufeneWerkzeuge.includes(WERKZEUG) || !p.werkzeuge.some((w) => w.name === WERKZEUG)) return null;
  const satz = verneintMesswert(p.antwortText, p.athletenText);
  return satz ? { satz } : null;
}

export const nachsehenHinweis = ({ satz }: NichtNachgesehen): string =>
  `Du hast geschrieben: "${satz}" Nachgesehen hast du in diesem Zug nicht. Zu jeder Einheit ist mehr gespeichert, als in deinem Kontext steht. ` +
  `Ruf jetzt ${WERKZEUG} auf (activity_extra: alle Messwerte einer Einheit, activity_splits: je Runde, activity_stream: im Verlauf, progress: ueber Wochen; mit date die Einheit dieses Tages) ` +
  "und antworte mit dem, was dort steht. Fehlt der Wert auch dort, sag, dass er fuer diese Einheit nicht gespeichert ist.";
