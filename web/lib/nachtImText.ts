// Der Bericht ohne Nacht: sagt er es, und urteilt er trotzdem ueber die Erholung?
//
// R-143: fehlt die Nacht zum spaetesten Zeitpunkt noch, sagt der Bericht das in EINEM Satz und
// urteilt nicht ueber Erholung. Die Werte bekommt das Modell gar nicht erst (lib/nachtLage.ts);
// hier wird der fertige Text geprueft, wie beim Essen (essenImText, lib/essensvorschlag.ts). Haelt
// sich auch ein zweiter Versuch nicht daran, fallen die Saetze weg und der feste Satz kommt dazu.
//
// Rein.

import type { NachtMeldung } from "@/db/schema";

const saetze = (text: string): string[] => text.match(/[^.!?\n]+(?:[.!?]+(?=\s|$)|\n+|$)|[.!?\n]+/g) ?? [];

/** Der Satz sagt, dass die Nacht fehlt (oder nachkommt). */
const FEHLT =
  /\b(?:fehl(?:t|en)|nicht (?:ganz |komplett |vollständig )?(?:da|übertragen|angekommen|vollständig|fertig|synchronisiert|getragen)|ohne (?:die |deine )?(?:nacht|schlafdaten|werte)|keine (?:werte|daten|schlafdaten|nachtwerte)|(?:reiche?|schicke?|liefere?) .{0,60}\bnach)(?![a-zäöüß])/i;
const NACHT = /\b(?:nacht|nachtwerte|schlaf\w*|hrv|ruhepuls|erholung\w*)\b/i;

/** Ein Wert der Nacht beim Namen. Im Satz «HRV und Ruhepuls fehlen noch» ist er erlaubt. */
const WERT = /\b(?:hrv|ruhepuls|schlafscore|schlafwert\w*|body battery|bereitschaft)\b/i;

/** Eine Zahl oder ein Urteil, das nur aus der Nacht kommen kann — auch neben «die Nacht fehlt». */
const URTEIL = [
  /\b\d+(?:[.,]\d+)?\s*(?:h|std|stunden)\b[^.!?\n]{0,20}\b(?:schlaf|geschlafen)/i,
  /\b(?:schlaf|geschlafen)\b[^.!?\n]{0,20}\b\d+(?:[.,]\d+)?\s*(?:h|std|stunden)\b/i,
  // «ob du erholt bist, kann ich nicht sagen» ist kein Urteil.
  /(?<!\bob du (?:gut |wirklich )?)\b(?:erholt|ausgeruht|ausgeschlafen|regeneriert|unausgeschlafen)(?![a-zäöüß])/i,
  /\b(?:gut|schlecht|tief|wenig|kurz|zu wenig|genug|lang) geschlafen\b/i,
  /\b(?:deine|die) erholung(?:swerte|ssignale|slage)?(?![a-zäöüß])[^.!?\n]{0,30}\b(?:ist|sind|sieht|passt|stimmt|reicht|wirkt|läuft)(?![a-zäöüß])/i,
  /\b(?:alles|signale|ampel|werte|körper)\b[^.!?\n]{0,30}\b(?:im grünen bereich|auf grün|grün)\b/i,
];

const nenntFehlen = (satz: string) => FEHLT.test(satz) && NACHT.test(satz);

/** Die Saetze, die trotz fehlender Nacht ueber sie urteilen. Eine Frage an ihn ist kein Urteil. */
export function nachtUrteilImText(text: string): string[] {
  return saetze(text)
    .map((s) => s.trim())
    .filter((s) => s && !s.endsWith("?") && (URTEIL.some((m) => m.test(s)) || (WERT.test(s) && !nenntFehlen(s))));
}

/** Sagt der Text, dass die Nacht fehlt? */
export const sagtNachtFehlt = (text: string): boolean => saetze(text).some(nenntFehlen);

/** Der feste Satz, wenn der Text ihn nicht hat. */
export function nachtFehltSatz(meldung: NachtMeldung["art"] | null): string {
  return meldung === "ohne_uhr"
    ? "Von der letzten Nacht habe ich keine Werte, deshalb sage ich nichts zu deiner Erholung."
    : "Deine Nacht ist noch nicht übertragen, deshalb sage ich nichts zu deiner Erholung und reiche dir die Werte nach, sobald sie heute da sind.";
}

/** Der Text ohne die Urteile, mit dem Satz ueber die fehlende Nacht nach dem Gruss. */
export function berichtOhneNacht(text: string, meldung: NachtMeldung["art"] | null): string {
  const raus = new Set(nachtUrteilImText(text));
  let rest = saetze(text)
    .filter((s) => !raus.has(s.trim()))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (sagtNachtFehlt(rest)) return rest;
  const [gruss] = saetze(rest);
  const satz = nachtFehltSatz(meldung);
  // Nach dem Gruss, wenn der erste Satz einer ist («Guten Morgen Lea.»); sonst zuvorderst.
  rest =
    gruss && gruss.trim().length <= 40 && /^(?:guten|hallo|hoi|hey|moin|morgen|servus|grüezi|sali)\b/i.test(gruss.trim())
      ? `${gruss.trim()} ${satz} ${rest.slice(rest.indexOf(gruss) + gruss.length).trim()}`.trim()
      : `${satz} ${rest}`.trim();
  return rest;
}
