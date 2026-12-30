// Welche Mengen nennt eine Planbeschreibung, und was ist jede davon? (R-135, 25.12.2026)
//
// Der erste Teil des Wegs vom Plantext zu den Uhr-Schritten (Ausdauer: lib/uhr/bauplanAusdauer.ts, Kraft: lib/uhr/bauplanKraft.ts).
// Gelesen wird, was dasteht: «5×6 Min», «3 Serien à 13×30/15 s», «mit je 2 Min Trabpause». Zahlen, die
// nie Aufbau sind (Zielwerte, Trittfrequenz, RPE, «alle 20 Min etwas essen»), werden vorher verdeckt.
// Bleibt danach eine Zahl uebrig, die niemand erklaeren kann, sagt das der Aufrufer, statt zu raten.
//
// Rein, ohne Datenbank.

import { zielAngaben, type ZielAngabe } from "../fuehrendeVorgabe";
import { kadenzStellen, type KadenzStelle } from "../kadenz";

/** Untere und obere Zahl; bei einer einzelnen Zahl beide gleich. */
export type Spanne = readonly [number, number];
/** Minuten oder Meter. */
export type Mass = { art: "zeit" | "strecke"; w: Spanne };

export type Angabe = {
  /** Stelle im Text, samt Anzahl und Serien davor. */
  ab: number;
  bis: number;
  /** Wiederholungen. */
  n: Spanne | null;
  serien: Spanne | null;
  mass: Mass | null;
  /** Aus der Kurzform «13×30/15 s». */
  pause: Mass | null;
  /** Das Wort zur Anzahl oder hinter dem Bindestrich: «steigerungen», «surges». */
  wort: string;
  /** «6×(3 Min … + 2 Min …)»: bis hierher reicht die Klammer, die mit wiederholt wird. */
  gruppeBis?: number;
};

export type Satzteil = {
  ab: number;
  bis: number;
  /** Gleich lang wie das Original, klein und ohne Umlaute. */
  text: string;
  satz: number;
  inKlammer: boolean;
  /** Das Zeichen oder Wort, das ihn abtrennt: «+», «/», «mit», «,» … */
  trenner: string;
  angabe: Angabe | null;
  ziele: ZielAngabe[];
  kadenz: KadenzStelle | null;
};

export type Gelesen = { teile: Satzteil[]; angaben: Angabe[]; ziele: ZielAngabe[]; ungelesen: string[]; text: string };

const GLEICH: Record<string, string> = {
  ä: "a", ö: "o", ü: "u", ß: "s", é: "e", è: "e", à: "a", "×": "x", "✕": "x", "–": "-", "—": "-", "‑": "-", "−": "-",
  "„": " ", "“": " ", "”": " ", "«": " ", "»": " ", "’": "'", "′": "'", "″": '"', "•": ";", "·": ";", "→": ";", "\u00a0": " ", "\t": " ",
};

/** «1. Hälfte» ist keine Menge: die Ziffer wird zum Buchstaben, erste oder zweite bleibt lesbar. */
const ORDNUNG = /(?<!\d)([12])(?=\.\s*(?:h(?:a|ae)lfte|teil(?![a-z])|drittel))/g;

/** Klein und ohne Umlaute, aber gleich lang: jede Stelle ist dieselbe Stelle im Original. */
export function gleichLang(text: string): string {
  let aus = "";
  for (let i = 0; i < text.length; i++) {
    const roh = text[i].toLowerCase();
    const z = roh.length === 1 ? roh : text[i];
    aus += GLEICH[z] ?? z;
  }
  return aus.replace(ORDNUNG, (z) => (z === "1" ? "e" : "z"));
}

/** Ohne das, was verneint ist: «keine Sprints ans Limit» ist kein Sprint, «ohne Pause» keine Pause. */
export const bejaht = (klar: string): string =>
  klar
    // «ggf. wieder erste Schwellen-Anteile» ist kein Schwellentraining.
    .replace(/(?<![a-z])(?:ggf|evtl|gegebenenfalls|eventuell|allenfalls|vielleicht)(?![a-z])\.?[^,;.:()]*/g, " ")
    .replace(/(?<![a-z])(?:kein(?:e[nmrs]?)?|ohne|statt|nicht|nie|weder|warum)(?![a-z])[^,;.:()]*/g, " ")
    // «Puls gut unter der Schwelle» beschreibt etwas Lockeres, «150 Hm bergauf» die Strecke.
    .replace(/(?<![a-z])(?:gut|deutlich|klar|weit|sicher|immer|stets|komplett)\s+unter(?:halb)?\s+(?:der|dem|deiner|deinem|des)\s+schwell[a-z]*|unterhalb\s+(?:der|des|deiner|deines)\s+schwell[a-z]*/g, " ")
    .replace(/(?:hm|hohenmetern?|hoehenmetern?)\s+(?:bergauf|bergab)/g, " ")
    // «genau wie am Sonntag beim Negative Split», «ein Fahrtspiel wäre dran, aber …», «Vorbereitung Feldtest».
    .replace(/(?<![a-z])(?:genau\s+)?wie\s+(?:am|beim|im|in|gestern|letzte[nrs]?|zuletzt|vor)(?![a-z])[^,;.:()]*/g, " ")
    .replace(/[^,;.:()]*(?<![a-z])(?:ware|waere|hatte|haette|wurde|wuerde)(?![a-z])[^,;.:()]*/g, " ")
    .replace(/(?<![a-z])(?:vorbereitung\s+(?:auf\s+|fur\s+|fuer\s+)?(?:den\s+|die\s+|das\s+)?|(?:vor|nach)\s+(?:dem|der|deinem|deiner|einem|einer)\s+)[a-z-]+/g, " ");

/** Ein Muster fuer den gleich langen Text: «ä» trifft auch «ae», «ss» auch «ß». */
export const rx = (muster: string, flags = ""): RegExp =>
  new RegExp(muster.replace(/ä/g, "(?:a|ae)").replace(/ö/g, "(?:o|oe)").replace(/ü/g, "(?:u|ue)").replace(/ss/g, "ss?"), flags);

const ZAHLWORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12, zwoelf: 12 };
const ZW = "zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn|zwolf|zwoelf";
const N = String.raw`(?:\d{1,2}|${ZW})`;
const STRICH = String.raw`\s*(?:-|bis)\s*`;
const zahl = (s: string): number => ZAHLWORT[s] ?? Number(s);
const spanne = (a: string, b?: string): Spanne => {
  const x = zahl(a);
  const y = b == null ? x : zahl(b);
  return x <= y ? [x, y] : [y, x];
};

// ── Zahlen, die kein Aufbau sind ────────────────────────────────────────────

const Z = String.raw`\d+(?:[.,]\d+)?`;
const ZZ = String.raw`${Z}(?:\s*(?:-|bis|/)\s*(?:~|ca\.?)?\s*${Z})?(?!\d|[:.,]\d)`;
const CA = String.raw`(?:ca\.?|~|rund|etwa|ungef(?:a|ae)hr|knapp|gut)?\s*`;

/** Ein ganzer Satz ueber Essen und Trinken: seine Zahlen sind nie Schritte. */
const VERPFLEGUNG = rx(
  String.raw`(?<![a-z])(?:kohlenhydrat|verpfleg|fueling|carbs?(?![a-z])|trink|getr(?:a|ae)nk|flasche|essen(?![a-z])|mahlzeit|portion|riegel|gels?(?![a-z])|snack|fr(?:u|ue)hst|koffein|kaffee|elektrolyt|natrium|protein|eiwei|magen)`,
);

const KEIN_AUFBAU: RegExp[] = [
  // Was war: «die 90 Min vom Samstag», «85 Min am 19.09.», «rund 180 Min/Woche».
  rx(String.raw`${ZZ}\s*(?:min(?:uten)?|km|h|std|stunden?)\s+(?:am|vom)\s+(?:(?:letzten|vergangenen|kommenden|nächsten)\s+)?(?:(?:mo|di|mi|do|fr|sa|so)(?:ntag|enstag|ttwoch|nnerstag|eitag|mstag|nntag)?(?![a-z])|\d{1,2}\.(?:\s?\d{1,2}\.)?)`, "g"),
  // Woran der Test gemessen wird: «gewertet nur die letzten 20 Min», «Zeit der 20 Minuten notieren».
  // «…, danach 10 Min auslaufen» gehoert nicht mehr dazu.
  rx(String.raw`gewertet(?:(?!,?\s*(?:und\s+)?(?:dann|danach|anschliessend|abschliessend|zum schluss)(?![a-z]))[^.;])*|(?:zeit|distanz|puls|pace|tempo|schnitt|leistung)\s+der\s+(?:letzten\s+)?${ZZ}\s*min(?:uten)?`, "g"),
  // «die letzten 20 Sek jeder Wiederholung ruhig bleiben»: ein Stueck IN der Wiederholung, kein eigenes.
  rx(String.raw`(?:ersten|letzten)\s+${ZZ}\s*(?:s|sek(?:unden)?|min(?:uten)?|m|meter)\s+(?:(?:jede[rs]?|pro|je|eine[rs]|in\s+jede[rm]?)\s+(?:[a-z]+\s+)?(?:wiederholung|intervall|abschnitt|block|belastung|wdh|runde|serie)|(?:der|des)\s+(?:wiederholung|intervalls|abschnitts|blocks|belastung))[a-z]*`, "g"),
  // «so hart, wie du 40 Min durchhalten kannst», «ein Tempo, das du 60 Min halten könntest»: ein Vergleich.
  rx(String.raw`(?<![a-z])(?:wie|als|das|die|den)\s+(?:du|man)(?![a-z])[^,;.:()]*`, "g"),
  // «am Ende wären noch etwa 30 s drin», «du könntest 5 Min weiterlaufen»: was waere, nicht was dran ist.
  rx(String.raw`[^,;.:()]*(?<![a-z])(?:wäre[nst]*|hätte[nst]*|würde[nst]*|könnte[nst]*)(?![a-z])[^,;.:()]*`, "g"),
  rx(String.raw`${ZZ}\s*-?\s*(?:min(?:uten)?|h|std|stunden?|km)\s*(?:/|pro|je)\s*woche|${ZZ}\s*-?\s*h-?\s*budget`, "g"),
  rx(String.raw`(?<![\d:,.x-])\d{1,3}\s+statt\s+\d{1,3}\s*(?:min(?:uten)?|km)(?![a-z])`, "g"),
  rx(String.raw`um\s*-?\s*${Z}\s*(?:-|bis)\s*-?\s*${Z}\s*%`, "g"),
  // Wie gross etwas ist: «+5–10 bpm Toleranz», «Load Ratio 1.83», «dein Ruhepuls lag bei 49».
  rx(String.raw`[+±]\s*${ZZ}\s*(?:bpm|w(?:att)?|%)(?![a-z])|(?:verhältnis|ratio|score|index)\s*(?:von|bei|:|~)?\s*${Z}|ruhepuls[^.;:)]*|notbremse\s*(?:bei|von|:|~)?\s*\d{2,3}|${ZZ}\s*(?:bpm|w(?:att)?)\s+toler`, "g"),
  rx(String.raw`(?:braucht|brauchen|dauert|dauern)\s+${CA}${ZZ}\s*(?:min(?:uten)?|s|sek(?:unden)?)(?![a-z])`, "g"),
  rx(String.raw`(?<![a-z])(?:binnen|innert|innerhalb(?:\s+von|\s+der\s+nächsten)?)\s+${CA}${ZZ}\s*(?:min(?:uten)?|h|std\.?|stunden?|tagen?)(?![a-z])`, "g"),
  // Gefuehl und Prozent.
  rx(String.raw`rpe\s*(?:~|ca\.?|um|von|bei|:|=)?\s*${ZZ}(?:\s*/\s*10)?`, "g"),
  rx(String.raw`${Z}(?:\s*-\s*${Z})?\s*/\s*10(?!\d|[/:.]\d)`, "g"),
  rx(String.raw`${ZZ}\s*(?:%|prozent)(?:\s*-\s*${Z}\s*%)?`, "g"),
  // Schwellen und Zonen.
  rx(String.raw`(?:lthr|hfmax|max(?:imal)?-?(?:puls|hf)|schwellenpuls|ftp|cp|critical power)\s*(?:von|bei|liegt bei|:|=|~|ca\.?)?\s*\d{2,3}`, "g"),
  rx(String.raw`(?<![a-z])z(?:one)?n?\s*-?\s*\d(?:[ab])?(?:\s*(?:-|/|und|bis|\+)\s*(?:z(?:one)?)?\s*\d(?!\s*(?:x|min|s\b|sek|km|m\b)))?`, "g"),
  rx(String.raw`(?<![a-z])(?:lt|aet|ant|vt)\s*-?[12]|vo\s*2|[12]\s*rm(?![a-z])|mx\s*-?\s*\d+|\(?r-\d+[a-z]?\)?|p\d{1,2}(?!\d)`, "g"),
  // Tempo ausserhalb der Kilometer-Angaben.
  rx(String.raw`\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?\s*(?:min\.?\s*)?(?:/|pro|je|auf)\s*100\s*m?`, "g"),
  rx(String.raw`(?:${Z}\s+und\s+)?${ZZ}\s*km\s*/\s*h`, "g"),
  rx(String.raw`${ZZ}\s*rpm`, "g"),
  // «Puls <152», «bis 152»: ein Puls ohne Einheit.
  rx(String.raw`[<>≤≥]\s*${Z}(?:\s*(?:min|km|h|bpm)(?![a-z]))?`, "g"),
  rx(String.raw`(?<![a-z])(?:bis|unter|max\.?)\s+(?:~|ca\.?\s*)?1\d\d(?!\d|[.,:]\d|\s*(?:x|-|min|s(?![a-z])|sek|km|m(?![a-z])|w(?![a-z])|watt|h(?![a-z])))`, "g"),
  rx(String.raw`(?:renn-?)?tempos?\s+über\s+${ZZ}\s*km|\d+(?:[.,]\d+)?\s*-?\s*(?:km|k)-?\s*(?:renn|wettkampf)?-?(?:tempo|pace|lauf|zeit)`, "g"),
  rx(String.raw`arbeit-?min(?:uten)?\s*:?\s*\d+(?!\s*min)`, "g"),
  // Gelaende, Wetter, Gewicht der Verpflegung.
  rx(String.raw`${ZZ}\s*(?:hm(?![a-z])|höhenmeter|m\s+(?:höhe|aufstieg|abstieg|steigung|gef(?:a|ae)lle))`, "g"),
  rx(String.raw`(?:abfahrt|abstieg|bergab|gefälle|anstieg)[^.;()]{0,30}?(?:unter|bis|max\.?|maximal|höchstens)\s+${ZZ}\s*m(?![a-z/])`, "g"),
  rx(String.raw`${ZZ}\s*(?:°|grad(?![a-z])|kcal|kj(?![a-z])|tss(?![a-z])|mmol|w\s*/\s*kg)(?:\s*c(?![a-z]))?`, "g"),
  rx(String.raw`${ZZ}\s*(?:g|kg|ml|cl|dl|l|liter)(?:\s*/\s*(?:h|std|stunde|kg))?(?![a-z])`, "g"),
  // Uhrzeit, Datum, Nummern.
  rx(String.raw`(?:um|ab|bis|vor|gegen)\s+\d{1,2}(?::\d{2})?\s*uhr|\d{1,2}:\d{2}\s*uhr|(?<![a-z])um\s+\d{1,2}:\d{2}(?!\d)`, "g"),
  rx(String.raw`${ZZ}\s*-?\s*(?:tage[ns]?|wochen?|monate?n?|jahre?n?)(?![a-z])`, "g"),
  rx(String.raw`(?<!\d)\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?`, "g"),
  rx(String.raw`\(\s*\d\s*\)|(?:^|\n)\s*\d\s*[.)](?=\s)`, "g"),
  rx(String.raw`(?<![a-z])(?:woche|kw|tag|phase|block|stufe|variante|teil|nr\.?|version)\s+\d{1,2}(?:\s*/\s*\d{1,2})?(?!\d|\s*(?:x|min|s\b|sek|km))`, "g"),
  rx(String.raw`\d(?:er|ern)?-?(?:wochen|tage|tages)(?![a-z])`, "g"),
  // Rat: wann, wie oft, wie lange vorher.
  rx(String.raw`alle\s+${CA}${ZZ}\s*min(?:uten)?\s+(?:für\s+)?${CA}${ZZ}\s*(?:min(?:uten)?|s|sek(?:unden)?)(?![a-z])`, "g"),
  rx(String.raw`alle\s+${CA}${ZZ}\s*(?:min(?:uten)?|km|s|sek|m)(?![a-z])`, "g"),
  rx(String.raw`(?<![a-z/.]|\d\s)(?:minuten?|kilometer|km)\s+${ZZ}(?!\s*(?:x|min|s\b|sek|km))`, "g"),
  rx(String.raw`(?:frequenz|richtung|statt)\s+(?:von|bei|um|~|ca\.?)?\s*${ZZ}(?!\s*(?:x|min|s\b|sek|km)|\s*-\s*\d)`, "g"),
  // Ein Tempo ohne «/km»: «Richtung 6:50», aber nicht «1:30 Trabpause».
  rx(String.raw`(?<![\d:x])\d:[0-5]\d(?:\s*(?:-|bis)\s*\d:[0-5]\d)?(?!\d|\s*(?:-|bis)\s*\d:[0-5]\d|\s*(?:min|h(?![a-z])|std|trab|geh|pause|locker|serien|erholung))`, "g"),
  // «Nach 20 Min 6×10 s Sprint» sagt dagegen, was davor kommt.
  rx(String.raw`(?<![a-z])(?:nach|ab|erst nach|sp(?:a|ae)testens nach|unter|ab der|ab dem)\s+${CA}${ZZ}\s*(?:min(?:uten)?|km|kilometern?|h|std|stunden?)(?![a-z])(?![^.;,:()]{0,25}\d\s*x)`, "g"),
  rx(String.raw`${CA}${ZZ}\s*(?:h|std\.?|stunden?|tagen?|tage)\s*(?:vorher|davor|vor(?![a-z])|danach|nach(?![a-z])|abstand|sp(?:a|ae)ter|pause|schlaf|erholung)`, "g"),
  rx(String.raw`(?<![a-z])(?:ggf\.?|evtl\.?|gegebenenfalls|eventuell|allenfalls|vielleicht|bei lust)\s[^.;,()]*`, "g"),
  rx(String.raw`(?:statt|lieber)\s+(?:nur\s+)?${ZZ}(?:\s*min(?:uten)?|\s*km)?(?!\s*x)(?![a-z])`, "g"),
  rx(String.raw`(?:mindestens|mind\.?)\s+${ZZ}\s*(?:h|std\.?|stunden?|tage)(?![a-z])`, "g"),
  rx(String.raw`(?:entspricht|sind|entsprechen|macht)\s+(?:das\s+)?${ZZ}\s*(?:min|km|m|s|sek)(?![a-z])\s*(?:etwa|ca\.?|rund|~)?\s*(?:${ZZ}\s*(?:min|km|m|s|sek)(?![a-z]))?`, "g"),
  // «Höhe bleibt deutlich unter der Grenze, ca. 10–11 km»: wie weit es ungefaehr wird.
  rx(String.raw`unter (?:der|deiner) grenze, (?:ca\.?\s*|~)?${ZZ}\s*km(?![a-z/])`, "g"),
  // «dein längster Lauf ist 10.9 km»: ein Vergleich. «17 Min untere Grenze, 18 Min obere Grenze» ist dagegen Aufbau,
  // darum endet die Suche am Komma.
  rx(String.raw`(?:längste[rn]?|median[a-z]*|maximum|bisherige[rnms]?|grenze)[^.;,()]{0,40}?[\s(](?:ca\.?\s*|~)?${ZZ}\s*(?:km|min(?:uten)?)(?![a-z/])`, "g"),
  rx(String.raw`${ZZ}\s*(?:min(?:uten)?|s|sek|bpm|schläge|watt|w)\s+(?:länger|kürzer|mehr|weniger|sp(?:a|ae)ter|früher|tiefer|höher)`, "g"),
];

/** Was nur gilt, wenn etwas anderes ausfaellt: «Plan B: Bei Absage 60 Min Rad …». */
export const ERSATZPLAN = /(?<![a-z])(?:plan b(?![a-z])|alternativ(?:e|plan)?\s*:|bei absage|f(?:a|ae)llt .{0,30} aus)[\s\S]*$/g;

/** Ein Satz mit einer Bedingung sagt, was sonst waere, nicht was dran ist. */
const BEDINGUNG = /^\s*(?:falls|wenn|sollte|sobald|normalerweise|nach wiederholung|bei (?:auff|m(?:u|ue)d|schwer|schmerz|bedarf|zeitmangel|zeitnot|wenig zeit|hitze|glatteis|sturm|starke[mnr]))/;

/** «Danach die Werte der letzten 20 Min notieren»: was mit dem Ergebnis geschieht, ist kein Schritt. */
const BIS_ZEICHEN = String.raw`(?:(?!\s-\s)[^,.;:()])*`;
const AUSWERTUNG = rx(`${BIS_ZEICHEN}(?<![a-z])(?:notier|aufschreib|auswert|gewertet|ausgewertet|massgebend)${BIS_ZEICHEN}`, "g");

/** Eine Grenze oder Schaetzung der ganzen Strecke, wenn daneben eine Zeit steht. */
const STRECKE_NEBENBEI = rx(String.raw`(?:höchstens|maximal|max\.?|unter(?:halb)?(?:\s+(?:der|einer)\s+grenze)?(?:\s+von)?|grenze(?:\s+von)?|rund|ca\.?|etwa|~|≈|ergibt|insgesamt|gesamt)\s*(?:ca\.?|rund|~)?\s*\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*(?:km|kilometer)(?![a-z/])`, "g");

// ── Mengen ──────────────────────────────────────────────────────────────────

const WERT = String.raw`\d{1,4}(?:[.,]\d{1,2}(?!\d)|:[0-5]\d)?`;
const EINHEIT = String.raw`(?:min(?:uten?)?(?![a-z])|'(?!')|sek(?:unden?)?(?![a-z])|sec(?![a-z])|s(?![a-z])|"|''|km(?![a-z/])|kilometern?(?![a-z])|m(?![a-z/])|metern?(?![a-z])|h(?![a-z])|std(?![a-z])|stunden?(?![a-z]))`;
/** Eine Zeit oder Strecke, auch als Bereich, auch «30-s-» in einem zusammengesetzten Wort. */
const MASS = new RegExp(String.raw`(?<![\d.,:§]|[a-wyz]|[a-z]x)(${WERT})\s*(${EINHEIT})?(?:${STRICH}(${WERT}))?\s*-?\s*(${EINHEIT})`, "g");
/** «mit 1:30 Trabpause»: Minuten und Sekunden, auch ohne Einheit. */
const UHR = /(?<![\d.,:§a-z])(\d:[0-5]\d)(?:\s*-\s*(\d:[0-5]\d))?(?=\s*(?:trab|geh|pause|locker|serien|erholung))/g;
/** «1 h 45 Min», «1 Std 15». */
const STUNDEN = /(?<![\d.,:§a-z])(\d)\s*(?:h|std\.?|stunden?)\s*(?:und\s*)?(\d{1,2})\s*(?:min(?:uten?)?(?![a-z])|'|(?![\d.,:a-z%]))/g;
/** «13×30/15 s», «3x (40/20)». */
const KURZFORM = new RegExp(String.raw`(?<![\d.,:§])(${N})(?:${STRICH}(${N}))?\s*(?:x|mal)\s*\(?\s*(\d{1,3})\s*(s|sek|min|")?\s*/\s*(\d{1,3})\s*(min|sek|s|")?(?![\d:%a-z])\)?`, "g");

/** Woerter, zu denen eine Anzahl gehoert. */
const STRUKTUR = rx(
  String.raw`(?:[a-z0-9]+-)*(?:abschnitte?n?|bl(?:o|oe)cken?|[a-z]*intervallen?|wiederholungen|wdh|serien?|s(?:a|ae)tzen?|runden?|steigerung(?:en|s(?:l(?:a|ae)ufen?|g(?:a|ae)ngen?))|[a-z]*antritten?|[a-z]*sprints?|beschleunigungen|[a-z]*surges?|belastungen|einlagen|phasen|durchg(?:a|ae)ngen?|stufen|strides|teile?n?|mal|spitzen|einsch(?:u|ue)ben?|h(?:u|ue)gel|anstiegen?)(?![a-z])`,
).source;
const SERIENWORT = String.raw`(?:serien?|s(?:a|ae)tzen?|bl(?:o|oe)cken?|sets?|runden?|durchg(?:a|ae)ngen?)`;
const FUELL = String.raw`(?:(?:a|zu|von|mit|je|jeweils|uber|ueber|ca\.?|rund|etwa|:|~|-)\s*)*`;
/** Bis zu zwei Eigenschaftswoerter: «3 kurze Steigerungen», «vier kurze, schnelle Abschnitte». */
const EIGEN = String.raw`(?:[a-z]+(?:e|en|er),?\s+){0,2}`;

const ANZAHL_X = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*(?:x|mal)\s*\(?\s*${FUELL}$`);
const ANZAHL_WORT = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s+${EIGEN}(${STRUKTUR})\s*\(?\s*${FUELL}$`);
const ANZAHL_VERBUND = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s+${EIGEN}$`);
const SERIEN_DAVOR = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*(?:${SERIENWORT}\s*(?:a|x|zu|mit|von|:|je|-|\(|\s)*|x\s*\(?\s*)$`);
/** Eine Anzahl ohne Mass: «3–4 Steigerungen». */
const NUR_ANZAHL = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*x?\s+${EIGEN}(${STRUKTUR})`, "g");

const MINUTEN: [RegExp, number][] = [
  [/^(?:min|')/, 1],
  [/^(?:sek|sec|s$|"|'')/, 1 / 60],
  [/^(?:h$|std|stunde)/, 60],
];
const wert = (s: string): number => {
  const [a, b] = s.split(":");
  return b == null ? Number(s.replace(",", ".")) : Number(a) + Number(b) / 60;
};
function mass(a: string, b: string | undefined, einheit: string): Mass {
  const e = einheit.replace(/^''$/, '"');
  const f = MINUTEN.find(([re]) => re.test(e))?.[1];
  const [x, y] = [wert(a), b == null ? wert(a) : wert(b)];
  const w = (faktor: number): Spanne => (x <= y ? [x * faktor, y * faktor] : [y * faktor, x * faktor]);
  return f != null ? { art: "zeit", w: w(f) } : { art: "strecke", w: w(/^k/.test(e) ? 1000 : 1) };
}

/** Alle Mengenangaben im verdeckten Text, in der Reihenfolge des Texts. */
export function leseAngaben(t: string): Angabe[] {
  const aus: Angabe[] = [];
  const belegt = (ab: number, bis: number) => aus.some((a) => a.ab < bis && a.bis > ab);
  const mitSerien = (ab: number, a: Omit<Angabe, "ab" | "serien">): Angabe => {
    const s = SERIEN_DAVOR.exec(t.slice(0, ab));
    return s ? { ...a, ab: s.index, serien: spanne(s[1], s[2]) } : { ...a, ab, serien: null };
  };

  for (const m of t.matchAll(KURZFORM)) {
    const e = m[4] ?? m[6] ?? "s";
    const bis = m.index + m[0].length;
    aus.push(mitSerien(m.index, { bis, n: spanne(m[1], m[2]), mass: mass(m[3], undefined, m[4] ?? e), pause: mass(m[5], undefined, m[6] ?? e), wort: "" }));
  }
  const einzeln: { ab: number; bis: number; mass: Mass }[] = [];
  for (const m of t.matchAll(STUNDEN)) {
    const min = Number(m[1]) * 60 + Number(m[2]);
    einzeln.push({ ab: m.index, bis: m.index + m[0].length, mass: { art: "zeit", w: [min, min] } });
  }
  for (const m of t.matchAll(UHR)) einzeln.push({ ab: m.index, bis: m.index + m[0].length, mass: mass(m[1], m[2], "min") });
  for (const m of t.matchAll(MASS)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    if (belegt(ab, bis) || einzeln.some((e) => e.ab < bis && e.bis > ab)) continue;
    const erste = mass(m[1], undefined, m[2] ?? m[4]);
    // «90 s-2 Min»: jede Zahl mit ihrer Einheit.
    const zweite = m[3] ? mass(m[3], undefined, m[4]) : erste;
    if (erste.art !== zweite.art) continue;
    einzeln.push({ ab, bis, mass: { art: erste.art, w: erste.w[0] <= zweite.w[0] ? [erste.w[0], zweite.w[0]] : [zweite.w[0], erste.w[0]] } });
  }
  for (const e of einzeln.sort((a, b) => a.ab - b.ab)) {
    const links = t.slice(0, e.ab);
    const verbund = /^-((?:[a-z0-9]+-)*[a-z]+)/.exec(t.slice(e.bis));
    const bis = e.bis + (verbund?.[0].length ?? 0);
    const x = ANZAHL_X.exec(links);
    const w = x ? null : ANZAHL_WORT.exec(links);
    const v = x || w || !verbund ? null : ANZAHL_VERBUND.exec(links);
    const m = x ?? w ?? v;
    const wort = w?.[3] ?? verbund?.[1] ?? "";
    if (!m || belegt(m.index, bis)) aus.push({ ab: e.ab, bis, n: null, serien: null, mass: e.mass, pause: null, wort });
    else {
      const zu = m[0].includes("(") ? t.indexOf(")", bis) : -1;
      aus.push({ ...mitSerien(m.index, { bis, n: spanne(m[1], m[2]), mass: e.mass, pause: null, wort }), ...(zu > 0 ? { gruppeBis: zu } : {}) });
    }
  }
  for (const m of t.matchAll(NUR_ANZAHL)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    if (!belegt(ab, bis)) aus.push({ ab, bis, n: spanne(m[1], m[2]), serien: null, mass: null, pause: null, wort: m[3] });
  }
  return aus.sort((a, b) => a.ab - b.ab);
}

// ── Satzteile ───────────────────────────────────────────────────────────────

const ABKUERZUNG = /(?:^|[^a-z])(?:ca|max|mind|bzw|inkl|z\.\s?b|d\.\s?h|wdh|sek|std|evtl|ggf|etc|usw|nr|u|o|stk|tr|lt|resp|e|z)$|(?:^|\D)\d$/;
/** Woerter, mit denen ein neuer Teil der Einheit beginnt. */
const VERBINDER = rx(String.raw`(?<![a-z])(?:dann|danach|anschliessend|abschliessend|darauf|dazwischen|darin|davon|dabei|drin|plus|sowie|gefolgt von|inkl\.?|inklusive|zwischen|zuerst|zunächst|vorher|vorab|nachher|zum schluss|zum ende|am ende|am schluss|eingestreut|in der (?:mitte|ersten hälfte|zweiten hälfte|1\. hälfte|2\. hälfte)|im letzten (?:drittel|viertel)|rest)(?![a-z])`, "g");
const VOR_ANGABE = rx(String.raw`(?<![a-z])(?:mit|und|je|jeweils|bei|als|nach|in)\s+(?:[a-z]+\.?\s+){0,2}$`);

/** Der Text in Satzteilen mit hoechstens je einer Mengenangabe. */
export function satzteile(t: string, original: string, angaben: Angabe[], ziele: ZielAngabe[], kadenz: KadenzStelle[]): Satzteil[] {
  const grenzen = new Map<number, { trenner: string; satz: boolean }>();
  const inAngabe = (i: number) => angaben.some((a) => a.ab < i && a.bis > i);
  const grenze = (i: number, trenner: string, satz = false) => {
    if (inAngabe(i) || i <= 0 || i >= t.length) return;
    const da = grenzen.get(i);
    grenzen.set(i, { trenner: da && !satz ? da.trenner : trenner, satz: satz || !!da?.satz });
  };
  const klammern: [number, number][] = [];
  let offen = -1;
  for (let i = 0; i < t.length; i++) {
    const z = t[i];
    if (z === "(" && !inAngabe(i)) offen = i;
    if (z === ")" && offen >= 0) {
      klammern.push([offen, i]);
      offen = -1;
    }
    if (z === "(" || z === ")") grenze(i + 1, z);
    if (z === ";" || z === "\n") grenze(i + 1, z, true);
    // «mit kurzen, schnellen Schritten» ist eine Angabe: so steht die Kadenz da, wenn er keine Zahl dafuer hat (lib/kadenz.ts).
    const zweiWoerter = z === "," && /kurze[nr]?$/.test(t.slice(Math.max(0, i - 6), i)) && /^\s*(?:schnelle|leichte)/.test(t.slice(i + 1, i + 12));
    if (z === "," && !zweiWoerter && !/\d/.test(t[i + 1] ?? "")) grenze(i + 1, ",");
    if (z === ":" && !/\d/.test(t[i + 1] ?? "")) grenze(i + 1, ":");
    // «30 Min. Auslaufen: …» ist ein Satzende, «10 Min. locker» nicht.
    const abgekuerzt = z === "." && (ABKUERZUNG.test(t.slice(Math.max(0, i - 8), i)) || (/(?:^|[^a-z])min$/.test(t.slice(Math.max(0, i - 4), i)) && /^\s+[a-zäöü]/.test(original.slice(i + 1, i + 4))));
    if (/[.!?]/.test(z) && /\s/.test(t[i + 1] ?? "") && !abgekuerzt) grenze(i + 1, ".", true);
    if (z === "+" && !/\d/.test(t[i - 1] ?? "")) grenze(i + 1, "+");
    // «30 s hart / 15 s locker», «30 s hart/15 s locker»: vor oder nach dem Strich steht eine Menge.
    if (z === "/" && (angaben.some((a) => (a.bis <= i && !/\S/.test(t.slice(a.bis, i))) || (a.ab > i && !/\S/.test(t.slice(i + 1, a.ab)))) || /\s/.test(t[i - 1] ?? ""))) grenze(i + 1, "/");
    if (z === "-" && /\s/.test(t[i - 1] ?? "") && /\s/.test(t[i + 1] ?? "")) grenze(i + 1, "-");
  }
  for (const m of t.matchAll(VERBINDER)) grenze(m.index, m[0]);
  for (const a of angaben) {
    const m = VOR_ANGABE.exec(t.slice(0, a.ab));
    if (m && angaben.some((b) => b.bis <= m.index)) grenze(m.index, m[0].trim().split(/\s+/)[0]);
  }
  // Zwei Angaben im selben Satzteil: die zweite beginnt einen neuen.
  for (let i = 1; i < angaben.length; i++) {
    const [vor, a] = [angaben[i - 1], angaben[i]];
    if (![...grenzen.keys()].some((g) => g >= vor.bis && g <= a.ab)) grenze(a.ab, "");
  }
  const stellen = [0, ...[...grenzen.keys()].sort((a, b) => a - b), t.length];
  const teile: Satzteil[] = [];
  let satz = 0;
  for (let i = 0; i + 1 < stellen.length; i++) {
    const [ab, bis] = [stellen[i], stellen[i + 1]];
    if (grenzen.get(ab)?.satz) satz++;
    const text = t.slice(ab, bis);
    if (!/[a-z0-9§]/.test(text)) continue;
    const drin = (x: { ab: number }) => x.ab >= ab && x.ab < bis;
    teile.push({
      ab,
      bis,
      text,
      satz,
      inKlammer: klammern.some(([a, b]) => a < ab && b >= ab),
      trenner: grenzen.get(ab)?.trenner ?? "",
      angabe: angaben.find(drin) ?? null,
      ziele: ziele.filter(drin),
      kadenz: kadenz.find((k) => k.von >= ab && k.von < bis) ?? null,
    });
  }
  return teile;
}

/** «dein Median-Gehen liegt bei 10:21/km», «zuletzt 5:58/km»: was war, nicht was dran ist. */
const VERGLEICH = /(?<![a-z])(?:dein(?:e[nmrs]?)?\s+(?:[a-z0-9.-]+\s+){0,4}(?:liegt|liegen|lag|lagen|lief|liefen|war|waren)|median[a-z-]*|(?:gestern|letztes mal|letzte woche|zuletzt)(?:\s+[a-z]+){0,2})\s*(?:bei|mit|um|zwischen)?\s*(?:ca\.?|rund|etwa|~)?\s*(?:§[§.,:-]*\s*(?:\/km|bpm|w(?:att)?)\s*(?:@|bei|mit|und)\s*)?$/;
/** «der Pulsdeckel liegt bei 130 bpm», «HF-Deckel ~128»: eine Obergrenze, kein Ziel in der Mitte. */
const DECKEL = /(?:deckel|obergrenze|limit|(?:puls|hf|watt)-?grenze)[a-z-]*(?:\s+(?:in|im|der|bei|von|auf|um|liegt|bleibt|ist|gilt|z§|zone|§|~|ca\.?|rund|etwa|unter))*\s*~?\s*$/;

/** «Kein Tempo unter 6:14/km», «nie unter 120 Puls»: was nicht sein soll, ist kein Ziel. */
const VERBOTEN = /(?<![a-z])(?:kein(?:e[nmrs]?)?|nie|niemals|nicht)(?![a-z])[^,;.:()]*$/;

/** «6×800 m in 3:20–3:28», «6×800 m bei 3:20 pro 800 m»: die Zeit je Wiederholung ist ein Tempo. */
const ZEIT_JE_WDH = /(?<=x\s*)(\d{3,4})\s*m(?:eter)?\s*(?:@|in|bei|a|je|zu)\s*(?:je\s*|ca\.?\s*|rund\s*|~\s*)?(\d{1,2}):([0-5]\d)(?:\s*(?:-|bis)\s*(\d{1,2}):([0-5]\d))?(?!\s*(?:min(?:uten)?\s*)?(?:\/|pro|je)\s*k|\s*(?:min(?:uten)?\s*)?(?:trab|geh|pause|locker|erholung))(?:\s*min(?:uten)?(?![a-z]))?(?:\s*(?:\/|pro|je|auf)\s*(?:\1\s*m(?:eter)?|wiederholung|intervall|wdh)(?![a-z]))?/g;

function zeitJeWdh(original: string, klar: string): ZielAngabe[] {
  return [...klar.matchAll(ZEIT_JE_WDH)].map((m) => {
    const km = Number(m[1]) / 1000;
    const sek = (a: string, b: string) => Math.round((Number(a) * 60 + Number(b)) / km);
    const von = sek(m[2], m[3]);
    const bis = m[4] ? sek(m[4], m[5]) : von;
    const ab = m.index + m[0].search(/\d{1,2}:/);
    return { groesse: "tempo", von: Math.min(von, bis), bis: Math.max(von, bis), roh: original.slice(ab, m.index + m[0].length), ab, bisStelle: m.index + m[0].length, kontrolle: false, nebenteil: false, abbruch: false };
  });
}

/** Der ganze Text, gelesen. `ungelesen` nennt jede Zahl, die keine der Regeln erklaert. */
export function leseText(original: string, rad: boolean, laufen = false): Gelesen {
  const klar = gleichLang(original);
  const ziele = [...zielAngaben(original), ...(laufen ? zeitJeWdh(original, klar) : [])].sort((a, b) => a.ab - b.ab);
  const kadenz = kadenzStellen(original, rad ? "rad" : "lauf");
  const zeichen = klar.split("");
  const verdecke = (ab: number, bis: number) => {
    for (let i = ab; i < bis; i++) if (/\d/.test(zeichen[i]) || (/[.,:]/.test(zeichen[i]) && /[\d§]/.test(zeichen[i - 1] ?? "") && /\d/.test(zeichen[i + 1] ?? ""))) zeichen[i] = "§";
  };
  for (const z of ziele) verdecke(z.ab, z.bisStelle);
  for (const k of kadenz) verdecke(k.von, k.bis);
  const suche = (re: RegExp) => {
    for (const m of zeichen.join("").matchAll(re)) verdecke(m.index, m.index + m[0].length);
  };
  suche(ERSATZPLAN);
  suche(/\([^)]*z\.\s?b\.[^)]*\)/g);
  for (const re of KEIN_AUFBAU) suche(re);
  // «vom 05.11. lag dein Tempo …»: der Punkt gehoert zum Datum, nicht zum Satz.
  for (const m of original.matchAll(/(?<!\d)\d{1,2}\.\s?\d{1,2}\.(?=\s+[a-zäöü]|\s*[,;)])/g)) zeichen[m.index + m[0].length - 1] = "§";
  for (const m of zeichen.join("").matchAll(AUSWERTUNG)) for (let i = m.index; i < m.index + m[0].length; i++) zeichen[i] = " ";
  // Ein Satz ueber Essen und Trinken, ausser er nennt selbst Wiederholungen.
  let ab = 0;
  for (const s of zeichen.join("").split(/(?<=[.!?;\n])(?=\s)/)) {
    if (BEDINGUNG.test(s) || (VERPFLEGUNG.test(s) && !/\d\s*x\s*\d/.test(s))) verdecke(ab, ab + s.length);
    ab += s.length;
  }
  if (leseAngaben(zeichen.join("")).some((a) => a.mass?.art === "zeit")) suche(STRECKE_NEBENBEI);

  const text = zeichen.join("");
  const angaben = leseAngaben(text);
  const rest = text.split("");
  for (const a of angaben) for (let i = a.ab; i < a.bis; i++) rest[i] = " ";
  const ungelesen = [...rest.join("").matchAll(/\d[\d.,:/-]*/g)].map((m) => original.slice(Math.max(0, m.index - 18), m.index + m[0].length + 14).replace(/\s+/g, " ").trim());
  const davor = (z: ZielAngabe) => text.slice(Math.max(0, z.ab - 60), z.ab).replace(/^.*[.;](?=\s)/, "");
  const verboten = (z: ZielAngabe) => VERBOTEN.test(davor(z)) && (z.groesse === "tempo" || /unter/.test(`${davor(z).slice(-12)} ${z.roh}`));
  const gueltig = ziele.filter((z) => !VERGLEICH.test(davor(z)) && !verboten(z)).map((z) => (z.von != null && z.von === z.bis && z.groesse !== "tempo" && DECKEL.test(davor(z)) ? { ...z, von: null } : z));
  return { teile: satzteile(text, original, angaben, gueltig, kadenz), angaben, ziele: gueltig, ungelesen, text };
}
