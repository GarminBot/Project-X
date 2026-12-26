// Hat er von diesem Fahrtag schon selbst geschrieben? Dann fragt der Code nicht mehr danach (R-141, R-111).
//
// WARUM: er erzaehlte vormittags, dass am Montag der erste Fahrtag ansteht und wann sie losfahren, der Coach
// antwortete darauf, und mittags kam trotzdem die feste Frage «Klappt es mit Strecke, Wetter, Motorrad und
// Transport?» (26.12.2026). Wer das eben gesagt hat, liest daraus, dass ihm niemand zuhoert.
//
// Klingt seine Nachricht nach einer Absage, unsicher oder nach dem letzten Mal, bleibt die Frage: sie faengt
// auf, was im Gespraech nicht festgehalten wurde.
//
// Rein, ohne Datenbank. Gefragt wird in lib/fahrtagFragePflege.ts.

import { zurichDayKey } from "../time";
import { normalisiere, saetzeMitStelle } from "./aussagen";
import { tageIm } from "./planAussage";

type Zeile = { role: string; content: string; createdAt: Date | string };

const FAHREN = /\b(?:fahrtag\w*|mx|motocross\w*|motos?|motorrad\w*|toeff\w*|enduro\w*|crossen|strecke)\b/;
const OFFEN_ODER_VORBEI =
  /\b(?:nicht|nichts|kein\w*|ohne|abgesagt|absag\w*|ausfaellt|ausfall\w*|faellt|verschieb\w*|verschob\w*|unsicher|unklar|vielleicht|evtl|eventuell|ob|falls|wenn|mal sehen|kaputt|defekt|wetter|regen|regnet|schnee|gesperrt|geschlossen|war|waren|hatte\w*|gewesen|letzte\w*|gestern|vorgestern)\b/;
const MONATE = ["jan", "feb", "maerz", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];

/** «28.12.», «28. Dezember». `text` normalisiert (aussagen.ts). */
export function nenntDatum(text: string, datum: string): boolean {
  const [, monat, tag] = datum.split("-").map(Number);
  return new RegExp(String.raw`(?<!\d)0?${tag}\. ?(?:0?${monat}(?!\d)|${MONATE[monat - 1]})`).test(text);
}

/** `zeilen` aus den letzten Tagen; `datum` ist der Fahrtag, nach dem gefragt wuerde. */
export function fahrtagBesprochen(zeilen: readonly Zeile[], datum: string): boolean {
  return zeilen.some((z) => {
    if (z.role !== "user" || OFFEN_ODER_VORBEI.test(normalisiere(z.content))) return false;
    const am = zurichDayKey(new Date(z.createdAt));
    return saetzeMitStelle(z.content).some(({ satz }) => {
      const t = normalisiere(satz);
      return FAHREN.test(t) && (nenntDatum(t, datum) || tageIm(t, am).includes(datum));
    });
  });
}
