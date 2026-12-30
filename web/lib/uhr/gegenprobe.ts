// Steht auf der Uhr, was im Plan steht? Der zweite, unabhaengige Blick (R-135, 29.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// 2 Serien à 10×40/20 s standen im Plan, auf der Uhr stand ein Block von 28 Minuten. Die Planzeile sagte noch
// 28 Minuten, der Text beschrieb 46. Die Pruefung mass nur die Dauer: jede richtige Schrittfolge galt als falsch,
// und dafuer ging bei anderen Einheiten eine falsche durch, solange die Summe ungefaehr stimmte.
//
// Diese Datei misst deshalb nicht die Summe, sondern jede Zahl: jede Wiederholung und jede Dauer aus dem Text
// muss in den Schritten stehen, und jede Belastung in den Schritten muss aus dem Text kommen. Sie liest den Text
// SELBST und nicht ueber lib/uhr/bauplanLesen.ts: verliest sich der Erbauer, soll es hier auffallen. Nur die
// Schreibweise (`gleichLang`) ist geteilt.
//
// Sie urteilt nur ueber Ausdauer. Bei Kraft zaehlt die Uhr Saetze, das prueft lib/uhrStrukturTreue.ts.
//
// Rein, ohne Datenbank.

import type { WatchSingleStep, WatchStep } from "@/db/schema";
import { mitUmlauten } from "../umlaute";
import { gleichLang } from "./bauplanLesen";
import { findeUebung, KRAFT_FAMILIE } from "./garminKraft";

type Spanne = [number, number];
type Art = "zeit" | "strecke";

/** Eine Menge aus dem Text: Minuten oder Meter, samt Anzahl davor. */
export type Menge = {
  ab: number;
  bis: number;
  art: Art;
  w: Spanne;
  n: Spanne | null;
  serien: Spanne | null;
  /** So steht es da, fuer den Vergleich mit dem Text am Schritt. */
  roh: string;
  /** Braucht keinen Schritt: «alle 20 Min trinken», «die letzten 5 Min», «statt 2×13 Min». */
  frei: boolean;
  /** Die Dauer der ganzen Einheit: «Insgesamt ca. 60 Min», «Ca. 60 Min.» als eigener Satz, «60 Min: 10 Min einlaufen, …». */
  gesamt: boolean;
  /** Daneben steht, was in dieser Zeit zu tun ist: «2 Min Trabpause», «6 Min bei 200 W». */
  rolle: boolean;
  /** Die Pause zwischen den Wiederholungen: «dazwischen 2 Min Trab». */
  pause: boolean;
};

const WORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12, zwoelf: 12 };
const ANZ = String.raw`(?:\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn|zwolf|zwoelf)`;
const ZAHL = String.raw`\d{1,3}(?:[.,]\d+)?`;
const EINHEIT = String.raw`(?:min(?:uten|ute|\.)?|sek(?:unden|unde|\.)?|sec|std\.?|stunden?|km|kilometer|meter|[shm])(?![a-z0-9])`;
const BIS = String.raw`\s*(?:-|bis(?:\s+zu)?)\s*`;

const MENGE = new RegExp(String.raw`(?<![\d.,:/§]|[a-wyz]|[a-z]x)(${ZAHL})(?:\s*(${EINHEIT})?${BIS}(?:ca\.?\s*|~\s*)?(${ZAHL}))?\s*-?\s*(${EINHEIT})(?!\s*\/\s*[a-z])`, "g");
const zahl = (s: string): number => WORT[s] ?? Number(s.replace(",", "."));

const minuten = (e: string): number | null => (/^min/.test(e) ? 1 : /^s(?:ek|ec|$)/.test(e) ? 1 / 60 : /^(?:h$|std|stunde)/.test(e) ? 60 : null);

/** Woerter fuer ein Stueck, das mehrmals kommt. */
const STUECK = String.raw`(?:[a-z0-9]+-)*[a-z]*(?:steigerung|abschnitt|block|bloeck|intervall|wiederholung|wdh|antritt|sprint|beschleunigung|surge|belastung|einlage|phase|stufe|stride|spitze|einschub|einschueb)[a-z]*`;
const SERIE = String.raw`(?:serien?|satze?|saetze?|blocke?|bloecke?|runden?|sets?|durchgange?|durchgaenge?)`;
const FUELL = String.raw`(?:(?:a|von|zu|mit|uber|ueber|je|jeweils|ca\.?|rund|etwa|:|\(|~|-)\s*)*`;
const EIGEN = String.raw`(?:[a-z-]+(?:e|en|er),?\s+){0,3}`;
/** Vor einer Anzahl steht kein Buchstabe, ausser einem Malzeichen: «3x8x30 s». */
const VOR_ZAHL = String.raw`(?<![\d.,:§]|[a-wyz]|[a-z]x)`;
const MAL = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*(?:x|mal)\s*\(?\s*${FUELL}$`);
const VOR_STUECK = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}${STUECK}\s*${FUELL}$`);
const VERBUND = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})(?:${BIS}(${ANZ}))?\s+${EIGEN}$`);
/** «+ 4 Steigerungen»: wie viele, aber nicht wie lang. */
const OHNE_LAENGE = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}${STUECK}`, "g");
const SERIEN = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})(?:${BIS}(${ANZ}))?\s*(?:${SERIE}\s*(?:(?:a|x|zu|mit|von|je|:|\(|-)\s*)*|x\s*\(?\s*)$`);

/** Davor: es ist ein Zeitpunkt, ein Takt oder ein Teil von etwas, das schon dasteht. */
const FREI_DAVOR = new RegExp(String.raw`(?<![a-z])(?:alle|allen|nach|ab|innerhalb|innert|binnen|vor|seit|unter|uber|ueber|mindestens|maximal|max\.?|hochstens|hoechstens|spatestens|spaetestens|um|pro|jede[nrs]?|letzten?|ersten?|nachsten|naechsten|halben|gewertet[a-z ]*|der|die|den|dem|diese[nrms]?|(?:zeit|puls|schnitt|tempo|pace|leistung|distanz)\s+(?:der|uber|ueber))\s*(?:von\s+)?(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?$`);
/** Dahinter: «2 h vorher», «30 Min vor dem Start», «48 h nach dem Schwellenreiz», «180 Min pro Woche». */
const FREI_DAHINTER = /^\s*(?:pro|je|\/)\s*(?:woche|tag|stunde|h(?![a-z]))|^\s*(?:abstand|budget|grenze|am\s+\d{1,2}\.|vom\s+\d{1,2}\.)|^-(?:minuten-)?(?:test|feldtest|grenze|budget)|^\s*(?:vorher|zuvor|davor|vor\s+(?:dem|der|start|beginn)|nach\s+(?:dem|der|deine[mr])(?![a-z])|hohenmeter|hoehenmeter|hm(?![a-z])|bergauf\s+am\s+stuck)/;
/** «so hart, wie du 30 Min halten kannst», «ein Tempo, das du 60 Min durchhältst», «(<90 Min)»: ein Vergleich. */
const VERGLEICH = /(?<![a-z])(?:wie|als|das|die|den|der)\s+(?:du|man)(?![a-z])[^,.;:()]*$|[<>≤≥]\s*$/;
/** Was in dieser Zeit zu tun ist. Eine solche Zahl gehoert sicher auf die Uhr, jede andere nur vermutlich. */
const ROLLE =
  /(?<![a-z])(?:(?:ein|aus|an)(?:lauf|roll|fahr|schwimm|trab|geh|rad|kling)[a-z]*|warm[a-z-]*|aufwarm[a-z]*|aufwaerm[a-z]*|cool-?down|ausklang|[a-z-]*pausen?|[a-z-]*erholung|[a-z]*trab(?:en)?|gehen|locker[a-z]*|ruhig[a-z]*|zugig[a-z]*|zuegig[a-z]*|hart|schnell|steady|tempo|[a-z-]*schwellen?|sweet[ -]spot|am stuck|durchgehend|bergauf|kraul[a-z]*|fahrtspiel|fartlek)(?![a-z])|@|(?<![a-z])(?:bei|mit|im)\s+(?:ca\.?\s*)?\d/;
/** Das Pausenwort steht direkt bei der Zahl: in «3 Min Serienpause — Arbeitszeit ~20 Min» gehoert es nur zu den 3 Minuten. */
const ZWISCHEN = String.raw`(?<![a-z])(?:[a-z-]*pausen?|dazwischen|zwischen\s+(?:den|allen|jede[mr])\s+(?:wiederholung|intervall|belastung|block|bloeck|abschnitt|serie|satz|saetz|wdh)[a-z]*)`;
const PAUSE_DAVOR = new RegExp(String.raw`${ZWISCHEN}\s*(?:(?:je|jeweils|immer|nur|von|mit|a|ca\.?|rund|etwa|~|:|\()\s*)*$`);
const PAUSE_DAHINTER = new RegExp(String.raw`^\s*(?:(?!nach|vor|ohne|bis|und|dann|danach)[a-z-]+\s+){0,2}${ZWISCHEN}(?![a-z])`);
/** «Arbeitszeit 32 Min. Kurze Pausen halten …»: nach dem Punkt zaehlt nur noch das Wort direkt dahinter («2 Min. Pause»). */
const PAUSE_NACH_PUNKT = new RegExp(String.raw`^\s*${ZWISCHEN}(?![a-z])`);
/** «dazwischen (20 Min Arbeitszeit)»: die Summe der Belastungen, nie eine Pause. */
const ARBEIT_DAVOR = /(?<![a-z])(?:arbeit(?:szeit)?|belastungszeit|netto)\s*:?\s*(?:(?:ca\.?|rund|etwa|~|sind|von)\s*)*$/;
const ARBEIT_DAHINTER = /^\s*(?:reine\s+)?(?:arbeit(?:szeit)?|belastungszeit|netto)(?![a-z])/;
/** «Insgesamt rund 40 Min», «ca. 60 Min gesamt»: die Summe, kein Schritt. */
const GESAMT_DAVOR = /(?<![a-z])(?:insgesamt|gesamt(?:dauer|zeit)?|total|zusammen|alles in allem)\s*:?\s*(?:(?:in|sind|dauert|von|also|hochstens|max\.?|maximal)\s+)?(?:ca\.?\s*|rund\s+|etwa\s+|~\s*|knapp\s+)?$/;
const GESAMT_DAHINTER = /^\s*(?:insgesamt|gesamt|total|zusammen)(?![a-z])/;
/** «Ca. 46 Min.», «60 Min: 15 Min einlaufen, …»: ein Satz oder eine Ueberschrift nur aus dieser Zahl. */
const NUR_ZAHL_DAVOR = /^[\s(]*(?:(?:dauer|struktur|aufbau|ablauf|umfang)\s*[:(]?\s*)?(?:ca\.?|rund|etwa|ungefahr|~|knapp|gut)?\s*$/;
const NUR_ZAHL_DAHINTER = /^\s*\)?\s*(?::|$)/;
/** «Rest gleichmässig locker bis zum Ende»: wie lange, sagt nur die geplante Dauer. */
const OFFENER_REST = /(?<![a-z])rest(?:liche[nrs]?)?(?![a-z-])(?!\s+der\s+woche)|(?<![a-z])(?:locker|gleichmassig|ruhig|z1|z2|grundlage|weiter)(?![a-z])[^.,;]{0,25}\sbis\s+zum\s+(?:ende|schluss)(?![a-z])/;
/** Ein Satz, der nicht den Ablauf beschreibt: Ersatzplan, Vergleich, Vergangenes, Essen und Trinken. */
const FREI_SATZ =
  /(?<![a-z])(?:falls|statt|anstatt|anstelle|wenn|oder(?! rolle| rollen| gehen| traben| trab| geh)|sonst|andernfalls|lieber|notfalls|alternativ|variante|vorwoche|letzte woche|gestern|zuletzt|damals|bisher|frueher|fruher|morgen|ubermorgen|bisherig[a-z]*|maximum|median|braucht|brauchen|optional|mobili[a-z]*|mobility|dehn[a-z]*|stretch[a-z]*|blackroll|faszien[a-z]*|kohlenhydrat[a-z]*|verpflegung|fueling|trink[a-z]*|getrank[a-z]*|flasche|gel|gels|riegel|essen|mahlzeit|protein|koffein|elektrolyt[a-z]*|schlaf[a-z]*|sauna|wetter|regen|grad|dass|damit|weil|ware|waere|waren|waeren|hatte|haette|wurde|wuerde|konnte|koennte|wohlfuhl[a-z]*)(?![a-z])/;

/** «Plan B: 60 Min auf der Rolle, …»: ab hier steht, was gilt, wenn die Einheit ausfaellt. */
const ERSATZPLAN = /(?<![a-z])(?:plan b(?![a-z])|alternativ(?:e|plan)?\s*:|(?:ersatz|ausweich)(?:plan|einheit|programm)?\s*:|bei absage|fallt\s.{0,30}\saus(?![a-z]))/;
/** «Falls die Beine schwer sind, nur 3×5 Min»: der ganze Satz gilt nur unter einer Bedingung. */
const BEDINGT = /^\s*(?:und\s+|oder\s+|aber\s+)?(?:falls|wenn|sollte[nst]*|sobald|sonst|andernfalls|im zweifel|bei\s+(?:auffallig|mud|schwer|schmerz|zug\s|bedarf|zeitmangel|zeitnot|wenig\s+zeit|hitze|glatteis|sturm|starke[mnr])[a-z]*)(?![a-z])/;

/** «10×40/20 s» → «10×40 s / 20 s», «1 h 45 Min» → «105 Min», «1:30 Min» → «1.5 Min», «1-2-3-2-1 Min» → jede Zahl mit Min. */
function geebnet(text: string): string {
  const reihe = (liste: string, einheit: string) => (liste.match(/\d{1,3}(?:[.,]\d+)?/g) ?? []).map((x) => `${x} ${einheit}`).join(", ");
  return gleichLang(mitUmlauten(text))
    .replace(new RegExp(String.raw`(?<![\d.,:/§a-z-])(${ZAHL}(?:\s*[-/+]\s*${ZAHL}){2,})\s*(${EINHEIT})`, "g"), (_, l: string, e: string) => reihe(l, e))
    .replace(new RegExp(String.raw`(?<![\d.,:/§a-z-])(${ZAHL}(?:,\s+${ZAHL})*\s*(?:,|und|\+)\s+${ZAHL})\s*(${EINHEIT})`, "g"), (_, l: string, e: string) => reihe(l, e))
    .replace(/''/g, " sek ")
    .replace(/(\d)\s*"/g, "$1 sek ")
    .replace(/(\d)\s*'(?![a-z\d])/g, "$1 min ")
    .replace(/(?<![\d.,:/§])(\d)\s*(?:h|std\.?|stunden?)\s*(?:und\s*)?(\d{1,2})\s*(?:min(?:uten)?)?(?![\d:.,a-z])/g, (_, h: string, m: string) => `${Number(h) * 60 + Number(m)} min`)
    .replace(/(?<![\d.,:/§])(\d{1,2}):([0-5]\d)\s*(?:h|std|stunden)(?![a-z])/g, (_, h: string, m: string) => `${Number(h) * 60 + Number(m)} min`)
    .replace(/(?<![\d.,:/§])(\d{1,2}):([0-5]\d)\s*(?:min(?:uten)?)?(?=\s*(?:min|trab|geh|pause|locker|serien|erholung))/g, (_, m: string, s: string) => `${Number(m) + Number(s) / 60} min`)
    .replace(/(?<![\d.,:/§])(\d{1,3})\s*(s|sek|min)?\s*\/\s*(\d{1,3})\s*(sek(?:unden)?|min(?:uten)?|s)(?![a-z:\d])/g, (_, a: string, e: string | undefined, b: string, f: string) => `${a} ${e ?? f} / ${b} ${f}`)
    .replace(/(x\s*\(?\s*)(\d{1,3})\s*\/\s*(\d{1,3})(?!\s*[a-z:%\d])/g, "$1$2 s / $3 s");
}

/** Alle Mengen des Texts, in der Reihenfolge des Texts. */
export function mengenImText(detail: string): Menge[] {
  const t = geebnet(detail);
  const saetze: Spanne[] = [];
  let ab = 0;
  for (const m of t.matchAll(/[.!?;](?=\s+[a-z\d„(]|\s*$)|\n/g)) {
    // «ca. 7 Min», «3 Min. Pause» sind kein Satzende, «Ca. 46 Min. Nach Puls steuern» schon.
    const vorne = t.slice(Math.max(0, m.index - 6), m.index);
    const dahinter = t.slice(m.index + 1).trimStart();
    if (m[0] === "." && /(?:^|[^a-z])(?:ca|max|mind|bzw|inkl|wdh|evtl|ggf|nr|z\.?\s?b|d\.?\s?h)$/.test(vorne) && !/^(?:danach|dann|zum|am|anschl|hauptteil|arbeit)/.test(dahinter)) continue;
    // «die 2. Wiederholung», «am 5. Januar»; «Puls unter 130. Wenn …» ist dagegen ein Satzende.
    if (m[0] === "." && /(?:^|[^\d:/-])\d{1,2}$/.test(vorne) && /^(?:jan|feb|marz|maerz|apr|mai|jun|jul|aug|sep|okt|nov|dez|wiederholung|wdh|woche|intervall|serie|satz|block|runde|durchgang|halfte|haelfte|min|km|kilometer|lauf|tag|training|einheit|start|bis\s|und\s|\d)/.test(dahinter)) continue;
    if (m[0] === "." && /(?:^|[^a-z])(?:min|sek|std)$/.test(vorne) && /^(?:[a-z-]*pause|trab|geh|locker|ruhig|lauf|roll|ein(?:lauf|roll|fahr)|aus(?:lauf|roll|fahr)|hart|schnell|zugig|steady|bei|mit|im|in|bergauf|dazwischen|[a-z]*erholung|\(|,)/.test(dahinter)) continue;
    saetze.push([ab, m.index]);
    ab = m.index + 1;
  }
  saetze.push([ab, t.length]);
  const teil = (stelle: number): string => {
    const [von, bis] = saetze.find(([a, b]) => stelle >= a && stelle <= b) ?? [0, t.length];
    // Bis zum naechsten Komma oder Strich: der Rest des Satzes kann wieder Ablauf sein.
    const davor = t.slice(von, stelle).search(/[,:()][^,:()]*$/);
    const danach = t.slice(stelle, bis).search(/[,:()]| - /);
    return t.slice(davor < 0 ? von : von + davor + 1, danach < 0 ? bis : stelle + danach);
  };
  const aus: Menge[] = [];
  const ersatzAb = t.search(ERSATZPLAN);
  for (const m of t.matchAll(MENGE)) {
    const [von, bis] = [m.index, m.index + m[0].length];
    const f = minuten(m[4]);
    const f1 = m[2] ? minuten(m[2]) : f;
    if ((f == null) !== (f1 == null)) continue;
    const strecke = (e: string) => (/^k/.test(e) ? 1000 : 1);
    const erste = zahl(m[1]) * (f1 ?? strecke(m[2] ?? m[4]));
    const links = t.slice(Math.max(0, von - 90), von);
    const rechts = t.slice(bis, bis + 60);
    // «Side Plank 30 s je Seite» ist auf der Uhr eine Minute oder zweimal eine halbe.
    const beide = /^\s*(?:je|pro)\s+(?:seite|bein|arm)(?![a-z])/.test(rechts) ? 2 : 1;
    const zweite = (m[3] ? zahl(m[3]) * (f ?? strecke(m[4])) : erste) * beide;
    const wort = /^-(?:[a-z0-9]+-)*[a-z]+/.test(rechts);
    const a = MAL.exec(links) ?? VOR_STUECK.exec(links) ?? (wort ? VERBUND.exec(links) : null);
    const s = a ? SERIEN.exec(links.slice(0, a.index)) : null;
    const n = (x: RegExpExecArray | null): Spanne | null => (x ? [Math.min(zahl(x[1]), zahl(x[2] ?? x[1])), Math.max(zahl(x[1]), zahl(x[2] ?? x[1]))] : null);
    // «200 m einschwimmen (ca. 7 Min)»: in der Klammer dieselbe Menge, anders gesagt.
    // «Ca. 46 Min.», «Gesamt ca. 60 Min», «60 Min: 10 Min einlaufen, …»: die Dauer der ganzen Einheit.
    const [satzAb, satzBis] = saetze.find(([x, y]) => von >= x && von <= y) ?? [0, t.length];
    const gesamt = !a && f != null && (GESAMT_DAVOR.test(links) || GESAMT_DAHINTER.test(rechts) || (NUR_ZAHL_DAVOR.test(t.slice(satzAb, von)) && NUR_ZAHL_DAHINTER.test(t.slice(bis, satzBis))));
    const vorige = aus.at(-1);
    const geschaetzt = !a && !!vorige && vorige.art !== (f == null ? "strecke" : "zeit") && /\([^()]*$/.test(links) && !/\([^()]*$/.test(t.slice(Math.max(0, vorige.ab - 90), vorige.ab)) && /^[^()a-z]*\)/.test(rechts);
    const frei =
      gesamt ||
      (ersatzAb >= 0 && von > ersatzAb) ||
      BEDINGT.test(t.slice(satzAb, satzBis)) ||
      FREI_SATZ.test(teil(von)) ||
      VERGLEICH.test(links) ||
      // «48 h Abstand», «8 h Schlaf»: so lange trainiert niemand.
      (f === 60 && erste >= 600) ||
      (!a && (geschaetzt || FREI_DAVOR.test(links) || FREI_DAHINTER.test(rechts) || GESAMT_DAVOR.test(links) || GESAMT_DAHINTER.test(rechts) || /(?<![a-z])nach\s+(?:der|dem)\s+letzten(?![a-z])[^,.;()]*$/.test(links)));
    const pause = !a && !ARBEIT_DAVOR.test(links) && !ARBEIT_DAHINTER.test(rechts) && (PAUSE_DAVOR.test(links) || (/\.$/.test(m[0]) ? PAUSE_NACH_PUNKT : PAUSE_DAHINTER).test(rechts));
    aus.push({ ab: a ? von - links.length + (s?.index ?? a.index) : von, bis, art: f == null ? "strecke" : "zeit", w: [Math.min(erste, zweite), Math.max(erste, zweite)], n: n(a), serien: n(s), roh: t.slice(a ? von - links.length + (s?.index ?? a.index) : von, bis).trim(), frei, gesamt, rolle: pause || ROLLE.test(teil(von)), pause });
  }

  // «4×5 Min … Über 170 bpm dann nur 3×5 Min»: dieselbe Wiederholung nochmals, nur weniger davon.
  for (const m of aus) {
    if (m.n && !m.frei && /(?<![a-z])(?:nur|hochstens|maximal|max\.?)\s*(?:noch\s+)?$/.test(t.slice(Math.max(0, m.ab - 20), m.ab)) && aus.some((x) => x.n && x.ab < m.ab && x.art === m.art && x.n[0] > m.n![0] && Math.abs(x.w[0] - m.w[0]) < 0.01)) m.frei = true;
  }
  return aus;
}

// ── DIE SCHRITTE ────────────────────────────────────────────────────────────

/** Im Koppeltraining schaetzt der Kraftteil seine Satzzeiten: die stehen nie im Text. «Rudern» allein ist auch eine Sportart. */
export const istKraftSchritt = (s: WatchSingleStep): boolean =>
  Boolean(s.reps || (s.sport && KRAFT_FAMILIE.has(s.sport)) || (s.uebung && !/^rudern$/i.test(s.uebung.trim()) && findeUebung(s.uebung)));

type Flach = { art: Art; mass: number; typ: WatchSingleStep["stepType"]; block: number | null; mal: number; kraft: boolean };

const massVon = (s: WatchSingleStep): { art: Art; mass: number } =>
  typeof s.distanceMeters === "number" && s.distanceMeters > 0 ? { art: "strecke", mass: s.distanceMeters } : { art: "zeit", mass: s.durationMinutes ?? 0 };

function flach(steps: WatchStep[]): Flach[] {
  const eins = (s: WatchSingleStep, block: number | null, mal: number): Flach => ({ ...massVon(s), typ: s.stepType, block, mal, kraft: istKraftSchritt(s) });
  return steps.flatMap((s, i) => (s.kind === "repeat" ? s.steps.map((k) => eins(k, i, s.iterations)) : [eins(s, null, 1)]));
}

const passt = (ist: number, soll: Spanne, anteil = 0.03): boolean => ist >= soll[0] * (1 - anteil) - 0.02 && ist <= soll[1] * (1 + anteil) + 0.02;
/** Eine Steigerung: hoechstens 30 Sekunden oder 120 Meter. */
const istKurz = (art: Art, mass: number): boolean => (art === "zeit" ? mass <= 0.51 : mass <= 120);
/** Diese Menge oder dieselbe Steigerung, anders gemessen: «3×20 s» darf als 3×80 m dastehen. */
const trifft = (k: { art: Art; mass: number }, m: Menge): boolean => (k.art === m.art ? passt(k.mass, m.w) : istKurz(m.art, m.w[1]) && istKurz(k.art, k.mass));
const inSpanne = (n: number, s: Spanne): boolean => n >= s[0] && n <= s[1];

/** Die Belastungen eines Durchgangs, zusammenhaengende zusammengezaehlt: 70 s + 30 s Surge + … = 5 Min. */
function belastungen(kinder: Flach[]): { art: Art; mass: number }[] {
  const aus: { art: Art; mass: number }[] = [];
  let lauf: { art: Art; mass: number } | null = null;
  for (const k of kinder) {
    if (k.typ !== "interval") {
      lauf = null;
      continue;
    }
    aus.push({ art: k.art, mass: k.mass });
    if (lauf && lauf.art === k.art) {
      lauf.mass += k.mass;
      aus.push({ ...lauf });
    } else lauf = { art: k.art, mass: k.mass };
  }
  return aus;
}

export type Gegenprobe = {
  /** Wiederholungen aus dem Text, die in den Schritten fehlen: «2 Serien à 10×40 s». */
  fehlt: string[];
  /** Zeiten und Strecken aus dem Text, zu denen kein Schritt gehoert, obwohl danebensteht, was zu tun ist: «2 Min Trabpause». */
  offen: string[];
  /** Dasselbe ohne ein solches Wort: vielleicht nur Fliesstext. */
  unklar: string[];
  /** Belastungen in den Schritten, die der Text nicht nennt. */
  erfunden: string[];
  /** Jeder Schritt steht mit seiner Zahl im Text: dann gilt der Text, nicht die geplante Dauer. */
  ausgeschrieben: boolean;
};

const von = (a: number, b: number, zeig: (x: number) => string): string => (zeig(a) === zeig(b) ? zeig(a) : `${zeig(a)}–${zeig(b)}`);
/** «10×40 s», «5–6 Min», «1,5 km»: wie ein Mensch es schreibt. */
function massText(art: Art, [a, b]: Spanne): string {
  const zahlText = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
  if (art === "strecke") return b >= 1000 ? `${von(a / 1000, b / 1000, zahlText)} km` : `${von(a, b, zahlText)} m`;
  return b < 1.6 && b !== 1 ? `${von(a * 60, b * 60, (x) => String(Math.round(x)))} s` : `${von(a, b, zahlText)} Min`;
}
const alsText = (x: { art: Art; mass: number }): string => massText(x.art, [x.mass, x.mass]);
function mengeText(m: Menge): string {
  const anzahl = m.n ? `${von(m.n[0], m.n[1], String)}×` : "";
  return `${m.serien ? `${von(m.serien[0], m.serien[1], String)} Serien à ` : ""}${anzahl}${massText(m.art, m.w)}`;
}

/** Jede Zahl aus dem Text gegen jeden Schritt. */
export function gegenprobe(detail: string, steps: WatchStep[], opts: { durationMin?: number | null; gesamtMin: number }): Gegenprobe {
  const mengen = mengenImText(detail);
  // «Locker nach Gefühl»: ohne eine Zahl im Text gibt es nichts zu vergleichen.
  if (!mengen.some((m) => !m.frei)) return { fehlt: [], offen: [], unklar: [], erfunden: [], ausgeschrieben: false };
  const f = flach(steps);
  const bloecke = [...new Set(f.filter((x) => x.block != null).map((x) => x.block!))].map((i) => ({ i, mal: (steps[i] as Extract<WatchStep, { kind: "repeat" }>).iterations, kinder: f.filter((x) => x.block === i) }));
  const gedeckt = new Set<Menge>();

  // Jede Wiederholung.
  const fehlt: string[] = [];
  for (const m of mengen.filter((x) => x.n)) {
    const treffer = bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, m)));
    const alleine = f.filter((x) => x.block == null && x.typ === "interval" && trifft(x, m)).length;
    const serien = m.serien ?? ([1, 1] as Spanne);
    const gleiche = treffer.filter((b) => inSpanne(b.mal, m.n!));
    const drin = bloecke.some((b) => {
      const zahl = b.kinder.filter((k) => k.typ === "interval" && trifft(k, m)).length;
      return inSpanne(zahl, m.n!);
    });
    const summe = treffer.reduce((a, b) => a + b.mal, 0) + alleine;
    const ok = m.serien ? inSpanne(gleiche.length, serien) || (summe >= m.n![0] * serien[0] && summe <= m.n![1] * serien[1]) : gleiche.length > 0 || drin || inSpanne(summe, m.n!);
    if (ok) gedeckt.add(m);
    else if (!m.frei) fehlt.push(mengeText(m));
  }

  // Jede einzelne Menge: ein Schritt, ein Lauf zusammenhaengender Schritte, das Ganze oder die Arbeit.
  const summen: { von: number; bis: number; min: number }[] = [];
  const jeSchritt = steps.map((s) => (s.kind === "repeat" ? s.iterations * s.steps.reduce((a, k) => a + (massVon(k).art === "zeit" ? massVon(k).mass : NaN), 0) : massVon(s).art === "zeit" ? massVon(s).mass : NaN));
  for (let a = 0; a < steps.length; a++) {
    let min = 0;
    for (let b = a; b < steps.length; b++) {
      min += jeSchritt[b];
      if (Number.isNaN(min)) break;
      if (b > a || steps[a].kind === "repeat") summen.push({ von: a, bis: b, min });
    }
  }
  const arbeit = bloecke.reduce((a, b) => a + b.mal * b.kinder.filter((k) => k.typ === "interval" && k.art === "zeit").reduce((x, k) => x + k.mass, 0), 0);
  const einzelArbeit = f.filter((x) => x.block == null && x.typ === "interval" && x.art === "zeit").reduce((a, x) => a + x.mass, 0);
  // Strecken sind geschaetzt: beim Schwimmen liegt die Summe leicht ein Viertel daneben.
  const spiel = f.some((x) => x.art === "strecke") ? 0.3 : 0.12;
  const ganzes = (w: Spanne) => passt(opts.gesamtMin, w, spiel) || Math.abs(opts.gesamtMin - (w[0] + w[1]) / 2) <= 4;
  // «mehrmals 3 Min hochfrequent»: ohne Anzahl steht es als Text am Schritt.
  const amSchritt = geebnet(steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).flatMap((s) => [s.description ?? "", s.hinweis ?? ""]).join(" ; "));
  const [offen, unklar]: [string[], string[]] = [[], []];
  for (const m of mengen.filter((x) => !x.n)) {
    // «Trabpause 2 Min»: ein eigener Laufschritt ueber 2 Minuten ist keine Pause.
    const nurPause = m.pause && bloecke.length > 0;
    const alsSchritt = f.some((x) => x.art === m.art && passt(x.mass, m.w) && (!nurPause || x.typ === "recovery" || x.typ === "rest")) || (!nurPause && bloecke.some((b) => belastungen(b.kinder).some((k) => k.art === m.art && passt(k.mass, m.w))));
    const alsSumme = !nurPause && m.art === "zeit" && (summen.some((s) => passt(s.min, m.w, 0.04)) || ganzes(m.w) || passt(arbeit, m.w, 0.06) || passt(arbeit + einzelArbeit, m.w, 0.06));
    if (alsSchritt || alsSumme) gedeckt.add(m);
    else if (amSchritt.includes(m.roh.replace(/\.$/, ""))) continue;
    else if (!m.frei && !(m.art === "strecke" && streckeGeschaetzt(m, f))) (m.rolle ? offen : unklar).push(mengeText(m));
  }

  // Jede Belastung: aus dem Text, oder was zwischen Text und geplanter Dauer uebrig bleibt.
  const zeiten = mengen.filter((x) => !x.frei || gedeckt.has(x));
  const imText = (x: { art: Art; mass: number }) => mengen.some((m) => m.art === x.art && passt(x.mass, m.w));
  const inSumme = (i: number) => summen.some((s) => s.von <= i && s.bis >= i && s.bis > s.von && zeiten.some((m) => m.art === "zeit" && !m.n && passt(s.min, m.w, 0.04)));
  const dauer = opts.durationMin ? passt(opts.gesamtMin, [opts.durationMin, opts.durationMin], 0.15) || Math.abs(opts.gesamtMin - opts.durationMin) <= 5 : false;
  // Fuellt ein ruhiger Teil nur auf, was bis zur geplanten Dauer fehlt, ist er nicht erfunden.
  const fuellt = opts.durationMin != null && opts.gesamtMin <= opts.durationMin + 5;
  // «10 Min einrollen, dann Kadenz-Blöcke», «+ 4 Steigerungen»: wie lang sie sind, laesst der Text offen.
  const nenntBloecke = mengen.some((m) => m.n);
  const ohneLaenge = [...geebnet(detail).matchAll(OHNE_LAENGE)].filter((x) => !mengen.some((m) => m.n && x.index >= m.ab - 1 && x.index < m.bis)).map((x): Spanne => [zahl(x[1]), zahl(x[2] ?? x[1])]);
  const erfunden: string[] = [];
  // Nennt der Text selbst eine laengere Gesamtdauer oder einen Rest «bis zum Ende», steht nicht alles in Zahlen da.
  let ausgeschrieben = !OFFENER_REST.test(geebnet(detail)) && !mengen.some((m) => m.gesamt && m.w[0] > opts.gesamtMin * 1.15 && m.w[0] > opts.gesamtMin + 5);
  // Jeder einzelne Schritt braucht seine EIGENE Nennung: aus einer Zahl, die zweimal vorkommt, werden sonst zwei Schritte.
  const nennungen = (x: { art: Art; mass: number }) =>
    mengen.filter((m) => !m.frei && m.art === x.art && passt(x.mass, m.w)).reduce((a, m) => a + (m.n?.[1] ?? 1) * (m.serien?.[1] ?? 1), 0);
  // Pausen zaehlen nicht: «zwischen den Serien 3 Min» steht einmal da und kommt bei drei Serien zweimal.
  const einzelne = f.filter((x) => x.block == null && x.typ !== "recovery" && x.typ !== "rest");
  if (einzelne.some((x) => einzelne.filter((y) => y.art === x.art && Math.abs(y.mass - x.mass) < 0.02).length > nennungen(x))) ausgeschrieben = false;
  steps.forEach((s, i) => {
    if (s.kind === "single") {
      const x = massVon(s);
      if (istKraftSchritt(s) || imText(x)) return;
      if (s.stepType === "recovery" || s.stepType === "rest") ausgeschrieben = false;
      if (s.stepType === "interval" && !dauer && !fuellt && !inSumme(i)) erfunden.push(alsText(x));
      return;
    }
    const kinder = f.filter((k) => k.block === i && !k.kraft);
    const summeOk = belastungen(kinder).some((k) => imText(k));
    // Eine Pause ohne Zahl im Text ist geraten. Bis zu einer Minute zwischen Steigerungen macht das nichts aus.
    if (kinder.some((k) => k.typ !== "interval" && !imText(k) && !(k.art === "zeit" && k.mass <= 1))) ausgeschrieben = false;
    for (const k of kinder.filter((k) => k.typ === "interval")) {
      if (imText(k) || (summeOk && kinder.filter((y) => y.typ === "interval").length > 1)) continue;
      ausgeschrieben = false;
      // Steigerungen ohne Laenge im Text dauern 20 Sekunden oder 100 Meter: das ist kein eigener Einfall.
      if (nenntBloecke && !istKurz(k.art, k.mass) && !ohneLaenge.some((n) => inSpanne(s.iterations, n))) erfunden.push(alsText(k));
    }
  });
  return { fehlt, offen, unklar, erfunden, ausgeschrieben: ausgeschrieben && [fehlt, offen, unklar, erfunden].every((l) => l.length === 0) && !f.some((x) => x.kraft) };
}

/** «ca. 5,0 km» neben lauter Minuten: die Strecke der ganzen Einheit, geschaetzt. */
function streckeGeschaetzt(m: Menge, f: Flach[]): boolean {
  return m.w[1] >= 1000 && !f.some((x) => x.art === "strecke" && x.mass >= 1000);
}
