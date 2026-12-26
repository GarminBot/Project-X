// Nennt der Coach eine gespeicherte Schwelle selbst falsch? (R-133 e, 26.12.2026)
//
// «Deine eingetragene Schwellenpace ist zu konservativ», und am naechsten Tag standen im Plan wieder
// Vorgaben aus genau dieser Schwellenpace. Seither gilt der Wert ab diesem Satz als ungeklaert
// (lib/schwellenPruefung.ts, angezweifelteSchwellen): keine Vorgaben daraus, bis ein Test, ein neuer
// Wert oder seine Bestaetigung kommt.
//
// Eng mit Absicht: gemeint ist der Wert, der JETZT gespeichert ist. «Der alte Wert war falsch», eine
// Faustregel, ein Entweder-oder und ein Vorschlag («dann waere sie zu tief») zweifeln nichts an.
// Rein, ohne Datenbank.

import type { PerformanceSettings } from "@/db/schema";
import type { SchwellenFeld } from "../thresholds";
import { normalisiere, saetzeMitStelle } from "./aussagen";

const URTEIL =
  /\b(?:zu (?:konservativ|tief|niedrig|hoch|langsam|schnell|vorsichtig|optimistisch)|falsch|veraltet|ueberholt|unplausibel|nicht mehr aktuell|stimm(?:t|en) (?:\w+ ){0,2}nicht|pass(?:t|en) (?:(?!und\b)\w+ ){0,3}nicht)\b/;
/** Vorbei, bedingt oder bloss eine von zwei Moeglichkeiten. */
const KEIN_ZWEIFEL = /\bnicht (?:falsch|veraltet|ueberholt|unplausibel|zu \w+)\b|\b(?:alte[rnms]?|war|waren|frueher\w*|bisherige\w*|wenn|falls|sonst|waere\w*|wuerde\w*|koennte\w*|laeg\w*|haett\w*|kaem\w*|ergaeb\w*|entweder|vielleicht|moeglicherweise|faustregel|formel|setzt|kalibriert)\b/;
const FRAGE = /^\W*(?:ist|sind|passt|stimmt|kann|findest|glaubst|denkst|wirkt)\b[^.!]*\?\W*$/;

const SCHWELLE = /\b(?:schwellen?\w*|ftp|lthr)\b/;
/** Das Urteil gilt dem, was davor steht: «zwei Bloecke, zu hoch fuer deine Schwelle» zweifelt sie nicht an. */
const urteilNachSchwelle = (t: string): boolean => {
  const s = SCHWELLE.exec(t);
  return s != null && URTEIL.test(t.slice(s.index));
};
const NAME: [SchwellenFeld[], RegExp][] = [
  [["thresholdPaceMinPerKm"], /\bschwellen-?(?:pace|tempo|geschwindigkeit)\b/],
  [["ftpWatts"], /\bftp\b|\bschwellenleistung\b/],
  [["lthrRun", "lthrRide"], /\b(?:schwellen-?(?:puls|hf|herzfrequenz)|lthr)\b/],
  [["strydCpWatts"], /\b(?:critical power|laufleistung|cp)\b/],
];

/** Steht der gespeicherte Wert im Satz? «4:21», «157», «203 W». */
function nenntWert(t: string, feld: SchwellenFeld, wert: number): boolean {
  if (feld === "thresholdPaceMinPerKm") {
    const sek = Math.round(wert * 60);
    return new RegExp(String.raw`(?<!\d)${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}(?!\d)`).test(t);
  }
  return new RegExp(String.raw`(?<![\d:.,])${Math.round(wert)}(?![\d:]|[.,]\d)`).test(t);
}

/** Die Felder, deren gespeicherten Wert dieser Text falsch nennt. */
export function angezweifelteFelder(text: string, s: PerformanceSettings | null | undefined): SchwellenFeld[] {
  if (!s) return [];
  const out = new Set<SchwellenFeld>();
  const saetze = saetzeMitStelle(text).map((x) => normalisiere(x.satz.replace(/[*_]+/g, "")));
  saetze.forEach((t, i) => {
    if (!urteilNachSchwelle(t) || KEIN_ZWEIFEL.test(t) || FRAGE.test(t)) return;
    // «Deine Schwellenwerte sind zu tief. LTHR 182 und Schwellenpace 4:47 stammen aus dem Herbst.»
    const umfeld = /\bschwellen(?:werte)?\b/.test(t) ? `${t} ${saetze[i + 1] ?? ""}` : t;
    const felder = NAME.filter(([, r]) => r.test(umfeld)).flatMap(([f]) => f);
    const alle: SchwellenFeld[] = felder.length > 0 ? felder : ["thresholdPaceMinPerKm", "ftpWatts", "lthrRun", "lthrRide", "strydCpWatts"];
    const mitWert = alle.filter((f) => typeof s[f] === "number" && nenntWert(umfeld, f, s[f]));
    for (const f of mitWert) out.add(f);
    if (mitWert.length > 0 || felder.length === 0) return;
    // Ohne Zahl nur, wenn klar ist, welcher Wert gemeint ist.
    const gespeichert = felder.filter((f) => typeof s[f] === "number");
    const sport = /\b(?:rad|velo|bike)\w*\b/.test(t) ? "lthrRide" : /\b(?:lauf\w*|gelaufen|laeufst|km)\b/.test(t) ? "lthrRun" : null;
    const klar = gespeichert.length === 1 ? gespeichert : gespeichert.filter((f) => f === sport);
    // Nennt der Satz eine andere Zahl, meint er einen anderen Wert.
    if (!/(?<![a-z\d])\d{1,2}:\d{2}|(?<![a-z\d.,])\d{3}(?![\d.,])/.test(t)) for (const f of klar) out.add(f);
  });
  return [...out];
}
