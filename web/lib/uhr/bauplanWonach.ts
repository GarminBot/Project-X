// Wonach kommt diese Zeit? «Nach jeder Wiederholung 3 Min locker», «nach der dritten 5 Min Pause» (R-135, 30.12.2026)
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Geprüft wurden erfundene Einheiten, deren Ablauf vorher feststand: jede Schreibweise einer Wiederholung mit jeder einer
// Pause. «4×8 Min hart, nach jeder Wiederholung 3 Min locker rollen» stand als viermal 8 Minuten mit einer angenommenen
// Pause auf der Uhr und danach einmal 3 Minuten locker. Die Rollen (lib/uhr/bauplanRollen.ts) kannten nur «dazwischen»
// und «Pause». Und aus «6×3 Min hart, nach 3 Wiederholungen 5 Min Pause» wurden noch 3×5 Minuten Belastung.
//
//  «jede»     nach jeder Wiederholung, auch nach der ersten von zweien: die Pause des Blocks
//  «serie»    nach jeder Serie oder nach jedem Block: die Pause dazwischen
//  «mitten»   nach der dritten von sechs, nach jeder zweiten, zur Hälfte: das zerlegt der Code nicht, dann baut er nichts
//  null       nichts davon, oder nach der letzten: dann steht es dort, wo es im Text steht
//
// Rein, ohne Datenbank.

import { rx, zahlAus, type Spanne } from "./bauplanLesen";

export type Wonach = "jede" | "serie" | "mitten" | null;

const WIEDERHOLUNG = "(?:wiederholung|wdh|intervall|belastung|abschnitt|sprint|anstieg|antritt|steigerung|lauf|läuf|reiz|stufe|teil|bahn|länge|mal(?![a-z])|§+er|\\d+er)[a-z]*";
const SERIE = "(?:serie|satz|sätz|block|blöck|runde|set|durchg)[a-z]*";
const ANZAHL = "(\\d{1,2}|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|zwölf)";
const WIEVIELTE = ["erst", "zweit", "dritt", "viert", "fünft", "sechst", "siebt", "acht", "neunt", "zehnt"];
const ORDNUNG = `(?:(${WIEVIELTE.join("|")})en?|([ez])\\.|(\\d{1,2})\\.)`;

/** «Nach jeder harten Minute», «nach jedem der vier Intervalle», «nach jeder: 3 Min locker». */
const NACH_JEDER = rx(`(?<![a-z])nach\\s+jede[mr](?![a-z])(?:\\s+der(?:\\s+${ANZAHL})?)?(?:\\s+[a-z-]+en(?=\\s+[a-z\\d§]))?(?:\\s+(${SERIE})|\\s+${WIEDERHOLUNG}|\\s+(?:minute|sekunde)n?(?![a-z]))?`);
/** «Jeweils gefolgt von 3 Min locker». */
const GEFOLGT = rx("(?<![a-z])(?:(?:je|jeweils|immer|jedes\\s*mal)\\s+gefolgt\\s+von|gefolgt\\s+von\\s+(?:je|jeweils|immer))(?![a-z])");
/** «Nach jedem zweiten Intervall», «alle drei Wiederholungen 5 Min Pause», «nach jeweils drei Wiederholungen». */
const JEDE_WIEVIELTE = rx(`(?<![a-z])nach\\s+jede[mr]\\s+(?:${ORDNUNG})(?![a-z])|(?<![a-z])(?:nach\\s+(?:je|jeweils)|alle)\\s+${ANZAHL}\\s+(?:${WIEDERHOLUNG}|${SERIE})(?=\\s*(?:jeweils\\s+|je\\s+|immer\\s+|ca\\.?\\s*|rund\\s+|etwa\\s+)*\\d)`);
/** «Nach den ersten 10 Min» und «nach der ersten Minute» sind Zeitpunkte. */
const NACH_DER = rx(`(?<![a-z])(?:nach|zwischen)\\s+(?:der|dem|den(?!\\s+\\S+\\s+[§\\d]))\\s+${ORDNUNG}(?![a-z])(?!\\s+(?:minute|sekunde|stunde|hälfte|kilometer|km|meter))(?:\\s+(${SERIE}))?`);
const NACH_SO_VIELEN = rx(`(?<![a-z])nach\\s+(?:den\\s+)?(?:ersten\\s+)?${ANZAHL}(?:\\s+(${SERIE})|\\s+${WIEDERHOLUNG}|(?=\\s+(?:je|jeweils)\\s))`);
const ZUR_HAELFTE = rx("(?<![a-z])(?:(?:nach|zur)\\s+(?:der\\s+)?(?:hälfte|halbzeit)|(?:in|nach)\\s+der\\s+mitte)(?![a-z])");
const JE_DAVOR = /(?<![a-z])(?:je|jeweils)\s+(?:(?:ca\.?|rund|etwa|~)\s*)*\d/;
/** «Nach jeder Wiederholung 5 s schneller», «nach jeder 10 W mehr»: keine Pause. */
const MEHR = rx("(?<![a-z])(?:schneller|langsamer|länger|kürzer|mehr|weniger|zulegen|steiger[a-z]*|erhöh[a-z]*)(?![a-z])");

export type Umfeld = {
  /** Der Block, der davor steht. */
  n: Spanne | null;
  serien: Spanne | null;
  /** So viele Blöcke stehen schon da. */
  bloecke: number;
  /** Hinter dieser Zeit kommt noch ein Block. */
  folgt: boolean;
  /** Die Anzahl aus «nach 3 Wiederholungen 5 Min Pause» haengt schon an der Zeit, als waeren es 3×5 Min. */
  gezaehlt: boolean;
};

/** `text` ist der Satzteil mit der Zeit, klein geschrieben, samt der Überschrift davor («Nach jeder Wiederholung: …»). */
export function wonach(text: string, u: Umfeld): Wonach {
  if (JEDE_WIEVIELTE.test(text)) return "mitten";
  const jede = NACH_JEDER.exec(text);
  if ((jede || GEFOLGT.test(text)) && MEHR.test(text)) return "mitten";
  if (jede) return jede[2] && (u.serien || u.bloecke > 1) ? "serie" : "jede";
  if (GEFOLGT.test(text)) return "jede";
  const der = NACH_DER.exec(text);
  const viele = der ? null : NACH_SO_VIELEN.exec(text);
  const stelle = der ? (der[1] ? WIEVIELTE.indexOf(der[1].replace("fuenf", "funf").replace("funf", "fünf")) + 1 : der[2] ? (der[2] === "e" ? 1 : 2) : Number(der[3])) : viele ? zahlAus(viele[1]) : null;
  if (stelle == null) return ZUR_HAELFTE.test(text) && (u.n?.[1] ?? 1) > 1 ? "mitten" : null;
  const serie = der ? !!der[4] : !!viele![2];
  // «Nach dem ersten Block 5 Min locker, dann 4×1 Min …»: gleich hinter dem Block, der eben dasteht.
  if (serie && !u.serien && stelle === u.bloecke && (u.folgt || u.bloecke > 1)) return null;
  const alle = (serie ? u.serien : null) ?? u.n;
  if (!alle) return null;
  // «Nach den ersten vier je 3 Min Trab» von fünfen: nach jeder, nur nach der letzten nicht mehr.
  if (viele && JE_DAVOR.test(text.slice(viele.index + viele[0].length))) return stelle >= alle[0] - 1 && stelle <= alle[1] ? (serie && u.serien ? "serie" : "jede") : "mitten";
  if (stelle === alle[1]) return u.gezaehlt ? "mitten" : null;
  return stelle === 1 && alle[1] === 2 ? (serie && u.serien ? "serie" : "jede") : "mitten";
}

/** Derselbe Text ohne das, wonach es kommt: «nach jedem Intervall 3 Min Trab» ist nichts Hartes. */
export const ohneWonach = (text: string): string => [NACH_JEDER, GEFOLGT, NACH_DER, NACH_SO_VIELEN].reduce((t, re) => t.replace(re, " "), text);
