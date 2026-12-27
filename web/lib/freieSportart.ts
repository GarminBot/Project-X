/**
 * Eine Sportart zaehlen, die zu keiner Familie aus lib/sportFamilie.ts gehoert («Rudern», «Tennis»).
 *
 * DER ANLASS (26.12.2026, Probe mit dem echten Modell): seit eine Zweitsportart ein freies Wort sein darf
 * (lib/sportProfil.ts zweitsportAus), trug der Coach «Ich rudere neu zweimal pro Woche» als Sportart ein.
 * Die Zahl je Woche wies das Werkzeug ab: der Wochenvertrag zaehlte nur die Familien. Sie stand dann als
 * Satz im Gedaechtnis, und eine Abmachung, die niemand zaehlt, geht vergessen.
 *
 * Hier wird nur erkannt, nichts gerechnet: am Stamm des Worts, damit «Rudern», «Ruderergometer» und
 * «Rudereinheit» dasselbe sind.
 */
import { falte } from "./falte";
import { sportFamilie, TITEL_DER_FAMILIE, type SportFamilie } from "./sportFamilie";
import { sportKennung } from "./sportProfil";

/** Woran die Einheiten einer Sportart gezaehlt werden: an ihrer Familie, sonst am Stamm ihres Worts. */
export type SportSchluessel = SportFamilie | `wort:${string}`;

const WORT = "wort:";

export const istWortSchluessel = (s: SportSchluessel): s is `wort:${string}` => s.startsWith(WORT);

const woerter = (text: string): string[] => falte(text).split(/[^a-z0-9]+/).filter(Boolean);

/** «Rudern» → ruder, «Boxen» → box, «Stand Up Paddling» → paddling. */
function stamm(sport: string): string | null {
  const laengstes = woerter(sport).sort((a, b) => b.length - a.length)[0] ?? "";
  if (laengstes.length < 3) return null;
  const ohneEndung = laengstes.replace(/e?n$/, "");
  return ohneEndung.length >= 3 ? ohneEndung : laengstes;
}

/**
 * null = die Einheiten dieser Sportart lassen sich nicht zaehlen: «Kraft» hat ihre eigene Regel, Gemischtes
 * keine, und Triathlon, Hyrox und Fitness bestehen aus Einheiten, die anders heissen.
 */
export function sportSchluessel(sport: string | null | undefined): SportSchluessel | null {
  const familie = sportFamilie(sport);
  if (familie === "sonst" || familie === "kraft") return null;
  if (familie) return familie;
  if (sportKennung(sport)) return null;
  const s = stamm(sport ?? "");
  return s ? `${WORT}${s}` : null;
}

/** Ein Titel, an dem der Code diese Sportart erkennt: fuer eine Probe gegen seine festen Regeln. */
export const titelDerSportart = (s: SportSchluessel, name = "Andere Sportart"): string => (istWortSchluessel(s) ? name : (TITEL_DER_FAMILIE[s] ?? s));

/** Nennt der Text diese Sportart und keine andere daneben? «Kraft: Rudern vorgebeugt» ist Kraft. */
export function nenntSportart(text: string | null | undefined, s: SportSchluessel): boolean {
  if (!istWortSchluessel(s)) return sportFamilie(text) === s;
  const alle = woerter(text ?? "");
  const rest = alle.filter((w) => !w.startsWith(s.slice(WORT.length)));
  return rest.length < alle.length && sportFamilie(rest.join(" ")) === null;
}
