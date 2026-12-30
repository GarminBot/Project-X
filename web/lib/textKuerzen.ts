// Passt ein Text nicht in sein Feld, endet er an einer sauberen Stelle: am Satz, sonst am Teilsatz, sonst am Wort.
//
// WARUM (28.12.2026, REGELN.md «Kein Text bricht mitten im Wort ab»): Der Ernaehrungsplan schnitt beim Zeichen ab.
// In 27 von 69 Plaenen stand so ein Rest («… Milch, Zimt). griessbrei ohne koch»), auch in der Nachricht am Morgen.
//
// Rein und ohne Importe: lib/essplan.ts laeuft auch im Browser.

/** «ca.», «20 Min.», «z. B.», «am 28.»: dieser Punkt beendet keinen Satz. */
const ABKUERZUNG = /(?:\d|(?:^|[\s(.])(?:\p{L}|ca|bzw|inkl|evtl|ggf|mind|max|min|std|sek|stk|pck|pkg|port|vgl|nr|usw|mo|di|mi|do|fr|sa))\.$/iu;
/** Was am Ende uebrig bleibt, wenn das naechste Wort fehlt: «und», «mit 250 g», «(». */
const HAENGT = /(?:^|\s)(?:und|oder|sowie|mit|ohne|für|von|vom|zum|zur|zu|in|im|an|am|auf|aus|bei|beim|nach|vor|als|wie|bis|je|pro|dazu|davor|danach|plus|der|die|das|den|dem|des|ein|eine|einen|einem|einer|dass|wenn|weil|damit|aber|auch|noch|nur|sehr|etwas|ca\.?|[+/&]|\d+(?:[.,]\d+)?(?: ?(?:g|kg|ml|dl|l|EL|TL|Min\.?|h))?)$/i;

const offeneKlammern = (s: string): number => [...s].reduce((n, z) => (z === "(" ? n + 1 : z === ")" ? Math.max(0, n - 1) : n), 0);

/**
 * `mindestens`: ab welchem Teil der Laenge ein Satz- oder Teilsatzende zaehlt. Darunter ginge zu viel
 * verloren, dann endet der Text am letzten Wort.
 */
export function sauberGekuerzt(text: string, max: number, mindestens = 0.4): string {
  if (text.length <= max) return text;
  const ab = Math.max(1, Math.floor(max * mindestens));
  let [satz, teilsatz] = [0, 0];
  for (let i = ab; i <= max; i++) {
    if (!/\s/.test(text[i])) continue;
    const davor = text.slice(0, i);
    if (/[.!?…][)»"“]*$/.test(davor) && !ABKUERZUNG.test(davor) && offeneKlammern(davor) === 0) satz = i;
    // Zwei Zeichen bleiben frei: fuer die Klammer und den Punkt, die unten dazukommen.
    else if (i <= max - 2 && (/[,;)]$/.test(davor) || /^\s(?:[—–-]\s|\()/.test(text.slice(i, i + 3)))) teilsatz = i;
  }
  if (satz) return text.slice(0, satz);

  let kurz = text.slice(0, teilsatz || Math.max(0, text.lastIndexOf(" ", max - 2)) || max);
  if (!teilsatz && offeneKlammern(kurz) > 0 && kurz.lastIndexOf("(") > 0) kurz = kurz.slice(0, kurz.lastIndexOf("("));
  for (let vorher = ""; vorher !== kurz; ) {
    vorher = kurz;
    kurz = kurz.replace(/[\s,;:(—–-]+$/, "");
    if (!teilsatz && HAENGT.test(kurz)) kurz = kurz.replace(HAENGT, "") || kurz;
  }
  if (offeneKlammern(kurz) > 0) kurz += ")";
  return /[.!?]$/.test(text) && !/[.!?…]$/.test(kurz) ? `${kurz}.` : kurz;
}
