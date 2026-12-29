// Hat er der vollen Woche nach der Rueckfrage zugestimmt? (29.12.2026, Entscheid Fynn)
//
// ── DER FALL ───────────────────────────────────────────────────────────────
// Er wollte mehr, als die Woche traegt. Der Coach nannte die Grenze, bot drei Knoepfe an, er tippte den
// mit der hoeheren Zahl, und das Werkzeug lehnte ab: als Beleg galt nur ein Zitat aus mindestens zwei
// Woertern (lib/festeRegelnPruefung.ts zitatBelegt). Der Coach fragte darum ein zweites Mal.
//
// Jetzt genuegt nach der Rueckfrage ein Ja oder ein Knopf. Nur fuer die Minuten der Woche: feste Regeln,
// Abmachungen und der Plan seines Trainers brauchen weiter seinen Satz, und die Gesundheit weicht nie.
//
// ── WAS EIN KURZES JA TRAEGT ───────────────────────────────────────────────
// Ein ganzer Satz sagt selbst, was er will. Ein «ja» sagt nur Ja zu dem, was davor stand. Geprueft wird
// darum die Frage: nannte sie die Grenze und die Minuten, um die es jetzt geht? Standen zwei Wege da,
// muss klar sein, welchen er meint. Nennt er selbst eine Zahl, ist sie sein Hoechstes. Im Zweifel gilt
// es nicht: dann fragt der Coach noch einmal, mit den gerechneten Zahlen.
//
// Rein, ohne Datenbank.

import { leseMarker } from "../chatMarker";
import { STARTWERTE } from "../startwerte";
import { ohneSprachMarker } from "../telegramDatei";
import { UMFANG_SPIEL_MIN } from "../wochenumfang";
import { istKnopf } from "./anfrageUmfang";
import { saetzeMitStelle } from "./aussagen";
import { klar, ohneMarker } from "./fragen";
import { alsAngebot, AUF_SEIN_JA, nimmtAn, offeneStrecke, type FadenZeile } from "./gespraechsFaden";
import { wochenSummenIm, zeitangabenIn, type Zeit } from "./wochenMinuten";

export type Grenze = { minuten: number; hoechstens: number };
/** Eine Woche, die mit der Aenderung ueber ihr Hoechstes geht. */
export type VolleWoche = {
  /** Was sie jetzt traegt, ohne die Aenderung. */
  jetzt: number | null;
  /** Mit der Aenderung, im Ganzen und je Sportart mit eigener Grenze. */
  grenzen: readonly Grenze[];
  /** Wie lange die Einheiten dauern, die der Aufruf neu setzt: «90 trotzdem» meint die Ausfahrt. */
  einheiten: readonly number[];
};
/** `unklar`: er hat eben Ja gesagt, aber auf eine Frage, die diese Woche nicht hergibt. */
export type Zustimmung = "ja" | "unklar" | null;

/** Wer mehr schreibt, sagt selbst, was er will: das geht ueber aufWunsch. */
const KURZ = 90;
const TROTZDEM = /\b(?:trotzdem|dennoch)\b/;
/** Die Frage sagt, dass es mehr ist, als die Woche traegt. */
const GRENZE = /\b(?:hoechstens|maximal|maximum|limit|deckel\w*|rahmen|\w*grenze\w*|darueber|drueber|trotzdem|dennoch|vorgegeben\w*|vorgesehen\w*|abgemacht\w*|zu viel|sprengt|mehr,? als)\b/;
/** Damit ist es vom Tisch, auch wenn er vorher zugestimmt hat. */
const DOCH_NICHT = /\b(?:doch|lieber|bitte) nicht\b|\blass (?:es|das|den plan|alles)\b|\brueckgaengig\b/;
const NEIN = /^\W*(?:nein|nee|noe|stopp?|halt|warte)\b/;
/** Bleiben, kuerzen, etwas anderes weglassen: der Weg unter der Grenze. */
const WENIGER = /\b(?:bleib\w*|belass\w*|lass\w*|kuerz\w*|weniger|reduzier\w*)\b/;
/** Kein klares Ja: Bedingung, Rueckfrage, Nein, oder er waehlt den Weg, bei dem etwas wegfaellt. */
const EINWAND = new RegExp(String.raw`${WENIGER.source}|\b(?:nein|nee|noe|nicht|nichts|nie|kein\w*|aber|erst|spaeter|warte|moment|oder|streich\w*|gestrichen|weg(?:lassen|fallen|nehmen)?|raus|ohne|ausser|dafuer|stattdessen)\b|\?`);
/** Dieselbe Einheit, und anderswo faellt dafuer etwas weg: der zweite Weg, den das Werkzeug meistens mitgibt. */
const AUSGLEICH =
  /\bdafuer\b|\b(?:weg(?:fallen|faellt|fiele|lassen|gelassen)|gestrichen|streich\w*)\b|\b(?:faellt|fallen|fiele|nehm\w*|lass\w*)\b[^.?!]{0,60}\b(?:weg|aus|raus)\b|\bstatt (?:de[rmsn]|die) (?!\d|geplant|bisher)/;
/** Eine kurze Antwort, die nur waehlt: «volle 9 h», «dann die 220». Jedes andere Wort koennte etwas anderes meinen: «hab heute 240 Min gearbeitet». */
const NUR_WAHL =
  /^(?:(?:\d[\d.,:]*(?:h|std|min)?|h|std|stunden?|min|minuten|ja+|jo|ok(?:ay)?|egal|gern\w*|bitte|voll\w*|ich|wir|will|moechte|wuerde|nimm|nehm\w*|mach\w*|trag\w*|ein|eintragen|es|sie|das|die|den|diese|woche|so|dann|halt|eben|also|doch|eher|lieber|trotzdem|dennoch|sicher|klar|mit|auf|zu|insgesamt|total|mal|mir|und|beides|alles)(?:[\s,.!;:–-]+|$))+$/;
/** «Ich fahre sie trotzdem», «trag mir die 7 h ein», aber nicht «bin trotzdem müde» und nicht «hab heute 9 h gearbeitet». */
const WILL = /\b(?:will|moechte|trag\w*|eintrag\w*|pass\w*|bau\w*|mach\w*|nimm|nehm\w*|setz\w*|plan\w*|fahr\w*|lauf\w*|schwimm\w*)\b/;
const OHNE_KUERZEN = /\bohne (?:\S+ ){0,3}?(?:zu )?(?:kuerz\w*|streich\w*|ausgleich)\b/g;
/** «220 Min gehen nicht. … Soll ich es so eintragen?» meint den anderen Weg. */
const GEHT_NICHT = /\b(?:geht|gehen|passt|passen|nimmt|nehme)\b[^.?!]{0,30}\bnicht\b/;
const AUSWAHL = /\b(?:oder|entweder|welche\w*)\b|^\W*(?:(?:und|also|aber) )?(?:was|wie|wann|wo|warum|wieso)\b/;

/** «Am 28.», «in 2 h», «um 10», «statt 40 Min»: Zahlen, die nicht sagen, wie viel er will. */
const NEBENBEI = /\b(?:am|vom|den|in|um|vor|nach|seit|gegen|ab|statt|von) (?:etwa |rund |ca\.? )?\d[\d.,:]*(?: ?(?:h|std|stunden?|min(?:uten)?|uhr))?(?![a-z\d])/g;
/** Eine Zahl ohne Einheit: «damit waeren es 220, hoechstens 180». Kein Datum, kein Puls, keine Strecke. */
const BLOSSE_ZAHL = /(?<![\d.,:])\d{2,4}(?!\d|[.,:]\d| ?(?:min|h\b|std|stunde|uhr|%|prozent|km|m\b|hm\b|kg|g\b|ml|w\b|watt|bpm|x\b|mal\b|jahre|tage|wochen|\/))/g;
/** «40 Min ueber der Grenze», «40 Min mehr als das Hoechste»: auch so kennt er die Woche. */
const SO_VIEL_DARUEBER = /\b(\d{1,3}) ?(?:min(?:uten)?)? (?:mehr als|drueber|darueber|ueber|zu viel)\b/g;

const spiel = (z: Zeit): number => Math.max(z.spiel, UMFANG_SPIEL_MIN);
const nah = (z: Zeit, n: number | null): boolean => n != null && Math.abs(z.minuten - n) <= spiel(z);
const zahlenIn = (n: string, mitGrenzen: boolean): Zeit[] => [...zeitangabenIn(n, mitGrenzen), ...[...n.matchAll(BLOSSE_ZAHL)].map((m) => ({ minuten: Number(m[0]), spiel: 0 }))];

/** Sagt der Text, wie viel die Woche damit traegt? Genau, als mehr («9 h», eingetragen werden 8:40) oder als Abstand zur Grenze. */
const nennt = (text: string, g: Grenze): boolean =>
  zahlenIn(klar(text), false).some((z) => nah(z, g.minuten)) ||
  wochenSummenIm(text).some((s) => !s.hoechstens && !s.erklaert && s.minuten >= g.minuten) ||
  [...klar(text).matchAll(SO_VIEL_DARUEBER)].some((m) => Math.abs(g.hoechstens + Number(m[1]) - g.minuten) <= UMFANG_SPIEL_MIN);

/** Nennt der Text das Hoechste dieser Woche? Dann weiss er, was die Woche traegt, auch wenn die Summe fehlt. */
const nenntHoechstes = (text: string, g: Grenze): boolean => zahlenIn(klar(text), true).some((z) => nah(z, g.hoechstens));

const istEinheit = (z: Zeit, w: VolleWoche): boolean => w.einheiten.some((e) => Math.abs(e - z.minuten) <= z.spiel);

/** Steht in der Nachricht nur dieser Weg? Keiner, bei dem etwas wegfaellt, und keine andere Summe der Woche. «Macht 180 Min» ist eine, «die Grenze liegt bei 180 Min» nicht. */
const nurEinWeg = (text: string, g: Grenze, w: VolleWoche): boolean =>
  !AUSGLEICH.test(klar(text).replace(OHNE_KUERZEN, " ")) &&
  wochenSummenIm(text).every((s) => s.hoechstens || s.erklaert || nah(s, g.minuten) || nah(s, w.jetzt) || (nah(s, g.hoechstens) && GRENZE.test(klar(s.satz))));

/** Fragt die Nachricht nur, ob er diese Woche trotzdem will? Dann genuegt «ja». Jede andere Frage daneben macht es mehrdeutig. */
function fragtGenauDas(text: string, g: Grenze, w: VolleWoche): boolean {
  const fragen = saetzeMitStelle(text).map((s) => s.satz).filter((s) => s.includes("?") || alsAngebot(s) != null || AUF_SEIN_JA.test(klar(s)));
  return (
    fragen.length > 0 &&
    fragen.every((s) => {
      const n = klar(s).replace(OHNE_KUERZEN, " ");
      if (AUSWAHL.test(n) || AUSGLEICH.test(n) || WENIGER.test(n)) return false;
      return TROTZDEM.test(n) || nennt(s, g) || (!GEHT_NICHT.test(klar(text)) && nurEinWeg(text, g, w) && zahlenIn(n, true).every((z) => istEinheit(z, w)));
    })
  );
}

/** Meint diese Antwort auf diese Frage die volle Woche? `juengste`: ein blosses Ja gilt der letzten Nachricht, nicht einer davor. */
function meintSie(antwort: string, frage: string, juengste: boolean, g: Grenze, w: VolleWoche): boolean {
  const a = klar(antwort);
  const ja = nimmtAn(antwort, { bindung: "frei" });
  const knopf = istKnopf(antwort, frage);
  const rest = a.replace(NEBENBEI, " ");
  const seine = zahlenIn(rest, true);
  // «Mach 200 km»: eine Zahl, die keine Zeit ist. Was sie meint, fragt der Coach.
  if (seine.length === 0 && /\d/.test(rest)) return false;
  const deckt = seine.some((z) => g.minuten <= z.minuten + spiel(z));
  if (a.length > KURZ || EINWAND.test(a) || !(ja || knopf || NUR_WAHL.test(a) || ((deckt || TROTZDEM.test(a)) && WILL.test(a)))) return false;
  const text = ohneMarker(frage);
  const mitKnoepfen = `${text}\n${leseMarker(frage).chips.map((c) => c.text).join("\n")}`;
  const genannt = nennt(mitKnoepfen, g);
  if (deckt) return genannt || nenntHoechstes(mitKnoepfen, g);
  // «50 Min Ausfahrt»: er hat etwas anderes gewaehlt, als jetzt eingetragen wuerde.
  const einheit = seine.some((z) => istEinheit(z, w));
  if (!genannt || (seine.length > 0 && !einheit)) return false;
  if (TROTZDEM.test(a)) return true;
  if (juengste && (ja || einheit) && fragtGenauDas(text, g, w)) return true;
  return (einheit || (knopf && !ja && !GEHT_NICHT.test(klar(text)))) && nurEinWeg(text, g, w);
}

/** Waehlt er damit etwas aus? */
const waehlt = (antwort: string, frage: string): boolean => istKnopf(antwort, frage) || nimmtAn(antwort, { bindung: "frei" }) || NUR_WAHL.test(klar(antwort));

/** Klingt es nach einem Ja zu einer Frage, die der Coach gerade gestellt hat? Eine neue Bitte («mach die Ausfahrt 90 Min») ist keines. */
const klingtNachJa = (antwort: string, coach: readonly string[]): boolean =>
  coach.some((c) => istKnopf(antwort, c) || c.includes("?")) && !/\d/.test(antwort) && !EINWAND.test(klar(antwort)) && (NUR_WAHL.test(klar(antwort)) || coach.some((c) => istKnopf(antwort, c)));

/**
 * Seine Antwort auf die Frage nach dieser Woche. `verlauf` ist das Gespraech samt seiner neuen
 * Nachricht, aelteste zuerst. Zugestimmt hat er auch, wenn dazwischen noch etwas anderes kam («Auch
 * auf die Uhr?»): bis zu den Minuten, die er kannte, und solange das Gespraech noch laeuft.
 */
export function umfangZustimmung(verlauf: readonly FadenZeile[], w: VolleWoche, jetzt: Date): Zustimmung {
  let zeilen = verlauf;
  let unklar = false;
  const dieseWoche = (text: string): boolean => w.grenzen.some((g) => nennt(text, g) || nenntHoechstes(text, g));
  for (;;) {
    const { von, bis } = offeneStrecke(zeilen);
    const seine = zeilen.slice(bis);
    if (von === bis || seine.length === 0) break;
    if (jetzt.getTime() - new Date(seine[seine.length - 1].createdAt).getTime() > STARTWERTE.gespraech.themaStunden * 3_600_000) break;
    const antworten = seine.map((z) => ohneSprachMarker(z.content).trim());
    const coach = zeilen.slice(von, bis).map((z) => z.content);
    const fragen = coach.map((text, i) => ({ text, juengste: i === coach.length - 1 })).filter((f) => GRENZE.test(klar(f.text)));
    if (antworten.some((a) => DOCH_NICHT.test(klar(a)) || (fragen.length > 0 && NEIN.test(klar(a))))) break;
    if (fragen.some((f) => antworten.some((a) => w.grenzen.some((g) => meintSie(a, f.text, f.juengste, g, w))))) return "ja";
    if (zeilen === verlauf) unklar = antworten.some((a) => klingtNachJa(a, coach));
    // Seine juengste Wahl zu dieser Woche gilt, nicht eine davor.
    if (fragen.some((f) => dieseWoche(f.text) && antworten.some((a) => waehlt(a, f.text)))) break;
    zeilen = zeilen.slice(0, von);
  }
  return unklar ? "unklar" : null;
}
