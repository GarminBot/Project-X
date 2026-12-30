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
import { gruppiereZiele } from "./bauplanZiele";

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
  /** «4×2:30 Min – 4 Min bei 120 W»: von bis, oder Belastung und Pause. */
  spanneOderPause?: true;
  /** «6×(3 Min … + 2 Min …)»: bis hierher reicht die Klammer, die mit wiederholt wird. */
  gruppeBis?: number;
  // Ab hier: was lib/uhr/bauplanFormen.ts zusammengelegt hat.
  /** Jede Wiederholung steht vollstaendig da («3×12 Min: je 4×(2 Min … + 1 Min …)»): eine Pause danach trennt die Serien. */
  voll?: true;
  /** Gehoert in die Wiederholung davor, als zweite Belastung oder als deren Pause. */
  glied?: "wechsel" | "pause";
  /** «1-2-3-2-1 Min»: mehrere Belastungen hintereinander, mit derselben Pause dazwischen. */
  reihe?: Glied[];
  /** «Die ersten drei bei 4:20/km, die letzten drei bei 4:10/km». */
  eigen?: { von: number; bis: number; ziele: ZielAngabe[]; teile: Satzteil[] }[];
  /** «10 Min Ein- und Auslaufen»: vielleicht zusammen so viel. */
  zusammen?: true;
  /** «3×12 Min mit je 3 Surges à 20 s»: kurze Spitzen in jedem Block. */
  spitze?: true;
  /** «ohne Pause dazwischen», «keine Pause zwischen den Serien»: dann kommt auch keine freie dazu. */
  ohnePause?: true;
  ohneSerienpause?: true;
  /** «Linkes Bein», «Rechtes Bein»: zwei gleich lange Stuecke in einer Wiederholung. */
  seite?: string;
  /** «…, danach 2 Min locker»: vielleicht nach jeder Wiederholung, vielleicht einmal. */
  jeRunde?: "pause" | "wechsel" | "komma";
  /** «3 Runden: 1 Min hart, 2 Min zügig, 1 Min hart»: die Teile einer Runde, hinter dem Doppelpunkt aufgezaehlt. */
  runde?: true;
  /** «8×100 m, Abgang 2:00», «6×2 Min, Start alle 4 Min»: Minuten von Start zu Start, die Belastung ist darin. */
  abgang?: number;
};
/** Eine Belastung aus einer Reihe, mit den Satzteilen, die sie beschreiben. */
export type Glied = { mass: Mass; ziele: ZielAngabe[]; teile: Satzteil[] };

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
  /** Schon entschieden (lib/uhr/bauplanFormen.ts): Ueberschrift, Einlaufen oder Auslaufen. */
  rolle?: "kopf" | "auf" | "aus";
  /** «locker auslaufen, bis 90 Min voll sind»: so lang ist die ganze Einheit, dieser Teil fuellt sie auf. */
  ganzes?: Mass;
  /** «4:30, 4:25 und 4:20/km»: beginnt hier, je ein Wert fuer eine Wiederholung. */
  folge?: ZielAngabe[];
  /** «3 Serien à 400 m, 300 m, 200 m zügig»: die Worte hinter der letzten Zahl gelten auch hier. */
  wie?: Satzteil;
  /** «15 Min einlaufen (10 Min locker, 5 Min steigernd)»: ein Schritt, und so geht er, woertlich. */
  dazu?: string;
};

export type Gelesen = { teile: Satzteil[]; angaben: Angabe[]; ziele: ZielAngabe[]; ungelesen: string[]; text: string };

const GLEICH: Record<string, string> = {
  ä: "a", ö: "o", ü: "u", ß: "s", é: "e", è: "e", à: "a", "×": "x", "✕": "x", "–": "-", "—": "-", "‑": "-", "−": "-",
  "„": " ", "“": " ", "”": " ", "«": " ", "»": " ", "’": "'", "′": "'", "″": '"', "•": ";", "·": ";", "→": ";", "\u00a0": " ", "\t": " ",
};

/** «1. Hälfte» ist keine Menge: die Ziffer wird zum Buchstaben, erste oder zweite bleibt lesbar. */
const ORDNUNG = /(?<!\d)([12])(?=\.\s*(?:h(?:a|ae)lfte|teil(?![a-z])|drittel))/g;

/** «10'000 m» → «10000 m»: das Zeichen trennt hier die Tausender, sonst heisst es Minuten. */
export const ohneTausender = (text: string): string => text.replace(/(?<![\d'’])(\d{1,2})['’](\d{3})(?=\s*(?:m|meter)(?![a-zäöüß]))/g, "$1$2");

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

const MENGENWORT: Record<string, number> = {
  eine: 1, einer: 1, einem: 1, einen: 1, zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwolf: 12, zwoelf: 12,
  funfzehn: 15, fuenfzehn: 15, zwanzig: 20, funfundzwanzig: 25, dreissig: 30, vierzig: 40, funfundvierzig: 45, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90,
};
const MIT_MENGENWORT = new RegExp(String.raw`(?<![a-z-])(${Object.keys(MENGENWORT).sort((a, b) => b.length - a.length).join("|")})\s+(minuten?|sekunden?|stunden?|kilometern?|metern?)(?![a-z])`, "g");
const KURZ = (einheit: string): string => (/^min/.test(einheit) ? "min" : /^sek/.test(einheit) ? "sek" : /^stu/.test(einheit) ? "std" : /^kil/.test(einheit) ? "km" : "m");
/** «Die längste Einheit der Woche, die einzige über eine Stunde»: ein Vergleich, keine Dauer. */
const NUR_VERGLICHEN = /(?<![a-z])(?:uber|ueber|unter|als|fast|knapp|gut|nach|vor|seit|innerhalb|binnen|innert)\s+$/;
/** «Nach der ersten Minute …», «nicht die erste Minute verpuffen»: ein Zeitpunkt oder ein Rat, keine Dauer. */
const ERSTE_MINUTE = /(?<!(?<![a-z])(?:nach|in|ab|bis|vor|wahrend|waehrend|seit|nicht|nie|schon)\s+(?:(?:die|der|den|dem)\s+)?(?:erste|letzte)[nr]?\s+)(?<=(?<![a-z-])(?:erste|letzte)[nr]?\s+)(minute|sekunde|stunde)(?![a-z])/g;
/** «eine halbe Stunde», «anderthalb Stunden». */
const TEIL_DER_STUNDE: [RegExp, string][] = [
  [/(?<![a-z-])(?:eine[nr]?\s+)?(?:anderthalb|eineinhalb)\s+stunden(?![a-z])/g, "90 min"],
  [/(?<![a-z-])(?:eine[nr]?\s+)?dreiviertelstunde(?![a-z])/g, "45 min"],
  [/(?<![a-z-])(?:eine[nr]?\s+)?viertelstunde(?![a-z])/g, "15 min"],
  [/(?<![a-z-])(?:eine[nr]?\s+)?halbe[nr]?\s+stunde(?![a-z])/g, "30 min"],
  [/(?<![a-z-])(?:eine[nr]?\s+)?halbe[nr]?\s+minute(?![a-z])/g, "30 sek"],
];
/** «Minute 0–8: einlaufen. Minute 8–38: …»: Zeitpunkte. Schliessen sie aneinander an, dauert jeder Teil dazwischen. */
const ZEITPUNKTE = /(?<![\d.,:/a-z])(?:(?:minuten?|min\.?)\s*)?(\d{1,3})\s*(?:-|bis)\s*(\d{1,3})(?:\s*(?:minuten?|min\.?|'))?(?:\s*:|(?=\s*\)\s*:))/g;

/** Zahlwoerter und Zeitpunkte als Ziffern, gleich lang: «drei Minuten» → «3    Minuten», «die letzte Minute» → «die letzte 1 min ». */
export function alsZiffern(klar: string): string {
  const fuell = (neu: string, alt: string) => neu.padEnd(alt.length).slice(0, Math.max(alt.length, neu.length));
  let t = klar;
  for (const [re, neu] of TEIL_DER_STUNDE) t = t.replace(re, (w) => fuell(neu, w));
  t = t.replace(MIT_MENGENWORT, (w, n: string, einheit: string, ab: number, alles: string) => (MENGENWORT[n] === 1 && /^stu/.test(einheit) && NUR_VERGLICHEN.test(alles.slice(Math.max(0, ab - 14), ab)) ? w : fuell(`${MENGENWORT[n]} ${KURZ(einheit)}`, w)));
  // «Die letzte Minute jedes Blocks bleibt gleich»: nur mit einer eigenen Vorgabe ist sie ein eigenes Stück.
  t = t.replace(ERSTE_MINUTE, (w, _einheit: string, ab: number, alles: string) => {
    const dahinter = alles.slice(ab + w.length);
    return EIGENER_WERT.test(dahinter) || (EIGENE_ART.test(dahinter) && !NUR_RAT.test(dahinter)) ? fuell(`1 ${KURZ(w)}`, w) : w;
  });
  const stellen = [...t.matchAll(ZEITPUNKTE)];
  const schliesst = stellen.length > 1 && stellen.every((m, i) => Number(m[1]) === (i ? Number(stellen[i - 1][2]) : 0) && Number(m[2]) > Number(m[1]));
  if (!schliesst) return t;
  let i = 0;
  // «Minute 15–45: 30 Min bei 180 W»: nennt der Teil seine Mengen selbst, zaehlen die.
  const nenntSelbst = (von: number, bis: number | undefined) => /\d\s*(?:min(?:uten?)?(?![a-z])|'|sek(?:unden?)?(?![a-z])|s(?![a-z])|x\s*\d)/.test(t.slice(von, bis));
  return t.replace(ZEITPUNKTE, (w, a: string, b: string, ab: number) => fuell(nenntSelbst(ab + w.length, stellen[++i]?.index) ? "" : `${Number(b) - Number(a)} min`, w));
}

/** Ohne das, was verneint ist: «keine Sprints ans Limit» ist kein Sprint, «ohne Pause» keine Pause. */
export const bejaht = (klar: string): string =>
  klar
    // «3 Min Z1» heisst wie «3 Min locker», «in Z4» fordert (siehe `zonen`).
    .replace(/(?<![a-z])(?:z(?:one)?n?|ga?)\s*-?\s*([¹³])[ab]?(?:\s*(?:-|\/|und|bis|\+)\s*(?:z(?:one)?|ga?)?\s*-?\s*§)?/g, (_, art: string) => (art === "¹" ? " locker " : " zonehart "))
    // «90 % der maximalen Herzfrequenz» misst, es ist kein «Maximal».
    .replace(/(?<![a-z])maximale?[nrs]?\s+(?:herzfrequenz|puls(?:es)?|hf|sauerstoffaufnahme)(?![a-z])/g, " ")
    // «ggf. wieder erste Schwellen-Anteile» ist kein Schwellentraining.
    .replace(/(?<![a-z])(?:ggf|evtl|gegebenenfalls|eventuell|allenfalls|vielleicht)(?![a-z])\.?[^,;.:()]*/g, " ")
    .replace(/(?<![a-z])(?:kein(?:e[nmrs]?)?|ohne|statt|nicht|nie|weder|warum)(?![a-z])[^,;.:()]*/g, " ")
    // «klar ruhiger als Schwellentempo» sagt, was es nicht ist.
    .replace(/(?<![a-z])(?:ruhiger|langsamer|lockerer|leichter|sanfter|tiefer|weniger|schneller|harter|haerter|zugiger|zuegiger|flotter|hoher|hoeher|mehr)\s+als\s+[^,;.:()]*/g, " ")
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
export const zahlAus = (s: string): number => ZAHLWORT[s] ?? Number(s);
const spanne = (a: string, b?: string): Spanne => {
  const x = zahlAus(a);
  const y = b == null ? x : zahlAus(b);
  return x <= y ? [x, y] : [y, x];
};

// ── Zahlen, die kein Aufbau sind ────────────────────────────────────────────

const Z = String.raw`\d+(?:[.,]\d+)?`;
const ZZ = String.raw`${Z}(?:\s*(?:-|bis|/)\s*(?:~|ca\.?)?\s*${Z})?(?!\d|[:.,]\d)`;
const CA = String.raw`(?:ca\.?|~|rund|etwa|ungef(?:a|ae)hr|knapp|gut)?\s*`;

/** Bis zum naechsten Satzzeichen oder Gedankenstrich. */
const BIS_ZEICHEN = String.raw`(?:(?!\s-\s)[^,.;:()])*`;

/** Ein ganzer Satz ueber Essen und Trinken: seine Zahlen sind nie Schritte. */
const ESSEN = String.raw`(?<![a-z])(?:kohlenhydrat|verpfleg|fueling|carbs?(?![a-z])|trink|getr(?:a|ae)nk|flasche|iss(?![a-z])|essen(?![a-z])|mahlzeit|portion|riegel|gels?(?![a-z])|snack|fr(?:u|ue)hst|koffein|kaffee|elektrolyt|natrium|protein|eiwei|magen)`;
const VERPFLEGUNG = rx(ESSEN);
const VERPFLEGUNG_TEIL = rx(`${BIS_ZEICHEN}${ESSEN}${BIS_ZEICHEN}`, "g");
/** «10 Min einlaufen», «24 Min zügig»: davor beschreibt derselbe Satz den Ablauf. */
const MIT_ABLAUF = rx(String.raw`\d\s*min(?:uten)?\s+(?:[a-z]+\s+)?(?:(?:ein|aus|warm)[a-z-]*(?:lauf|roll|fahr(?!t)|schwimm|trab|walk|jogg|radel|up)|(?:locker|ruhig|zügig|flott|hart|steady|tempo|z(?:one)?\s?[1-7¹³§])(?![a-z]))`);

/** «10 km Pace», «5 km Renntempo»: wie jemand über diese Strecke läuft. Als Lauf ist es ein Teil: «5 km Tempodauerlauf». */
const VOR_DEM_TEMPO = "(?:renn|wettkampf|ziel)?-?";
const LAUFEN_STATT_TEMPO = "(?!-?(?:dauer|lauf|läufe|wechsel|block|blöcke|einheit|abschnitt|training|steigerung|stück|teil))";
/** «im 10 km Tempo», «dein 5 km Tempo», «5×3 Min hart (10 km Tempo)»: davor steht schon, was zu tun ist. */
const NENNT_NUR_DAS_TEMPO =
  String.raw`(?<=(?<![a-z])(?:im|in|am|vom|zum|beim?|unter|knapp|nahe|wie|dein(?:e[mnrs]?)?|das|dem|der|den|aktuelle[mnrs]?|geschätzte[mnrs]?)\s+|[=@]\s*|\d\s*x(?:(?!(?<![a-z])(?:und|dann|danach|plus|mit)(?![a-z]))[^.,;:]){0,60}[\s(])`;

/** Eine Zahl mit eigener Einheit: «1 Min», «400 m», «3×». */
const MIT_EINHEIT = String.raw`\d|[.,:]\d|\s*(?:x|min|s(?![a-z])|sek|h(?![a-z])|std|km|m(?![a-z])|meter)`;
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
  rx(String.raw`${BIS_ZEICHEN}(?<![a-z])(?:wäre[nst]*|hätte[nst]*|würde[nst]*|könnte[nst]*)(?![a-z])${BIS_ZEICHEN}`, "g"),
  rx(String.raw`${ZZ}\s*-?\s*(?:min(?:uten)?|h|std|stunden?|km)\s*(?:/|pro|je)\s*woche|${ZZ}\s*-?\s*h-?\s*budget`, "g"),
  rx(String.raw`(?<![\d:,.x-])\d{1,3}\s+statt\s+\d{1,3}\s*(?:min(?:uten)?|km)(?![a-z])`, "g"),
  rx(String.raw`um\s*-?\s*${Z}\s*(?:-|bis)\s*-?\s*${Z}\s*%`, "g"),
  // Wie gross etwas ist: «+5–10 bpm Toleranz», «Load Ratio 1.83», «dein Ruhepuls lag bei 49».
  rx(String.raw`[+±]\s*${ZZ}\s*(?:bpm|w(?:att)?|%)(?![a-z])|(?:verhältnis|ratio|score|index)\s*(?:von|bei|:|~)?\s*${Z}|ruhepuls[^.;:)]*|notbremse\s*(?:bei|von|:|~)?\s*\d{2,3}|${ZZ}\s*(?:bpm|w(?:att)?)\s+toler`, "g"),
  rx(String.raw`(?:braucht|brauchen|dauert|dauern)\s+${CA}${ZZ}\s*(?:min(?:uten)?|s|sek(?:unden)?)(?![a-z])`, "g"),
  rx(String.raw`(?<![a-z])(?:binnen|innert|innerhalb(?:\s+von|\s+der\s+nächsten)?)\s+${CA}${ZZ}\s*(?:min(?:uten)?|h|std\.?|stunden?|tagen?)(?![a-z])`, "g"),
  // Gefuehl und Prozent.
  // «5×3 Min bei RPE 8 / 1 Min locker»: die Minute hinter dem Strich gehört nicht mehr dazu.
  rx(String.raw`rpe\s*(?:~|ca\.?|um|von|bei|:|=)?\s*${Z}(?:\s*(?:-|bis|/)\s*(?:~|ca\.?)?\s*${Z}(?!${MIT_EINHEIT}))?(?!\d|[:.,]\d)(?:\s*(?:/|von|auf)\s*10(?!${MIT_EINHEIT}))?`, "g"),
  // «7–8/10», «8 von 10», «7 auf der 1-10-Skala», aber nicht «8×20/10».
  rx(String.raw`(?<![\d.,:x]|x\s)(?:10|\d)(?:[.,]\d)?(?:\s*(?:-|bis)\s*(?:10|\d)(?:[.,]\d)?)?\s*(?:/|von|auf)\s*(?:der\s+)?(?:1\s*-\s*)?10(?:er)?(?!\d|[/:.]\d|\s*(?:x|min|s(?![a-z])|sek|km|m(?![a-z])|wiederhol|wdh|interv|serie|bl))`, "g"),
  rx(String.raw`${ZZ}\s*(?:%|prozent)(?:\s*-\s*${Z}\s*%)?`, "g"),
  // Schwellen und Zonen.
  rx(String.raw`(?:lthr|hfmax|max(?:imal)?-?(?:puls|hf)|schwellenpuls|ftp|cp|critical power)\s*(?:von|bei|liegt bei|:|=|~|ca\.?)?\s*\d{2,3}`, "g"),
  rx(String.raw`(?<![a-z])z(?:one)?n?\s*-?\s*\d(?:[ab])?(?:\s*(?:-|/|und|bis|\+)\s*(?:z(?:one)?)?\s*\d(?!\d|\s*(?:x|min|s\b|sek|km|m\b)))?`, "g"),
  rx(String.raw`(?<![a-z])(?:lt|aet|ant|vt)\s*-?[12]|vo\s*2|[12]\s*rm(?![a-z])|mx\s*-?\s*\d+|\(?r-\d+[a-z]?\)?|p\d{1,2}(?!\d)`, "g"),
  // «G1/G2», «GA1», «30/30er»: Namen.
  rx(String.raw`(?<![a-z])ga?-?[123](?:\s*(?:-|/|und|bis|\+)\s*(?:ga?-?)?[123])?(?![\d.,:]?\d|\s*(?:x|min|s\b|sek|km))`, "g"),
  rx(String.raw`(?<![\d.,:x-])\d{1,3}\s*[/-]\s*\d{1,3}\s*-?er(?:n|s)?(?![a-z])`, "g"),
  // «Halbmarathontempo (21,1 km)», «Trittfrequenz frei, im Intervall eher hoch (95–105)»: eine Zahl zum Wort davor.
  rx(String.raw`(?:tempo|pace)\s*\(\s*(?:ca\.?\s*)?${Z}\s*km\s*\)`, "g"),
  rx(String.raw`(?:frequenz|kadenz)[^.;()]*\(\s*(?:ca\.?\s*|~\s*)?\d{2,3}\s*-\s*\d{2,3}\s*\)`, "g"),
  // Tempo ausserhalb der Kilometer-Angaben.
  rx(String.raw`\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?\s*(?:min\.?\s*)?(?:/|pro|je|auf)\s*100\s*m?`, "g"),
  rx(String.raw`(?:${Z}\s+und\s+)?${ZZ}\s*km\s*/\s*h`, "g"),
  rx(String.raw`${ZZ}\s*rpm`, "g"),
  // «Schlagzahl 22–24», «bei ruhiger Schlagzahl (18–20)»: Schläge pro Minute, beim Rudern und Schwimmen.
  rx(String.raw`(?:schlagzahl|schlagfrequenz|zugfrequenz|zugzahl)[^\d.;]{0,24}\d{2}(?:\s*(?:-|bis)\s*\d{2})?(?!\d|\s*(?:x|min|s(?![a-z])|sek|km|m(?![a-z])))(?:\s*(?:/|pro)\s*min(?:ute)?)?`, "g"),
  // «bei 20 Schlägen pro Minute», «22–24 Schläge/min»: dasselbe, die Zahl steht davor.
  rx(String.raw`${CA}${ZZ}\s*(?:ruder|arm)?(?:schläge?n?|zügen?)\s*(?:/|pro|je|in der)\s*min(?:ute)?(?![a-z])`, "g"),
  // «zwischen den 50ern 30 s Pause»: die Strecke von eben als Name der Wiederholung.
  rx(String.raw`(?<=(?<![a-z])(?:zwischen|nach|bei)\s+(?:den|allen|jedem|jeder)\s+)\d{2,4}\s*-?\s*ern?(?![a-z])`, "g"),
  // «Serie 1: 8×40 s …. Serie 2: …»: Ueberschriften, gezaehlt wird darunter.
  rx(String.raw`(?<![a-z])(?:serie|satz|runde|set|abschnitt|intervall|durchgang)\s+\d{1,2}(?=\s*:)`, "g"),
  // «Puls <152», «bis 152»: ein Puls ohne Einheit.
  rx(String.raw`[<>≤≥]\s*${Z}(?:\s*(?:min|km|h|bpm)(?![a-z]))?`, "g"),
  rx(String.raw`(?<![a-z])(?:bis|unter|max\.?)\s+(?:~|ca\.?\s*)?1\d\d(?!\d|[.,:]\d|\s*(?:x|-|min|s(?![a-z])|sek|km|m(?![a-z])|w(?![a-z])|watt|h(?![a-z])))`, "g"),
  rx(String.raw`(?:renn-?)?tempos?\s+(?:wie\s+)?(?:über|bei|auf)\s+(?:einem\s+)?${ZZ}\s*-?\s*km`, "g"),
  rx(String.raw`\d+(?:[.,]\d+)?\s*-?\s*(?:km|k)-?\s*${VOR_DEM_TEMPO}(?:pace(?!\s*:?\s*[\d§])|zeit(?!lauf|fahr)|gef(?:ü|ue)hl|anstrengung|effort|niveau|einsatz|intensit(?:ä|ae)t|rhythmus)`, "g"),
  // «im 5-km-Tempo» sagt, wie schnell. «15 Min einlaufen, 5 km Tempodauerlauf» sagt, wie weit: bis zum 30.12.2026 wurden
  // daraus 40 lockere Minuten, und «12 km laufen» fiel ganz weg.
  rx(String.raw`\d+(?:[.,]\d+)?(?:\s*-\s*(?:km|k)\s*-?|\s*km\s*-|\s*k\s*-?)\s*${VOR_DEM_TEMPO}(?:tempo${LAUFEN_STATT_TEMPO}|lauf(?!en))`, "g"),
  rx(String.raw`${NENNT_NUR_DAS_TEMPO}\d+(?:[.,]\d+)?\s*km\s+${VOR_DEM_TEMPO}(?:tempo|lauf(?!en))`, "g"),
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
  // «Block 4», aber «in jedem Block 4 Surges à 30 s»: dort sind es vier Surges.
  rx(String.raw`(?<![a-z])(?<!(?:je|pro|jede[nrsm]?)\s)(?:woche|kw|tag|phase|block|stufe|variante|teil|nr\.?|version)\s+\d{1,2}(?:\s*/\s*\d{1,2})?(?!\d|\s*(?:x|min|s\b|sek|km))`, "g"),
  rx(String.raw`\d(?:er|ern)?-?(?:wochen|tage|tages)(?![a-z])`, "g"),
  // Rat: wann, wie oft, wie lange vorher.
  rx(String.raw`alle\s+${CA}${ZZ}\s*min(?:uten)?\s+(?:für\s+)?${CA}${ZZ}\s*(?:min(?:uten)?|s|sek(?:unden)?)(?![a-z])`, "g"),
  rx(String.raw`alle\s+${CA}${ZZ}\s*(?:min(?:uten)?|km|s|sek|m)(?![a-z])`, "g"),
  rx(String.raw`(?<![a-z/.]|\d\s)(?:minuten?|kilometer|km)\s+${ZZ}(?!\s*(?:x|min|s\b|sek|km))`, "g"),
  rx(String.raw`(?:frequenz|richtung|statt)\s+(?:von|bei|um|~|ca\.?)?\s*${ZZ}(?!\s*(?:x|min|s\b|sek|km)|\s*-\s*\d)`, "g"),
  // Ein Tempo ohne «/km»: «Richtung 6:50», aber nicht «1:30 Trabpause».
  rx(String.raw`(?<![\d:x])\d:[0-5]\d(?:\s*(?:-|bis)\s*\d:[0-5]\d)?(?!\d|\s*(?:-|bis)\s*\d:[0-5]\d|\s*(?:min|h(?![a-z])|std|trab|geh|pause|locker|serien|erholung))`, "g"),
  // «Ab der 20. Minute 8×30 s zügig»: eine Stelle im Ablauf, sie steht in der Menge dahinter (lib/uhr/platz.ts).
  rx(String.raw`(?<![a-z])(?:ab|nach|bis|in)\s+(?:zu[rm]?\s+)?(?:der\s+|etwa\s+|ca\.?\s*)*\d{1,3}\.\s*minute(?![a-z])`, "g"),
  // «Nach 20 Min 6×10 s Sprint» sagt dagegen, was davor kommt.
  rx(String.raw`(?<![a-z])(?:nach|ab|erst nach|sp(?:a|ae)testens nach|unter|ab der|ab dem)\s+${CA}${ZZ}\s*(?:min(?:uten)?|km|kilometern?|h|std|stunden?)(?![a-z])(?![^.;,:()]{0,25}\d\s*x)(?!\s+(?:(?:lockere[mnrs]?|locker|ruhige[mnrs]?|ruhig)\s+)?(?:ein(?:lauf|roll|fahr(?!t)|schwimm|trab|geh|ruder|jogg)|aufwärm|warm-?\s?up))`, "g"),
  rx(String.raw`${CA}${ZZ}\s*(?:h|std\.?|stunden?|tagen?|tage)\s*(?:vorher|davor|vor(?![a-z])|danach|nach(?![a-z])|abstand|sp(?:a|ae)ter|pause|schlaf|erholung)`, "g"),
  // «Danach 10 Min duschen», «Leg 20 Min die Beine hoch»: nach dem Training, nicht im Training.
  rx(String.raw`${CA}${ZZ}\s*min(?:uten)?\s+(?:[a-z]+\s+){0,2}(?:duschen|umziehen|eisbad|sauna|beine\s+hoch|hinlegen|schlafen)(?![a-z])`, "g"),
  // «45 Min vor dem Abendessen starten», «30 Min vorher», aber nicht «10 Min vor dem Hauptteil».
  rx(String.raw`${CA}${ZZ}\s*min(?:uten)?\s+(?:(?:vorher|davor|zuvor)(?![a-z])(?!${BIS_ZEICHEN}(?:lauf|roll|fahr|trab|wärm|warm|geh))|(?:vor|nach)\s+(?:(?:dem|der|deine[mr])\s+)?(?:aufstehen|[a-z]*essen|frühstück|mahlzeit|training|einheit|start|beginn|lauf|fahrt|wettkampf|rennen|arbeit|schlafen|schlafengehen|zubettgehen)(?![a-z]))`, "g"),
  rx(String.raw`(?<![a-z])(?:ggf\.?|evtl\.?|gegebenenfalls|eventuell|allenfalls|vielleicht|bei lust)\s[^.;,()]*`, "g"),
  rx(String.raw`(?:statt|lieber)\s+(?:nur\s+)?${ZZ}(?:\s*min(?:uten)?|\s*km)?(?!\s*x)(?![a-z])`, "g"),
  rx(String.raw`(?:mindestens|mind\.?)\s+${ZZ}\s*(?:h|std\.?|stunden?|tage)(?![a-z])`, "g"),
  // «nicht erst in den letzten 2 Minuten alles raushauen», «nicht in den ersten 5 Min überziehen»: ein Rat, kein Teil.
  rx(String.raw`(?<![a-z])(?:nicht|nie|niemals|keine[mnrs]?|kein)\s+(?:(?:erst|schon|bereits|gleich|nur|zu\s+[a-z]+)\s+)?(?:in|während|auf)\s+(?:den|der|die)\s+(?:ersten?|letzten?)\s+${ZZ}\s*(?:min(?:uten?)?|s|sek(?:unden)?|km|kilometern?|m|metern?)(?![a-z])`, "g"),
  // «die letzten 5 Min nicht nachlassen», «die ersten 10 Min nicht zu schnell angehen»: dasselbe andersherum.
  rx(String.raw`(?<![a-z])(?:ersten?|letzten?)\s+${ZZ}\s*(?:min(?:uten?)?|s|sek(?:unden)?|km|kilometern?|m|metern?)\s+(?:(?:bitte|aber|ja|auch|dann|besonders|noch)\s+)*(?:nicht|nie|keine[mnrs]?|kein)(?![a-z])(?![^.;]*(?<![a-z])sondern(?![a-z]))`, "g"),
  rx(String.raw`(?:entspricht|sind|entsprechen|macht)\s+(?:das\s+)?${ZZ}\s*(?:min|km|m|s|sek)(?![a-z])\s*(?:etwa|ca\.?|rund|~)?\s*(?:${ZZ}\s*(?:min|km|m|s|sek)(?![a-z]))?`, "g"),
  // «Höhe bleibt deutlich unter der Grenze, ca. 10–11 km»: wie weit es ungefaehr wird.
  rx(String.raw`unter (?:der|deiner) grenze, (?:ca\.?\s*|~)?${ZZ}\s*km(?![a-z/])`, "g"),
  // «dein längster Lauf ist 10.9 km»: ein Vergleich. «17 Min untere Grenze, 18 Min obere Grenze» ist dagegen Aufbau,
  // darum endet die Suche am Komma.
  rx(String.raw`(?:längste[rn]?|median[a-z]*|maximum|bisherige[rnms]?|grenze)[^.;,()]{0,40}?[\s(](?:ca\.?\s*|~)?${ZZ}\s*(?:km|min(?:uten)?)(?![a-z/])`, "g"),
  rx(String.raw`${ZZ}\s*(?:min(?:uten)?|s|sek|bpm|schläge|watt|w)\s+(?:länger|kürzer|mehr|weniger|sp(?:a|ae)ter|früher|tiefer|höher)`, "g"),
];

/**
 * «Bei 30 s läuft der Puls hinterher», «30 s sind für den Puls zu kurz», «die Watt erst nach 10 s ablesen»: wie die
 * Anzeige auf kurze Belastungen reagiert. Der Coach schreibt es fast zu jedem 30/15 (Gespraechsprobe vom 29.12.2026).
 */
const ANZEIGE_TRAEGE = rx(
  String.raw`(?=${BIS_ZEICHEN}(?<![a-z])(?:puls(?:uhr|anzeige|werte?)?|herzfrequenz|hf|watt(?:zahl|werte?)?|leistung(?:smesser)?|anzeige)(?![a-z]))` +
    String.raw`(?=${BIS_ZEICHEN}(?<![a-z])(?:hinterher|hink|nachhink|reagier|träge|verzögert|zu kurz|ablesen|erreicht${BIS_ZEICHEN}(?<![a-z])nicht(?![a-z])))${BIS_ZEICHEN}`,
  "g",
);

/** Was nur gilt, wenn etwas anderes ausfaellt: «Plan B: Bei Absage 60 Min Rad …». */
export const ERSATZPLAN = /(?<![a-z])(?:plan b(?![a-z])|alternativ(?:e|plan)?\s*:|bei absage|f(?:a|ae)llt [^.;()]{0,30}(?<![a-z])aus(?![a-z]))[\s\S]*$/g;

/** Ein Satz mit einer Bedingung sagt, was sonst waere, nicht was dran ist. */
const BEDINGUNG = /^\s*(?:falls|wenn|sollte|sobald|normalerweise|nach wiederholung|bei (?:auff|m(?:u|ue)d|schwer|schmerz|bedarf|zeitmangel|zeitnot|wenig zeit|hitze|glatteis|sturm|starke[mnr]))/;

/** «Danach die Werte der letzten 20 Min notieren»: was mit dem Ergebnis geschieht, ist kein Schritt. */
const AUSWERTUNG = rx(`${BIS_ZEICHEN}(?<![a-z])(?:notier|aufschreib|auswert|gewertet|ausgewertet|massgebend)${BIS_ZEICHEN}`, "g");

/** Eine Grenze oder Schaetzung der ganzen Strecke, wenn daneben eine Zeit steht. */
const STRECKE_NEBENBEI = rx(String.raw`(?:höchstens|maximal|max\.?|unter(?:halb)?(?:\s+(?:der|einer)\s+grenze)?(?:\s+von)?|grenze(?:\s+von)?|rund|ca\.?|etwa|~|≈|ergibt|insgesamt|gesamt)\s*(?:ca\.?|rund|~)?\s*\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*(?:km|kilometer)(?![a-z/])`, "g");

/** «Locker nach Gefühl, höchstens 12 km», sonst keine Zahl: das ist eine Grenze und keine Länge, es gilt die geplante Dauer. */
const NUR_GRENZE = rx(String.raw`(?<![a-z])(?:höchstens|maximal|max\.?|nicht\s+(?:über|(?:mehr|weiter|länger)\s+als)|bis\s+zu|unter)\s+(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*(?:km|kilometer)(?![a-z/])`, "g");

// ── Mengen ──────────────────────────────────────────────────────────────────

const WERT = String.raw`\d{1,4}(?:[.,]\d{1,2}(?!\d)|:[0-5]\d)?`;
const EINHEIT = String.raw`(?:min(?:uten?)?(?![a-z])|'(?!')|sek(?:unden?)?(?![a-z])|sec(?![a-z])|s(?![a-z])|"|''|km(?![a-z/])|kilometern?(?![a-z])|m(?![a-z/])|metern?(?![a-z])|h(?![a-z])|std(?![a-z])|stunden?(?![a-z]))`;
/** Eine Zeit oder Strecke, auch als Bereich, auch «30-s-» in einem zusammengesetzten Wort. */
const MASS = new RegExp(String.raw`(?<![\d.,:§]|[a-wyz]|[a-z]x)(${WERT})\s*(${EINHEIT})?(?:${STRICH}(${WERT}))?\s*-?\s*(${EINHEIT})`, "g");
/** «1 Min – 2 Min – 3 Min», «200 m - 400 m - 200 m»: drei und mehr sind eine Reihe, keine Spannen. */
const KETTE = new RegExp(String.raw`(?<![\d.,:§]|[a-wyz]|[a-z]x)${WERT}\s*${EINHEIT}(?:\s*-\s*${WERT}\s*${EINHEIT}){2,}`, "g");
/** «mit 1:30 Trabpause»: Minuten und Sekunden, auch ohne Einheit. */
const UHR = /(?<![\d.,:§a-z])(\d:[0-5]\d)(?:\s*-\s*(\d:[0-5]\d))?(?=\s*(?:trab|geh|pause|locker|serien|erholung))/g;
/** «1 h 45 Min», «1 Std 15». */
const STUNDEN = /(?<![\d.,:§a-z])(\d)\s*(?:h|std\.?|stunden?)\s*(?:und\s*)?(\d{1,2})\s*(?:min(?:uten?)?(?![a-z])|'|(?![\d.,:a-z%]))/g;
/** «13×30/15 s», «3x (40/20)», «8×400/200 m», «6×3 Min/400 m». Nicht «3×250/270 W» und nicht «3×10/20/30 s». */
/** Wo die Klammer schliesst, in der `ab` steht. «2×(3 Min (RPE 8), 40 s hart, 90 s locker)»: die innere zaehlt nicht. */
function klammerZu(t: string, ab: number): number {
  let tief = 1;
  for (let i = ab; i < t.length; i++) {
    if (t[i] === "(") tief++;
    else if (t[i] === ")" && --tief === 0) return i;
  }
  return -1;
}
// «4×(1 km / 3 Min) zügig»: bis zum 30.12.2026 fehlten hier die Kilometer, und aus der Pause wurden drei zügige Minuten.
const KURZFORM = new RegExp(
  String.raw`(?<![\d.,:§])(${N})(?:${STRICH}(${N}))?\s*(?:x|mal)\s*\(?\s*(\d{1,4}|\d{1,2}[.,]\d{1,2}(?=\s*km))\s*(s|sek|min|km|m|meter|"|')?\s*/\s*(\d{1,4}|\d{1,2}[.,]\d{1,2}(?=\s*km))(?:\s*(min|sek|s|km|m|meter|"|'))?(?![\d:%a-z]|[.,]\d|\s*(?:km|w(?:att)?|bpm|hm|min[a-z]+|sek[a-z]+)(?![a-z])|\s*/)\)?`,
  "g",
);
const PAAR = String.raw`(\d{1,2})\s*(s|sek|min|"|')?\s*/\s*(\d{1,2})(?:er)?(?:\s*(min|sek|s|"|'))?`;
const WDH = String.raw`(?:wiederholungen|wdh)\.?`;
/** «3 Serien à 13 Wiederholungen 30/15 s», «3 Serien 30/15 mit je 13 Wiederholungen». */
const KURZFORM_WORTE = [
  // «8 Wiederholungen à 90 s / 2 Minuten Gehpause»: hinter der Zahl steht eine Einheit, es sind keine zwei Sekunden.
  new RegExp(String.raw`(?<![\d.,:§])(?<n>${N})\s*${WDH}\s*(?:(?:a|zu|von|je|mit|:)\s*)*${PAAR}(?![\d:%/a-z]|[.,]\d|\s*(?:km|m|meter|w(?:att)?|bpm|hm|min[a-z]*|sek[a-z]*)(?![a-z]))`, "g"),
  new RegExp(String.raw`(?<![\d.,:§/x]|x\s)${PAAR}\s*,?\s*(?:(?:a|zu|mit|je|jeweils)\s+)+(?<n>${N})\s*${WDH}(?![a-z])`, "g"),
];
const ZEIT_KURZFORM = /(?<![\d.,:§])(\d{1,2})\s*min(?:uten)?\s+(?:im\s+wechsel\s+)?(\d{2})\s*(?:s|sek)?\s*\/\s*(\d{2})(?:er)?(?:\s*(?:sek|s)(?![a-z]))?(?![\d:%/])/g;
const RUHIGES_WORT = String.raw`(?:locker|leicht|ruhig|easy|langsam|gemütlich|[a-z]*trab|geh|jogg|spazier|[a-z]*pause|erholung|regenerativ|roll|ausschütteln|steh|passiv|aktiv|z(?:one)?\s?¹)[a-z]*`;
/** «5×3/2 Min locker», «8×400/200 m Trab»: das Wort gilt der Pause. «30/15 s hart» und «hart/locker» gelten zuerst der Belastung. */
const WORT_DER_PAUSE = rx(String.raw`^\s*(?:(?:mit|in|als)\s+)?${RUHIGES_WORT}(?![a-z]|\s*/)`);
/** «8×50/50 m Kraul/Rücken»: das zweite ist keine Pause. */
const ZWEI_ARTEN = rx(String.raw`^\s*\(?\s*[a-z][a-z-]*\s*/\s*(?!${RUHIGES_WORT}(?![a-z]))[a-z]`);

/** Woerter, zu denen eine Anzahl gehoert. */
const STRUKTUR = rx(
  String.raw`(?:[a-z0-9]+-)*(?:abschnitte?n?|bl(?:o|oe)cken?|[a-z]*intervallen?|wiederholungen|wdh|serien?|s(?:a|ae)tzen?|runden?|steigerung(?:en|s(?:l(?:a|ae)ufen?|g(?:a|ae)ngen?))|[a-z]*antritten?|[a-z]*sprints?|beschleunigungen|[a-z]*surges?|belastungen|einlagen|phasen|durchg(?:a|ae)ngen?|stufen|strides|teile?n?|mal|spitzen|einsch(?:u|ue)ben?|h(?:u|ue)gel|anstiegen?|tempowechseln?)(?![a-z])`,
).source;
const SERIENWORT = String.raw`(?:serien?|s(?:a|ae)tzen?|bl(?:o|oe)cken?|sets?|runden?|durchg(?:a|ae)ngen?)`;
const FUELL = String.raw`(?:(?:a|zu|von|mit|je|jeweils|uber|ueber|ca\.?|rund|etwa|:|~|-)\s*)*`;
/** Bis zu zwei Eigenschaftswoerter: «3 kurze Steigerungen», «vier kurze, schnelle Abschnitte». */
const EIGEN = String.raw`(?:[a-z]+(?:e|en|er),?\s+){0,2}`;

/** «13× im Wechsel 1 Min schnell / 1 Min locker». */
const IM_WECHSEL = String.raw`(?:(?:im\s+wechsel|abwechselnd|wechselnd|wechselweise|alternierend)\s*(?:je\s+|jeweils\s+|:\s*|\(\s*)*)?`;
const ANZAHL_X = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*(?:x|-?mal)\s*\(?\s*${IM_WECHSEL}${FUELL}$`);
const ANZAHL_WORT = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s+${EIGEN}(${STRUKTUR})\s*\(?\s*${FUELL}$`);
const ANZAHL_VERBUND = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s+${EIGEN}$`);
const SERIEN_DAVOR = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*(?:${SERIENWORT}\s*(?:a|x|zu|mit|von|:|je|-|\(|\s)*|x\s*\(?\s*)$`);
/** «1-2-3-4-3-2-1 Min», «200-400-600-400-200 m», «1, 2, 3, 2 und 1 Min»: jede Zahl ist eine eigene Belastung. */
const REIHE = new RegExp(String.raw`(?<![\d.,:/§a-z+-]|\d\s)(\d{1,4}(?:\s*-\s*\d{1,4}){2,}|\d{1,3}(?:,\s+\d{1,3})+\s*(?:,|und|\+)\s+\d{1,3})\s*-?\s*(${EINHEIT})`, "g");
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

/** «Pause 3 Min – 10 Min auslaufen»: hinter dem Strich beginnt der naechste Teil. «10 Min – 15 Min auslaufen» ist eine Spanne. */
const ROLLE_DAVOR = /(?:pausen?|dazwischen|erholung|(?<![a-z])(?:mit|je|jeweils)|x|mal)\s*:?\s*(?:(?:je|jeweils|von|ca\.?|rund|etwa)\s*)*$/;
const AUSKLANG_DANACH = /^\s*(?:(?:ganz|sehr|noch|lockere?s?|ruhige?s?|leichte?s?)\s+){0,3}(?:aus(?:zu)?(?:lauf|roll|fahr|trab|schwimm|ruder|klingen|geh|radel)|cool)/;

/** Alle Mengenangaben im verdeckten Text, in der Reihenfolge des Texts. */
export function leseAngaben(t: string): Angabe[] {
  const aus: Angabe[] = [];
  const belegt = (ab: number, bis: number) => aus.some((a) => a.ab < bis && a.bis > ab);
  const mitSerien = (ab: number, a: Omit<Angabe, "ab" | "serien">): Angabe => {
    const s = SERIEN_DAVOR.exec(t.slice(0, ab));
    return s ? { ...a, ab: s.index, serien: spanne(s[1], s[2]) } : { ...a, ab, serien: null };
  };

  for (const m of t.matchAll(KURZFORM)) {
    const bis = m.index + m[0].length;
    const [a, b] = [Number(m[3]), Number(m[5])];
    // Ohne Einheit sind es Sekunden («30/15», «120/60»), auf der Bahn Meter («400/200»). «400/90» und «3/400 m» raet niemand.
    const ohne = a >= 100 && a % 50 === 0 && b % 50 === 0 ? "m" : a <= 180 && b <= 180 ? "s" : null;
    const e = m[4] ?? m[6] ?? ohne;
    // «6×400/90 s», «6×100/20 s», «6×400/2 Min»: die Einheit hinter der Pause gilt nicht fuer die 400.
    const andere = !m[4] && !!m[6] && !/^m(?:eter)?$/.test(m[6]) && a >= 100 && a % 50 === 0;
    // «4×1 km / 400»: Meter, Sekunden? Kilometer sind es nicht.
    if (!e || (!m[4] && /^m(?:eter)?$/.test(e) && a < 25) || (m[4] === "km" && !m[6]) || ZWEI_ARTEN.test(t.slice(bis))) continue;
    const [last, pause] = [mass(m[3], undefined, m[4] ?? (andere ? "m" : e)), mass(m[5], undefined, m[6] ?? e)];
    if (!m[0].includes("(") && WORT_DER_PAUSE.test(t.slice(bis))) {
      const strich = m.index + m[0].indexOf("/");
      aus.push(mitSerien(m.index, { bis: strich, n: spanne(m[1], m[2]), mass: last, pause: null, wort: "" }));
      aus.push({ ab: strich + 1, bis, n: null, serien: null, mass: pause, pause: null, wort: "" });
      continue;
    }
    aus.push(mitSerien(m.index, { bis, n: spanne(m[1], m[2]), mass: last, pause, wort: "" }));
  }
  // «20 Min 30/30 im Wechsel»: so oft, wie es in die Zeit passt.
  for (const m of t.matchAll(ZEIT_KURZFORM)) {
    const [gesamt, a, b] = [Number(m[1]) * 60, Number(m[2]), Number(m[3])];
    const n = gesamt / (a + b);
    if (!Number.isInteger(n) || n < 2 || belegt(m.index, m.index + m[0].length)) continue;
    aus.push({ ab: m.index, bis: m.index + m[0].length, n: [n, n], serien: null, mass: mass(m[2], undefined, "s"), pause: mass(m[3], undefined, "s"), wort: "" });
  }
  for (const re of KURZFORM_WORTE) {
    for (const m of t.matchAll(re)) {
      const [a, ea, b, eb] = m.slice(m[1] === m.groups!.n ? 2 : 1);
      const e = ea ?? eb ?? "s";
      if (!belegt(m.index, m.index + m[0].length)) aus.push(mitSerien(m.index, { bis: m.index + m[0].length, n: spanne(m.groups!.n, undefined), mass: mass(a, undefined, ea ?? e), pause: mass(b, undefined, eb ?? e), wort: "" }));
    }
  }
  for (const m of t.matchAll(REIHE)) {
    const bis = m.index + m[0].length;
    if (belegt(m.index, bis)) continue;
    const zahlen = [...m[1].matchAll(/\d+/g)];
    for (const [i, z] of zahlen.entries()) aus.push({ ab: m.index + z.index, bis: i + 1 < zahlen.length ? m.index + z.index + z[0].length : bis, n: null, serien: null, mass: mass(z[0], undefined, m[2]), pause: null, wort: "" });
  }
  const einzeln: { ab: number; bis: number; mass: Mass; strich?: true }[] = [];
  for (const m of t.matchAll(STUNDEN)) {
    const min = Number(m[1]) * 60 + Number(m[2]);
    einzeln.push({ ab: m.index, bis: m.index + m[0].length, mass: { art: "zeit", w: [min, min] } });
  }
  for (const m of t.matchAll(UHR)) einzeln.push({ ab: m.index, bis: m.index + m[0].length, mass: mass(m[1], m[2], "min") });
  for (const m of t.matchAll(KETTE)) {
    for (const x of m[0].matchAll(new RegExp(String.raw`(${WERT})\s*(${EINHEIT})`, "g"))) einzeln.push({ ab: m.index + x.index, bis: m.index + x.index + x[0].length, mass: mass(x[1], undefined, x[2]) });
  }
  for (const m of t.matchAll(MASS)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    if (belegt(ab, bis) || einzeln.some((e) => e.ab < bis && e.bis > ab)) continue;
    const erste = mass(m[1], undefined, m[2] ?? m[4]);
    // «90 s-2 Min»: jede Zahl mit ihrer Einheit.
    const zweite = m[3] ? mass(m[3], undefined, m[4]) : erste;
    // Eine Spanne steigt und meint beide Male dasselbe: «200 m – 10 Min auslaufen» und «3 Min – 2 Min» sind zwei Mengen.
    const strich = m[2] && m[3] ? /\s-\s(?=[^-]*$)/.exec(m[0]) : null;
    // «4×30 s – 2 Min Erholung»: hinter dem Strich steht die Pause.
    const gezaehlt = !!strich && (ANZAHL_X.test(t.slice(0, ab)) || ANZAHL_WORT.test(t.slice(0, ab)));
    if (strich && (erste.art !== zweite.art || erste.w[0] >= zweite.w[0] || (gezaehlt && WORT_DER_PAUSE.test(t.slice(bis))) || (ROLLE_DAVOR.test(t.slice(0, ab)) && AUSKLANG_DANACH.test(t.slice(bis))))) {
      einzeln.push({ ab, bis: ab + strich.index, mass: erste }, { ab: ab + strich.index + 3, bis, mass: zweite });
      continue;
    }
    if (erste.art !== zweite.art) continue;
    einzeln.push({ ab, bis, mass: { art: erste.art, w: erste.w[0] <= zweite.w[0] ? [erste.w[0], zweite.w[0]] : [zweite.w[0], erste.w[0]] }, ...(gezaehlt ? { strich: true as const } : {}) });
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
    // «5×10 Sekunden Bergsprint mit 2 Min Gehpause»: der Bergsprint gehoert zu den zehn Sekunden, nicht zu den zwei Minuten.
    if (!m || belegt(m.index, bis)) aus.push({ ab: e.ab, bis, n: null, serien: null, mass: e.mass, pause: null, wort: verbund?.[1] ?? "" });
    else {
      // «3x: 1 Min bei 300 W, 2 Min bei 200 W, 3 Min bei 150 W.»: nach dem Doppelpunkt gehoert alles dazu, bis zum Satzende.
      const liste = x && /(?:x|mal)\s*:/.test(m[0]) ? bis + (/[.;!?](?=\s|$)|\n|(?<![a-z])(?:dann|danach|anschliessend|abschliessend|zum (?:schluss|abschluss)|am ende)(?![a-z])/.exec(t.slice(bis))?.index ?? t.length - bis) : -1;
      const zu = m[0].includes("(") ? klammerZu(t, bis) : liste;
      aus.push({ ...mitSerien(m.index, { bis, n: spanne(m[1], m[2]), mass: e.mass, pause: null, wort }), ...(zu > 0 ? { gruppeBis: zu } : {}), ...(e.strich ? { spanneOderPause: true as const } : {}) });
    }
  }
  for (const m of t.matchAll(NUR_ANZAHL)) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    if (!belegt(ab, bis)) aus.push({ ab, bis, n: spanne(m[1], m[2]), serien: null, mass: null, pause: null, wort: m[3] });
  }
  return aus.sort((a, b) => a.ab - b.ab);
}

/** «…, dreimal», «(3×)», «das 3× wiederholen»: dahinter kommt nichts mehr, was sich wiederholt. */
const LOSE_ANZAHL = new RegExp(String.raw`(?<![\d.,:§a-z])(${N})(?:${STRICH}(${N}))?\s*-?\s*(?:x|mal)(?![a-z\d])(?=\s*(?:[.,;:)\n]|$|[-/]\s|(?:wiederhol|hintereinander|nacheinander|insgesamt|durch|am stuck|das|den|die|diese)[a-z]*(?!\s*\d)))`, "g");
const ALLES_NOCHMALS = rx(
  "(?<![a-z])(?:wiederhol(?:e|en|t)|von vorne?)(?![a-z])|(?<![a-z])(?:pyramide|leiter|treppe|stufen?)(?![a-z])[^.;]*(?<![a-z])(?:wieder|gleich|in denselben (?:stufen|schritten)|den gleichen weg)\\s+(?:wieder\\s+)?(?:zurück|hinunter|runter|hinab|abwärts)(?![a-z]|\\s*(?:traben|gehen|laufen|rollen|joggen))|(?<![a-z])(?:das ganze|den block|die (?:folge|serie|runde|abfolge|reihe)|diese[nrs]?\\s+(?:block|wechsel|folge|serie|runde|abfolge|ablauf))\\s+(?:(?:dann|danach|direkt|gleich|insgesamt|auch)\\s+){0,2}(?:nochmals?|noch\\s?mal|noch einmal|erneut|doppelt|\\d|zwei|drei|vier|fünf|sechs)",
);
/** «6×40 s …. Jeweils drei am Stück, dazwischen ein paar Minuten locker»: Serien, die keine Zahl an der Belastung nennt. */
const AM_STUECK = new RegExp(String.raw`(?<![a-z])(?:je|jeweils|immer)\s+(${N})\s+(?:[a-z]+\s+)?(?:am\s+stu(?:e)?ck|(?:direkt\s+)?(?:hinter|nach)einander)(?![a-z])`);
const EIN_TEIL = String.raw`\d{1,3}(?:[.,:]\d{1,2})?\s*(?:Min(?:uten?)?|s|Sek(?:unden?)?|m|km)(?![a-zäöü])(?:[^\d.,;:()\n]|\d{1,2}-km-|(?<=(?:bei|mit|@)\s*)\d[\d:]*(?:\s*[–-]\s*\d[\d:]*)?(?=\s*(?:W|bpm|/km|U/min|%)))*?`;
const WIE_OFT = String.raw`\s*[,(–-]*\s*(?:(?:das Ganze|insgesamt|total)\s+)?(\d{1,2}|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)\s*-?\s*(?:×|x|mal|Runden|Wiederholungen|Durchgänge)(?![a-zäöü\d])(?![ ]*(?:à\s*)?\d)\)?`;
/** «24 Min im Wechsel … (12×)», «24 Min: … im Wechsel (12×)»: da steht das Ganze schon davor. */
const GANZES_DAVOR = /\d\s*(?:Min(?:uten)?|h|s|m|km|')\.?[ ]*(?:lang[ ]*)?[:(]?[ ]*$/i;
/** «3 Min, 2 Min schnell, 1 Min locker im Wechsel»: ein Teil davor, von dem nicht klar ist, ob er dazugehoert. */
const RAHMEN_DAVOR = /(?:ein(?:lauf|roll|fahr|trab|geh)|warm|aufwärm)[a-zäöü-]*(?:\s?up)?\s*:?\s*\(?(?:ca\.?\s*)?\d[^,]*,\s*$/i;
const LISTE_DAVOR = /(?:^|[,;(:])[ ]*\d[\d.,:]*\s*(?:Min(?:uten)?|s|m|km|')\s*,\s*$/i;
const PAAR_VORAN = new RegExp(String.raw`(?<![a-zäöü])(?:abwechselnd|im Wechsel)\s+(${EIN_TEIL})\s*(?:und|,|/|dann)\s*(?:dann\s+)?(${EIN_TEIL})${WIE_OFT}`, "gi");
const PAAR_DAHINTER = new RegExp(String.raw`(?<![\d.,:–-])(${EIN_TEIL})\s*(?:und|,|/|dann)\s*(?:dann\s+)?(${EIN_TEIL})\s+im\s+Wechsel${WIE_OFT}`, "gi");
/** «abwechselnd 1 Min laufen und 2 Min gehen, 8×» ist «8×(1 Min laufen, 2 Min gehen)». */
export const anzahlNachVorn = (detail: string): string => [PAAR_VORAN, PAAR_DAHINTER].reduce((text, form) => text.replace(form, (alles: string, a: string, b: string, n: string, ab: number) => {
  const davor = text.slice(0, ab);
  const neuerSatz = /\.\s*$/.test(davor) && /^[A-ZÄÖÜ\d]/.test(alles);
  return (GANZES_DAVOR.test(davor) && !neuerSatz) || (LISTE_DAVOR.test(davor) && !RAHMEN_DAVOR.test(davor)) ? alles : `${zahlAus(gleichLang(n))}×(${a.trim()}, ${b.trim()})`;
}), detail);

const RAHMEN_MIT_STRICH = /((?<![a-zäöü])(?:ein(?:lauf|roll|fahr|schwimm|trab|geh|ruder|jogg)[a-zäöü]*|warm-?\s?up|warm(?:lauf|fahr)[a-zäöü]*|aufwärmen)\s*:?\s*(?:ca\.?\s*)?\d{1,4}\s*(?:min(?:uten)?|km|m|'))\s+[–—-]\s+(?=\d[\d.,]*\s*(?:min(?:uten)?|km|m|')\s*(?:[:@(]|(?!(?:ganz\s+|sehr\s+)?(?:locker|ruhig|leicht|gemütlich))[a-zäöü]))/gi;
/** «Einlaufen 15 Min – 20 Min zügig»: hinter dem Einlaufen trennt der Strich. «15 bis 20» schriebe man «15–20 Min». */
export const strichHinterRahmen = (detail: string): string => detail.replace(RAHMEN_MIT_STRICH, "$1, ");

/** Eine Wiederholung, an der keine Zeit haengt: was sich da wiederholt, steht nicht eindeutig da. */
export function loseWiederholung(t: string, angaben: Angabe[]): string | null {
  const trifft = (n: Spanne, s: Spanne | null) => !!s && s[0] <= n[1] && s[1] >= n[0];
  for (const m of t.matchAll(LOSE_ANZAHL)) {
    const n = spanne(m[1], m[2]);
    if (!angaben.some((a) => (a.ab <= m.index && a.bis > m.index) || trifft(n, a.n) || trifft(n, a.serien))) return m[0].trim();
  }
  const gruppen = AM_STUECK.exec(t);
  if (gruppen && !angaben.some((a) => a.serien || trifft(spanne(gruppen[1]), a.n))) return gruppen[0].trim();
  return ALLES_NOCHMALS.exec(bejaht(t))?.[0].trim() ?? null;
}

// ── Satzteile ───────────────────────────────────────────────────────────────

/**
 * «15 Min. Einlaufen», «dazwischen 60 Sek. Trabpause»: vor der Zahl steht noch nicht, was es ist, also gehoert das Wort
 * dahinter dazu. «Pause: 2 Min. Auslaufen: 10 Min» sind dagegen zwei Teile.
 */
const OHNE_WORT_DAVOR = /(?:^|[.;,(+\n]|(?<![a-z])(?:dazwischen|je|jeweils|mit|dann|danach|und|zuerst|zum schluss))\s*(?:ca\.?\s*|~\s*)?\d[\d.,:]*\s*(?:-\s*\d[\d.,:]*\s*)?(?:min|sek|std)$/;
const RAHMENWORT = /^\s+(?:(?:lockeres|ruhiges)\s+)?(?:Ein|Aus|Warm|An)(?:laufen|rollen|fahren|schwimmen|traben|gehen|rudern)(?![a-zäöü])(?!\s*:?\s*[(]?\s*(?:ca\.?\s*|noch\s+)?\d)/;
const PAUSENWORT = /^\s+(?:Trab|Geh|Steh|Serien|Satz)?(?:[Pp]ause|Trab|Erholung)(?![a-zäöü])(?!\s*:?\s*[(]?\s*(?:ca\.?\s*|noch\s+)?\d)/;
/** «Pause 30 Sek. Ausschwimmen 200 m»: der Punkt hinter der Einheit beendet hier auch den Satz. */
const NEUER_SATZ = /^\s+(?:\d|(?:Aus|Ab|Ein|Cool|Dann|Danach|Anschl|Abschl|Zum|Zuletzt|Am|Haupt|Dazwischen|Zwischen|Nach|Alle|Jede|Die|Der|Das|Im|In|Bei)(?![A-Z]))/;
const ABKUERZUNG = /(?:^|[^a-z])(?:ca|max|mind|bzw|inkl|z\.\s?b|d\.\s?h|wdh|sek|std|evtl|ggf|etc|usw|nr|u|o|stk|tr|lt|resp|e|z)$|(?:^|\D)\d$/;
/** «3× 5 Min …, direkt danach 2 Min schneller»: ohne Pause dazwischen. */
export const SOFORT = String.raw`(?:direkt|gleich|unmittelbar|sofort|nahtlos)`;
const OHNE_SOFORT = new RegExp(String.raw`^${SOFORT}\s+`);
/** Woerter, mit denen ein neuer Teil der Einheit beginnt. */
const VERBINDER = rx(String.raw`(?<![a-z])(?:(?:${SOFORT}\s+)?(?:danach|darauf|anschliessend|gefolgt von)|dann|abschliessend|dazwischen|darin|davon|dabei|drin|plus|sowie|inkl\.?|inklusive|zwischen|zuerst|zunächst|vorher|vorab|nachher|zum schluss|zum ende|am ende|am schluss|eingestreut|in der (?:mitte|ersten hälfte|zweiten hälfte|1\. hälfte|2\. hälfte)|im letzten (?:drittel|viertel)|rest|und(?=\s+(?:stufe|block|teil)\s+[\d§]))(?![a-z])`, "g");
const VOR_ANGABE = rx(String.raw`(?<![a-z])(?:mit|und|je|jeweils|bei|als|nach|in)\s+(?:(?:[a-z]+|ca\.|max\.|min\.|mind\.|ungef\.)\s+){0,2}$`);

/** «bis 90 Min voll sind», «bis du insgesamt 50 Min hast»: bis wann es geht, nicht wie lange dieser Teil dauert. */
const BIS_DAVOR = rx(String.raw`(?<![a-z])bis\s+(?:(?:zu[mr]?|die|den|der|du|ihr|man|es|auf|insgesamt|gesamt|total|zusammen|etwa|rund|ca\.?|knapp|~|deine|eine[r]?|von|gesamtdauer|gesamtzeit|trainingszeit|laufzeit|fahrzeit)\s*)*$`);
const VOLL_DANACH = rx(String.raw`^\s*(?:(?:insgesamt|gesamt|total|zusammen|locker|laufzeit|fahrzeit|trainingszeit)\s+)*(?:voll|rum|um(?!\s*[\d§~])|erreicht|hast|habt|beisammen|zusammen|vorbei|geschafft|insgesamt|gesamt|total|gesamtzeit|gesamtdauer|laufzeit|fahrzeit|trainingszeit|auf der uhr)(?![a-z])`);
const AUF_DAVOR = rx(String.raw`(?<![a-z])auf\s+(?:(?:insgesamt|gesamt|total|etwa|rund|ca\.?|~|die|volle)\s*)*$`);
const AUFFUELLEN = rx(String.raw`^\s*(?:auf(?:zu)?füll|ergänz|verlänger|aufstock|komm)`);
/** «Rest der Zeit locker bis 75 Min», «locker ausfahren bis 75 Min». «Auslaufen bis 10 Min» ist dagegen seine Dauer. */
const RESTLICH = rx(String.raw`(?<![a-z])(?:rest(?:zeit|liche)?|weiter[a-z]*)(?![a-z])`);
const AUSKLANG = rx(String.raw`(?<![a-z])aus(?:zu)?(?:lauf|roll|fahr|trab|schwimm|ruder|walk|jogg|radel)`);
const LAENGSTES_AUSLAUFEN = 30;

/** Nennt diese Zahl, wie lang die ganze Einheit wird? */
function istGesamtstand(t: string, a: Angabe, angaben: Angabe[]): boolean {
  if (!a.mass || a.n || a.serien || a.pause) return false;
  const links = t.slice(0, a.ab).replace(/(?<=(?<![a-z])(?:ca|max|min|inkl))\./g, " ").replace(/^[\s\S]*[.;!?](?=\s)/, "");
  const rechts = t.slice(a.bis, a.bis + 40);
  if (AUF_DAVOR.test(links) && AUFFUELLEN.test(rechts)) return true;
  if (!BIS_DAVOR.test(links)) return false;
  if (VOLL_DANACH.test(rechts) || rx("(?<![a-z])(?:insgesamt|gesamt|total)\\s*(?:etwa|rund|ca|~)?\\s*$").test(links)) return true;
  if (a.mass.art !== "zeit") return false;
  // Ohne ein solches Wort zaehlt, ob die Zahl alles andere umfasst.
  const andere = angaben.reduce((x, b) => x + (b === a || b.mass?.art !== "zeit" || b.mass.w[1] >= a.mass!.w[0] ? 0 : (b.n?.[0] ?? 1) * (b.serien?.[0] ?? 1) * (b.mass.w[0] + (b.pause?.art === "zeit" ? b.pause.w[0] : 0))), 0);
  return a.mass.w[0] >= Math.max(LAENGSTES_AUSLAUFEN, andere) && (RESTLICH.test(links) || AUSKLANG.test(links));
}

const KADENZ_STEIGT = rx("steiger|steigend|erhöh|hochzieh|hochfahr|schneller|beginn|start|anfang|(?<![a-z])von\\s[^.;]*\\s(?:auf|bis)\\s");
/**
 * Die Kadenz eines Satzteils. «Bei 85 U/min beginnen und auf 110–120 U/min steigern» geht von der einen bis zur anderen
 * Zahl. Nennt er sonst zwei verschiedene, gilt keine: bis zum 29.12.2026 stand die erste auf der Uhr.
 */
function kadenzIn(t: string, ab: number, bis: number, kadenz: KadenzStelle[]): KadenzStelle | null {
  const drin = kadenz.filter((k) => k.von >= ab && k.von < bis);
  const werte = drin.filter((k) => !k.grenze);
  if (werte.length < 2) return werte[0] ?? drin[0] ?? null;
  const [erste, letzte] = [werte[0], werte[werte.length - 1]];
  if (werte.every((k) => k.familie === erste.familie && k.band[0] === erste.band[0] && k.band[1] === erste.band[1])) return erste;
  if (werte.some((k) => k.familie !== erste.familie) || !KADENZ_STEIGT.test(t.slice(Math.max(ab, erste.von - 30), Math.min(bis, letzte.bis + 30)))) return null;
  return { ...erste, bis: letzte.bis, band: [Math.min(...werte.map((k) => k.band[0])), Math.max(...werte.map((k) => k.band[1]))] };
}

/** Der Text in Satzteilen mit hoechstens je einer Mengenangabe. */
export function satzteile(t: string, original: string, angaben: Angabe[], ziele: ZielAngabe[], kadenz: KadenzStelle[], folgen: ZielAngabe[][] = []): Satzteil[] {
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
    const gehoertZurZahl = z === "." && (RAHMENWORT.test(original.slice(i + 1, i + 26)) || PAUSENWORT.test(original.slice(i + 1, i + 26))) && OHNE_WORT_DAVOR.test(t.slice(Math.max(0, i - 40), i));
    const abgekuerzt = gehoertZurZahl || (z === "." && !(/\d\s*(?:sek|std|s)$/.test(t.slice(Math.max(0, i - 8), i)) && NEUER_SATZ.test(original.slice(i + 1, i + 14))) && (ABKUERZUNG.test(t.slice(Math.max(0, i - 8), i)) || (/(?:^|[^a-z])min$/.test(t.slice(Math.max(0, i - 4), i)) && /^\s+[a-zäöü]/.test(original.slice(i + 1, i + 4)))));
    if (/[.!?]/.test(z) && /\s/.test(t[i + 1] ?? "") && !abgekuerzt) grenze(i + 1, ".", true);
    if (z === "+" && !/\d/.test(t[i - 1] ?? "")) grenze(i + 1, "+");
    // «30 s hart / 15 s locker», «30 s hart/15 s locker»: vor oder nach dem Strich steht eine Menge.
    if (z === "/" && (angaben.some((a) => (a.bis <= i && !/\S/.test(t.slice(a.bis, i))) || (a.ab > i && !/\S/.test(t.slice(i + 1, a.ab)))) || /\s/.test(t[i - 1] ?? ""))) grenze(i + 1, "/");
    if (z === "-" && /\s/.test(t[i - 1] ?? "") && /\s/.test(t[i + 1] ?? "")) grenze(i + 1, "-");
  }
  for (const m of t.matchAll(VERBINDER)) grenze(m.index, m[0].replace(OHNE_SOFORT, ""));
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
    const angabe = angaben.find(drin) ?? null;
    const gesamt = !!angabe && istGesamtstand(t, angabe, angaben);
    const folge = folgen.find((f) => drin(f[0]));
    teile.push({
      ab,
      bis,
      text,
      satz,
      inKlammer: klammern.some(([a, b]) => a < ab && b >= ab),
      trenner: grenzen.get(ab)?.trenner ?? "",
      angabe: gesamt ? null : angabe,
      ziele: ziele.filter(drin),
      kadenz: kadenzIn(t, ab, bis, kadenz),
      ...(gesamt ? { ganzes: angabe!.mass! } : {}),
      ...(folge ? { folge } : {}),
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

/** «Trabpause, bis der Puls unter 130 fällt», «Puls sinkt auf 120»: das Ende der Pause, kein Bereich fuer sie. */
const SINKT = /(?<![a-z])(?:ab|zuruck|zurueck|runter)?(?:f(?:a|ae)llt|fallen|sinkt|sinken|geht\s+(?:wieder\s+)?(?:runter|zuruck|zurueck|unter|auf))(?![a-z])/;

/** «jede 20 Watt schwerer als die vorige», «die letzte 10 Watt mehr»: ein Unterschied, kein Ziel. Nicht «bei 130 W leichter Gang». */
const UNTERSCHIED = /^\s*(?:(?:pro|je)\s+[a-z]+\s+)?(?:schwerer|mehr|hoher|hoeher|weniger|tiefer|leichter|starker|staerker|drauf|dr(?:u|ue)ber|dar(?:u|ue)ber|drunter|darunter)(?=\s*(?:$|(?:als|und|oder|dann|pro|je|wie|bei|beim|in|im|am|an|auf|zum|zur|nach|sein|treten|fahren|laufen)(?![a-z])))/;
/** «um 20 W steigern». «Um 200 W steigern» gibt es nicht, «Puls um 150» schon. */
const UM_SO_VIEL = /(?<![a-z])um\s+(?:(?:je|jeweils|ca\.?|rund|etwa)\s+)*$/;
const ZULEGEN = /^\s*(?:steigern|erhohen|erhoehen|zulegen|anheben|senken|reduzieren)(?![a-z])/;
/** «Start bei 150 W, jede Stufe 20 W mehr»: die 150 gelten nur fuer die erste. */
const JEDE_MEHR = /(?<![a-z])(?:jede[nrsm]?|jeweils|immer|pro|je)(?![a-z])[^.;]*$/;

const EIGENER_WERT = /^[^.;,\d]*(?:\(\s*)?(?:~|ca\.?\s*|bei\s*)?\d{1,3}(?:[.:]\d{2})?\s*(?:(?:-|bis)\s*\d{1,3}(?::\d{2})?\s*)?(?:w(?:att)?(?![a-z])|bpm|(?:min\s*)?\/\s*km)/;

/** «die letzten 2 Min zügiger», «die erste Minute locker»: so ist dieses Stueck, anders als der Rest. Ein Rat («ruhig angehen») ist es nicht. */
const EIGENE_ART = rx("^[^.;,\\d]*(?<![a-z])(?:hart|zügig|schnell|flott|sprint|maximal|all-?out|alles|vollgas|schwelle|locker|leicht|trab|gehen|z(?:one)? ?[1-7])");
const NUR_RAT = rx("^[^.;,\\d]*(?<![a-z])(?:nicht|nie|kein|angeh|anlauf|anfahr|angegangen|start|beginn|einteil|kontroll|haltung|bleib|achte|konzentr|fokus|am schnellst|am stärkst)");

/** Was sagt, wie es sich anfühlt oder worauf man achtet: «sauber durchziehen», «aufrecht», «Rhythmus halten». */
const RAT_ODER_ART = rx("^[^.;,\\d]*(?<![a-z])(?:nicht|nie|kein|angeh|anlauf|anfahr|angegangen|start|beginn|einteil|kontroll|haltung|bleib|achte|konzentr|fokus|am |dran ?bleib|sauber|halten|durchzieh|durchhalt|technisch|technik|aufrecht|rhythmus|locker|leicht|bewusst|gleichmässig|gleich|konstant|genauso|jede[rsn]?|jeweils|der |des |davon|puls|kadenz|frequenz)");

/** «6×100 m Steigerungen, die letzten 20 Meter am schnellsten»: kuerzer als eine Wiederholung und im selben Satz, also darin. */
function stueckDerWiederholung(t: string): [number, number][] {
  const meterOderSek = (n: string, e: string): [string, number] => (/^k/.test(e) ? ["m", Number(n) * 1000] : /^m(?:eter)?$/.test(e) ? ["m", Number(n)] : /^min/.test(e) ? ["s", Number(n) * 60] : ["s", Number(n)]);
  return [...t.matchAll(/(?<![a-z])(?:ersten?|letzten?)\s+(\d{1,3})\s*(m(?:eter)?|min(?:uten?)?|s(?:ek(?:unden)?)?)(?![a-z])/g)].flatMap((m) => {
    const satz = t.slice(0, m.index).replace(/^[\s\S]*[.;!?]\s/, "");
    const dahinter = t.slice(m.index + m[0].length);
    // «Die ersten 2 Min jeder Wiederholung ruhig angehen»: der Satz sagt selbst, wovon.
    const vonJeder = /^[^.;]*(?<![a-z])(?:jeweils|jede[rsn]?|je|pro|immer)(?![a-z])/.test(dahinter);
    const wdh = [...(vonJeder ? t.slice(0, m.index) : satz).matchAll(/x\s*(\d{1,4})(?:\s*-\s*\d{1,4})?\s*(km|m(?:eter)?|min(?:uten)?|s(?:ek(?:unden)?)?)(?![a-z])/g)].at(-1);
    if (!wdh) return [];
    const [[a, x], [b, y]] = [meterOderSek(m[1], m[2]), meterOderSek(wdh[1], wdh[2])];
    if (a !== b || x >= y) return [];
    // «die ersten 60 s hart (320 W)», «die letzte Minute alles geben», «die erste Minute locker, dann 3 Min hart»: ein
    // eigener Schritt. Der muss aufgehen (ineinander, lib/uhr/bauplanFormen.ts), sonst sagt der Plan etwas anderes.
    const lang = b === "s" ? y > 60 : y >= 400;
    const ergaenzt = [...dahinter.replace(/[.;][\s\S]*$/, "").matchAll(/(\d{1,3})\s*(m(?:eter)?|min(?:uten?)?|s(?:ek(?:unden)?)?)(?![a-z])/g)].some((r) => meterOderSek(r[1], r[2])[0] === a && meterOderSek(r[1], r[2])[1] === y - x);
    // «Jeweils die letzten 2 Min drückend»: niemand kennt hier das Wort. Bis zum 30.12.2026 verschwand es, ohne dass es jemand
    // merkte. Offen gelassen entscheidet, wer den Satz versteht, und nicht der Code.
    const fremd = !RAT_ODER_ART.test(dahinter) && /^[^.;,\d()]*[a-z]{4}/.test(dahinter);
    if (EIGENER_WERT.test(dahinter) || (lang && ((EIGENE_ART.test(dahinter) && !NUR_RAT.test(dahinter)) || ergaenzt || fremd))) return [];
    return [[m.index, m.index + m[0].length] as [number, number]];
  });
}

const STARTZEIT = String.raw`(?:(\d{1,2}):([0-5]\d)(?:\s*min(?:uten)?(?![a-z]))?|(\d{1,3}(?:[.,]\d)?)\s*(min(?:uten)?(?![a-z])|'|s(?:ek(?:unden)?)?(?![a-z])))(?!\d|\s*(?:-|bis|oder|/)\s*[a-z\d])`;
const FUELL_START = String.raw`(?:(?:alle|von|bei|auf|nach|ist|jeweils|immer|ca\.?|rund)\s+)*`;
/** Die Abgangszeit: angesagt («Abgang 2:00», «Start alle 3 Min») oder gleich hinter dem Block («8×100 m Kraul alle 2:15 Min.»). */
const ABGANG = [
  String.raw`(?<![a-z])(?:(?:mit|auf|im|bei)\s+)?abg(?:a|ae)nge?(?:s?zeit)?n?\s*:?\s*${FUELL_START}${STARTZEIT}`,
  String.raw`(?<![a-z])(?:start(?:en)?|los(?:schwimmen|laufen|fahren)?|abstossen)\s+(?:jeweils\s+|immer\s+)?alle\s+(?:ca\.?\s+|rund\s+)?${STARTZEIT}`,
  String.raw`(?<![a-z])alle\s+(?:ca\.?\s+|rund\s+)?${STARTZEIT}\s*(?:abgang|start(?:en|est|et)?|losschwimmen|loslaufen)(?![a-z])`,
  String.raw`(?<=x\s*\d{1,4}(?:[.,]\d+)?\s*(?:m|meter|km|min(?:uten)?|s|sek(?:unden)?)(?![a-z])[^.;:()\d]{0,40})(?<![a-z])alle\s+${STARTZEIT}(?=\s*(?:[.,;)]|$))`,
].map((m) => new RegExp(m, "g"));
const ABGANG_WORT = /(?<![a-z])abg(?:a|ae)nge?(?:s?zeit)?n?(?![a-z])[^.;]{0,16}?\d/g;
type Abgang = { ab: number; bis: number; min: number };
function abgaenge(t: string): Abgang[] {
  const aus: Abgang[] = [];
  for (const m of ABGANG.flatMap((re) => [...t.matchAll(re)])) {
    const [ab, bis] = [m.index, m.index + m[0].length];
    if (aus.some((x) => x.ab < bis && x.bis > ab)) continue;
    aus.push({ ab, bis, min: m[1] ? Number(m[1]) + Number(m[2]) / 60 : Number(m[3].replace(",", ".")) / (/^s/.test(m[4]) ? 60 : 1) });
  }
  return aus;
}

/**
 * Zonen sind Worte: «Z1», «Zone 2» und «GA1» heissen locker, ab «Z3» fordert es. Statt der Ziffer steht dann «¹» oder «³» im
 * verdeckten Text, gleich lang, und `bejaht` macht daraus ein Wort. Bis zum 30.12.2026 waren es nur verdeckte Ziffern: aus
 * «4×8 Min bei 250 W mit 3 Min Z1» wurden eine erfundene Pause von 2 Minuten und danach einmal 3 Minuten.
 * «Unter Z3», «Z3 erlaubt» und «Z2–Z3» sagen es nicht eindeutig und bleiben verdeckt.
 */
const ZONEN = /(?<![a-z])(z(?:one)?n?|ga?)\s*-?\s*(\d)[ab]?(?:\s*(?:-|\/|und|bis|\+)\s*(?:z(?:one)?|ga?)?\s*-?\s*(\d)(?!\d|\s*(?:x|min|s(?![a-z])|sek|km|m(?![a-z]))))?/g;
const ZONE_ALS_GRENZE = rx("(?<![a-z])(?:unter|unterhalb(?: von)?|über|oberhalb(?: von)?|bis|max\\.?|maximal|höchstens|deckel|grenze|statt|ohne|vor)\\s*:?\\s*(?:(?:zu|in|der|die)\\s+)?$");
const ZONE_NUR_ERLAUBT = rx("^\\s*(?:ist\\s+|sind\\s+|nur\\s+)?(?:erlaubt|ok(?![a-z])|okay|möglich|vermeiden|meiden|kurz)");
function zonen(klar: string, zeichen: string[]): void {
  for (const m of klar.matchAll(ZONEN)) {
    const stelle = m.index + m[0].search(/\d/);
    if (zeichen[stelle] !== "§") continue;
    const [von, bis] = [m[2], m[3] ?? m[2]].map((x) => (m[1][0] === "g" && Number(x) > 1 ? 3 : Number(x)));
    const grenze = ZONE_ALS_GRENZE.exec(klar.slice(Math.max(0, m.index - 24), m.index))?.[0];
    if (bis <= 2 && !/^(?:uber|ueber|ober|statt|ohne|vor)/.test(grenze ?? "")) zeichen[stelle] = "¹";
    else if (von >= 3 && !grenze && !ZONE_NUR_ERLAUBT.test(klar.slice(m.index + m[0].length))) zeichen[stelle] = "³";
  }
}

/** Der ganze Text, gelesen. `ungelesen` nennt jede Zahl, die keine der Regeln erklaert. */
export function leseText(original: string, rad: boolean, laufen = false): Gelesen {
  const klar = alsZiffern(gleichLang(original));
  const kadenz = kadenzStellen(original, rad ? "rad" : "lauf");
  const { ziele, folgen, verdeckt } = gruppiereZiele(zielAngaben(original), klar, original, laufen, kadenz);
  const zeichen = klar.split("");
  const verdecke = (ab: number, bis: number) => {
    for (let i = ab; i < bis; i++) if (/\d/.test(zeichen[i]) || (/[.,:]/.test(zeichen[i]) && /[\d§]/.test(zeichen[i - 1] ?? "") && /\d/.test(zeichen[i + 1] ?? ""))) zeichen[i] = "§";
  };
  for (const z of ziele) verdecke(z.ab, z.bisStelle);
  for (const k of kadenz) verdecke(k.von, k.bis);
  for (const [ab, bis] of [...verdeckt, ...stueckDerWiederholung(klar)]) verdecke(ab, bis);
  const starts = abgaenge(klar);
  for (const { ab, bis } of starts) for (let i = ab; i < bis; i++) zeichen[i] = " ";
  const suche = (re: RegExp) => {
    for (const m of zeichen.join("").matchAll(re)) verdecke(m.index, m.index + m[0].length);
  };
  suche(ERSATZPLAN);
  suche(/\([^)]*z\.\s?b\.[^)]*\)/g);
  for (const re of KEIN_AUFBAU) suche(re);
  zonen(klar, zeichen);
  for (const m of zeichen.join("").matchAll(ANZEIGE_TRAEGE)) if (!MIT_ABLAUF.test(m[0]) && !/\d\s*x\s*\d/.test(m[0])) verdecke(m.index, m.index + m[0].length);
  // «1–3: 4:20/km, 4–6: 4:10/km»: welche Wiederholungen, nicht wie viele (lib/uhr/bauplanFormen.ts liest sie im Original).
  suche(/(?<![\d.,:/§x-]|x\s)\d{1,2}(?:\s*(?:-|bis|und|\+)\s*\d{1,2})?\s*:(?=\s*(?:(?:bei|mit|in|um|rund|ca\.?|locker|zugig|ruhig|knapp|an|der|schwelle|puls|watt)\s*)*§)/g);
  // «vom 05.11. lag dein Tempo …»: der Punkt gehoert zum Datum, nicht zum Satz.
  for (const m of original.matchAll(/(?<!\d)\d{1,2}\.\s?\d{1,2}\.(?=\s+[a-zäöü]|\s*[,;)])/g)) zeichen[m.index + m[0].length - 1] = "§";
  for (const m of zeichen.join("").matchAll(AUSWERTUNG)) for (let i = m.index; i < m.index + m[0].length; i++) zeichen[i] = " ";
  // Ein Satz ueber Essen und Trinken, ausser er nennt selbst Wiederholungen.
  let ab = 0;
  for (const s of zeichen.join("").split(/(?<=[.!?;\n])(?=\s)/)) {
    if (BEDINGUNG.test(s)) verdecke(ab, ab + s.length);
    else if (VERPFLEGUNG.test(s) && !/\d\s*x\s*\d/.test(s)) {
      // «…, 9 Min auslaufen, danach etwas trinken»: derselbe Satz beschreibt auch den Ablauf. Dann nur der Teil dazu.
      if (!MIT_ABLAUF.test(s)) verdecke(ab, ab + s.length);
      else for (const m of s.matchAll(VERPFLEGUNG_TEIL)) verdecke(ab + m.index, ab + m.index + m[0].length);
    }
    ab += s.length;
  }
  const mengen = leseAngaben(zeichen.join(""));
  if (mengen.some((a) => a.mass?.art === "zeit")) suche(STRECKE_NEBENBEI);
  else if (mengen.length === 1) suche(NUR_GRENZE);

  const text = zeichen.join("");
  const angaben = leseAngaben(text);
  const rest = text.split("");
  for (const a of angaben) for (let i = a.ab; i < a.bis; i++) rest[i] = " ";
  const ungelesen = [...rest.join("").matchAll(/\d[\d.,:/-]*/g)].map((m) => original.slice(Math.max(0, m.index - 18), m.index + m[0].length + 14).replace(/\s+/g, " ").trim());
  for (const s of starts) {
    // Zum Block davor, auch im Satz davor («8×100 m Kraul. Abgang alle 2 Min.»), sonst zum naechsten im selben Satz.
    const block =
      angaben.findLast((a) => a.n && a.mass && a.bis <= s.ab && (text.slice(a.bis, s.ab).match(/[.;](?=\s)/g) ?? []).length < 2) ??
      angaben.find((a) => a.n && a.mass && a.ab >= s.bis && !/[.;](?=\s)/.test(text.slice(s.bis, a.ab)));
    if (block) block.abgang = s.min;
    else ungelesen.push(original.slice(s.ab, s.bis));
  }
  for (const m of klar.matchAll(ABGANG_WORT)) if (!starts.some((s) => s.ab < m.index + m[0].length && s.bis > m.index)) ungelesen.push(original.slice(m.index, m.index + m[0].length));
  const davor = (z: ZielAngabe) => text.slice(Math.max(0, z.ab - 60), z.ab).replace(/^.*[.;](?=\s)/, "");
  const verboten = (z: ZielAngabe) => VERBOTEN.test(davor(z)) && (z.groesse === "tempo" || /unter/.test(`${davor(z).slice(-12)} ${z.roh}`));
  const dahinter = (z: ZielAngabe) => /^[^.;,()\d§]{0,24}/.exec(text.slice(z.bisStelle))![0];
  const sinkt = (z: ZielAngabe) => z.groesse === "puls" && SINKT.test(gleichLang(`${davor(z).split(/[,(]/).at(-1)} ${z.roh} ${dahinter(z)}`));
  const unterschied = (z: ZielAngabe) => z.groesse !== "tempo" && (UNTERSCHIED.test(gleichLang(dahinter(z))) || (UM_SO_VIEL.test(`${davor(z)}${/^[^\d]*/.exec(z.roh)![0]}`) && ZULEGEN.test(gleichLang(dahinter(z)))));
  const nurZuBeginn = (z: ZielAngabe) => ziele.some((x) => x.ab > z.ab && x.groesse === z.groesse && unterschied(x) && !/[.;](?=\s)/.test(text.slice(z.bisStelle, x.ab)) && JEDE_MEHR.test(text.slice(z.bisStelle, x.ab)));
  const gilt = new Map(ziele.filter((z) => !VERGLEICH.test(davor(z)) && !verboten(z) && !sinkt(z) && !unterschied(z) && !nurZuBeginn(z)).map((z) => [z, z.von != null && z.von === z.bis && z.groesse !== "tempo" && DECKEL.test(davor(z)) ? { ...z, von: null } : z]));
  const gueltig = [...gilt.values()];
  const mitAllen = folgen.map((f) => f.flatMap((z) => gilt.get(z) ?? [])).filter((f, i) => f.length === folgen[i].length);
  return { teile: satzteile(text, original, angaben, gueltig, kadenz, mitAllen), angaben, ziele: gueltig, ungelesen, text };
}
