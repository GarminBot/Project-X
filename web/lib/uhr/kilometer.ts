// «16 km locker, die letzten 4 km zügig», «14 km, die zweite Hälfte zügiger»: Einheiten in Kilometern (R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Aufbau und Kontrolle rechnen in Minuten: was im Ganzen steckt, wo es liegt, was übrig bleibt. Eine Strecke zählte
// daneben mit 5:00/km. So kamen die letzten 4 von 16 km dahinter, sobald die geplante Dauer zu 20 km passte, und aus der
// Hälfte von 14 km wurden 35 Minuten. Die Kontrolle merkte beides nicht. In den 550 echten Einheiten bis dahin stand keine
// nur in Kilometern.
//
// ── DIE LÖSUNG ───────────────────────────────────────────────────────────────
// Für Kilometer gilt dieselbe Grammatik wie für Minuten. Also lesen beide denselben Text, jeder Kilometer als zehn
// Minuten, und am Ende werden daraus wieder Meter. Nur für Einheiten, deren Hauptteil in Kilometern dasteht: «70 Min
// locker, etwa 12 km» bleibt bei den Minuten.
//
// Eines fehlt gegenüber den Minuten: die geplante Dauer, an der sonst auffällt, wenn etwas falsch gelesen ist. Darum
// gilt hier nur, was der Text selbst festlegt. Alles andere baut wie bisher das Modell, und die Kontrolle prüft es.
//
// Rein, ohne Datenbank.

import type { WatchSingleStep, WatchStep } from "@/db/schema";
import type { Bauplan, BauplanEingabe } from "./bauplan";
import { aufbereitet } from "./schreibweisen";

/** So bleiben auch halbe und Zehntelkilometer ganze Zahlen. */
const JE_KM = 10;

/** Minuten je Kilometer: am schnellsten, am langsamsten, gewöhnlich. */
const TEMPO: Record<string, [number, number, number]> = {
  running: [3, 9.5, 5.75],
  cycling: [1.2, 6, 2.2],
  walking: [7, 22, 11],
  hiking: [8, 40, 14],
  rowing: [3, 8, 4.5],
  elliptical: [2.5, 12, 6],
};

/** Im Wasser und auf dem Laufband der Kraftmaschinen gelten eigene Regeln. */
export const inKilometern = (sport: string | undefined): boolean => !!sport && sport in TEMPO;

const Z = String.raw`\d+(?:[.,]\d+)?`;
const BIS = String.raw`\s*(?:–|-|bis)\s*`;
const KM = String.raw`(?:km|kilometern?)`;
const W = "[a-zäöüß]";
const zahl = (s: string): number => Number(s.replace(",", "."));
const rund = (n: number): number => Math.round(n * 100) / 100;
const nah = (a: number, b: number, anteil: number, mindestens = 0): boolean => Math.abs(a - b) <= Math.max(mindestens, anteil * Math.max(a, b));

/** «12 km», «12–14 km». Nicht «4:30/km», «28 km/h», «10-km-Tempo». */
const STRECKE = new RegExp(String.raw`(?<![\d:.,/-]|\d\s)(${Z})(?:${BIS}(${Z}))?\s*${KM}(?!${W}|\s*[/-]\s*${W})`, "gi");
/** «5×1000 m», «2000 m locker» stehen neben Kilometern. Kürzere Strecken bleiben Meter. */
const TAUSENDER = new RegExp(String.raw`(?<![\d:.,/-]|\d\s)(\d{4,5})(?:${BIS}(\d{4,5}))?\s*m(?:eter)?(?!${W}|\s*[/-]\s*${W})`, "gi");
/** «km 12», «km 1–12», «Kilometer 12 bis 16». */
const STELLE = new RegExp(String.raw`(?<!\d\s?|${W}|[/-]\s?)(?:km|kilometer)\s*(${Z})(?:${BIS}(?:km\s*)?(${Z}))?(?![\d:]|\s*(?:km|[x×]))`, "gi");
/** «95 Min», «1:30 Min», «20 s», «1,5 h». Nicht «5:30 min/km». */
const ZEIT = new RegExp(String.raw`(?<![\d:.,/-])(\d{1,2}:\d\d|${Z})(?:${BIS}(\d{1,2}:\d\d|${Z}))?\s*(min(?:uten?)?|std|stunden?|h|sek(?:unden?)?|s|['′"″])(?!${W})(?!\s*/\s*(?:km|100))`, "gi");
/** «5 km in 22:30»: so schnell, das liest der gewöhnliche Weg als Tempo. */
const IN_EINER_ZEIT = new RegExp(String.raw`${KM}\s+in\s+(?:ca\.?\s*)?\d{1,2}:\d\d(?!\s*(?:min(?:uten)?)?\s*/)`, "i");
/** «Nach der ersten halben Stunde», «zehn Minuten locker»: das rechnet hier niemand um. */
const IN_WORTEN = /(?<![a-zäöü])(?:halben?|halbe[nr]?|viertel|dreiviertel|eine[rn]?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|zwölf|fünfzehn|zwanzig|dreissig)[ -]?(?:stunden?|minuten?|sekunden?|kilometern?)(?![a-zäöü])/i;

/** «10 km Pace», «5 km Zeit»: nie ein Teil. */
const MASSSTAB = /^[\s-]*(?:(?:renn|wettkampf|ziel)-?)?(?:pace(?!\s*:?\s*\d)|zeit(?![a-z])|gef(?:ü|u|ue)hl|niveau|anstrengung|effort|einsatz|intensit(?:ä|a|ae)t|rhythmus)/i;
/** «10 km Tempo» nur, wenn davor steht, was zu tun ist: «5×3 Min im 10 km Tempo», nicht «15 Min einlaufen, 5 km Tempo». */
const VOR_TEMPO = /^\s*(?:(?:renn|wettkampf|ziel)-?)?(?:tempo|lauf(?!en))/i;
const TEMPO_WOVON =
  /(?<![a-zäöü])(?:im|in|am|vom|zum|beim?|unter|knapp|nahe|wie|dein(?:e[mnrs]?)?|das|dem|der|den|aktuelle[mnrs]?|gesch(?:ä|a|ae)tzte[mnrs]?)\s+$|[=@]\s*$|\d\s*[x×](?:(?!(?<![a-zäöü])(?:und|dann|danach|plus|mit)(?![a-zäöü]))[^.,;:]){0,60}[\s(]$/i;
/** «Renntempo über 10 km», «Bestzeit auf 5 km». */
const TEMPO_UEBER = /(?:tempos?|pace|bestzeit|pb|leistung|vo2max)\s+(?:über|ueber|uber|für|fuer|fur|auf|von|bei)\s+(?:die\s+|den\s+)?$/i;

/** «im 10 km Tempo», «Renntempo über 10 km»: diese Strecke sagt, wie schnell, nicht wie weit. */
export const nenntNurDasTempo = (davor: string, dahinter: string): boolean => MASSSTAB.test(dahinter) || (VOR_TEMPO.test(dahinter) && TEMPO_WOVON.test(davor)) || TEMPO_UEBER.test(davor);

/** «höchstens 13 km», «nicht über 12 km», «klar unter der Grenze (~11 km)»: eine Grenze, kein Teil. */
const GRENZE = new RegExp(
  String.raw`,?\s*(?:aber\s+|(?:bleib\w*|distanz|strecke|umfang|länge)\s+)?(?:höchstens|hoechstens|maximal|max\.?|nicht\s+(?:mehr\s+als|über|ueber|länger\s+als|weiter\s+als)|unter|obergrenze|grenze)[\s:,(]*(?:(?:von|bei)\s+)?(?:ca\.?\s*|rund\s+|etwa\s+|[~≈]\s*)?${Z}(?:${BIS}${Z})?\s*${KM}(?!${W}|\s*[/-])`,
  "gi",
);
const RAHMEN_VORNE = /(?<![a-zäöü])ein(?:zu)?(?:lauf|läuf|roll|fahr(?!t)|geh|trab|jogg|walk|ruder)|warm-?\s?(?:up|lauf|fahr)|aufwärm|aufwaerm/i;
const RAHMEN = new RegExp(`${RAHMEN_VORNE.source}|(?<![a-zäöü])aus(?:zu)?(?:lauf|läuf|roll|fahr(?!t)|geh|trab|jogg|walk|ruder|kling)|cool-?\\s?down|ausklang`, "i");
/** «Ein- und Auslaufen»: beides in einem, und wie es sich verteilt, steht nicht da. */
const EIN_UND_AUS = /(?<![a-zäöü])(?:ein|warm)-\s*(?:und|&|\/|\+)\s*(?:aus|ab|cool)/i;
/** «Rest locker», «die restliche Strecke ruhig». */
const REST = /(?<![a-zäöü])rest(?:liche[nrs]?)?(?![a-zäöü])/i;
/** «2 Blöcke: 800 m zügig, dann 400 m hart»: zwei Blöcke aus beiden Teilen, oder jeder Teil ist einer? */
const BLOECKE = /(?<![a-zäöü])(?:\d+|zwei|drei|vier|fünf|sechs|sieben|acht|zehn)\s+(?:[a-zäöü-]+e[nr]?\s+)?(?:bl(?:ö|oe)cken?|serien|runden|durchg(?:ä|ae)ngen?|s(?:ä|ae)tzen?|sets|abschnitten?|teilen?|wiederholungen|intervallen?|st(?:ü|ue)cken?)(?![a-zäöü])/i;
const ERHOLUNG = /pause|trab|erhol|(?<![a-zäöü])geh(?:en|t)?(?![a-zäöü])|zwischen|(?<![a-zäöü])rest(?![a-zäöü])/i;
const LOCKER = /locker|ruhig|leicht|easy|gemütlich/i;
const MENGE = /\d\s*(?:km|kilometer|min|m(?![a-zäöü])|s(?![a-zäöü])|sek|std|h(?![a-zäöü])|['′])/i;
/** Davor im selben Satz wiederholt sich etwas. */
const NACH_BLOCK = /\d\s*[x×][^.;]*$/;
/** «ab km 8 ein Gel», «alle 5 km trinken»: das ist kein Teil der Einheit. */
const VERPFLEGUNG = /gel(?![a-zäöü])|trink|schluck|wasser|verpfleg|kohlenhydrat|riegel|iso(?![a-zäöü])|essen|fuel/i;
const NUR_SCHNELLER = /^\s*(?:(?:pro|je)(?![a-zäöü])|\/)(?!\s*\d)|^\s*(?:schneller|langsamer|zügiger|ruhiger)/i;
const GESCHAETZT = /(?:(?<![a-zäöü])(?:ca\.?|rund|etwa|ungefähr|gut|knapp)|[~≈(])\s*$/i;
/** «ca. 95 Min», «in 95 Min», «Dauer 95 Min»: so lange dauert das Ganze. */
const GANZE_ZEIT_DAVOR = /(?:^|[\s(,;:.–/-])(?:in|ca\.?|rund|etwa|ungefähr|~|≈|insgesamt|gesamt|total|dauer|das sind|macht|=)\s*:?\s*$/i;

/** Teilt die Strecke daneben: «die letzten 4 km», «davon 5 km», «mit 5 km im Marathontempo», «zweite Hälfte», «nach 2 km». */
const ANTEIL = new RegExp(
  String.raw`(?<!${W})(?:(?:letzte|erste|mittlere|restliche)[nrms]?\s+(?:ca\.?\s*)?${Z}(?:${BIS}${Z})?\s*${KM}` +
    String.raw`|(?:davon|darin|darunter|dabei|inklusive|inkl\.?|einschliesslich|enthalten|mittendrin|zwischendurch|zwischendrin)(?!${W})` +
    String.raw`|in\s+der\s+(?:mitte|(?:ersten|zweiten)\s+hälfte)|(?:erste|zweite|letzte)[nrms]?\s+(?:drittel|viertel)|h(?:ä|ae)lfte|negativ${W}*[ -]?split|endbeschleunigung|im\s+wechsel(?!${W})|abwechselnd` +
    String.raw`|(?:nach|bei|ab|vor)\s+(?:(?:etwa|ca\.?|rund|den\s+ersten)\s+)?${Z}(?:${BIS}${Z})?\s*${KM}(?!${W}|\s*[/-])` +
    // «12 km Dauerlauf mit 5×1 km im Renntempo»: auch was sich wiederholt, liegt darin.
    String.raw`|(?<=\d\s*${KM}(?:\s+[a-zäöüß-]+){0,3}\s+)mit\s+(?:je\s+)?\d+\s*[x×]` +
    String.raw`|mit\s+(?:den\s+letzten\s+|ca\.?\s*)?${Z}(?:${BIS}${Z})?\s*${KM}(?!${W}|\s*[/-])(?!\s+(?:ein|aus)|\s+warm))`,
  "i",
);
const BLOCK_IN_KLAMMER = /[a-zäöüß]\s*\(\s*(?:je\s+)?\d+\s*[x×]/i;
const NUR_EIN_TEIL = /(?<![a-zäöü])(?:(?:letzte|erste|mittlere|restliche)[nrms]?|nach|bei|ab|vor|mit|davon|darin|darunter|dabei|inklusive|inkl\.?|einschliesslich)\s+(?:den\s+)?(?:(?:ca\.?|etwa|rund)\s*)?$/i;
const GESAMT = new RegExp(String.raw`(?:insgesamt|gesamt${W}*|total|zusammen|in\s+summe|das\s+sind|macht)\s*:?\s*(?:ca\.?|rund|etwa|~)?\s*(${Z})\s*${KM}(?!${W}|\s*[/-])|(?<![\d:.,/-])(${Z})\s*${KM}\s*(?:insgesamt|gesamt|total|in\s+summe)(?!${W})`, "i");

const minuten = (s: string, einheit: string): number => {
  const [a, b] = s.split(":");
  const wert = b ? Number(a) + Number(b) / 60 : zahl(s);
  if (/^(?:std|stunde|h)/i.test(einheit)) return wert * 60;
  return /^(?:s|["″])/i.test(einheit) && !b ? wert / 60 : wert;
};

const SATZTEIL = /[.,;:()+→|](?!\d)|(?<![a-zäöü])(?:dann|danach|und|anschliessend)(?![a-zäöü])|\d\s*(?:km|min|m|s|sek)(?![a-zäöü])/i;
/** Der Satzteil um eine Stelle herum: bis zum nächsten Komma, Punkt oder «dann», oder bis zur nächsten Zahl. */
const umgebung = (t: string, ab: number, bis: number): string => `${t.slice(0, ab).split(SATZTEIL).at(-1)} # ${t.slice(bis).split(SATZTEIL)[0]}`;

/** Ein Teil der Einheit, das Ein- oder Auslaufen, die Pause in einem Block, oder nur ein Takt («alle 5 km trinken»). */
type Strecke = { ab: number; bis: number; w: [number, number]; mal: number; art: "teil" | "rahmen" | "pause" | "takt"; ruhig: boolean };

function streckenIn(t: string): Strecke[] {
  const aus: Strecke[] = [];
  for (const m of [...t.matchAll(STRECKE), ...t.matchAll(TAUSENDER)].sort((a, b) => a.index - b.index)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    const [davor, dahinter, um] = [t.slice(0, ab), t.slice(bis), umgebung(t, ab, bis)];
    if (nenntNurDasTempo(davor, dahinter)) continue;
    // «5×(1 km zügig, 1 km locker)»: beide kommen fünfmal. «3 Blöcke à 2 km» sind dreimal zwei.
    const mal = Number((/(\d+)\s*[x×]\s*(?:\([^()]*)?$/.exec(davor) ?? /(\d+)\s+(?!(?:km|kilometern?|min|minuten|m|std|stunden|h|sek|s)\s)[a-zäöü-]+\s+(?:à|zu|von|mit)\s+(?:je\s+)?$/i.exec(davor))?.[1] ?? 1);
    const je = /km|kilometer/i.test(m[0]) ? 1 : 1000;
    // «4×2 km zügig, 1 km locker»: ob es die Pause ist oder ein Teil danach, entscheidet der gewöhnliche Weg.
    const ruhig = ERHOLUNG.test(um) || LOCKER.test(um);
    const pause = mal === 1 && NACH_BLOCK.test(davor) && ruhig;
    const art = /(?<![a-zäöü])alle\s+$/i.test(davor) ? "takt" : RAHMEN.test(um) ? "rahmen" : pause ? "pause" : "teil";
    aus.push({ ab, bis, w: [zahl(m[1]) / je, zahl(m[2] ?? m[1]) / je], mal, art, ruhig });
  }
  return aus;
}

const alsText = ([a, b]: [number, number]): string => (a === b ? `${rund(a * JE_KM)}` : `${rund(a * JE_KM)}–${rund(b * JE_KM)}`);
const ersetze = (t: string, strecken: Strecke[]): string => strecken.reduceRight((a, x) => `${a.slice(0, x.ab)}${alsText(x.w)} Min${a.slice(x.bis)}`, t);

/**
 * «Ab km 12 zügig» sind bei 16 km die letzten 4, «bis km 12» die ersten 12. «Km 1–12 locker, km 13–16 zügig» zählt
 * Kilometer, «km 0–12, km 12–16» nennt Stellen, und ein einzelner Bereich könnte beides sein. `null`: es bleibt offen.
 */
function stellenAlsTeile(t: string, ganz: number | null): string | null {
  const alle = [...t.matchAll(STELLE)].map((m) => {
    const [ab, bis] = [m.index, m.index + m[0].length];
    const wort = /(?<![a-zäöü])(ab|bis)\s+$/i.exec(t.slice(0, ab));
    const isst = VERPFLEGUNG.test(umgebung(t, ab, bis));
    return { ab: wort && !m[2] && !isst ? ab - wort[0].length : ab, bis, von: zahl(m[1]), zu: m[2] ? zahl(m[2]) : null, wort: isst ? null : wort?.[1].toLowerCase(), isst };
  });
  const bereiche = alle.filter((x) => x.zu != null && !x.isst);
  const [ab, bis] = ["ab", "bis"].map((w) => alle.filter((x) => x.zu == null && x.wort === w));
  const folgt = (abstand: number) => bereiche.length > 1 && bereiche[0].von === abstand && bereiche.slice(1).every((x, i) => x.von === bereiche[i].zu! + abstand);
  const zaehlt = folgt(1);
  if (bereiche.length && (ab.length || bis.length || !(zaehlt || folgt(0)))) return null;
  // «Bis km 12 locker, ab km 12 zügig»: beide sagen dasselbe.
  if (ab.length > 1 || bis.length > 1 || (ab.length && (ganz == null || ab[0].von >= ganz)) || (ab.length && bis.length && ab[0].von !== bis[0].von)) return null;
  return alle.reduceRight((a, x) => {
    const neu = ab.includes(x)
      ? `die letzten ${rund(ganz! - x.von)} km`
      : bis.includes(x)
        ? `die ersten ${rund(x.von)} km`
        : bereiche.includes(x)
          ? `${rund(x.zu! - x.von + (zaehlt ? 1 : 0))} km`
          : `Min ${alsText([x.von, x.zu ?? x.von])}`;
    return `${a.slice(0, x.ab)}${neu}${a.slice(x.bis)}`;
  }, t);
}

export type InKilometern = {
  /** Der Text, jeder Kilometer als zehn Minuten. */
  text: string;
  /** Die ganze Einheit in denselben Minuten, samt den Zeiten von Ein- und Auslaufen, wenn der Text sie festlegt. */
  ganz: number | null;
  /** Die längste Strecke, und sie samt Ein- und Auslaufen davor: vielleicht ist das das Ganze. */
  laengste: number;
  vielleicht: number;
  /** Zeiten, die im Text wirklich Zeiten sind: Ein- und Auslaufen, Pausen, Steigerungen. */
  echt: number[];
  /** Was aus Kilometern wurde, von bis. */
  gezaehlt: [number, number][];
  /** Davon alles, was einen Schritt braucht: nicht «alle 5 km trinken». */
  teile: [number, number][];
  /** Und davon, was eine Pause sein kann. */
  ruhige: [number, number][];
  /** Eine einzige Strecke, und nichts, was sie teilt. */
  einfach: boolean;
};

/**
 * Die Einheit in Kilometern, so geschrieben, als wären es Minuten. `null`: der Hauptteil steht in Minuten da oder in
 * beidem. Ein Text: er steht in Kilometern da, aber so, dass offen bleibt, was gemeint ist.
 */
export function alsMinuten(detail: string, geplant?: number | null): InKilometern | string | null {
  let t = aufbereitet(detail).replace(GRENZE, "");
  if (!streckenIn(t).some((x) => x.art === "teil" && x.mal === 1) || IN_EINER_ZEIT.test(t)) return null;
  if (IN_WORTEN.test(t)) return "Zahl in Worten";

  // ── Zeiten daneben ──
  const echt: number[] = [];
  const rahmenZeiten: { ab: number; min: number }[] = [];
  let weg: [number, number] | null = null;
  for (const m of t.matchAll(ZEIT)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    const [davor, dahinter, um] = [t.slice(0, ab), t.slice(bis), umgebung(t, ab, bis)];
    if (NUR_SCHNELLER.test(dahinter)) continue;
    const w = [minuten(m[1], m[3]), minuten(m[2] ?? m[1], m[3])];
    const wiederholt = /[x×]\s*\(?\s*$/.test(davor);
    if (wiederholt || RAHMEN.test(um) || ERHOLUNG.test(um) || w[1] <= 1) {
      echt.push(...w.map(rund));
      // Ein- und Auslaufen in Minuten kommt zu den Kilometern dazu.
      if (!wiederholt && RAHMEN.test(um) && !ERHOLUNG.test(um) && w[1] > 1) rahmenZeiten.push({ ab, min: w[0] });
      continue;
    }
    // «16 km in 95 Min», «(ca. 95 Min)»: so lange dauert das Ganze, das ist kein eigener Teil.
    if (weg || !(geplant ? w.some((x) => nah(x, geplant, 0.1, 5)) : GANZE_ZEIT_DAVOR.test(davor))) return null;
    weg = [ab - /[\s,;/(–-]*(?:(?:in|ca\.?|rund|etwa|ungefähr|~|≈|insgesamt|gesamt|total|dauer:?)\s*)*$/i.exec(davor)![0].length, bis + /^\s*\)?/.exec(dahinter)![0].length];
  }
  const teilt = ANTEIL.test(t) || t.search(STELLE) >= 0;
  // «Einlaufen, 8 km zügig, auslaufen», «danach locker austraben»: wie lang das ist, sagt nur die geplante Dauer. Das kann
  // der gewöhnliche Weg. Teilt der Text daneben Kilometer auf, geht es nicht auf.
  const stuecke = t.replace(new RegExp(`((?:${RAHMEN.source})${W}*)\\s*\\(\\s*(?=\\D{0,6}\\d)`, "gi"), "$1: ").split(/[.,;](?!\d)|[()→|]|\s[+–—]\s|(?<![a-zäöü-]\s)(?<![a-zäöü])(?:dann|danach|und|anschliessend|plus|dazu|sowie)(?![a-zäöü])/i);
  const offen = (wort: RegExp) => stuecke.some((x) => wort.test(x) && !MENGE.test(x));
  if (offen(RAHMEN) || EIN_UND_AUS.test(t) || BLOECKE.test(t.replace(/\d+\s+[a-zäöü-]+\s+(?:à|zu|von|mit)\s+(?:je\s+)?(?=\d)/gi, ""))) return teilt ? "wie lang die Teile sind" : null;
  if (offen(REST) && !teilt && !GESAMT.test(t)) return null;
  const alle = streckenIn(t).filter((x) => x.art !== "takt");
  if (weg) {
    // «60 Min locker, die zweite Hälfte zügiger (~11 km)», «40 Min / 6 km»: es sind Minuten, und die Kilometer stehen daneben.
    const laengste = alle.reduce((a, x) => (x.w[1] > a.w[1] ? x : a), alle[0]);
    if (!laengste || laengste.ab > weg[0] || GESCHAETZT.test(t.slice(0, laengste.ab))) return null;
    // «95 Min locker (ca. 16 km)», «16 km in 95 Min»: beides ist die ganze Einheit, das liest der Aufbau selbst.
    if (!teilt && alle.length === 1) return null;
    t = `${t.slice(0, weg[0])}${/^[a-zäöü]/i.test(t.slice(weg[1])) ? " " : ""}${t.slice(weg[1])}`;
  }

  // ── Wie lang ist das Ganze? ──
  const strecken = streckenIn(t).filter((x) => x.art !== "takt");
  const teile = strecken.filter((x) => x.art === "teil" && x.mal === 1);
  if (!teile.length) return null;
  const summe = (l: Strecke[]) => l.reduce((a, x) => a + x.w[0] * x.mal, 0);
  const groesste = teile.reduce((a, x) => (x.w[1] > a.w[1] ? x : a));
  const rahmen = strecken.filter((x) => x.art === "rahmen");
  const andere = strecken.filter((x) => x !== groesste);
  const gesamt = GESAMT.exec(t);
  // «2 km einlaufen, 10 km als Negative Split, 2 km auslaufen» sind 14 km.
  const mitRahmen = groesste.w[1] + (rahmen.some((x) => x.ab < groesste.ab) ? summe(rahmen) : 0);
  let ganz = gesamt ? zahl(gesamt[1] ?? gesamt[2]) : null;
  // «18 km progressiv: 6 km locker, 6 km zügig, 6 km schnell», «14 km mit 3 km Einlaufen, …»: die Überschrift nennt die
  // Summe. Bei «5 km locker, 3 km zügig, 2 km locker» geht es nur zufällig auf.
  if (ganz == null && andere.length > 1 && strecken[0] === groesste && nah(summe(andere), groesste.w[1], 0.03)) {
    const dazwischen = t.slice(groesste.bis, strecken[1].ab);
    if (/:|^\s*[,.(]|(?<![a-zäöü])mit(?![a-zäöü])/.test(dazwischen)) ganz = groesste.w[1];
  }
  if (ganz == null && teilt) {
    // «Locker, die letzten 4 km zügig», «Nach 5 km 2 km zügig», «Longrun mit 5 km im Renntempo»: das Ganze steht nicht da.
    if (NUR_EIN_TEIL.test(t.slice(0, groesste.ab))) return null;
    // «Erst 3 km locker, nach 3 km 4 km zügig, danach 3 km locker»: zusammen mehr als die längste, also ist sie auch nur ein Teil.
    if (summe(andere.filter((x) => x.art === "teil")) > groesste.w[1] * 1.02) return "wie lang das Ganze ist";
    // «16 km Longrun. 2 km einlaufen, …»: ob das Einlaufen darin liegt, steht nicht da.
    if (rahmen.length && mitRahmen === groesste.w[1] && !/:/.test(t.slice(groesste.bis, rahmen[0].ab))) return "Strecke mit oder ohne Ein- und Auslaufen";
    // «4 km ruhig. Die letzten 2 km zügig»: hinter einem Einlaufen könnten es auch zwei Teile sein.
    if (rahmen.length && /[.;]\s+(?:die\s+)?letzten/i.test(t.slice(groesste.bis))) return "darin oder danach";
    ganz = mitRahmen;
  }
  // «8 km locker, Intervalle (4×400 m hart, dazwischen 300 m locker)»: in den acht Kilometern oder danach?
  if (ganz == null && strecken[0] === groesste && BLOCK_IN_KLAMMER.test(t.slice(groesste.bis))) return "darin oder danach";
  // «16 km Longrun, 10 Min einlaufen, …»: wie viele Kilometer das sind, weiss niemand.
  if (ganz != null && rahmenZeiten.some((x) => x.ab > groesste.ab && RAHMEN_VORNE.test(umgebung(t, x.ab, x.ab)))) return "Einlaufen in Minuten in einer Strecke";

  const text = stellenAlsTeile(t, ganz);
  if (text == null) return "Kilometer von bis: gezählt oder gemessen";
  const gelesen = streckenIn(text);
  const gezaehlt = (x: Strecke): [number, number] => [rund(x.w[0] * JE_KM), rund(x.w[1] * JE_KM)];
  const zeiten = rahmenZeiten.reduce((a, x) => a + x.min, 0);
  return {
    text: ersetze(text, gelesen),
    ganz: ganz == null ? null : rund(ganz * JE_KM + zeiten),
    laengste: rund(groesste.w[0] * JE_KM),
    vielleicht: rund(mitRahmen * JE_KM + zeiten),
    echt,
    gezaehlt: gelesen.map(gezaehlt),
    teile: gelesen.filter((x) => x.art !== "takt").map(gezaehlt),
    ruhige: gelesen.filter((x) => x.ruhig).map(gezaehlt),
    einfach: teile.length === 1 && !teilt,
  };
}

const istEcht = (km: InKilometern, n: number): boolean => km.echt.some((x) => Math.abs(x - n) < 0.02);
const liegtIn = (l: [number, number][], n: number): boolean => l.some(([a, b]) => n >= a - 0.02 && n <= b + 0.02);
const istGezaehlt = (km: InKilometern, n: number): boolean => liegtIn(km.gezaehlt, n);

/** «danach 40 Min zügig» in einer Beschriftung: wieder «4 km». `null`, wenn dort eine Zahl steht, die niemand genannt hat. */
export function wiederKilometer(s: string, km: InKilometern): string | null {
  let gut = true;
  const komma = (n: string) => String(rund(zahl(n) / JE_KM)).replace(".", ",");
  const aus = s
    .replace(new RegExp(String.raw`(?<![\d.,:]|\d\s)Min (${Z})(?:–(${Z}))?(?!\s*(?:s|sek|min|m|km)(?![a-zäöü])|[.,:]?\d)`, "g"), (_, a: string, b?: string) => `km ${komma(a)}${b ? `–${komma(b)}` : ""}`)
    .replace(new RegExp(String.raw`(?<![\d.,:])(${Z})(?:(${BIS})(${Z}))?\s*Min(?:uten)?(?!${W})`, "gi"), (roh: string, a: string, bis: string | undefined, b: string | undefined) => {
      const werte = [zahl(a), zahl(b ?? a)];
      if (werte.every((x) => istEcht(km, x))) return roh;
      gut &&= werte.every((x) => istGezaehlt(km, x));
      return `${komma(a)}${b ? `${bis}${komma(b)}` : ""} km`;
    });
  return gut ? aus : null;
}

const einzelne = (steps: WatchStep[]): { s: WatchSingleStep; mal: number; imBlock: boolean }[] =>
  steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s]).map((k) => ({ s: k as WatchSingleStep, mal: s.kind === "repeat" ? s.iterations : 1, imBlock: s.kind === "repeat" })));
const summeVon = (steps: WatchStep[], wert: (s: WatchSingleStep) => number): number => einzelne(steps).reduce((a, { s, mal }) => a + mal * wert(s), 0);
const kilometer = (steps: WatchStep[]): number => summeVon(steps, (s) => s.distanceMeters ?? 0) / 1000;
const zeitInMin = (steps: WatchStep[]): number => summeVon(steps, (s) => (s.distanceMeters ? 0 : (s.durationMinutes ?? 0)));

/** Woran sich eine Schrittfolge messen lässt: jede Länge, und bei Wiederholungen auch alle zusammen. */
const laengenVon = (steps: WatchStep[]): number[] => einzelne(steps).flatMap(({ s, mal }) => (s.durationMinutes ? [s.durationMinutes, s.durationMinutes * mal] : []));

/**
 * Die Schrittfolge mit Metern statt der gezählten Minuten. `null`, wenn von einem Schritt offen ist, ob er eine Zeit oder
 * eine Strecke meint. `reste`: Schritte, deren Länge nicht im Text steht. `genannt`: jede Strecke im Text hat ihren Schritt.
 */
function wiederMeter(steps: WatchStep[], km: InKilometern, tempo: number): { steps: WatchStep[]; reste: WatchSingleStep[]; imBlock: boolean; genannt: boolean } | null {
  const mitZeit = einzelne(steps).filter(({ s }) => (s.durationMinutes ?? 0) > 0);
  if (mitZeit.some(({ s }) => istEcht(km, s.durationMinutes!) && istGezaehlt(km, s.durationMinutes!))) return null;
  // «4×0,5 km hart» ohne Pause im Text: nimmt der Aufbau fünf Minuten an, sind das keine 500 m.
  if (mitZeit.some(({ s, imBlock }) => imBlock && ruht(s) && istGezaehlt(km, s.durationMinutes!) && !liegtIn(km.ruhige, s.durationMinutes!))) return null;
  // «4×2 km zügig» ohne Pause im Text: die Pause schätzt der Aufbau, und sie bleibt eine Zeit.
  const fremd = mitZeit.filter(({ s }) => !istEcht(km, s.durationMinutes!) && !istGezaehlt(km, s.durationMinutes!));
  const reste = fremd.filter(({ s, imBlock }) => !(imBlock && ruht(s)));
  // «12 km locker, am Ende 5×20 s Steigerungen»: die Zeiten darin sind auch ein Stück Weg, bei gewöhnlichem Tempo.
  const zeitDarin = summeVon(steps, (s) => (s.durationMinutes && !istGezaehlt(km, s.durationMinutes) && !reste.some((x) => x.s === s) && s.stepType !== "warmup" && s.stepType !== "cooldown" ? s.durationMinutes : 0));
  const zuViel = reste.length ? (zeitDarin * (JE_KM / tempo - 1)) / reste.length : 0;
  let gut = true;
  const eins = (s: WatchSingleStep): WatchSingleStep => {
    const [name, hinweis] = [s.description, s.hinweis].map((x) => (x ? wiederKilometer(x, km) : x));
    if (name === null || hinweis === null) gut = false;
    const neu = { ...s, ...(name ? { description: name } : {}), ...(hinweis ? { hinweis } : {}) };
    const min = s.durationMinutes ?? 0;
    const rest = reste.some((x) => x.s === s);
    if (!min || !(rest || istGezaehlt(km, min))) return neu;
    // Ein geschätzter Rest soll nicht genauer aussehen, als er ist.
    const meter = rest && zuViel ? Math.round(((min - zuViel) / JE_KM) * 2) * 500 : Math.round((min / JE_KM) * 1000);
    if (meter < 100) gut = false;
    const ohne = { ...neu, distanceMeters: meter };
    delete ohne.durationMinutes;
    return ohne;
  };
  const neu = steps.map((s): WatchStep => (s.kind === "repeat" ? { ...s, steps: s.steps.map(eins) } : eins(s)));
  if (!gut) return null;
  const laengen = laengenVon(steps);
  // Das Ganze selbst hat keinen Schritt, und die Überschrift über den Teilen auch nicht.
  const genannt = km.teile.every(([a, b]) => laengen.some((x) => x >= a - 0.02 && x <= b + 0.02) || (km.ganz != null && a >= km.laengste - 0.02));
  return { steps: neu, reste: reste.map((x) => x.s), imBlock: reste.some((x) => x.imBlock), genannt };
}

const ruht = (s: WatchSingleStep): boolean => s.stepType === "recovery" || s.stepType === "rest";
/** «4×1 km hart» ohne Pause im Text: zwei Minuten oder fünf, das ist dieselbe Lesart. */
const ohneAngenommenePausen = (steps: WatchStep[], km: InKilometern): string =>
  JSON.stringify(steps.map((s) => (s.kind !== "repeat" ? s : { ...s, steps: s.steps.map((k) => (ruht(k) && k.durationMinutes && !istEcht(km, k.durationMinutes) && !istGezaehlt(km, k.durationMinutes) ? { ...k, durationMinutes: 0 } : k)) })));

/** «12 km locker» in 25 geplanten Minuten: eine der beiden Zahlen stimmt nicht. */
function passtZurDauer(steps: WatchStep[], sport: string, geplant: number | null | undefined): boolean {
  const [km, [unten, oben]] = [kilometer(steps), TEMPO[sport] ?? [1, 45]];
  const tempo = geplant && km ? (geplant - zeitInMin(steps)) / km : unten;
  return tempo >= unten && tempo <= oben;
}

/**
 * Derselbe Aufbau wie für Minuten (`baue`), nur mit Kilometern. `null`: das liest der gewöhnliche Weg.
 *
 * Legt der Text die Gesamtstrecke nicht fest, darf er mit keiner anderen aufgehen. Von zwei Lesarten bleibt die, zu der
 * die geplanten Minuten passen, und wo beide passen, keine.
 */
export function baueKilometer(e: BauplanEingabe, baue: (e: BauplanEingabe) => Bauplan): Bauplan | null {
  const km = alsMinuten(e.detail, e.durationMin);
  if (!km) return null;
  // Ein Wort davor: «Summe 50 statt 150 Min» wären hier Kilometer, und lib/planDauer.ts liest den Grund.
  const nein = (grund: string): Bauplan => ({ ok: false, grund: `In Kilometern: ${grund}` });
  if (typeof km === "string") return nein(km);
  const gewoehnlich = TEMPO[e.sport]?.[2] ?? 6;
  type Lesart = { b: Extract<Bauplan, { ok: true }>; summe: number; offen: boolean; art: string };
  const lies = (ganz: number | null): Lesart | string => {
    const arbeitMin = e.arbeitMin && e.durationMin && ganz ? (e.arbeitMin / e.durationMin) * ganz : e.arbeitMin;
    const b = baue({ ...e, detail: km.text, durationMin: ganz, arbeitMin });
    if (!b.ok) return b.grund;
    const tempo = e.durationMin && ganz ? Math.min(Math.max((e.durationMin * JE_KM) / ganz, gewoehnlich * 0.7), gewoehnlich * 1.5) : gewoehnlich;
    const neu = wiederMeter(b.steps, km, tempo);
    const kurz = b.kurz ? wiederKilometer(b.kurz, km) : b.kurz;
    // «Rest locker» füllt auf, was vom Ganzen übrig ist. Ein Einlaufen ohne Länge hat niemand genannt.
    if (!neu || !neu.genannt || kurz === null || neu.imBlock || neu.reste.length > 2 || neu.reste.some((s) => s.stepType !== "interval")) return "geht nicht auf";
    return { b: { ...b, steps: neu.steps, ...(kurz ? { kurz } : {}) }, summe: summeVon(b.steps, (s) => s.durationMinutes ?? 0), offen: neu.reste.length > 0, art: ohneAngenommenePausen(b.steps, km) };
  };
  let lesarten: Lesart[] = [];
  let grund = "geht nicht auf";
  const nimm = (a: Lesart | string, ganz: number | null): void => {
    if (typeof a === "string") grund = a;
    else if (ganz == null || nah(a.summe, ganz, 0.02, 1)) lesarten.push(a);
  };
  if (km.ganz != null) nimm(lies(km.ganz), km.ganz);
  else {
    const erste = lies(null);
    nimm(erste, null);
    const summe = typeof erste === "string" ? km.vielleicht : erste.summe;
    for (const ganz of [km.vielleicht, ...[0.6, 0.75, 1.25, 1.5, 2].map((x) => Math.round(summe * x))]) {
      if (!lesarten.length && ganz !== km.vielleicht) continue;
      const a = lies(ganz);
      // «3×500 m zügig, 100 m Trab, 300 m hart, 200 m Trab»: mit einer grösseren Strecke wiederholt sich alles. Die geratene
      // trifft diese Lesart nur ungefähr, mit ihrer eigenen Länge geht sie auf.
      const genau = typeof a === "string" || a.offen ? ganz : Math.round(a.summe);
      nimm(genau === ganz ? a : lies(genau), genau);
    }
    // Was mit jeder Gesamtstrecke aufgeht, lässt sie offen.
    if (lesarten.some((a) => a.offen)) return km.einfach ? null : nein("Gesamtstrecke offen");
    lesarten = lesarten.filter((a, i) => lesarten.findIndex((x) => x.art === a.art) === i);
  }
  const passend = lesarten.filter((a) => passtZurDauer(a.b.steps, e.sport, e.durationMin));
  if (passend.length === 1 && (lesarten.length === 1 || e.durationMin)) return passend[0].b;
  // Eine einzige Strecke, die nichts teilt («15 Min einlaufen, 5 km Test»), liest der Aufbau auch so.
  if (km.einfach && !lesarten.length) return null;
  return nein(passend.length > 1 ? "mehrere Lesarten" : lesarten.length ? `passt nicht zu ${e.durationMin} Min` : grund);
}

/**
 * Text und Schritte für die Kontrolle, beide in gezählten Minuten. `null`: das vergleicht der gewöhnliche Weg. Ein Text:
 * die Einheit steht in Kilometern da, und niemand kann sagen, was gemeint ist.
 */
export function fuerDieKontrolle(detail: string, steps: WatchStep[], geplant?: number | null): { km: InKilometern; steps: WatchStep[]; gesamt: number; statt: string[] } | string | null {
  const km = alsMinuten(detail, geplant);
  if (!km || typeof km === "string") return km;
  // «Locker nach Gefühl, höchstens 10–11 km» als 60 Minuten am Stück: die Strecke steht daneben, wie bei jeder Zeit.
  if (km.einfach && !einzelne(steps).some(({ s }) => (s.distanceMeters ?? 0) >= 1000)) return null;
  // «40 Min zügig» ist nicht «4 km zügig», auch wenn hier beides vierzig heisst.
  const statt = einzelne(steps).flatMap(({ s }) => (s.durationMinutes && !istEcht(km, s.durationMinutes) && istGezaehlt(km, s.durationMinutes) ? [`${String(rund(s.durationMinutes / JE_KM)).replace(".", ",")} km`] : []));
  const eins = (s: WatchSingleStep): WatchSingleStep => {
    if (!(typeof s.distanceMeters === "number" && (s.distanceMeters >= 1000 || istGezaehlt(km, (s.distanceMeters / 1000) * JE_KM)))) return s;
    const { distanceMeters, ...rest } = s;
    return { ...rest, durationMinutes: rund((distanceMeters / 1000) * JE_KM) };
  };
  const neu = steps.map((s): WatchStep => (s.kind === "repeat" ? { ...s, steps: s.steps.map(eins) } : eins(s)));
  return { km, steps: neu, gesamt: summeVon(neu, (s) => s.durationMinutes ?? ((s.distanceMeters ?? 0) / 1000) * JE_KM), statt };
}
