// Die Fragen einer Coach-Nachricht: wonach sie fragt, wohin die Antwort gehoert, und ob es mehr als
// eine ist (R-140, Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026).
//
// WARUM: «Wie hat sich das Krafttraining angefuehlt, wie hart von 1 bis 10, und zwickt der Unterarm
// noch?» Die Antwort war eine Zahl, und welche der zwei Fragen sie beantwortet, wusste nur er. Sie
// stand danach als Schmerzwert im Datensatz. Gemessen: 38 von 246 Nachrichten nach dem Training
// fragten nach Anstrengung und Beschwerde zugleich, und darunter stand die Skala fuer die Anstrengung:
// ein Tipp auf die 2 war fuer ihn eine Antwort zur Wade.
//
// Darum: eine Nachricht, deren Antwort in einen Zustand geschrieben wird, stellt genau eine Frage.
// Zwei Themen sind zwei Nachrichten. Das prueft der Code (zuVieleFragen), das Modell schreibt einmal
// neu, und bleibt es dabei, faellt die zweite Frage weg (nurEineFrage). Im Chat zaehlen auch zwei
// Fragen zur selben Stelle (mehrereZustandsfragen); dort wird nur neu geschrieben, nie gestrichen.
//
// Rein, ohne Datenbank: die Regeln stehen in tests/eineFrage.test.mjs.

import { kurzZitat, normalisiere, saetzeMitStelle } from "./aussagen";

export const RPE_FELD = "Empfinden (RPE 1–10) dieser Einheit, log_training";
export const BESCHWERDE_FELD = "Beschwerde, manage_injury";
export const MORGEN_FELD = "Morgenwerte (je 1–5), log_health_metric";
export const KRANK_FELD = "Krankheitszeichen, log_health_metric";
export const SCHLAF_FELD = "Schlaf, log_health_metric";

/** Woran man erkennt, in welches Feld die Antwort gehoert. Die Reihenfolge entscheidet. */
export const FELDER: readonly { feld: string; re: RegExp }[] = [
  { feld: KRANK_FELD, re: /husten|\bhust(?:e|est|et)\b|fieb(?:er|rig)|schnupfen|erkaelt|halsweh|halsschmerz|gliederschmerz|\bkrank\b/ },
  {
    feld: BESCHWERDE_FELD,
    re: /schmerz|luftnot|atemnot|brustdruck|schwindel|\bweh\b|zwick|\bzieht\b|\bsticht\b|beschwerde|schwellung|\b(?:wade|knie|huefte|achilles\w*|schienbein|ruecken|fuss|leiste|schulter|knoechel|unterarm|finger|oberschenkel|sehne)\b/,
  },
  { feld: RPE_FELD, re: /\brpe\b|anstreng|angefuehlt|fuehlten? sich|1 bis 10|1-10|1–10|wie hart|wie streng|belastend|belastung insgesamt/ },
  { feld: MORGEN_FELD, re: /1 bis 5|1-5|1–5|muedigkeit|muskelkater/ },
  { feld: SCHLAF_FELD, re: /schlaf|geschlafen/ },
  { feld: "Gewicht, log_health_metric", re: /gewicht|waage|wiegst/ },
  { feld: "Mahlzeit, log_meal", re: /gegessen|fruehstueck|mittagessen|abendessen|portion|mahlzeit/ },
  { feld: "Wettkampf, manage_races", re: /wettkampf|\brennen\b|zielzeit/ },
];
/** «Wie hat sich die Wade angefuehlt?» fragt nach der Wade: erst diese Woerter fragen auch nach der Anstrengung. */
export const RPE_SICHER = /\brpe\b|anstreng|1 bis 10|1-10|1–10|wie hart|wie streng|belastend|belastung insgesamt/;

/** Klein, ohne Umlaute und Auszeichnung: so liest der Code jeden Satz. */
export const klar = (s: string): string => normalisiere(s).replace(/[*_]+/g, "").replace(/\s+/g, " ").trim();
export const ohneMarker = (s: string): string => s.replace(/\[\[[\s\S]*?\]\]/g, " ");

export function feldDer(satz: string): string | null {
  const n = klar(satz);
  return FELDER.find((f) => f.re.test(n))?.feld ?? null;
}

// ── TEILFRAGEN ──────────────────────────────────────────────────────────────

export type Teilfrage = { text: string; feld: string | null };

/** Fragt der Satz wirklich? «Schlaf und HRV stehen auf "?", sobald du synchronisierst …» tut es nicht. */
const FRAGT = /\?["»”“*_)\]\s]*$/;
/** Womit eine Frage anfaengt: Fragewort oder Verb. */
const ANFANG = String.raw`(?:wie|was|wo|wann|warum|ob|hat|hats|hast|haben|habt|war|waren|ist|sind|bist|blieb|geht|ging|kam|kannst|tut|zwickt|zieht|sticht|schmerzt|sp(?:ü|ue)rst|merkst|meldet|macht|f(?:ü|ue)hlst|f(?:ü|ue)hlt|lief|l(?:ä|ae)uft)(?![a-zäöü])`;
/** Nach diesem «und» faengt im selben Satz eine neue Frage an: «…, und wie steht es um die Huefte?» */
const NEUE_FRAGE = new RegExp(String.raw`\s*[,;—–-]?\s+und\s+(?=${ANFANG})`, "gi");

const teile = (satz: string): Teilfrage[] => satz.split(NEUE_FRAGE).map((t) => ({ text: t.trim(), feld: feldDer(t) }));

type Fragesatz = { satz: string; von: number; bis: number; teile: Teilfrage[] };

function fragesaetze(text: string): Fragesatz[] {
  return saetzeMitStelle(text)
    .filter((s) => !/^\s*\[\[/.test(s.satz) && FRAGT.test(ohneMarker(s.satz).trim()))
    .map((s) => ({ ...s, teile: teile(ohneMarker(s.satz).trim()) }));
}

/** Stellt diese Nachricht ueberhaupt eine Frage? */
export const stelltFrage = (text: string): boolean => fragesaetze(text).length > 0;

/** «Warum zieht es danach? Weil …»: der Coach beantwortet sie selbst. */
const RHETORISCH = /^\W*(?:und |also |aber )?(?:warum|wieso|weshalb|was (?:heisst|bedeutet|bringt)|heisst das)\b/;

/** Was die Nachricht ihn fragt, mit dem Feld der Antwort, in der Reihenfolge des Texts. */
export const teilfragen = (text: string): Teilfrage[] => fragesaetze(text).flatMap((f) => f.teile.filter((t) => !RHETORISCH.test(klar(t.text))));

/** Fragt diese Nachricht nach etwas, das in dieses Feld gehoert? */
export const fragtNachFeld = (text: string, feld: string): boolean => fragesaetze(text).some((f) => f.teile.some((t) => t.feld === feld));

/** Wohin die Antwort auf eine Teilfrage gehoert. «Wie hat sich die Wade angefuehlt?» zaehlt einmal. */
const themen = (fragen: readonly Fragesatz[]): Set<string> => new Set(fragen.flatMap((f) => f.teile.map((t) => t.feld ?? "")));

/**
 * Fragt die Nachricht nach zwei verschiedenen Dingen, und gehoert eines davon in einen Zustand? Dann
 * die Fragen im Wortlaut, sonst null. Zwei Fragen ohne Feld («Fliegst du morgen? Kommen die Schuhe
 * mit?») sind in Ordnung, zwei zur selben Stelle auch.
 */
export function zuVieleFragen(text: string): string[] | null {
  const fragen = fragesaetze(text);
  const t = themen(fragen);
  return t.size >= 2 ? fragen.map((f) => kurzZitat(f.satz)) : null;
}

/** Wie es ihm geht: hier wird auch ein «ja» oder eine blanke Zahl eingetragen. Essen, Gewicht und Wettkampf nennt er mit Worten. */
export const ZUSTAND: ReadonlySet<string> = new Set([KRANK_FELD, BESCHWERDE_FELD, RPE_FELD, MORGEN_FELD, SCHLAF_FELD]);
/** Zwei Fragen zur selben Stelle: «zwickt es beim Gehen?» und «und auf einem Bein?» haben zwei Antworten. Zum Empfinden ist es eine. */
const JE_FRAGE: ReadonlySet<string> = new Set([KRANK_FELD, BESCHWERDE_FELD]);
const EIGENE_FRAGE = new RegExp(String.raw`(?:^|[:—–]\s*)\W*(?:(?:und|aber|auch|ausserdem)\s+)?(?:${ANFANG}|[a-zäöü]+st\s+du(?![a-zäöü]))`, "i");

/**
 * Die Fragen einer Chat-Antwort, die er einzeln beantworten muesste, wenn es mehr als eine ist, sonst
 * null. «Wie war die Wade? Schmerzfrei, oder hat sie gezwackt?» ist eine: der zweite Satz bietet nur
 * Antworten an.
 */
export function mehrereZustandsfragen(text: string): string[] | null {
  const eigene: string[] = [];
  let zuletzt: string | null = null;
  for (const t of teilfragen(text)) {
    if (t.feld === null || !ZUSTAND.has(t.feld)) continue;
    if (t.feld === zuletzt && !(JE_FRAGE.has(t.feld) && EIGENE_FRAGE.test(t.text))) continue;
    zuletzt = t.feld;
    eigene.push(kurzZitat(t.text));
  }
  return eigene.length >= 2 ? eigene : null;
}

/** Der Nachsatz im Chat: dieselbe Antwort, mit der einen Frage, ohne die nichts eingetragen werden kann. */
export function mehrereZustandsfragenHinweis(fragen: readonly string[]): string {
  return (
    `[System] Deine Antwort stellt mehrere Fragen, deren Antwort du eintraegst: ${fragen.map((f) => `«${f}»`).join(" ")} Auf ein «ja» oder eine Zahl weiss dann niemand, welche gemeint ist. ` +
    "Schreib sie neu mit genau EINER davon, der wichtigsten. Den Rest fragst du, wenn er geantwortet hat. " +
    "Ein Warnzeichen fragst du nicht ab, du nennst es mit dem, was dann zu tun ist. Alles andere in deiner Antwort bleibt."
  );
}

/** Der Nachsatz fuer die zweite Fassung. */
export function zuVieleFragenHinweis(fragen: readonly string[]): string {
  const beschwerde = fragen.some((f) => feldDer(f) === BESCHWERDE_FELD);
  return (
    `[System] Diese Nachricht fragt nach mehreren Dingen zugleich: ${fragen.map((f) => `«${f}»`).join(" ")} Die Antwort laesst sich dann keiner sicher zuordnen. ` +
    `Schreib sie neu mit genau EINER Frage, ganz am Schluss${beschwerde ? ": der nach der Beschwerde" : ""}. Was du sonst wissen willst, fragst du ein andermal.`
  );
}

const alsSatz = (t: string): string => {
  const s = t.replace(/^\W*(?:und\s+)?/i, "").replace(/[\s,;—–-]+$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1) + (s.endsWith("?") ? "" : "?");
};

/** Nach der Frage bis zur naechsten Zeile nur noch Zeichen («… heute an? 🩺»)? Die gehoerten zu ihr. */
const NUR_ZEICHEN = /^[^\p{L}\p{N}\n[]*(?=\n|$)/u;
const ohneSatz = (text: string, f: { von: number; bis: number }): string => {
  const rest = text.slice(f.bis);
  const danach = (NUR_ZEICHEN.exec(rest) ?? /^[ \t]+/.exec(rest))?.[0].length ?? 0;
  return text.slice(0, f.von) + text.slice(f.bis + danach);
};
const aufgeraeumt = (text: string): string => text.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Dieselbe Nachricht ohne diese Fragen (lib/engines/frageTor.ts). Steht im selben Satz noch eine andere,
 * bleibt die stehen. Ist danach nichts mehr gefragt, gehen die Knoepfe fuer die Antwort mit.
 */
export function ohneFragen(text: string, weg: (t: Teilfrage) => boolean): string {
  let aus = text;
  for (const f of fragesaetze(text).reverse()) {
    const bleibt = f.teile.filter((t) => RHETORISCH.test(klar(t.text)) || !weg(t));
    if (bleibt.length === f.teile.length) continue;
    aus = bleibt.length > 0 ? aus.slice(0, f.von) + alsSatz(bleibt.map((t) => t.text).join(" und ")) + aus.slice(f.bis) : ohneSatz(aus, f);
  }
  if (aus === text) return text;
  return aufgeraeumt(stelltFrage(aus) ? aus : aus.replace(/\[\[\s*antworten\s*:[^\]]*\]\]/gi, ""));
}

/**
 * Bleibt es auch in der zweiten Fassung bei zwei Fragen: die zur Beschwerde bleibt stehen, sonst die
 * letzte, deren Antwort in einen Zustand gehoert. Eine Frage, auf die gleich eine Aussage folgt,
 * bleibt ebenfalls: der Coach beantwortet sie selbst.
 */
export function nurEineFrage(text: string): string {
  if (!zuVieleFragen(text)) return text;
  const fragen = fragesaetze(text);
  const hat = (f: Fragesatz, wahr: (t: Teilfrage) => boolean): boolean => f.teile.some(wahr);
  const bleibt =
    fragen.findLast((f) => hat(f, (t) => t.feld === BESCHWERDE_FELD)) ?? fragen.findLast((f) => hat(f, (t) => t.feld !== null)) ?? fragen[fragen.length - 1];

  const saetze = saetzeMitStelle(text);
  let aus = text;
  for (const f of [...fragen].reverse()) {
    if (f === bleibt) {
      if (themen([f]).size < 2) continue;
      const teil = f.teile.find((t) => t.feld === BESCHWERDE_FELD) ?? f.teile.findLast((t) => t.feld !== null)!;
      aus = aus.slice(0, f.von) + alsSatz(teil.text) + aus.slice(f.bis);
      continue;
    }
    const naechster = saetze[saetze.findIndex((s) => s.von === f.von) + 1];
    const imAbsatz = naechster && !text.slice(f.bis, naechster.von).includes("\n");
    if (imAbsatz && !fragen.some((x) => x.von === naechster.von)) continue;
    aus = ohneSatz(aus, f);
  }
  return aufgeraeumt(aus);
}

// ── DIE SKALA NACH DEM TRAINING ─────────────────────────────────────────────

/** Die Frage zur Skala, wenn sie eine eigene Nachricht ist: die davor fragt nach etwas anderem. */
export const SKALA_FRAGE = "Und wie anstrengend war die Einheit insgesamt?";
/** Dieselbe Frage unter einer Nachricht, die selbst nichts fragt. */
export const SKALA_FRAGE_ALLEIN = "Wie anstrengend war die Einheit?";

/** Traegt diese Nachricht nur die Skala? Dann steht das, worauf er antwortet, eine Nachricht davor. */
export const istNurSkala = (text: string): boolean => ohneMarker(text).trim() === SKALA_FRAGE;

/** «Wie war es?», «Wie lief die Kraft?», «Wie fanden sich die Beine?» — dieselbe Frage wie die Skala. */
const NACH_DEM_GEFUEHL = /\bwie (?:war|waren|ist|sind|lief|liefen|ging|fandest|fanden|fuehl\w*|hast|hat|haben)\b|anfuehl|fuer dich (?:locker|hart|streng)/;

/** Fragt der Text nur, wie es sich angefuehlt hat? Dann gehoert die Skala direkt darunter. */
export function fragtNurNachEmpfinden(text: string): boolean {
  const fragen = fragesaetze(text);
  return fragen.length > 0 && fragen.every((f) => f.teile.every((t) => t.feld === RPE_FELD || (t.feld === null && NACH_DEM_GEFUEHL.test(klar(t.text)))));
}

/**
 * Die Nachricht nach dem Training mit der Skala: eine, oder zwei, wenn der Text nach etwas anderem
 * fragt. `skala.rueckfrage` ist die Frage zu einer Zahl, die nicht zum Puls passt (R-130).
 */
export function mitSkala(text: string, skala: { activityId: string; rueckfrage?: string | null } | null): string[] {
  if (!skala) return [text];
  const marker = `[[rpe: ${skala.activityId}]]`;
  const eigene = (frage: string): string => `${frage}\n\n${marker}`;
  if (!stelltFrage(text)) return [`${text}\n\n${eigene(skala.rueckfrage ?? SKALA_FRAGE_ALLEIN)}`];
  if (skala.rueckfrage) return [text, eigene(skala.rueckfrage)];
  return fragtNurNachEmpfinden(text) ? [`${text}\n\n${marker}`] : [text, eigene(SKALA_FRAGE)];
}
