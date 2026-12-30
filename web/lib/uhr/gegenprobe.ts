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
import { kadenzSpannen, kadenzStellen } from "../kadenz";
import { mitUmlauten } from "../umlaute";
import { bejaht, gleichLang, ohneTausender } from "./bauplanLesen";
import { aufbereitet, zuLang } from "./schreibweisen";
import { findeUebung, KRAFT_FAMILIE } from "./garminKraft";
import { blosseListe, formenImText, type Gruppe, type Huelle, RUNDENWORT } from "./gegenprobeFormen";
import { haengtAn, liegtLautDauerDarin, summenImText } from "./gegenprobeSummen";
import { pausenBefunde } from "./gegenprobePausen";
import { ALLEIN_IN_KLAMMER, AM_BLOCK, AM_BLOCK_IM_WASSER, JEDESMAL_DAVOR, NACH_JEDER, nachWas, WAS_SICH_WIEDERHOLT, wonachBefunde } from "./gegenprobeWonach";
import { fuerDieKontrolle, inKilometern, nenntNurDasTempo, wiederKilometer } from "./kilometer";
import { liegtDort, platzVon, type Lage, type Platz } from "./platz";

type Spanne = [number, number];
type Art = "zeit" | "strecke";

/** Eine Menge aus dem Text: Minuten oder Meter, samt Anzahl davor. */
export type Menge = {
  ab: number;
  bis: number;
  /** Hier endet ihr Satz. */
  satzBis: number;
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
  /** Die Pause aus der Kurzform «13×30/15 s hart»: was hinter ihr steht, gilt der Belastung davor. */
  kurzform: boolean;
  /** Die erste Zahl des Texts, als Ueberschrift ueber dem Ablauf: «60 Min Fahrtspiel: 10 Min einlaufen, …». */
  kopf: boolean;
  /** Was fuer ein Teil es ist: das Einlaufen, das Auslaufen, Lockeres oder Forderndes dazwischen. */
  lage: "beginn" | "ende" | "locker" | "fordernd";
  /** «In der Mitte 10 Min zügig», «darin 10 Min …»: der Teil liegt in einem anderen, bei «darin» in dem direkt davor. */
  innen: "darin" | "mitten" | null;
  /**
   * Steht ausserhalb des Ablaufs, vor dem Einlaufen oder nach dem Auslaufen. «Davon 20 Min hart», «Danach 10 Min
   * duschen» sind nie ein Schritt, «Danach 5 Min gehen» kann einer sein.
   */
  rand: "nie" | "vielleicht" | null;
  /** Daneben steht ausdruecklich, dass es fordert: «10 Min zügig». Als Auslaufen oder als «Locker» ist es verlesen. */
  hart: boolean;
  /** «Am Ende 10 Min zügig», «Nach 20 Min 3×5 Min»: wo der Teil liegt. */
  platz: Platz | null;
  /** Was direkt hinter der Zahl steht: «1 Min locker» darf auf der Uhr eine Pause sein, «1 Min schnell» nie. */
  eigen: "leicht" | "hart" | null;
  /** «… auslaufen, bis 90 Min voll sind»: so lang muss die ganze Einheit werden. */
  voll: boolean;
  /** «5 Stufen à 6 Min ohne Pause», «keine Pause zwischen den Serien»: eine Pause ohne Zahl im Text ist erfunden. */
  ohnePause: "alle" | "serien" | null;
  /** «…, danach 35 Min locker»: nach dem Teil, der davor steht. */
  danach: boolean;
  /** «Nach der dritten 5 Min Pause», «nach jeder zweiten», «nach jeder 1 Min hart», «zur Hälfte»: wonach es kommt. */
  nach: { stelle: number | "haelfte"; immer: boolean; serie: boolean; gezaehlt: boolean } | null;
  /** «4×8 Min hart mit 3 Min bei 120 W»: gleich hinter dem Block, und nur ein Zielwert sagt, was es ist. */
  amBlock: boolean;
  /** «3 Stufen: 10 Min …, 10 Min …, 10 Min …»: der erste von so vielen Teilen. «n», wenn es auch Runden sein koennten. */
  aufgezaehlt: { mit: Menge[]; n: number | null; eher: boolean } | null;
};

const WORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12, zwoelf: 12 };
const ANZ = String.raw`(?:\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn|zwolf|zwoelf)`;
// Bis fuenf Stellen: mit drei blieb «6×1000 m» bis zum 29.12.2026 ungeprueft.
const ZAHL = String.raw`\d{1,5}(?:[.,]\d+)?`;
const EINHEIT = String.raw`(?:min(?:uten|ute|\.)?|sek(?:unden|unde|\.)?|sec|std\.?|stunden?|km|kilometer|meter|[shm])(?![a-z0-9])`;
const BIS = String.raw`\s*(?:-|bis(?:\s+zu)?)\s*`;

const MENGE = new RegExp(String.raw`(?<![\d.,:/§]|[a-wyz]|[a-z]x)(${ZAHL})(?:\s*(${EINHEIT})?${BIS}(?:ca\.?\s*|~\s*)?(${ZAHL}))?\s*-?\s*(${EINHEIT})(?!\s*\/\s*[a-z])`, "g");
const zahl = (s: string): number => WORT[s] ?? Number(s.replace(",", "."));

const minuten = (e: string): number | null => (/^min/.test(e) ? 1 : /^s(?:ek|ec|$)/.test(e) ? 1 / 60 : /^(?:h$|std|stunde)/.test(e) ? 60 : null);

/** Woerter fuer ein Stueck, das mehrmals kommt. */
const STUECK = String.raw`(?:(?:[a-z0-9]+-)*[a-z]*(?:steigerung|abschnitt|block|bloeck|intervall|wiederholung|wdh|antritt|sprint|beschleunigung|surge|belastung|einlage|phase|stufe|stride|spitze|einschub|einschueb|tempowechsel)[a-z]*|teilen?(?![a-z]))`;
const SERIE = String.raw`(?:serien?|satze?|saetze?|blocke?|bloecke?|runden?|sets?|durchgange?|durchgaenge?)`;
const FUELL = String.raw`(?:(?:a|von|zu|mit|uber|ueber|je|jeweils|ca\.?|rund|etwa|im\s+wechsel|abwechselnd|:|\(|~|-)\s*)*`;
/** Eigenschaftswoerter: «5 kurze, schnelle Sprints». «10 Sekunden Bergsprint mit 2 Min Pause» nennt keine zehn Sprints. */
const EIGEN = String.raw`(?:(?!(?:sek|min|stund|met|kilomet)[a-z]*(?![a-z]))[a-z-]+(?:e|en|er),?\s+){0,3}`;
/** Vor einer Anzahl steht kein Buchstabe, ausser einem Malzeichen: «3x8x30 s». */
const VOR_ZAHL = String.raw`(?<![\d.,:§]|[a-wyz]|[a-z]x)`;
/** «abwechselnd A und B, 8× – 10 Min ausfahren», «A, B im Wechsel, 8 Wiederholungen⏎10 Min …»: die Anzahl gehoert dem Paar davor. */
const ANZAHL_DES_PAARS = new RegExp(String.raw`(?:(?<![a-z])(?:abwechselnd|im\s+wechsel)\s+\d[^.;]*\d[^.;]*|\d[^.;]*\d[^.;]*(?<![a-z])im\s+wechsel)\s*[,(-]\s*(?:(?:das ganze|insgesamt|total)\s+)?${ANZ}\s*(?:x|-?mal|wiederholungen|runden|durchgange|durchgaenge)\s*\)?(?:\s*[-+]\s+|\s*\n|\s*[,;.)]\s*)[^\d.;,]*$`);
const MAL = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*(?:x|-?mal)\s*\(?\s*${FUELL}$`);
const VOR_STUECK = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}${STUECK}\s*${FUELL}$`);
/** «5 Sprints einbauen: je 20 s», «4 Antritte im Sitzen, je 10 s»: zwischen dem Wort und der Laenge steht noch etwas. */
const VOR_STUECK_WEIT = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}${STUECK}(?:(?:\s+[a-z][a-z-]*){1,6}\s*:|(?:\s+[a-z][a-z-]*){0,6}\s*,(?=\s*(?:je|jeweils)(?![a-z])))\s*${FUELL}$`);
/** «3 Blöcke: 10 Min»: angesagt mit einem Doppelpunkt, nicht «3 Blöcke à 10 Min» und nicht «3 Blöcke: je 10 Min». */
const ANGESAGT = /[a-z]{4,}\s*:\s*(?:(?:erst|zuerst|ca\.?|rund|etwa|~)\s*)*[\d.,]+[^a-z]*[a-z]+\.?$/;
/** «2 Serien à 10 Min: 5×1 Min …»: so lang ist jede. */
const VOR_SERIE = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s*${SERIE}\s+(?:a|x|zu|von)\s*(?:(?:je|jeweils|ca\.?|rund|etwa|~)\s*)*$`);
/** «3 Anstiege à 8 Min», «zwei steile Hügel zu je 90 s»: welches Wort auch dasteht, es ist gezaehlt. */
const VOR_NOMEN = new RegExp(
  String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}(?!(?:min|sek|sec|std|stund|met|kilomet|tag|woch|uhr)[a-z]*(?![a-z]))[a-z][a-z-]{2,}\s+(?:a|(?:zu|von|mit)\s+je(?:weils)?)\s*(?:(?:je|jeweils|ca\.?|rund|etwa|~)\s*)*$`,
);
/** «8 Mal eine Treppe zügig hoch (je ca. 45 s)», «6 Mal den Hügel hoch, je 45 s»: was mehrmals kommt, steht dazwischen. */
const MAL_WEIT = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*(?:x|-?mal)\s+((?:[a-z][a-z-]*,?\s+){1,9}?)(?:\(\s*(?:je|jeweils)?|(?:je|jeweils)(?![a-z]))\s*(?:(?:ca\.?|rund|etwa|~)\s*)*$`);
const VERBUND = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})(?:${BIS}(${ANZ}))?\s+${EIGEN}$`);
/** «+ 4 Steigerungen»: wie viele, aber nicht wie lang. */
const OHNE_LAENGE = new RegExp(String.raw`${VOR_ZAHL}(${ANZ})(?:${BIS}(${ANZ}))?\s*x?\s+${EIGEN}${STUECK}`, "g");
/** «2 Serien à», «2 Runden Tabata: je». */
const SERIEN = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})(?:${BIS}(${ANZ}))?\s*(?:${SERIE}\s*(?:(?:[a-z][a-z-]*|\d+/\d+\s*-?er[a-z]*)\s+(?:mit|je|jeweils)\s*|(?:[a-z][a-z-]*|\d+/\d+\s*-?er[a-z]*)\s*:\s*)?(?:(?:a|x|zu|mit|von|je|:|\(|-)\s*)*|x\s*\(?\s*)$`);

/** Davor: es ist ein Zeitpunkt, ein Takt oder ein Teil von etwas, das schon dasteht. */
const FREI_DAVOR = new RegExp(String.raw`(?<![a-z])(?:alle|allen|nach|ab|innerhalb|innert|binnen|vor|seit|unter|uber|ueber|mindestens|maximal|max\.?|hochstens|hoechstens|spatestens|spaetestens|um|pro|jede[nrs]?|letzten?|ersten?|nachsten|naechsten|halben|gewertet[a-z ]*|der|die|den|dem|diese[nrms]?|folgenden|ubrigen|uebrigen|restlichen|beiden|(?:zeit|puls|schnitt|tempo|pace|leistung|distanz)\s+(?:der|uber|ueber)|abg(?:a|ae)nge?(?:s?zeit)?n?\s*:?)\s*(?:(?:von|bei|auf|ist|jeweils|immer)\s+)*(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?$`);
/** Dahinter: «2 h vorher», «30 Min vor dem Start», «48 h nach dem Schwellenreiz», «180 Min pro Woche». */
/** «10 Min Lauf-ABC (je 2× 30 m Skipping, Anfersen)»: in der Klammer steht, wie die Uebungen gehen. */
const IM_TECHNIK_HINWEIS = /(?:lauf-?(?:abc|schule|koordination)|drills?|technik)(?![a-z])[^.;()]*\([^()]*$/;
/** «Testlauf über 5 km», «Tempoblock über 20 Min»: so lang ist er. «Bei Läufen über 90 Min», «nicht über 45 Min» ist eine Grenze. */
const LAENGE_UEBER = /(?:lauf|longrun|rennen|test|block|abschnitt|zeitfahren|fahrt|runde|intervall|etappe|anstieg|teil|strecke|schwimmen)\s+(?:uber|ueber)\s*(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?$/;
const GRENZE_DAVOR = /(?<![a-z])(?:bei|beim|ab|fur|fuer|falls|wenn|jede[mrns]?|kein(?:e[mnrs]?)?|nie|nicht|nach|vor)(?![a-z])[^.;:,]*$/;
const FREI_DAHINTER = /^\s*(?:pro|je|\/)\s*(?:woche|tag|stunde|h(?![a-z]))|^\s*(?:langer|laenger|kurzer|kuerzer|mehr|weniger|fruher|frueher|spater|spaeter|hin(?![a-z])|(?:wieder\s+)?zuruck(?!\s*[a-z])|(?:wieder\s+)?zurueck(?!\s*[a-z]))|^\s*(?:abstand|budget|grenze|am\s+\d{1,2}\.|vom\s+\d{1,2}\.)|^-(?:minuten-)?(?:test|feldtest|grenze|budget)|^-(?:renn|wettkampf|ziel)?-?(?:tempo|pace|zeit)(?!\w)|^\s*(?:vorher|zuvor|davor|vor\s+(?:dem|der|start|beginn)|nach\s+(?:dem|der|deine[mr])(?![a-z])|hohenmeter|hoehenmeter|hm(?![a-z])|bergauf\s+am\s+stuck)/;
/** «so hart, wie du 30 Min halten kannst», «ein Tempo, das du 60 Min durchhältst», «(<90 Min)»: ein Vergleich. */
const VERGLEICH = /(?<![a-z])(?:wie|als|das|die|den|der)\s+(?:du|man)(?![a-z])[^,.;:()]*$|[<>≤≥]\s*$/;
/** Was in dieser Zeit zu tun ist. Eine solche Zahl gehoert sicher auf die Uhr, jede andere nur vermutlich. */
const ROLLE =
  /(?<![a-z])(?:(?:ein|aus|an)(?:lauf|roll|fahr(?!t)|schwimm|trab|geh|rad|kling|ruder|paddel|walk|jogg|marsch|kurbel|locker)[a-z]*|warm[a-z-]*|aufwarm[a-z]*|aufwaerm[a-z]*|cool-?down|ausklang|[a-z-]*pausen?|[a-z-]*erholung|[a-z]*trab(?:en)?|gehen|locker[a-z]*|ruhig[a-z]*|zugig[a-z]*|zuegig[a-z]*|hart|schnell|steady|tempo|[a-z-]*schwellen?|sweet[ -]spot|am stuck|durchgehend|bergauf|kraul[a-z]*|fahrtspiel|fartlek)(?![a-z])|@|(?<![a-z])(?:bei|mit|im)\s+(?:ca\.?\s*)?\d/;
/** Womit der Ablauf beginnt und womit er endet. */
const BEGINN = /(?<![a-z])(?:(?:ein|an)(?:lauf|roll|fahr(?!t)|schwimm|trab|geh|ruder|paddel|walk|jogg|marsch|radel|kurbel|locker)[a-z]*|warm-?\s?(?:up|laufen|fahren)|aufwarm[a-z]*|aufwaerm[a-z]*)/;
const ENDE = /(?<![a-z])(?:aus(?:lauf|roll|fahr(?!t)|schwimm|schwing|trab|geh|kling|klang|ruder|paddel|walk|jogg|marsch|radel|kurbel|locker)[a-z]*|cool-?\s?down|abwarm[a-z]*|abwaerm[a-z]*)/;
const LEICHT = /(?<![a-z])(?:locker|leicht|trab|geh(?:en|t)?(?![a-z])|easy|ruhig|roll|gemutlich|gemuetlich|entspannt|spazier)/;
const ERHOLT = /(?<![a-z])(?:grundlage(?!nint)|regenerativ|locker|leicht|trab|geh(?:en|t|pause)?(?![a-z])|easy|ruhig|roll|gemutlich|gemuetlich|entspannt|frei|erholung|pause|rest(?![a-z]))/;
const FORDERND = /(?<![a-z])(?:hart|zugig|zuegig|flott|schnell|tempo|intensiv)|schwelle|vo2|sweet|intervall|belastung|arbeit|(?:renn|wettkampf|marathon)-?(?:tempo|pace)|bergauf/;
/** Die Worte bis zur naechsten Zahl oder zum naechsten Komma. */
function eigeneWorte(rechts: string): Menge["eigen"] {
  // Nur bis zum Satzende: in «20 s locker. Arbeitsphase 300 W» ist das zweite nicht mehr seines.
  const worte = /^(?:(?![.!?]\s)[^\d,;:()/+])*/.exec(rechts)![0].replace(/(?<![a-z])(?:und|dann|dazwischen|mit)(?![a-z]).*/, "");
  // «45 s locker zurück ins Tempo», «10 Min in ruhigem Tempo»: das «Tempo» fordert hier nichts.
  if (/(?<![a-z])(?:locker|ruhig|leicht|gemutlich|gemuetlich|entspannt)(?:e[mnrs]?)?\s+(?:zuruck|zurueck|weiter|[a-z]*tempo(?![a-z]))/.test(worte)) return "leicht";
  return FORDERND.test(bejaht(worte)) ? "hart" : ERHOLT.test(worte) ? "leicht" : null;
}
/** Der erste Zielwert hinter einer Zahl: «5 Min bei 4:50/km», «5 Min @ 250 W». Groesser heisst haerter. */
const ZIELWERT = /(?<![\d:])(\d{1,2}):([0-5]\d)(?:\s*-\s*(\d{1,2}):([0-5]\d))?\s*(?:min[a-z]*\s*)?(?:\/|pro)\s*km|(?<![\d:.,/-])(\d{2,3})(?:\s*-\s*(\d{2,3}))?\s*(w(?:att)?|bpm)(?![a-z])/;
function zielwert(worte: string): { art: string; wert: number } | null {
  const m = ZIELWERT.exec(worte);
  if (!m) return null;
  const mitte = (a: number, b: number) => (a + b) / 2;
  if (m[1]) return { art: "tempo", wert: 1000 / mitte(Number(m[1]) * 60 + Number(m[2]), m[3] ? Number(m[3]) * 60 + Number(m[4]) : Number(m[1]) * 60 + Number(m[2])) };
  return { art: m[7][0], wert: mitte(Number(m[5]), Number(m[6] ?? m[5])) };
}
/** Womit man gleich lange Teile auseinanderhaelt. */
const ART_WORTE: [string, RegExp][] = [
  ["locker", /(?<![a-z])(?:locker|leicht|ruhig|easy|gemutlich|gemuetlich|entspannt|grundlage(?!nint)|regenerativ)/],
  ["zugig", /(?<![a-z])(?:zugig|zuegig)/],
  ["hart", /(?<![a-z])hart/],
  ["schwelle", /schwelle/],
  ["schnell", /(?<![a-z])schnell/],
  ["flott", /(?<![a-z])flott/],
  ["moderat", /(?<![a-z])(?:moderat|mittel|mittler)/],
  ["maximal", /(?<![a-z])(?:maximal|all-?\s?out|vollgas)/],
  ["sweet spot", /sweet/],
  ["vo2max", /vo2/],
];
const ART_NAME: Record<string, string> = { zugig: "zügig", schwelle: "an der Schwelle", "sweet spot": "Sweet Spot", vo2max: "VO2max" };
// «In Z3» darf auf der Uhr «Tempo» heissen: welches der Worte passt, sagt die Zone nicht.
const artWorte = (text: string): string[] => ART_WORTE.filter(([, re]) => re.test(text.replace(/zone hart/g, " "))).map(([wort]) => wort);
/** Unmissverstaendlich: «15 Min Tempo bei 4:50/km», aber nicht «40 Min Tempo 6:10/km» und nicht «etwas schneller». */
const NIE_PAUSE = /(?<![a-z])(?:vollgas|maximal|all-?\s?out|sprint(?!-?pause)|spurt|alles\s+geben|voll\s+durch)/;
const SICHER_HART = /(?<![a-z])(?:hart(?![a-z])|zugig(?!er)|zuegig(?!er)|flott(?!er)|(?:zugiger|zuegiger|flotter)\s+(?:dauerlauf|lauf|abschnitt|teil|block)|renntempo|wettkampftempo|(?<!weniger )(?:intensiv|fordernd|kraftig|kraeftig|knackig)(?:e[mnrs]?)?(?![a-z])|anstrengend|druckvoll|submaximal|am\s+(?:limit|anschlag)(?![a-z])|(?:grenz|tempo|entwicklungs)bereich|rpe\s*(?:[7-9]|10)(?!\d))|schwelle|vo2|sweet[ -]?spot|(?:min(?:uten)?|km) tempo(?=\s*(?:[,.;:)]|$|bei |mit (?:je |\d)|@))/;
/** Es rechnet zusammen: «davon 20 Min hart», «das macht 24 Min an der Schwelle». */
const FASST_ZUSAMMEN = /(?<![a-z])(?:davon|darin|also|das sind|sind das|macht|ergibt|ergeben|zusammen|insgesamt|gesamt|total|summe|netto|reine[rns]?|kommst|kommen|sammelst|sammeln|[a-z]*anteil|[a-z]*zeit|qualitat|qualitaet|belastung|arbeit)(?![a-z])/;
/** «Vor den Wiederholungen 15 Min locker»: hinter dem Auslaufen genannt, aber mit einem Platz im Ablauf. */
const MIT_PLATZ = /(?<![a-z])(?:zuruck|zurueck|jeweils|je|zwischen[a-z]*|nach \d|vor (?:den|jeder|jedem)|im hauptteil)(?![a-z])/;
const ORT_DER_NAECHSTEN = /(?<![a-z])(?:(?:und|dann)\s+)*(?:(?:zum|am)\s+(?:schluss|abschluss|ende)|zuletzt|abschliessend)\s*(?:(?:noch|dann|nochmals|ca\.?|rund|etwa|~)\s*)*$/;
const NACH_JEDEM = /(?<![a-z])nach\s+(?:jede[mr]\s+[a-z-]+|(?:den|allen|beiden)\s+[a-z-]+n\s+(?:jeweils|je|immer))(?![a-z])/;
/** Hinter einem Teil geht es locker weiter: «danach locker weiter», «anschliessend auslaufen». */
const DANACH_LOCKER = new RegExp(String.raw`${ENDE.source}|(?<![a-z])(?:danach|dann|anschliessend|nachher|hinterher)(?![a-z])[^.\d]{0,40}(?:locker|ruhig|weiter|z1|z2|gemutlich)`);
const ebenso = (a: Menge, b: Menge): boolean => a.art === b.art && Math.abs(a.w[0] - b.w[0]) < 0.02;
/** Der Name beginnt mit etwas Forderndem, und nichts darin sagt «locker» oder «nur eine Weile»: «Zügig», nicht «Dauerlauf, am Ende zügig». */
const heisstHart = (text: string | undefined): boolean => {
  const name = zonenAlsWort(gleichLang(text ?? ""));
  return FORDERND.test(name.split(",")[0].replace(/bergauf/, "")) && !ERHOLT.test(name) && !/gespr(?:a|ae)ch/.test(name) && !/(?<![a-z])(?:am ende|am schluss|zum schluss|gegen ende|mit|zwischendurch|dazwischen|unterwegs|gefuhl|gefuehl|bis|wechsel[a-z]*|variier[a-z]*|fahrtspiel|fartlek|progressiv|steiger[a-z]*|(?:kurze,? )?(?:schnell|hoh)e[a-z]* (?:beine?|schritte?|kadenz|trittfrequenz|schrittfrequenz|fusse|fuesse))(?![a-z])/.test(name);
};
const SCHNELLER_IN_WORTEN = String.raw`(?:(?!locker|ruhig|nicht|kein)[a-z]+\s+){0,3}(?:zu(?:e)?gig|hart(?![a-z])|schnell|flott|(?:halb)?marathontempo|renntempo|schwelle)`;
/** «… die zweite Hälfte zügig», «das letzte Drittel zügig», «als Negative Split»: welcher Anteil der schnellere ist. */
const SCHNELLERER_ANTEIL = new RegExp(String.raw`(?<![a-z])(erste|zweite|letzte)[nrs]?\s+(h(?:a|ae)lfte|drittel|viertel)\s+${SCHNELLER_IN_WORTEN}|negativ[a-z]*[ -]?split`);
/** «Die Hälfte davon zügig»: wann, sagt der Text nicht, aber etwas Zügiges steht da. */
const EIN_ANTEIL = new RegExp(String.raw`(?<![a-z])(?:die|zur|ein|eine)\s+(?:h(?:a|ae)lfte|drittel|viertel)\s+(?:davon\s+)?(?:locker\s+und\s+)?${SCHNELLER_IN_WORTEN}|(?<![a-z])in\s+(?:[a-z]+\s+)?(?:h(?:a|ae)lften|dritteln|vierteln)(?![a-z])[^.;]{0,60}(?:zu(?:e)?gig|schwelle|hart(?![a-z]))`);
const heisstRascher = (text: string): boolean => heisstHart(text) || /(?<![a-z])(?:zu(?:e)?giger|schneller|flotter)(?![a-z])/.test(gleichLang(text));
/**
 * «60 Min locker, die zweite Hälfte zügig»: keine Zahl, und doch wechselt es genau nach 30 Minuten. Bis zum 30.12.2026 ging
 * auch 40 und 20 durch, und beide vertauscht. Nur ohne Blöcke: dort ist die Hälfte die jeder Wiederholung.
 */
function anteilBefunde(detail: string, mengen: Menge[], f: Flach[], steps: WatchStep[], geplant: number | null | undefined, fehlt: string[], verschoben: string[]): void {
  const text = bejaht(geebnet(detail));
  const teile = f.filter((x) => x.typ === "interval");
  if (!teile.length || f.some((x) => x.block != null || x.art !== f[0].art) || mengen.some((m) => m.n && !m.frei)) return;
  const [anteil, art] = [SCHNELLERER_ANTEIL.exec(text), f[0].art];
  const hatZiel = (x: Flach) => !!(steps[x.nr] as WatchSingleStep).target;
  const alsHinweis = (x: Flach) => /h(?:a|ae)lfte|drittel|viertel|teil|zu(?:e)?gig|steiger|split|progressiv|wechsel/.test(gleichLang(x.text));
  const sagtEs = (x: Flach) => heisstRascher(x.text) || alsHinweis(x);
  if (!anteil) {
    if (EIN_ANTEIL.test(text) && !f.some((x) => sagtEs(x) || hatZiel(x))) fehlt.push("der schnellere Anteil");
    return;
  }
  const [welche, wovon] = [anteil[1] ?? "zweite", /drittel/.test(anteil[2] ?? "") ? 3 : /viertel/.test(anteil[2] ?? "") ? 4 : 2];
  // «Das zweite Drittel zügig» liegt mittendrin.
  if (welche === "zweite" && wovon > 2) return;
  const [vorne, was] = [welche === "erste", `${welche}${wovon === 2 ? "" : "s"} ${wovon === 2 ? "Hälfte" : wovon === 3 ? "Drittel" : "Viertel"}`];
  const summe = (l: Flach[]) => l.reduce((a, x) => a + x.mass, 0);
  const spiel = (l: Flach[]) => Math.max(art === "zeit" ? 2 : 50, summe(l) * 0.05);
  // Die Hälfte von allem oder von dem, was zwischen Ein- und Auslaufen liegt: der Text sagt es nicht immer.
  const lesarten = [f, f.filter((x) => x.typ !== "warmup" && x.typ !== "cooldown")];
  const bei = vorne ? 1 / wovon : 1 - 1 / wovon;
  const wechsel = lesarten.flatMap((l) => l.slice(1).flatMap((x, i) => (Math.abs(summe(l.slice(0, i + 1)) - summe(l) * bei) <= spiel(l) ? [vorne ? [l[i], x] : [x, l[i]]] : [])));
  if (!wechsel.length) {
    if (teile.length > 1 || !alsHinweis(teile[0])) fehlt.push(`${was} als eigener Teil (schneller)`);
    return;
  }
  // «90 Min, die zweite Hälfte zügig» als 45 und 50 wechselt auch in der Mitte.
  const ganze = [...(geplant && art === "zeit" ? [{ art, w: [geplant, geplant] as Spanne }] : []), ...mengen.filter((m) => !m.n && !m.pause && m.art === art)];
  if (ganze.length && !lesarten.some((l) => ganze.some((m) => passt(summe(l), m.w, 0.04)))) fehlt.push(`${massText(art, ganze[0].w)} insgesamt`);
  if (wechsel.every(([schnelle, andere]) => heisstRascher(andere.text) && !heisstRascher(schnelle.text))) verschoben.push(`${was} (schneller)`);
  // «In der zweiten Hälfte zügig», und auf der Uhr heisst sie «Locker» wie die erste.
  else if (!NUR_ETWAS.test(anteil[0]) && wechsel.every(([schnelle, andere]) => nurLocker(schnelle.text) && !sagtEs(schnelle) && !hatZiel(schnelle) && !hatZiel(andere))) fehlt.push(`${was} (schneller)`);
}
const NUR_ETWAS = /split|zu(?:e)?giger|schneller|flotter/;
export const nurLocker = (text: string | undefined): boolean => LEICHT.test(zonenAlsWort(gleichLang(text ?? ""))) && !FORDERND.test(zonenAlsWort(gleichLang(text ?? "")).replace(/etwas zugiger/, ""));
/** Eine Belastung, die weder locker heisst noch Ein- oder Auslaufen. */
const plagtSich = (s: WatchSingleStep): boolean => {
  const wort = zonenAlsWort(gleichLang(s.description ?? ""));
  return s.stepType === "interval" && FORDERND.test(wort) && ![LEICHT, BEGINN, ENDE].some((x) => x.test(wort));
};
/** Vor einer Pause: sie kommt jedes Mal. */
const JE_MAL = /(?:(?<![a-z])(?:mit|je|jeweils|immer|dazwischen|zwischendurch|zwischendrin)|\()\s*(?:(?:je|jeweils|immer|ca\.?|rund|etwa|nur|von|~|:)\s*)*$/;
const WERT_IN_KLAMMER = /^\s*\((?![^()]*(?:locker|trab|pause|geh|roll|erhol|ruhig))[^()]*(?:rpe\s*\d|\d\s*(?:w|bpm|%|\/km)(?![a-z]))[^()]*\)/;
const IN_KLAMMER = /\(\s*(?:(?:je|jeweils|ca\.?|rund|etwa|total|gesamt|insgesamt|zusammen|[~=])\s*)*$/;
/** So lange dauert die Strecke oder der ganze Block: 100 m im Wasser mindestens 50 s, an Land 15 s. */
const dauertSo = (block: Menge, m: Menge, sport: string | null | undefined): boolean =>
  m.art === "zeit" && (block.art === "strecke" ? m.w[0] >= (block.w[0] / 100) * (sport === "swimming" ? 0.8 : 0.25) : Math.abs(m.w[0] - block.w[0] * block.n![0]) < 0.02);
const AM_SCHLUSS = /(?<![a-z])(?:am|zum)\s+(?:ende|schluss|abschluss)(?![a-z])/;
const DARIN = /(?<![a-z])(?:davon|darin|dabei|drin)(?![a-z])/;
const MITTEN = /(?<![a-z])(?:mittendrin|(?:in der|zur|etwa) (?:mitte|halbzeit))(?![a-z])/;
const innenVon = (worte: string): Menge["innen"] => (DARIN.test(worte) ? "darin" : MITTEN.test(worte) ? "mitten" : null);
/** Das Pausenwort steht direkt bei der Zahl: in «3 Min Serienpause — Arbeitszeit ~20 Min» gehoert es nur zu den 3 Minuten. */
const ZWISCHEN = String.raw`(?<![a-z])(?:[a-z-]*pausen?|dazwischen|zwischen\s+(?:den|allen|jede[mr])\s+${WAS_SICH_WIEDERHOLT}|${NACH_JEDER})`;
const NOCH_EINE_MENGE = new RegExp(String.raw`^[^.,;:()]*\d\s*${EINHEIT}`);
const PAUSE_DAVOR = new RegExp(String.raw`${ZWISCHEN}\s*(?:(?:je|jeweils|immer|nur|von|mit|a|ca\.?|rund|etwa|~|:|\()\s*)*$`);
const OHNE_PAUSE_DAVOR = /(?<![a-z])(?:ohne|keine[nr]?)\s+(?:(?:eine|jede|extra|weitere)\s+)?[a-z-]*pausen?(?:\s+(?:dazwischen|zwischen\s+(?:den|allen)\s+[a-z]+))?\s*:?\s*(?:(?:je|jeweils|immer|erst|zuerst|ca\.?|rund|etwa)\s*)*$/;
const PAUSE_DAHINTER = new RegExp(String.raw`^\s*(?:(?!nach|vor|ohne|bis|und|dann|danach)[a-z-]+\s+){0,2}${ZWISCHEN}(?![a-z])`);
/** «Arbeitszeit 32 Min. Kurze Pausen halten …»: nach dem Punkt zaehlt nur noch das Wort direkt dahinter («2 Min. Pause»). */
const PAUSE_NACH_PUNKT = new RegExp(String.raw`^\s*${ZWISCHEN}(?![a-z])`);
/** «Trabpause jeweils halb so lang wie der Abschnitt: 200 m, 400 m, …»: hinter dem Doppelpunkt stehen die Pausen. */
const PAUSEN_LISTE = /(?<![a-z])(?:[a-z]+-?)?pausen?(?![a-z])[^.;:\d]*:\s*$/;
/** «dazwischen (20 Min Arbeitszeit)»: die Summe der Belastungen, nie eine Pause. */
const ARBEIT_DAVOR = /(?<![a-z])(?:arbeit(?:szeit)?|belastungszeit|netto)\s*:?\s*(?:(?:ca\.?|rund|etwa|~|sind|von)\s*)*$/;
const ARBEIT_DAHINTER = /^\s*(?:(?:reine|harte|effektive|intensive|echte)\s+)*(?:arbeit(?:szeit)?|belastung(?:szeit)?|netto)(?![a-z])/;
/** «Insgesamt rund 40 Min», «ca. 60 Min gesamt»: die Summe, kein Schritt. */
const GESAMT_DAVOR = /(?<![a-z]|\d\s*(?:h|std\.?|stunden?|min(?:uten?)?)\.?\s+(?=(?:insgesamt|gesamt|total|zusammen)\s*:))(?:insgesamt|gesamt(?:dauer|zeit)?|total|zusammen|alles in allem)\s*:?\s*(?:(?:in|sind|dauert|von|also|hochstens|max\.?|maximal)\s+)?(?:ca\.?\s*|rund\s+|etwa\s+|~\s*|knapp\s+)?$/;
const GESAMT_DAHINTER = /^\s*(?:insgesamt|gesamt|total|zusammen|(?:inkl(?:usive|\.)?|mit|samt)\s+(?:allem|(?:ein|auf)[a-z]*-?\s*(?:und|\/|\+)\s*(?:aus|ab)(?:lauf|roll|fahr|schwimm|warm|waerm|trab)[a-z]*))(?![a-z])/;
/** «bis 50 Min voll sind», «bis du insgesamt 50 Min hast», «auf 60 Min auffüllen»: ein Stand der ganzen Einheit. */
const STAND_DAVOR = /(?<![a-z])bis\s+(?:(?:zu[mr]?|die|den|der|du|ihr|man|es|auf|insgesamt|gesamt|total|zusammen|gesamtdauer|gesamtzeit|laufzeit|fahrzeit|deine|einer?|von|ca\.?|rund|etwa|knapp|~)\s*)*$/;
const STAND_DAHINTER = /^\s*(?:(?:insgesamt|gesamt|total|zusammen|laufzeit|fahrzeit)\s+)?(?:voll|erreicht|rum(?![a-z])|um\s+(?:sind|ist)|hast|habt|beisammen|zusammen|vorbei|geschafft|insgesamt|gesamt[a-z]*|total|laufzeit|fahrzeit|auf der uhr)(?![a-z])/;
const STAND_SUMME = /(?<![a-z])(?:insgesamt|gesamt|total)\s*(?:ca\.?|rund|etwa|~)?\s*$/;
const AUFFUELLEN = /(?<![a-z])auf\s+(?:(?:insgesamt|gesamt|total|ca\.?|rund|etwa|~|die|volle)\s*)*$/;
const AUFGEFUELLT = /^\s*(?:auf(?:zu)?full|auf(?:zu)?fuell|erganz|ergaenz|verlanger|verlaenger|aufstock)/;
/** «Rest der Zeit locker bis 75 Min»: ohne ein solches Wort dahinter zaehlt, ob die Zahl alles andere umfasst. */
const RESTLICH = /(?<![a-z])(?:rest[a-z]*|weiter[a-z]*|aus(?:lauf|roll|fahr|trab|schwimm|ruder)[a-z]*)(?![a-z])/;
/** «ohne Pause», «keine Pausen», «nicht ausgerollt». «Ohne lange Pause» und «keine Pause im Stehen» heissen etwas anderes. */
const KEINE_PAUSE =
  /(?<![a-z])(?:ohne|keine[nr]?)\s+(?:(?:eine|jede|weitere|extra|eigene)\s+)?(?:(?!zusatz|extra|geh|steh)[a-z]*-?pausen?|unterbruch|unterbrechung(?:en)?|erholung(?:en)?|stopps?)(?![a-z])(?!\s+(?:im|am|zum)\s)|(?<![a-z])(?:pausenlos|nahtlos)(?![a-z])|(?<![a-z])nicht\s+(?:ausgerollt|ausgetrabt|pausiert|gestoppt|ausrollen|pausieren|stoppen|anhalten)(?![a-z])/g;
const DER_SERIEN = /^[^.;,\d]{0,20}?zwischen (?:den|allen) (?:serien|satzen|saetzen|blocken|bloecken|sets|runden)/;
/** «…, danach 35 Min locker»: nach dem, was davor steht. */
const REIHENFOLGE = /(?<![a-z])(?:dann|danach|anschliessend|darauf|nachher|hinterher|gefolgt von|direkt danach)(?![a-z])/;
/** «12×200 m in 47–49 Sek (Ziel 48 Sek)»: die Zeit fuer die Strecke davor, kein eigener Teil. */
const ZEIT_FUER = /^\s*\(?\s*(?:in|bei|a|@|:)\s*(?:je\s+|ca\.?\s*|rund\s+|etwa\s+|~\s*)*$|^[^a-z]*\(?\s*ziel(?:zeit)?\s*:?\s*(?:ca\.?\s*|~\s*)?$/;
const ZEIT_JE_STUECK = /^\s*(?:pro|je|fur\s+jede[ns]?|fuer\s+jede[ns]?)\s+(?:wiederholung|wdh|intervall|abschnitt|durchgang|runde|bahn|lange|laenge|meile|stuck|lauf|sprint|\d{2,4}\s*(?:er|m|meter)(?![a-z]))/;
/** Zwischen dem Block und der naechsten Zahl steht nur eine Verbindung: «und 5 Min», «/ 5 Min», «, 5 Min». */
const NEUER_TEIL = /(?:,|(?<![a-z])(?:und|mit)|\/|\+)\s*(?:(?:je|jeweils|ca\.?|rund|etwa|nochmals?|weitere|~)\s*)*$/;
/** «Mit Ein- und Auslaufen ca. 60 Min.» */
const RAHMEN_DAVOR = /(?<![a-z])(?:inkl(?:usive|\.)?|mit|samt)\s+(?:allem|(?:ein|auf)[a-z]*-?\s*(?:und|\/|\+)\s*(?:aus|ab)(?:lauf|roll|fahr|schwimm|warm|waerm|trab)[a-z]*)\s*:?\s*(?:(?:sind|dauert|sind\s+das|etwa|rund|ca\.?|gut|knapp|~)\s*)*$/;
/** «60 Min Fahrtspiel: 10 Min einlaufen, …»: eine Ueberschrift ueber dem Ablauf, nicht «10 Min einlaufen: ganz locker». */
const UEBERSCHRIFT = /^(?![^:]*(?:(?:ein|aus)(?:lauf|roll|fahr|schwimm|trab)|warm|waerm|cool))[^.,;:()\d]{0,40}:\s/;
/** «Ca. 46 Min.», «60 Min: 15 Min einlaufen, …»: ein Satz oder eine Ueberschrift nur aus dieser Zahl. */
const NUR_ZAHL_DAVOR = /^[\s(]*(?:(?:dauer|struktur|aufbau|ablauf|umfang|(?:das\s+)?(?:sind|macht|ergibt|dauert))\s*[:(]?\s*)?(?:ca\.?|rund|etwa|ungefahr|~|knapp|gut)?\s*$/;
const NUR_ZAHL_DAHINTER = /^\s*\)?\s*(?::|$)/;
/** «Rest gleichmässig locker bis zum Ende»: wie lange, sagt nur die geplante Dauer. */
const OFFENER_REST = /(?<![a-z])rest(?:liche[nrs]?)?(?![a-z-])(?!\s+der\s+woche)|(?<![a-z])(?:locker|gleichmassig|ruhig|z1|z2|grundlage|weiter)(?![a-z])[^.,;]{0,25}\sbis\s+zum\s+(?:ende|schluss)(?![a-z])/;
/** Ein Satz, der nicht den Ablauf beschreibt: Ersatzplan, Vergleich, Vergangenes, Essen und Trinken. */
const FREI_SATZ =
  /(?<![a-z])(?:falls|statt|anstatt|anstelle|wenn|oder(?! rolle| rollen| gehen| traben| trab| geh)|sonst|andernfalls|lieber|notfalls|alternativ|variante|vorwoche|letzte woche|gestern|zuletzt|damals|bisher|frueher|fruher|morgen|ubermorgen|bisherig[a-z]*|maximum|median|braucht|brauchen|optional|mobili[a-z]*|mobility|dehn[a-z]*|stretch[a-z]*|blackroll|faszien[a-z]*|rumpf[a-z]*|core|stabi[a-z]*|kohlenhydrat[a-z]*|verpflegung|fueling|trink[a-z]*|getrank[a-z]*|flasche|gel|gels|riegel|essen|mahlzeit|protein|koffein|elektrolyt[a-z]*|schlaf[a-z]*|sauna|eisbad|eiweiss|beine hoch|duschen|umziehen|anfahrt|weg zu[rm]?|(?:runde|anstieg) (?:ist|dauert)|(?:such|nimm) dir|nicht (?:langer|laenger) als|wetter|regen|grad|dass|damit|weil|(?:ware|waere|hatte|haette|wurde|wuerde|konnte|koennte)[nst]*|wohlfuhl[a-z]*)(?![a-z])/;

/** «Plan B: 60 Min auf der Rolle, …»: ab hier steht, was gilt, wenn die Einheit ausfaellt. */
const ERSATZPLAN = /(?<![a-z])(?:plan b(?![a-z])|alternativ(?:e|plan)?\s*:|(?:ersatz|ausweich)(?:plan|einheit|programm)?\s*:|bei absage|fallt\s[^.;()]{0,30}\saus(?![a-z]))/;
/** «Falls die Beine schwer sind, nur 3×5 Min»: der ganze Satz gilt nur unter einer Bedingung. */
const BEDINGT = /^\s*(?:und\s+|oder\s+|aber\s+)?(?:falls|wenn|sollte[nst]*|sobald|sonst|andernfalls|im zweifel|bei\s+(?:auffallig|mud|schwer|schmerz|zug\s|bedarf|zeitmangel|zeitnot|wenig\s+zeit|hitze|glatteis|sturm|starke[mnr])[a-z]*)(?![a-z])/;

/** «drei Minuten», «die letzte Minute», «eine halbe Stunde»: ausgeschrieben ist es dieselbe Menge. */
const ZAHLWORT: Record<string, number> = { ...WORT, elf: 11, funfzehn: 15, fuenfzehn: 15, zwanzig: 20, funfundzwanzig: 25, dreissig: 30, vierzig: 40, funfundvierzig: 45, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
const ZAHLWORT_MENGE = new RegExp(String.raw`(?<![a-z-])(${Object.keys(ZAHLWORT).sort((a, b) => b.length - a.length).join("|")})(?=\s+(?:minuten|sekunden|stunden|kilometern?|metern?)(?![a-z]))`, "g");
/** «Minute 0–8: …, Minute 8–38: …»: Zeitpunkte, der Teil dauert dazwischen. Nur, wenn sie aneinander anschliessen. */
const ZEITLEISTE = /(?<![\d.,:/a-z])(?:(?:minuten?|min\.?)\s*)?(\d{1,3})\s*(?:-|bis)\s*(\d{1,3})(?:\s*(?:minuten?|min\.?|'))?(\s*\)?)\s*:/g;
const EIGENER_ABLAUF = /\d\s*(?:min(?:uten?)?(?![a-z])|'|sek|s(?![a-z])|x\s*\d)/;
function ohneZeitleiste(t: string): string {
  const stellen = [...t.matchAll(ZEITLEISTE)];
  const schliesst = stellen.length > 1 && stellen.every((m, i) => Number(m[1]) === (i ? Number(stellen[i - 1][2]) : 0) && Number(m[2]) > Number(m[1]));
  if (!schliesst) return t;
  let i = 0;
  // «Minute 15–45: 30 Min bei 180 W», «Minute 10–40: 5×4 Min …»: steht der Ablauf dahinter, zaehlt er, nicht beides.
  return t.replace(ZEITLEISTE, (alles, a: string, b: string, klammer: string, ab: number) => (EIGENER_ABLAUF.test(t.slice(ab + alles.length, stellen[++i]?.index)) ? klammer : `${Number(b) - Number(a)} min${klammer}`));
}

/**
 * Zonen sind Worte: «3 Min Z1», «in Zone 2» und «GA1» heissen hier «locker», ab Z3 «hart». «Unter Z3», «Z3 erlaubt» und «Z2–Z3»
 * bleiben, wie sie sind. Bis zum 30.12.2026 kannte auch diese Lesung die Zonen nicht: die erfundene Pause in «4×8 Min bei 250 W
 * mit 3 Min Z1» fiel niemandem auf.
 */
const ZONE =
  /(?<![a-z\d])(?:(unter|unterhalb|uber|ueber|oberhalb|max\.?|maximal|bis|hochstens|hoechstens|statt|ohne|vor|deckel|grenze)\s+(?:von\s+|zu\s+|in\s+)?)?(z(?:one)?n?|ga|g(?=[123]))[\s-]?([1-7])[ab]?(?:\s?(?:-|\/|bis|und|\+)\s?(?:z(?:one)?|ga?)?\s?([1-7]))?(?![\d.,:]?\d|[a-z]|\s?(?:x|min|sek|s(?![a-z])|km|m(?![a-z]))|\s+(?:ist\s+|sind\s+|nur\s+)?(?:erlaubt|ok|moglich|moeglich|vermeiden|meiden|kurz))/g;
function zonenAlsWort(t: string): string {
  return t.replace(ZONE, (alles: string, grenze: string | undefined, name: string, a: string, b: string | undefined) => {
    const [von, bis] = [a, b ?? a].map((x) => (name[0] === "g" && x !== "1" ? 3 : Number(x)));
    if (bis <= 2) return !grenze || /^(?:unter|max|bis|ho)/.test(grenze) ? "locker" : alles;
    return von > 2 && !grenze ? "zone hart" : alles;
  });
}

/** «30/15», «30 s/15 s», «30/15er». */
const KURZES_PAAR = String.raw`\d{1,2}\s*(?:s|sek|min)?\s*/\s*\d{1,2}(?:er)?(?:\s*(?:min|sek|s)(?![a-z]))?`;

const ZWEI_MIT_STRICH = new RegExp(String.raw`(?<![\d.,:/§])(${ZAHL})\s*(${EINHEIT})\s+-\s+((?:ca\.?|je|jeweils|~)?\s*)(${ZAHL})\s*(${EINHEIT})`, "g");

/** «10×40/20 s» → «10×40 s / 20 s», «1 h 45 Min» → «105 Min», «1:30 Min» → «1.5 Min», «1-2-3-2-1 Min» → jede Zahl mit Min. */
/** «Puls 165-170 / 1 Min», «RPE 8, 1 Min»: die Zahl davor ist ein Zielwert und bekommt keine Einheit von der dahinter. */
const KEIN_ZIEL_DAVOR = String.raw`(?<!(?<![a-z])(?:rpe|puls|hf|herzfrequenz|(?:tritt|schritt)?frequenz|kadenz|schlagzahl|stufe|level|watt|pace|bei)\s*(?:(?:ca\.?|um|von|bei|~|<|>|unter|bis)\s*)*(?:\d{1,3}\s*-\s*)?)`;
/** «Puls 165-170», «Kadenz 95», «Pace 4:00», «Stufe 8», «bei 6:00-6:10»: ein Zielwert ohne Einheit. */
const ZIELZAHL =
  String.raw`(?<![a-z])(?:(?:rpe|puls|hf|herzfrequenz|(?:tritt|schritt)?frequenz|kadenz|schlagzahl|stufe|level|watt)\s*(?:(?:ca\.?|um|von|bei|auf|~|<|>|unter|bis)\s*)*\d{1,3}(?:\s*-\s*\d{1,3})?` +
  String.raw`|(?:pace|tempo|bei|@)\s*(?:(?:ca\.?|um|von|bei|~)\s*)*(?:\d{1,2}:[0-5]\d(?:\s*-\s*\d{1,2}:[0-5]\d)?|\d{3}(?:\s*-\s*\d{3})?))`;
/** «8 von 10 Wiederholungen», «8/10 km» sind keine Stufe der Anstrengung. */
const KEIN_MASSSTAB = String.raw`\s*(?:${EINHEIT}|wiederhol|wdh|interv|serie|runde|bl(?:o|oe)ck)`;
/**
 * Die Kontrolle liest denselben Text an vielen Stellen, auch in Schleifen. Das Ergebnis haengt nur am Text, darum bleibt
 * es fuer die letzten liegen. Ohne das brauchte ein Text mit dreissig Zahlen mehrere Sekunden (30.12.2026).
 */
const SCHON_GEEBNET = new Map<string, string>();
export function geebnet(text: string): string {
  let aus = SCHON_GEEBNET.get(text);
  if (aus == null) {
    if (SCHON_GEEBNET.size >= 64) SCHON_GEEBNET.clear();
    SCHON_GEEBNET.set(text, (aus = ebne(text)));
  }
  return aus;
}
function ebne(text: string): string {
  const reihe = (liste: string, einheit: string, trenner = ", ") => (liste.match(/\d{1,5}(?:[.,]\d+)?/g) ?? []).map((x) => `${x} ${einheit}`).join(trenner);
  return ohneZeitleiste(zonenAlsWort(gleichLang(aufbereitet(ohneTausender(mitUmlauten(text))))))
    // «Einlaufen: 15 Min – 25 Min zügig» sind zwei Teile, «Einlaufen 10–15 Min» einer.
    .replace(/((?<![a-z])(?:ein(?:lauf|roll|fahr|schwimm|trab|geh|ruder)[a-z]*|warm-?\s?(?:up|laufen|fahren)|aufwarmen|aufwaermen)\s*:?\s*(?:ca\.?\s*)?\d{1,4}\s*(?:min(?:uten)?|km|m|'))\s+-\s+(?=\d[\d.,]*\s*(?:min(?:uten)?|km|m|')\s*(?:[:@(]|(?!(?:ganz |sehr )?(?:locker|ruhig|leicht))[a-z]))/g, "$1, ")
    .replace(ZAHLWORT_MENGE, (w) => String(ZAHLWORT[w]))
    // «5×3 Min zügig/1 Min locker», «6 Min 250 W/3 Min 130 W»: hinter dem Strich steht eine eigene Menge. «1:45 min/100 m»
    // ist ein Tempo.
    .replace(new RegExp(String.raw`(?<=[a-z%)²])(?<!(?<![a-z/])(?:min(?:uten)?|s|sek(?:unden)?))/(?=(?:ca\.?\s*|~\s*)?${ZAHL}\s*${EINHEIT})`, "g"), " / ")
    // «RPE 8 von 10, 1 Min locker», «Puls 165-170 - 1 Min locker»: hinter dem Zielwert beginnt das Nächste.
    .replace(new RegExp(String.raw`(rpe\s*(?:(?:ca\.?|um|von|bei|:|=|~)\s*)*)?(?<![\d.,:/x]|x\s)(\d(?:[.,]\d)?(?:\s*-\s*\d(?:[.,]\d)?)?)\s*(?:von\s*10(?!\d|[:%]|[.,]\d|${KEIN_MASSSTAB})|/\s*10(?![\d:%/]|[.,]\d|${KEIN_MASSSTAB}))`, "g"), (_, rpe: string | undefined, a: string) => (rpe ? `${rpe}${a}` : ""))
    .replace(new RegExp(String.raw`(${ZIELZAHL})(?:\s+-\s+|\s*/\s*(?!(?:100|500|1000)\s*m(?![a-z])))(?=(?:ca\.?\s*|~\s*)?${ZAHL}\s*${EINHEIT})`, "g"), "$1, ")
    // «Ab der 20. Minute» und «ab Minute 20» sind dieselbe Stelle.
    .replace(/(?<![a-z])(ab|nach)\s+(?:(?:der|etwa|ca\.?)\s+)*(\d{1,3})\.\s*minute(?![a-z])/g, "$1 minute $2")
    .replace(/(?<![a-z-])(erste|letzte)[nr]?\s+(minute|sekunde|stunde)(?![a-z])/g, "$1n 1 $2")
    .replace(/(?<![a-z-])(?:eine[nr]?\s+)?(?:(?:anderthalb|eineinhalb)\s+stunden|dreiviertelstunde|viertelstunde|halbe[nr]?\s+(?:stunde|minute))(?![a-z])/g, (w) => (/minute/.test(w) ? "30 sek" : /anderthalb|eineinhalb/.test(w) ? "90 min" : /dreiviertel/.test(w) ? "45 min" : /viertel/.test(w) ? "15 min" : "30 min"))
    .replace(/(?<![a-z-])eine[nr]?(?=\s+(?:minute|sekunde|stunde)(?![a-z]))/g, "1")
    .replace(new RegExp(String.raw`(?<![\d.,:/§a-z-])${KEIN_ZIEL_DAVOR}(${ZAHL}(?:\s*[-/+]\s*${ZAHL}){2,})\s*(${EINHEIT})`, "g"), (_, l: string, e: string) => reihe(l, e, " / "))
    // «3 Serien à 400 m - 300 m - 200 m»: drei Zahlen sind eine Folge, erst zwei koennen «von bis» sein.
    .replace(new RegExp(String.raw`(?<![\d.,:/§a-z-])${ZAHL}\s*${EINHEIT}(?:\s*-\s*${ZAHL}\s*${EINHEIT}){2,}`, "g"), (l) => l.replace(/\s*-\s*/g, " / "))
    .replace(new RegExp(String.raw`(?<![\d.,:/§a-z-])${KEIN_ZIEL_DAVOR}(${ZAHL}(?:,\s+${ZAHL})*\s*(?:,|und|\+)\s+${ZAHL})\s*(${EINHEIT})`, "g"), (_, l: string, e: string) => reihe(l, e))
    // «Zuletzt 10 Min zügig» heisst am Ende, «zuletzt liefst du …» die Vergangenheit.
    .replace(/(?<![a-z])zuletzt(?=\s+(?:(?:noch|nochmals|dann|ca\.?)\s+)*\d)(?![^.]*(?:heute|diesmal|jetzt|gelaufen|gefahren|geschafft|(?<![a-z])war))/g, "zum schluss")
    .replace(/''/g, " sek ")
    .replace(/(\d)\s*"/g, "$1 sek ")
    .replace(/(\d)\s*'(?![a-z\d])/g, "$1 min ")
    .replace(/(?<![\d.,:/§])(\d)\s*(?:h|std\.?|stunden?)\s*(?:und\s*)?(\d{1,2})\s*(?:min(?:uten)?)?(?![\d:.,a-z])/g, (_, h: string, m: string) => `${Number(h) * 60 + Number(m)} min`)
    .replace(/(?<![\d.,:/§])(\d{1,2}):([0-5]\d)\s*(?:h|std|stunden)(?![a-z])/g, (_, h: string, m: string) => `${Number(h) * 60 + Number(m)} min`)
    // «dazwischen 1:30–2:00 Trabpause» ist eine Spanne, «bei 5:30–6:00 locker» ein Tempo.
    .replace(/(?<![\d.,:/§]|(?:bei|pace|tempo|@)\s*)(\d{1,2}):([0-5]\d)\s*(?:-|bis)\s*(\d{1,2})(?::([0-5]\d))?(?!\s*(?:min(?:uten)?)?\s*\/\s*(?:km|100))(?:\s*min(?:uten)?(?![a-z])|(?=\s*(?:trab|geh|pause|locker|serien|erholung)))/g, (_, a: string, b: string, c: string, d: string | undefined) => `${Number(a) + Number(b) / 60}-${Number(c) + Number(d ?? 0) / 60} min`)
    .replace(/(?<![\d.,:/§])(\d{1,2}):([0-5]\d)(?!\s*min(?:uten)?\s*\/\s*(?:km|100))(?:\s*min(?:uten)?(?![a-z])|(?=\s*(?:trab|geh|pause|locker|serien|erholung)))/g, (_, m: string, s: string) => `${Number(m) + Number(s) / 60} min`)
    // «3 Serien à 13 Wiederholungen 30/15 s», «3 Serien 30/15 mit je 13 Wiederholungen», «30/15-Intervalle: 3 Serien à 13
    // Wiederholungen»: alle heissen «3 Serien à 13×30/15 s».
    // «20 Min 30/30»: so oft, wie es in die Zeit passt.
    .replace(/(?<![\d.,:/x]|x\s)(\d{1,2})\s*min(?:uten)?\s+(?:im\s+wechsel\s+)?(\d{2})\s*(?:s|sek)?\s*\/\s*(\d{2})(?:er)?(?:\s*(?:sek|s)(?![a-z]))?(?![\d:%/])/g, (alles, min: string, a: string, b: string) => {
      const n = (Number(min) * 60) / (Number(a) + Number(b));
      return Number.isInteger(n) && n > 1 ? `${n}x${a} s / ${b} s` : alles;
    })
    .replace(new RegExp(String.raw`(?<![\d.,:/])(\d{1,2})\s*(?:wiederholungen|wdh\.?)\s*(?:(?:a|zu|von|je|mit|:)\s*)*(${KURZES_PAAR})(?![\d:%/])`, "g"), "$1x$2")
    .replace(new RegExp(String.raw`(?<![\d.,:/x]|x\s)(${KURZES_PAAR})\s*,?\s*(?:(?:a|zu|mit|je|jeweils)\s+)+(\d{1,2})\s*(?:wiederholungen|wdh)(?![a-z])`, "g"), "$2x$1")
    .replace(new RegExp(String.raw`(?<![\d.,:/x]|x\s)(${KURZES_PAAR})([-\s][^.\d]{0,60})(\d{1,2}\s*(?:serien|satze|saetze|blocke|bloecke|runden)\s*(?:a|mit|zu|x)\s*(?:je\s+)?)(\d{1,2})\s*(?:wiederholungen|wdh)(?![a-z])(?!\s*(?:(?:a|zu|von|je|mit|:|\()\s*)*\d)`, "g"), "$2$3$4x$1")
    // «5×3 Min bei Puls 165 / 1 Min locker», «RPE 8 / 1 Min»: das ist der Zielwert, keine Zeit.
    .replace(new RegExp(String.raw`(?<![\d.,:/§])${KEIN_ZIEL_DAVOR}(\d{1,3})\s*(s|sek|min)?\s*\/\s*(\d{1,3})\s*(sek(?:unden)?|min(?:uten)?|s)(?![a-z:\d])`, "g"), (_, a: string, e: string | undefined, b: string, f: string) => `${a} ${e ?? (Number(a) >= 100 && Number(a) % 50 === 0 ? "m" : f)} / ${b} ${f}`)
    // «6×400/90 s» sind 400 Meter.
    // «8×400/200 m» und «8×400/200»: auf der Bahn Meter, «30/15» sind Sekunden, auch vor einem Wort («13×30/15 hart»).
    .replace(/(x\s*\(?\s*)(\d{2,4})\s*\/\s*(\d{2,4})\s*(?:m|meter)(?![a-z:\d²/])/g, "$1$2 m / $3 m")
    .replace(/(x\s*\(?\s*)(\d{1,4})\s*\/\s*(\d{1,4})(?![\d:%./]|\s*(?:km|w|watt|bpm|hm|min|m|meter|sek|s)(?![a-z]))/g, (alles, vorne: string, a: string, b: string) => {
      const einheit = Number(a) >= 100 && [a, b].every((x) => Number(x) % 50 === 0) ? "m" : Math.max(Number(a), Number(b)) <= 180 ? "s" : null;
      return einheit ? `${vorne}${a} ${einheit} / ${b} ${einheit}` : alles;
    })
    // «4×1000 m - 2 Min Trab», «4×3 Min - 2 Min Trab»: eine Spanne steigt und misst beide Male dasselbe.
    .replace(ZWEI_MIT_STRICH, (alles, a: string, e: string, ca: string, b: string, f: string) => {
      const [x, y] = [minuten(e), minuten(f)];
      const mal = (einheit: string, m: number | null) => m ?? (/^k/.test(einheit) ? 1000 : 1);
      return (x == null) !== (y == null) || zahl(a) * mal(e, x) >= zahl(b) * mal(f, y) ? `${a} ${e}, ${ca}${b} ${f}` : alles;
    });
}

/** Ein Plus trennt, wenn dahinter ein neuer Teil beginnt: «je 2 Min Trab + 10 Min auslaufen», «… + Cool-down 10 Min». */
const NEU_NACH_PLUS = String.raw`(?:(?:ca\.?\s*|~\s*)?(?:\d|$)|(?:zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn)(?:mal)?(?![a-z])|(?:locker(?:es)?\s+)?(?:ein|aus)(?:lauf|roll|fahr|schwimm|trab|geh|ruder)|cool|warm|zum\s|am\s|pyramide|leiter|treppe|hauptteil|abwechselnd|im\s+wechsel)`;
const TRENNER_DAVOR = new RegExp(String.raw`(?:[,:()]|\s-(?=\s)|\s\+(?=\s${NEU_NACH_PLUS}))(?:(?!\s-\s|\s\+\s${NEU_NACH_PLUS})[^,:()])*$`);
const BIS_ZUM_NAECHSTEN = new RegExp(String.raw`^(?:(?!\s-\s|\s\+\s${NEU_NACH_PLUS})[^\d,;:()])*`);
const TRENNER_DANACH = new RegExp(String.raw`[,:()]| - | \+ (?=${NEU_NACH_PLUS})`);

/** «Einlaufen 15 Min», «… und Auslaufen ca. 10 Min»: das Wort steht vor seiner Zahl. */
const RAHMEN_DIREKT_DAVOR = new RegExp(String.raw`(?:^|[-/+]\s|(?<![a-z])(?:und|dann|danach)\s)\s*(?:${BEGINN.source}|${ENDE.source})\s*:?\s*(?:(?:von|ca\.?|rund|etwa|~)\s*)*$`);
const UND_DAVOR = /(?<![a-z])und\s*(?:(?:je|jeweils|ca\.?|rund|etwa)\s*)*$/;
/** Die Menge davor. «5×3 Min im 10-km-Tempo, 2 Min Trab»: die Zahl dazwischen nennt nur das Tempo. */
export const blockVor = (mengen: Menge[], i: number): Menge | undefined => mengen.slice(0, i).findLast((x) => !!x.n || !x.frei);

/** Alle Mengen des Texts, in der Reihenfolge des Texts. */
export function mengenImText(detail: string, sport?: string): Menge[] {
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
    if (m[0] === "." && /(?:^|[^a-z])(?:min|sek|std)$/.test(vorne) && /^(?:[a-z-]*pause|trab|geh|locker|ruhig|lauf|roll|(?:ein|aus)(?:lauf|roll|fahr)(?![a-z]*\s*:?\s*(?:ca\.?\s*|noch\s+)?\d)|hart|schnell|zugig|steady|bei|mit|im|in|bergauf|dazwischen|[a-z]*erholung|\(|,)/.test(dahinter)) continue;
    saetze.push([ab, m.index]);
    ab = m.index + 1;
  }
  saetze.push([ab, t.length]);
  const teil = (stelle: number): string => {
    const [von, bis] = saetze.find(([a, b]) => stelle >= a && stelle <= b) ?? [0, t.length];
    // Bis zum naechsten Komma oder Strich: der Rest des Satzes kann wieder Ablauf sein.
    const davor = t.slice(von, stelle).search(TRENNER_DAVOR);
    const danach = t.slice(stelle, bis).search(TRENNER_DANACH);
    const eigen = t.slice(davor < 0 ? von : von + davor + 1, danach < 0 ? bis : stelle + danach);
    // «Auslaufen: 10 Min locker»: die Ueberschrift sagt, was es ist.
    const ueber = davor >= 0 && t[von + davor] === ":" ? (/(?:^|[.;,(]|\s-\s|\s\+\s|\n)\s*([a-z][a-z /-]{0,30})$/.exec(t.slice(von, von + davor))?.[1] ?? "") : "";
    // «Einlaufen (15 Min)»: allein in der Klammer sagt das Wort davor, was es ist.
    const allein = davor >= 0 && t[von + davor] === "(" && /^[^a-z]*(?:min(?:uten?)?|sek(?:unden?)?|s|m|km|meter|std|h)?\.?\s*$/.test(eigen) ? (/([a-z][a-z-]*)\s*$/.exec(t.slice(von, von + davor))?.[1] ?? "") : "";
    // «Mit Ein- und Auslaufen: 30 Min zügig»: das nennt den Rahmen, die dreissig Minuten sind der Hauptteil.
    const was = /(?:ein|auf)-?\s*(?:und|\/|\+)\s*(?:aus|ab)/.test(ueber) ? "" : ueber || allein;
    return BEGINN.test(was) !== ENDE.test(was) ? `${was} ${eigen}` : eigen;
  };
  const aus: Menge[] = [];
  const umgebung = new Map<Menge, { teil: string; satz: number; vorne: string; nah: string }>();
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
    const weit = ERHOLT.test(/^[^\d,;:()]*/.exec(rechts)![0]) ? null : VOR_STUECK_WEIT.exec(links);
    // «…, runter gehen je 1 Min» ist die Pause dazu.
    const malWeit = MAL_WEIT.exec(links);
    // «Nach 3 Wiederholungen 5 Min Pause» sind nicht dreimal fuenf Minuten.
    const nach = nachWas(links);
    const a = nach?.gezaehlt || ANZAHL_DES_PAARS.test(links) ? null : MAL.exec(links) ?? VOR_STUECK.exec(links) ?? VOR_SERIE.exec(links) ?? VOR_NOMEN.exec(links) ?? weit ?? (malWeit && !ERHOLT.test(malWeit[3].split(",").filter((x) => x.trim()).at(-1) ?? "") ? malWeit : null) ?? (wort ? VERBUND.exec(links) : null);
    const s = a ? SERIEN.exec(links.slice(0, a.index)) : null;
    const n = (x: RegExpExecArray | null): Spanne | null => (x ? [Math.min(zahl(x[1]), zahl(x[2] ?? x[1])), Math.max(zahl(x[1]), zahl(x[2] ?? x[1]))] : null);
    // «200 m einschwimmen (ca. 7 Min)»: in der Klammer dieselbe Menge, anders gesagt.
    // «Ca. 46 Min.», «Gesamt ca. 60 Min», «60 Min: 10 Min einlaufen, …»: die Dauer der ganzen Einheit.
    const [satzAb, satzBis] = saetze.find(([x, y]) => von >= x && von <= y) ?? [0, t.length];
    // «15 Min einlaufen. 24 Min: 3 Min hart, 1 Min locker im Wechsel»: hinter dem Einlaufen kommt ein Teil, nicht das Ganze.
    const hinterRahmen = aus.some((m) => !m.frei && BEGINN.test(/^[^.;,\n]*/.exec(t.slice(m.bis))![0] + /[^.;,\n]*$/.exec(t.slice(0, m.ab))![0]));
    const gesamt = !a && f != null && (GESAMT_DAVOR.test(links) || (RAHMEN_DAVOR.test(links) && !aus.some((m) => m.gesamt) && !SICHER_HART.test(bejaht(/^[^.,;:()]*/.exec(rechts)![0]))) || GESAMT_DAHINTER.test(rechts) || (NUR_ZAHL_DAVOR.test(t.slice(satzAb, von)) && NUR_ZAHL_DAHINTER.test(t.slice(bis, satzBis)) && !(hinterRahmen && /^\s*:/.test(rechts))));
    const vorige = aus.at(-1);
    const voll = !a && ((STAND_DAVOR.test(links) && (STAND_DAHINTER.test(rechts) || STAND_SUMME.test(links))) || (AUFFUELLEN.test(links) && AUFGEFUELLT.test(rechts)));
    // «6×800 m in 3:20», «12×200 m in 47–49 Sek (Ziel 48 Sek)»: gemessen an der Strecke davor.
    const letzteStrecke = f == null || a ? undefined : aus.findLast((x) => x.art === "strecke");
    const fuerStrecke = !!letzteStrecke && letzteStrecke.w[1] <= 5000 && (ZEIT_FUER.test(t.slice(vorige!.bis, von)) || (ZEIT_JE_STUECK.test(rechts) && letzteStrecke.w[1] / (Math.min(erste, zweite) * 60) < 9)) && (vorige === letzteStrecke || aus.slice(aus.indexOf(letzteStrecke) + 1).every((x) => x.frei));
    // «6×1 km (Pause 2 Min)» ist dagegen die Pause.
    const geschaetzt = !a && !!vorige && vorige.art !== (f == null ? "strecke" : "zeit") && /\([^()]*$/.test(links) && !ERHOLT.test(/[^()]*$/.exec(links)![0]) && !/\([^()]*$/.test(t.slice(Math.max(0, vorige.ab - 90), vorige.ab)) && /^[^()a-z]*\)/.test(rechts);
    const frei =
      gesamt ||
      voll ||
      fuerStrecke ||
      (ersatzAb >= 0 && von > ersatzAb) ||
      BEDINGT.test(t.slice(satzAb, satzBis)) ||
      FREI_SATZ.test(teil(von)) ||
      VERGLEICH.test(links) ||
      // «48 h Abstand», «8 h Schlaf»: so lange trainiert niemand.
      (f === 60 && erste >= 600) ||
      (!a && /^k/.test(m[4]) && nenntNurDasTempo(links, rechts)) ||
      (IM_TECHNIK_HINWEIS.test(links) && Math.max(erste, zweite) <= (f == null ? 100 : 1)) ||
      (!a && (geschaetzt || (FREI_DAVOR.test(links) && !(LAENGE_UEBER.test(links) && !GRENZE_DAVOR.test(links))) || FREI_DAHINTER.test(rechts) || GESAMT_DAVOR.test(links) || GESAMT_DAHINTER.test(rechts) || /(?<![a-z])nach\s+(?:der|dem)\s+letzten(?![a-z])[^,.;()]*$/.test(links)));
    // «Zweimal 2 Min im Sweet Spot, dazwischen 1 Min über der Schwelle»: dazwischen liegt keine Pause.
    const worteDahinter = /^[^\d,;:()]*/.exec(rechts)![0];
    const dochHart = (SICHER_HART.test(bejaht(worteDahinter)) || NIE_PAUSE.test(bejaht(worteDahinter))) && !ERHOLT.test(worteDahinter) && !/pause[^a-z]*$/.test(links);
    // «… 60 s traben dazwischen⏎10 Min auslaufen»: die Zeile davor zaehlt nicht mehr.
    const inDerZeile = links.slice(links.lastIndexOf("\n") + 1);
    const zumBlock = !a && !!vorige?.n && vorige.n[1] > 1 && !vorige.frei && !dochHart && ERHOLT.test(worteDahinter) && !(vorige.art === (f == null ? "strecke" : "zeit") && Math.abs(vorige.w[0] - erste) < 0.02);
    const jedesmal = zumBlock && ((JEDESMAL_DAVOR.test(links) && !/[.;]\s/.test(t.slice(vorige.bis, von)) && !NOCH_EINE_MENGE.test(t.slice(bis, satzBis))) || (ALLEIN_IN_KLAMMER.test(t.slice(vorige.bis, von)) && /^[^()\d]*\)/.test(rechts)));
    const pause = !a && !dochHart && !ARBEIT_DAVOR.test(links) && !ARBEIT_DAHINTER.test(rechts) && (jedesmal || (PAUSE_DAVOR.test(inDerZeile) && !OHNE_PAUSE_DAVOR.test(links)) || (/\.$/.test(m[0]) ? PAUSE_NACH_PUNKT : PAUSE_DAHINTER).test(rechts));
    aus.push({ ab: a ? von - links.length + (s?.index ?? a.index) : von, bis, art: f == null ? "strecke" : "zeit", w: [Math.min(erste, zweite), Math.max(erste, zweite)], n: n(a), serien: n(s), roh: t.slice(a ? von - links.length + (s?.index ?? a.index) : von, bis).trim(), frei, gesamt: gesamt || (voll && f != null), satzBis, rolle: pause || ROLLE.test(teil(von)), pause, nach, amBlock: false, kurzform: false, kopf: !a && f != null && aus.length === 0 && UEBERSCHRIFT.test(rechts), lage: "fordernd", innen: null, rand: null, hart: false, platz: null, eigen: pause ? "leicht" : eigeneWorte(t.slice(bis, Math.min(bis + 60, Math.max(bis, satzBis)))), voll: voll && f != null, ohnePause: null, danach: false, aufgezaehlt: null });
    // Zwischen dieser Zahl und den Zahlen daneben, im selben Satz: «40 Min locker mit 10 Min zügig in der Mitte».
    const vorne = t.slice(Math.max(satzAb, vorige?.bis ?? 0), aus.at(-1)!.ab);
    umgebung.set(aus.at(-1)!, { teil: teil(von), satz: satzAb, vorne, nah: `${vorne} | ${BIS_ZUM_NAECHSTEN.exec(t.slice(bis, satzBis))![0]}` });
  }

  // «13×30/15 s hart», «8×400/200 m zügig/locker»: die zweite Zahl der Kurzform ist die Pause, und was dahinter steht, gilt
  // zuerst der Belastung. «8×50/50 m Kraul/Rücken» sind zwei Belastungen.
  for (const [i, m] of aus.entries()) {
    const block = aus[i - 1];
    // «4×(1 km / 3 Min) zügig»: am Ende einer Klammer ist die Zeit sonst nur eine Angabe zur Strecke, hinter dem Strich nicht.
    const paar = !!block?.n && /\(/.test(block.roh) && /^\s*\)/.test(t.slice(m.bis));
    if (!block?.n || m.n || (m.frei && !paar) || m.eigen === "leicht" || !/^\s*\/\s*$/.test(t.slice(block.bis, m.ab)) || /^\s*\/\s*\d/.test(t.slice(m.bis))) continue;
    const [, zuErst, zuZweit] = /^\s*\(?\s*([a-z][a-z-]*)\s*\/\s*([a-z][a-z-]*)/.exec(t.slice(m.bis)) ?? [];
    if (zuZweit && !LEICHT.test(zuZweit) && !ERHOLT.test(zuZweit)) {
      m.eigen = null;
      continue;
    }
    block.eigen ??= zuErst ? eigeneWorte(` ${zuErst}`) : m.eigen;
    m.pause = m.rolle = m.kurzform = true;
    m.frei = false;
    m.eigen = "leicht";
  }

  // «15 Min Lauf-ABC: Anfersen, Skipping»: hinter dem Doppelpunkt kommt kein Ablauf, also ist es ein Teil und keine Ueberschrift.
  if (aus[0]?.kopf && aus.some((x) => !x.frei && x.ab > aus[0].satzBis) && !aus.some((x) => x !== aus[0] && !x.frei && x.ab < aus[0].satzBis)) aus[0].kopf = false;

  // «3 Stufen: 10 Min …, 10 Min …, 10 Min …»: stehen so viele da, wie angesagt sind, wiederholt sich nichts.
  for (const [i, m] of aus.entries()) {
    // «3 Blöcke à 10 Min, 8 Min, 6 Min» ebenso.
    if (!m.n || m.n[0] !== m.n[1] || m.n[0] < 2 || m.serien || m.frei || RUNDENWORT.test(m.roh) || !(ANGESAGT.test(m.roh) || (/[a-z]{4,}/.test(m.roh) && blosseListe(aus, t, i).length > 2))) continue;
    const mit = [m];
    for (const x of aus.slice(i + 1)) {
      const { satz, nah } = umgebung.get(x)!;
      if (x.n || x.art !== m.art || x.frei || satz !== umgebung.get(m)!.satz || BEGINN.test(nah) || ENDE.test(nah) || /(?<![a-z])zwischen|dazwischen/.test(t.slice(mit.at(-1)!.bis, x.ab))) break;
      mit.push(x);
    }
    const hart = mit.filter((x) => x.eigen !== "leicht").length;
    if (mit.length < 2 || (hart !== m.n[0] && (mit.length !== m.n[0] || mit.at(-1)!.pause))) {
      // «2 Teile: 30 Min locker, dann 5×20 s Steigerungen», «Drei Teile: 15 Min einlaufen, dann 20 Min zügig, …»: steht noch
      // etwas anderes im Satz als eine Pause, wiederholen sich Teile nie.
      const nochEiner = aus.slice(i + 1).some((x) => umgebung.get(x)!.satz === umgebung.get(m)!.satz && !x.pause && !x.frei && (x.n || x.eigen !== "leicht" || x.lage === "beginn" || x.lage === "ende"));
      if (/stufe|teil|phase/.test(m.roh) && nochEiner) m.n = null;
      continue;
    }
    m.aufgezaehlt = { mit, n: /stufe|teil|phase/.test(m.roh) ? null : m.n[0], eher: hart === m.n[0] };
    m.n = null;
  }

  // «Trabpause jeweils halb so lang wie der Abschnitt: 200 m, 400 m, 600 m, 400 m, 200 m»: lauter Pausen.
  for (const [i, m] of aus.entries()) {
    const davor = t.slice(umgebung.get(m)!.satz, m.ab);
    // «… 2 Min Pause, Cool-down: 10 Min locker» zaehlt keine Pausen auf.
    const liste = m.n || m.frei ? null : PAUSEN_LISTE.exec(davor);
    if (!liste || BEGINN.test(liste[0]) || ENDE.test(liste[0]) || OHNE_PAUSE_DAVOR.test(davor)) continue;
    for (const x of aus.slice(i)) {
      if (x.n || x.frei || x.art !== m.art || umgebung.get(x)!.satz !== umgebung.get(m)!.satz || (x !== m && !/^\s*(?:[,/+]|und|dann)(?:\s*(?:und|dann))?\s*$/.test(t.slice(aus[aus.indexOf(x) - 1].bis, x.ab)))) break;
      // «Pause: 2 Min, 10 Min auslaufen»: mit einem eigenen Wort dahinter ist es keine Pause mehr.
      const eigenes = /^[^\d,;:().]*/.exec(t.slice(x.bis))![0];
      if (x !== m && eigenes.trim() && (!ERHOLT.test(eigenes) || BEGINN.test(eigenes) || ENDE.test(eigenes))) break;
      x.pause = x.rolle = true;
    }
  }

  const summeVon = (liste: Menge[]) => liste.reduce((a, x) => a + x.w[0] * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1), 0);
  for (const [i, m] of aus.entries()) {
    if (m.n || m.frei) continue;
    const vor = t.slice(umgebung.get(m)!.satz, m.ab);
    // «Rest der Zeit locker ausfahren bis 75 Min»: laenger als alles andere zusammen, also die ganze Einheit.
    if (m.art === "zeit" && m.w[0] >= 30 && STAND_DAVOR.test(vor) && RESTLICH.test(vor) && m.w[0] >= summeVon(aus.filter((x) => x !== m && x.art === "zeit" && !x.frei))) m.voll = m.gesamt = m.frei = true;
    if (m.art === "strecke" && STAND_DAVOR.test(vor) && RESTLICH.test(vor) && m.w[0] >= summeVon(aus.filter((x) => x !== m && x.art === "strecke" && !x.frei))) m.voll = m.frei = true;
    // «50-100-150-100-50 m (450 m)»: die Summe der Zahlen davor.
    const [klammerAuf, klammerZu] = [/\(\s*(?:(?:total|gesamt|insgesamt|zusammen|ca\.?|=)\s*)*$/.test(vor), /^\s*(?:total|gesamt|insgesamt|zusammen)?\s*\)/.test(t.slice(m.bis))];
    const reihe = aus.slice(0, i).reverse();
    const ende = reihe.findIndex((x) => x.n || x.art !== m.art || umgebung.get(x)!.satz !== umgebung.get(m)!.satz);
    const davor = ende < 0 ? reihe : reihe.slice(0, ende);
    if (klammerAuf && klammerZu && davor.length > 1 && davor.some((_, k) => k > 0 && passt(m.w[0], [summeVon(davor.slice(0, k + 1)), summeVon(davor.slice(0, k + 1))]))) m.frei = true;
  }
  const derselbe = (a: Menge, b: Menge) => a.art === b.art && Math.abs(a.w[0] - b.w[0]) < 0.02 && Math.abs(a.w[1] - b.w[1]) < 0.02;
  const imSatz = (m: Menge) => aus.filter((x) => !x.frei && umgebung.get(x)!.satz === umgebung.get(m)!.satz);
  for (const m of aus) {
    if (m.n || m.frei || m.pause) continue;
    // «3 Serien mit je 800 m, 500 m und 200 m: 800 m in 4:20/km, 500 m in 4:10/km, …»: hinter dem Doppelpunkt nochmals dieselben.
    const satz = imSatz(m);
    const ab = t.slice(umgebung.get(m)!.satz, m.ab).search(/:\s(?!.*:\s)/);
    const [vorher, nachher] = ab < 0 ? [[], []] : [satz.filter((x) => x.bis <= umgebung.get(m)!.satz + ab), satz.filter((x) => x.ab > umgebung.get(m)!.satz + ab)];
    if (vorher.length > 1 && vorher.length === nachher.length && nachher.every((x, k) => derselbe(x, vorher[k]))) {
      for (const x of nachher) x.frei = true;
      continue;
    }
    // «Pyramide über 4 Stufen: je 3 Min hinauf und wieder zurück, 24 Min»: die Summe steht am Schluss.
    const davor = satz[satz.indexOf(m) - 1];
    const vielfaches = davor && m.art === davor.art && davor.w[0] === davor.w[1] ? m.w[0] / davor.w[0] : 0;
    if (vielfaches >= 3 && Math.abs(vielfaches - Math.round(vielfaches)) < 0.01 && /,\s*(?:(?:zusammen|also|=)\s*)?$/.test(t.slice(davor.bis, m.ab)) && !/[a-z\d]/.test(t.slice(m.bis, m.satzBis)) && STUFEN.test(t.slice(umgebung.get(m)!.satz, m.ab))) m.frei = true;
  }
  // «5 Stufen à 6 Min ohne Pause», «Hauptteil ohne Pause: 5×(…)», «… Es wird nicht ausgerollt»: zu welchem Block?
  for (const x of t.matchAll(KEINE_PAUSE)) {
    const [von, bis] = saetze.find(([a, b]) => x.index >= a && x.index <= b) ?? [0, t.length];
    const mehrmals = aus.filter((m) => m.n && !m.frei);
    // Die Zahl davor im selben Satz: ist sie kein Block («40 Min am Stück ohne Pause»), gilt es ihr.
    const direkt = aus.findLast((m) => m.ab >= von && m.bis <= x.index && !/(?<![a-z])(?:die|der|den|diese[nr]?)\s+$/.test(t.slice(Math.max(0, m.ab - 12), m.ab)));
    const block = direkt ? (direkt.n ? direkt : null) : (mehrmals.find((m) => m.ab > x.index && m.ab <= bis) ?? mehrmals.findLast((m) => m.ab < x.index));
    // «Drei Blöcke ohne Pause dazwischen: 10 Min locker, dann 10 Min zügig, …»: einzeln aufgezaehlt.
    if (!direkt && !(block && block.ab >= von && block.ab <= bis)) {
      const liste = aus.filter((m) => m.ab > x.index && m.bis <= bis && !m.n && !m.frei);
      if (liste.length > 1) {
        for (const m of liste) m.ohnePause = "alle";
        continue;
      }
    }
    if (block && !block.ohnePause) block.ohnePause = block.serien && (DER_SERIEN.test(t.slice(x.index)) || /(?:serien|satz|block)-?pause/.test(x[0])) ? "serien" : "alle";
  }
  for (const m of aus) m.danach = REIHENFOLGE.test(umgebung.get(m)!.vorne);
  // «3×5 Min bei 5:20/km und 5 Min bei 4:50/km», «4 Min bei 230 W / 4 Min bei 150 W»: ohne ein Wort sagt es der Zielwert.
  for (const [i, m] of aus.entries()) {
    const davor = aus[i - 1];
    if (!davor || m.n || m.eigen || davor.pause || davor.lage === "beginn" || m.lage === "ende") continue;
    // «20 Min bei 215 W. 4 Min bei 120 W. 6 Min hart»: ein Punkt dazwischen ändert daran nichts, ein neuer Block schon.
    if (umgebung.get(m)!.satz !== umgebung.get(davor)!.satz && (davor.n || davor.frei || m.frei)) continue;
    const [a, b] = [zielwert(t.slice(davor.bis, m.ab)), zielwert(/^(?:(?![.;]\s)[^])*/.exec(t.slice(m.bis, aus[i + 1]?.ab ?? t.length))![0])];
    if (a && b && a.art === b.art) m.eigen = b.wert <= a.wert * (a.art === "t" || a.art === "tempo" ? 0.89 : a.art === "w" ? 0.82 : 0.9) ? "leicht" : "hart";
  }

  /** Steht hinter dieser Zahl, vor dem naechsten Block, noch die Pause? */
  const nochEinePause = (i: number): boolean => {
    for (const x of aus.slice(i + 1)) {
      if (x.n || umgebung.get(x)!.satz !== umgebung.get(aus[i])!.satz) return false;
      if (!x.frei && (x.pause || x.eigen === "leicht") && !ENDE.test(umgebung.get(x)!.nah)) return true;
    }
    return false;
  };
  // «4×8 Min hart mit 3 Min», «6×400 m + 1 Min», «… an der Schwelle / 3 Min»: an den Block davor gehaengt und ohne ein
  // eigenes Wort ist es die Pause, nach jeder Wiederholung.
  for (const [i, m] of aus.entries()) {
    const block = blockVor(aus, i);
    if (!block?.n || block.n[1] < 2 || block.frei || m.n || m.pause || m.art !== "zeit" || umgebung.get(m)!.satz !== umgebung.get(block)!.satz) continue;
    const zwischen = t.slice(block.bis, m.ab);
    // «6×100 m zügig (ca. 1:50 Min) mit 20 s Pause», «4×5 Min (20 Min) an der Schwelle, 2 Min Trab»: die Pause steht noch
    // da. In der Klammer steht, wie lange die Strecke oder alles zusammen dauert. Zehn Minuten Pause macht niemand.
    if (IN_KLAMMER.test(zwischen) && /^\s*\)/.test(t.slice(m.bis)) && dauertSo(block, m, sport) && ((block.art === "zeit" && m.w[0] >= 10) || nochEinePause(i))) {
      m.frei = true;
      m.nach = null;
      continue;
    }
    const imWasser = sport === "swimming" && block.art === "strecke" && m.w[1] <= 5 && AM_BLOCK_IM_WASSER.test(zwischen);
    if (!imWasser && (m.frei || !(AM_BLOCK.test(zwischen) || JE_MAL.test(zwischen)))) continue;
    // «3×(5 Min zügig + 2 Min …)»: in einer Runde kann es auch ein Teil sein.
    if (/[(:]/.test(block.roh) && !zwischen.includes(")")) continue;
    // «2×12 Min Over-Under (2 Min (RPE 8), 2 Min hart im Wechsel)»: in der Klammer steht noch mehr.
    if (/\(\s*$/.test(zwischen) && !/^[^()\d]*\)/.test(t.slice(m.bis))) continue;
    // «3 Serien à 3 Min / 2 Min / 1 Min»: eine Reihe.
    const naechste = aus[i + 1];
    if (naechste && !ENDE.test(umgebung.get(naechste)!.nah) && /^\s*[/+]\s*(?:ca\.?\s*)?$/.test(t.slice(m.bis, naechste.ab))) continue;
    // «je 3 Min (RPE 8), 1 Min schnell im Wechsel»: der Wert in der Klammer sagt so viel wie ein Wort.
    const wert = WERT_IN_KLAMMER.exec(t.slice(m.bis, m.satzBis))?.[0] ?? "";
    const dahinter = wert + /^(?:(?![.;]\s)[^,()+])*/.exec(t.slice(m.bis + wert.length, Math.max(m.bis + wert.length, Math.min(m.satzBis, aus[i + 1]?.ab ?? t.length))))![0].replace(/(?<![a-z])(?:und|dann|danach)(?![a-z])/g, "");
    if (/[a-z@]/.test(dahinter)) {
      m.amBlock = m.eigen !== "hart" && !/[a-z@]/.test(dahinter.replace(ZIELWERT, "").replace(/(?<![a-z])(?:bei|mit|ca|puls|hf)(?![a-z])|@/g, ""));
      if (m.amBlock && JE_MAL.test(zwischen)) m.nach ??= { stelle: 1, immer: true, serie: false, gezaehlt: false };
      continue;
    }
    m.frei = false;
    m.pause = m.rolle = true;
    m.eigen = "leicht";
    m.nach ??= { stelle: 1, immer: true, serie: false, gezaehlt: false };
  }

  // «5×3 Min zügig, jeweils 2 Min Erholung», «… mit 2 Min Trab», «… (2 Min Trab)»: nach jeder, nicht einmal am Schluss.
  for (const [i, m] of aus.entries()) {
    const block = blockVor(aus, i);
    if (!block?.n || block.n[1] < 2 || block.frei || m.n || m.frei || m.nach || umgebung.get(m)!.satz !== umgebung.get(block)!.satz) continue;
    const zwischen = t.slice(block.bis, m.ab);
    if (/[(:]/.test(block.roh) && !zwischen.includes(")")) continue;
    const worte = /^[^\d,;:()+]*/.exec(t.slice(m.bis, m.satzBis))![0];
    // «5×3 Min hart mit 2 Min austraben», «/ 1 Min austraben»: so kurz und am Block ist es die Pause. Das Auslaufen kommt nur einmal.
    if (ENDE.test(worte) && m.art === "zeit" && m.w[1] <= 3 && (JE_MAL.test(zwischen) || /^[^.;]*\/\s*$/.test(zwischen)) && !AM_SCHLUSS.test(worte)) {
      m.pause = m.rolle = true;
      m.eigen = "leicht";
    }
    if (!(m.pause || m.eigen === "leicht")) continue;
    if (!JE_MAL.test(zwischen) || BEGINN.test(worte) || (ENDE.test(worte) && !m.pause) || AM_SCHLUSS.test(worte) || (/\(\s*(?:je|jeweils)?\s*$/.test(zwischen) && !/^[^()\d]*\)/.test(t.slice(m.bis)))) continue;
    m.nach = { stelle: 1, immer: true, serie: false, gezaehlt: false };
  }

  // Vom Einlaufen bis zum Auslaufen geht der Ablauf. Was davor oder danach steht, fasst zusammen, raet etwas oder ist
  // hoechstens noch locker. Eine Pause («…, 10 Min auslaufen. Dazwischen 2 Min Trab») gehoert dagegen zu den Bloecken.
  const wo = (m: Menge) => umgebung.get(m)!;
  /**
   * «15 Min einlaufen und 25 Min zügig und 10 Min auslaufen»: ohne Komma dazwischen hat jede Zahl ihre eigenen Worte. Sie
   * stehen dahinter, bei «2-4-2 Min an der Schwelle» hinter der letzten, bei «Einlaufen 15 Min und …» davor.
   */
  const ihrRahmen = (m: Menge): string => {
    const i = aus.indexOf(m);
    const gehtWeiter = (k: number) => !!aus[k + 1] && wo(aus[k + 1]).satz === wo(m).satz && !/[,:()]/.test(wo(aus[k + 1]).vorne);
    // «… – 1 Min + 200 m ausschwimmen»: eine Zeit und eine Strecke zählen nicht zusammen auf, die Minute schwimmt niemanden aus.
    const nurVerbunden = (k: number) => gehtWeiter(k) && aus[k + 1].art === aus[k].art && /^\s*(?:-|und|dann|\/|\+|\s)*\s*$/.test(wo(aus[k + 1]).vorne);
    if (RAHMEN_DIREKT_DAVOR.test(wo(m).vorne)) return wo(m).vorne;
    for (let k = i; ; k++) {
      const x = wo(aus[k]);
      const dahinter = x.nah.slice(x.vorne.length + 3);
      // «25 Min zügig und Auslaufen 10 Min»: das Auslaufen gehört schon zur nächsten Zahl.
      const worte = gehtWeiter(k) && /[a-z]{4}.*(?<![a-z])und\s/.test(dahinter) ? dahinter.replace(RAHMEN_DIREKT_DAVOR, " ") : dahinter;
      if (/[a-z]{4}/.test(worte) || !nurVerbunden(k)) return worte;
    }
  };
  for (const m of aus) {
    const { teil, nah, vorne } = wo(m);
    // «dazwischen je 60 s locker ausrollen» ist eine Pause, nicht das Ausrollen.
    // «Nach den Anstiegen jeweils 5 Min locker ausrollen» kommt nach jedem, nicht am Schluss.
    // «… nach jeder Wiederholung 4 Min Erholung, zum Schluss 10 Min ausrollen»: das «nach jeder» gehoert zu den vier.
    const rahmen = !m.n && !m.pause && !NACH_JEDEM.test(t.slice(Math.max(wo(m).satz, m.ab - 60, aus[aus.indexOf(m) - 1]?.bis ?? 0), m.ab));
    // «Nach dem Einlaufen 10 Min zügig» ist nicht das Einlaufen.
    // «Nach 10 Min Einlaufen 6×20 s Steigerungen mit 1 Min Trab»: das Einlaufen steht vor dem Block, die Minute dahinter.
    const block = aus[aus.indexOf(m) - 1];
    const eigen = !m.n && block?.n && wo(block).satz === wo(m).satz && !/[,:()]/.test(vorne) ? `${vorne} ${nah.slice(vorne.length)}` : teil;
    // «Nach 15 Min Einlaufen 10 Min zügig»: ebenso, auch ohne Block.
    const schonEingelaufen = !m.n && !!block && wo(block).satz === wo(m).satz && !/[,:()]/.test(vorne) && BEGINN.test(vorne);
    // «10 Min zügig und zum Schluss 10 Min locker»: zwei Zahlen ohne Komma dazwischen, jede mit ihren eigenen Worten.
    const geteilt = [block, aus[aus.indexOf(m) + 1]].some((x) => x && wo(x).satz === wo(m).satz && !/[,:()]/.test(x.ab < m.ab ? vorne : wo(x).vorne));
    const selbst = (schonEingelaufen ? nah.slice(vorne.length) : geteilt && !m.n ? ihrRahmen(m) : eigen).replace(/(?<![a-z])(?:nach|vor)\s+dem\s+(?:ein|aus|an|auf|warm|cool)[a-z-]+/g, " ");
    const seine = geteilt && !m.n ? nah.slice(vorne.length) : teil;
    m.lage = rahmen && BEGINN.test(selbst) ? "beginn" : rahmen && ENDE.test(selbst) ? "ende" : [teil, seine].some((x) => LEICHT.test(x) && !FORDERND.test(x)) ? "locker" : "fordernd";
    // «40 Min locker, darin 5×1 Min zügig»: bei Wiederholungen muss es davor stehen.
    m.innen = m.pause || m.gesamt ? null : m.n ? innenVon(vorne) : m.lage === "locker" || m.lage === "fordernd" ? innenVon(nah) : null;
    // «20 Min an der Schwelle / 3 Min bei 120 W»: die Schwelle gehoert zu den zwanzig Minuten. «4-3-2-1 Min über der
    // Schwelle mit je 90 s Erholung»: zu den vier Stufen.
    // «40 s hart und 2 Min bei 120 W»: das «hart» vor dem «und» gehoert zu den vierzig Sekunden.
    // «2 Min – 4 Min – 2 Min hart mit 1 Min bei 120 W»: zu den Stufen.
    const stufe = !!block && !block.n && aus[aus.indexOf(m) - 2] && /^\s*(?:[,/-]\s*(?:und\s*)?|und\s*)$/.test(t.slice(aus[aus.indexOf(m) - 2].bis, block.ab)) && /(?<![a-z])mit\s*$/.test(vorne);
    const ihreWorte = !m.n && block && wo(block).satz === wo(m).satz && (((block.n || stufe || JE_DAVOR.test(vorne)) && AM_BLOCK.test(vorne)) || UND_DAVOR.test(vorne) || /\/\s*$/.test(vorne)) ? nah.slice(vorne.length) : teil;
    m.hart = m.lage === "fordernd" && !m.pause && !m.gesamt && !m.kopf && SICHER_HART.test(bejaht(ihreWorte)) && !LEICHT.test(teil);
  }
  // Wo er liegt: «Am Ende 10 Min zügig», «3×5 Min mit 2 Min Trab am Ende». «Die letzten 10 Min» sind sonst frei: sie
  // koennen in einer Zeit stecken, die schon dasteht.
  for (const [i, m] of aus.entries()) {
    const { vorne, nah, satz } = wo(m);
    if (m.pause || m.gesamt || m.kopf || (m.lage !== "fordernd" && !m.n) || (m.frei ? !/(?<![a-z])letzten?\s+(?:ca\.?\s*)?$/.test(vorne) : !m.n && !m.rolle)) continue;
    // «3×3 Min hart mit 2 Min Trab am Ende»: der Ort steht hinter der Pause.
    const folgt = aus[i + 1];
    const pause = m.n && folgt && !folgt.n && wo(folgt).satz === satz && !/[,;.]/.test(wo(folgt).vorne) && LEICHT.test(wo(folgt).nah.slice(wo(folgt).vorne.length)) ? wo(folgt) : null;
    // «10 Min zügig und zum Schluss 10 Min locker»: der Ort gehoert zur Zahl dahinter.
    const hinten = nah.slice(vorne.length).replace(folgt && /^[^\d,;:()]*$/.test(t.slice(m.bis, folgt.ab)) ? ORT_DER_NAECHSTEN : /(?!)/, "");
    m.platz = platzVon(t.slice(satz, m.ab), vorne, `${hinten}${pause ? ` ${pause.nah.slice(pause.vorne.length)}` : ""}`);
  }
  const beginn = aus.findIndex((m) => m.lage === "beginn" && !m.frei);
  const ende = aus.findIndex((m) => m.lage === "ende" && !m.frei);
  const hauptteil = (m: Menge) => !!m.n || (m.rolle && !m.frei && !m.pause && (m.lage === "locker" || m.lage === "fordernd"));
  /** Minuten Arbeit: die Bloecke, und was sonst Forderndes im Ablauf steht. */
  const arbeitIn = (teile: Menge[]): Spanne =>
    teile.filter((x) => !x.frei && !x.pause && x.art === "zeit" && x.lage === "fordernd" && hauptteil(x)).reduce<Spanne>((a, x) => [0, 1].map((k) => a[k] + x.w[k] * (x.n?.[k] ?? 1) * (x.serien?.[k] ?? 1)) as Spanne, [0, 0]);
  for (const [i, m] of aus.entries()) {
    if (m.n || m.pause || m.gesamt || m.kopf || m.lage === "beginn" || m.lage === "ende") continue;
    const { teil, satz, vorne } = wo(m);
    const zuviel = (summe: Spanne) => m.w[1] < summe[0] * 0.94 - 0.5 || m.w[0] > summe[1] * 1.06 + 0.5;
    // «24 Min zügig. Das sind 24 Min harte Arbeit. 9 Min auslaufen.»: die Summe, mitten im Ablauf genannt.
    if (m.art === "zeit" && (ARBEIT_DAHINTER.test(t.slice(m.bis)) || ARBEIT_DAVOR.test(t.slice(satz, m.ab)))) {
      const uebrige = arbeitIn(aus.filter((x) => x !== m));
      if (uebrige[1] > 0 && !zuviel(uebrige)) {
        m.rand = "nie";
        m.frei = true;
        continue;
      }
    }
    const leicht = m.lage === "locker";
    const danach = ende >= 0 && i > ende && aus.slice(0, ende).some(hauptteil) && !MIT_PLATZ.test(teil);
    const davor = i < beginn && (leicht || satz < wo(aus[beginn]).satz) && aus.slice(beginn + 1).some(hauptteil);
    if (!danach && !davor) continue;
    // «…, 10 Min auslaufen, falls es nicht geht, 20 Min locker laufen»: nur unter einer Bedingung.
    if (/(?<![a-z])(?:falls|wenn|sonst|wer)(?![a-z])/.test(vorne)) {
      m.frei = true;
      continue;
    }
    if (leicht) {
      m.rand = m.innen ? null : "vielleicht";
      continue;
    }
    // Die Summe der Bloecke, oder eine Zeit, von der niemand sagt, was in ihr zu tun ist. «Danach nochmals 15 Min
    // zügig» sagt es: das bleibt ein Teil.
    const arbeit = arbeitIn(danach ? aus.slice(0, ende) : aus.slice(beginn + 1));
    const istSumme = m.art === "zeit" && arbeit[1] > 0 && (FASST_ZUSAMMEN.test(teil) || !zuviel(arbeit));
    if (!istSumme && FORDERND.test(teil)) continue;
    m.rand = "nie";
    m.frei = true;
  }

  // «3×(400 m, 2 Min Trab, 300 m, 2 Min Trab, 200 m)»: was in der Klammer der Runde steht, ist ein Teil davon, auch ohne
  // ein Wort dazu.
  for (const [i, m] of aus.entries()) {
    if (!m.n || m.frei || !/\((?!.*\))/.test(t.slice(m.ab, m.bis))) continue;
    let [k, tiefe] = [m.bis, 1];
    for (; k < t.length && tiefe > 0; k++) tiefe += t[k] === "(" ? 1 : t[k] === ")" ? -1 : 0;
    for (const x of [m, ...aus.slice(i + 1).filter((y) => y.bis < k)]) if (!x.frei) x.rolle = true;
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

type Flach = { art: Art; mass: number; typ: WatchSingleStep["stepType"]; block: number | null; mal: number; kraft: boolean; locker: boolean; nr: number; text: string };

export const massVon = (s: WatchSingleStep): { art: Art; mass: number } =>
  typeof s.distanceMeters === "number" && s.distanceMeters > 0 ? { art: "strecke", mass: s.distanceMeters } : { art: "zeit", mass: s.durationMinutes ?? 0 };

function flach(steps: WatchStep[]): Flach[] {
  const eins = (s: WatchSingleStep, block: number | null, mal: number, nr: number): Flach => ({ ...massVon(s), typ: s.stepType, block, mal, kraft: istKraftSchritt(s), locker: s.stepType !== "interval" || nurLocker(s.description), nr, text: `${s.description ?? ""} ${s.target ? `${s.target.min}-${s.target.max}` : ""}` });
  return steps.flatMap((s, i) => (s.kind === "repeat" ? s.steps.map((k) => eins(k, i, s.iterations, i)) : [eins(s, null, 1, i)]));
}

const passt = (ist: number, soll: Spanne, anteil = 0.03): boolean => ist >= soll[0] * (1 - anteil) - 0.02 && ist <= soll[1] * (1 + anteil) + 0.02;
/** Eine Steigerung: hoechstens 30 Sekunden oder 120 Meter. */
const istKurz = (art: Art, mass: number): boolean => (art === "zeit" ? mass <= 0.51 : mass <= 120);
/** Diese Menge oder dieselbe Steigerung, anders gemessen: «3×20 s» darf als 3×80 m dastehen. */
export const trifft = (k: { art: Art; mass: number }, m: Menge): boolean => (k.art === m.art ? passt(k.mass, m.w) : istKurz(m.art, m.w[1]) && istKurz(k.art, k.mass));
const inSpanne = (n: number, s: Spanne): boolean => n >= s[0] && n <= s[1];

/**
 * Die Belastungen eines Durchgangs, zusammenhaengende bis zur Pause zusammengezaehlt: 70 s + 30 s Surge + … = 5 Min.
 * Nur das Ganze zaehlt: in 9:30 Minuten ohne Pause stecken immer irgendwo 5 Minuten.
 */
function belastungen(kinder: Flach[]): { art: Art; mass: number }[] {
  const laeufe: Flach[][] = [[]];
  for (const k of kinder) {
    const lauf = laeufe[laeufe.length - 1];
    if (k.typ !== "interval") laeufe.push([]);
    else if (lauf.length > 0 && lauf[0].art !== k.art) laeufe.push([k]);
    else lauf.push(k);
  }
  return laeufe.flatMap((l) => [...l, ...(l.length > 1 ? [{ art: l[0].art, mass: l.reduce((x, k) => x + k.mass, 0) }] : [])]);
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
  /** Teile, die auf der Uhr stehen, aber am falschen Platz: «10 Min (am Ende)». */
  verschoben: string[];
  /** Jeder Schritt steht mit seiner Zahl im Text: dann gilt der Text, nicht die geplante Dauer. */
  ausgeschrieben: boolean;
  /** Der Text nennt selbst eine laengere Gesamtdauer: vielleicht fehlt ihm ein Satz. */
  nenntMehr: boolean;
};

const von = (a: number, b: number, zeig: (x: number) => string): string => (zeig(a) === zeig(b) ? zeig(a) : `${zeig(a)}–${zeig(b)}`);
/** «10×40 s», «5–6 Min», «1,5 km»: wie ein Mensch es schreibt. */
function massText(art: Art, [a, b]: Spanne): string {
  const zahlText = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
  if (art === "strecke") return b >= 1000 ? `${von(a / 1000, b / 1000, zahlText)} km` : `${von(a, b, zahlText)} m`;
  return b < 1.6 && b !== 1 ? `${von(a * 60, b * 60, (x) => String(Math.round(x)))} s` : `${von(a, b, zahlText)} Min`;
}
const alsText = (x: { art: Art; mass: number }): string => massText(x.art, [x.mass, x.mass]);
export function mengeText(m: Menge): string {
  const anzahl = m.n ? `${von(m.n[0], m.n[1], String)}×` : "";
  return `${m.serien ? `${von(m.serien[0], m.serien[1], String)} Serien à ` : ""}${anzahl}${massText(m.art, m.w)}`;
}

const STUFEN = /(?<![a-z])(?:pyramide|leiter|stufen?)(?![a-z])/;
const WIEDER_ZURUECK = /(?<![a-z])wieder\s+(?:zuruck|zurueck|hinunter|herunter|runter|hinab|abwarts|abwaerts)(?![a-z])/;
/** Was ohne Laenge im Text stehen darf und doch gezaehlt ist: «3 Steigerungen», «5 kurze Antritte». */
const KURZES = /steigerung|antritt|sprint|stride|beschleunigung|surge/;
const NACH_HINTEN = /(?<![a-z])(?:schluss|ende|abschluss|abschliessend|hinterher|nach(?:her)?|zuletzt)(?![a-z])/;
/** «Kadenz-Blöcke», «+ Steigerungen», «Fahrtspiel»: wie viele und wie lang, sagt der Text nicht. */
const OFFENE_BLOECKE = /bl(?:o|oe)ck|interval|steigerung|antritt|sprint|spiel|surge|tempowechsel|einlage|einschub|einschueb|serie|wiederholung|beschleunig|strides|spritze|hugel|huegel|anstieg|berg|wellig|rampen?|stufen?|pyramide|technik|abc|koordination/;
/** «3 Serien», «zwei Blöcke», «3 lockere Runden»: so oft darf derselbe Block dastehen. */
const WIE_VIELE_SERIEN = new RegExp(String.raw`(?<![\d.,:§]|[a-z])(${ANZ})\s*(?:x|mal)?\s*(?:[a-z-]+\s+)?(?:serien?|satze?n?|saetze?n?|bloe?ck(?:e|en)?|runden?|durchgange?n?|durchgaenge?n?|gruppen?|teile?n?|halften?|haelften?)(?![a-z])`, "g");
/** «Den Rest zügig», «danach zügig bis zum Schluss»: etwas Hartes, dessen Laenge nur die Dauer sagt. */
const HART_OHNE_ZAHL = /(?<![a-z])(?:rest(?:liche[nrsm]?)?|ubrige[nrsm]?|uebrige[nrsm]?|danach|dann|weiter|schluss|ende|bis)(?![a-z])[^.;\d]*(?:hart(?![a-z])|zugig|zuegig|flott|schnell|schwelle|vo2|sweet|tempo|intensiv|steiger)/;
/** «Die letzten 2 Sprints», «in den ersten 3 Wiederholungen»: ein Teil von denen, die schon dastehen. */
const DAVON_WELCHE = /(?<![a-z])(?:letzten?|ersten?|folgenden?|ubrigen?|uebrigen?|restlichen?|beiden|dieser?|diesen|mittleren?)\s+$/;

/** «Nach 15 Min …», «ab Minute 30», «nach den ersten 10 Min»: eine Stelle im Ablauf. */
const ZEITPUNKT = /(?<![a-z])(?:nach|ab)\s+(?:(?:den|der|ersten|etwa|ca\.?|rund|gut|~)\s+)*(minute\s+)?(\d{1,3})(?:\s*(?:-|bis)\s*(\d{1,3}))?(\s*min(?:uten)?\.?)?(?![\d.,:/a-z])/g;
/** «Nach 3 Min Pause», «nach 10 Min Trab»: gezaehlt ab dem Block davor. */
const ZEITPUNKT_IM_BLOCK = /^\s*(?:[a-z-]+\s+){0,2}[a-z-]*(?:pause|erholung|trab|serie|block|intervall|wiederholung)/;
const ERLAUBT = /(?<![a-z])(?:darf|darfst|kann|kannst|konntest|koenntest|gern|gerne|optional|bei bedarf|falls|wenn)(?![a-z])/;
const STUECK_WORT = new RegExp(String.raw`(?<![a-z])${STUECK}`);

/** Zwischen zwei Zahlen im selben Satz, ohne dass die zweite woanders hingehoert: «…, davor 5 Min …». */
const AUFGEZAEHLT = /^(?!.*(?:[.;!?:](?:\s|$)|(?<![a-z])(?:davor|vorher|zuvor|vorab|zuerst|zwischen[a-z]*|dazwischen|mitte|anfang|beginn|vor|nach|mit|in|inkl[a-z]*|samt|davon|darin|dabei|statt|jede[a-z]*|jeweils)(?![a-z])))/;

/** «20 Min zügig. 4 Min locker. 6 Min hart.»: die Zahl steht gleich am Anfang des nächsten Satzes. */
const NAECHSTER_SATZ = /^[^.;!?\n]*(?:[.;!?]\s+|\s*\n\s*)$/;
const WOANDERS = /(?<![a-z])(?:davor|vorher|zuvor|vorab|zuerst|zwischen[a-z]*|dazwischen|mitte|anfang|beginn|einstieg|davon|darin|dabei)(?![a-z])/;

/** «4×5 Min hart, je Block drei Surges à 30 s», «4×5 Min hart (je 3×30 s schnell)»: darin, nicht dahinter. */
const JE_DAVOR = /(?<![a-z])(?:je|jeweils)\s*(?:(?:mit|ca\.?|rund|etwa|~)\s*)*$/;
const JE_BLOCK_DAVOR = new RegExp(String.raw`(?:(?<![a-z])(?:je|pro)\s+(?:[a-z-]+en\s+)?${WAS_SICH_WIEDERHOLT}|\(\s*(?:je|jeweils))\s*(?:(?:mit|je|jeweils|noch|ca\.?|rund|etwa|~|:)\s*)*$`);

/** «8×100 m, Abgang 2:00», «6×2 Min, Start alle 4 Min»: von Start zu Start. Als Pause waere es viel zu lang. */
const VON_START_ZU_START = [
  /(?<![a-z])abg(?:a|ae)nge?(?:s?zeit)?n?(?![a-z])[^\d.;]{0,24}/g,
  /(?<![a-z])(?:start[a-z]*|los[a-z]*)\s+(?:(?:jeweils|immer)\s+)?alle\s+(?:(?:ca\.?|rund)\s+)?/g,
  /(?<=x\s*\d{1,5}(?:[.,]\d+)?\s*(?:m|meter|km|min[a-z]*|s|sek[a-z]*)(?![a-z])[^.;:()\d]{0,40})(?<![a-z])alle\s+(?:(?:ca\.?|rund)\s+)?(?=[\d.,:]+\s*(?:(?:min|sek)[a-z]*|s)?\s*(?:[.,;)]|$|abgang|start))/g,
];
const UHRZEIT = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,3}(?:[.,]\d+)?)\s*(min|s))/;
/** Meter je Sekunde, schneller ist in dieser Sportart niemand. */
const SCHNELLSTES: Record<string, number> = { swimming: 2.2, walking: 3, hiking: 3, rowing: 7, running: 9 };
type VonStart = { m: Menge; min: number; roh: string };
function startzeiten(t: string, mengen: Menge[]): VonStart[] {
  const stellen = VON_START_ZU_START.flatMap((re) => [...t.matchAll(re)].map((x) => ({ ab: x.index, bis: x.index + x[0].length })));
  return stellen.flatMap(({ ab, bis }) => {
    const u = UHRZEIT.exec(t.slice(bis));
    const m = mengen.findLast((x) => x.n && x.bis <= ab) ?? mengen.find((x) => x.n && x.ab >= bis);
    if (!u || !m) return [];
    return [{ m, min: u[1] ? Number(u[1]) + Number(u[2]) / 60 : Number(u[3].replace(",", ".")) / (u[4] === "s" ? 60 : 1), roh: `Abgang ${u[0].trim()}` }];
  });
}

/** Hier wiederholt sich etwas, auch wenn keine Anzahl an der Zeit haengt: «im Wechsel», «in jeder Stunde», «immer 2 Min …». */
const WIEDERHOLT_SICH =
  /(?<![a-z])(?:[a-z]*wechsel[a-z]*|abwechselnd|wiederhol[a-z]*|jede[a-z]*|jeweils|je|immer|allen?|mehrmals|mehrfach|mehrere[nr]?|einige[nr]?|paar|fahrtspiel|fartlek|[a-z]*mal|runden?|serien?|satze?|durchgang[a-z]*|durchgaenge[a-z]*|pyramide|zuruck|zurueck|wieder|minute\s+\d|beide[nrs]?|seiten?|ubrigen|uebrigen|restlichen)(?![a-z])|\d\s*x(?![a-z])/;
/** Um eine Anzahl herum kann noch eine stehen: «3 Runden mit 4×5 Min». */
const RUNDEN_DARUM = /(?<![a-z])(?:runden?|serien?|satze?n?|saetze?n?|durchgang[a-z]*|durchgaenge[a-z]*|block[a-z]*|bloeck[a-z]*|wiederhol[a-z]*|[a-z]+mal|pyramide|wieder|(?:zuruck|zurueck)(?!\s*(?:[a-z]*trab|[a-z]*geh|[a-z]*lauf|jogg|roll|fahr|schwimm|spazier|locker|ruhig|im\s))|nochmals?|wechsel[a-z]*|abwechselnd|seiten?|beide[nrs]?|minute\s+\d)(?![a-z])/;
const ZWISCHEN_IHNEN = new RegExp(String.raw`(?<![a-z])(?:zwischen\s+(?:den|allen)|nach\s+(?:jede[mr]|den|allen))\s+(?:[a-z-]+en\s+)?${WAS_SICH_WIEDERHOLT}`, "g");
const JE_BLOCK = /(?<![a-z])(?:je|jede[a-z]*|jeweils|pro|darin|davon|innerhalb|dabei)(?![a-z])/;
const GANZES_NOCHMALS = /(?<![a-z])(?:wiederhol(?!ung)[a-z]*|(?:\d+|zwei|drei|vier|funf|fuenf|sechs|acht|zehn)\s*(?:wiederholungen|wdh)|das ganze|alles|nochmals?|noch\s?mal|von vorne?)(?![a-z])/;
/** «die letzten 20 Min», «in den ersten 5 Min»: ein Stueck von etwas, oder etwas danach. */
const STUECK_VOM_GANZEN = /(?<![a-z])(?:ersten?|letzten?)\s*(?:(?:ca\.?|rund|etwa|gut|knapp|~)\s*)?$/;
/** «Restliche Zeit ruhig laufen», «den Rest locker ausrollen». */
const RESTLICHE_ZEIT = /(?<![a-z])(?:rest(?:liche[nrs]?)?(?![a-z-])(?!\s+der\s+woche)\s*(?:(?:der|zeit|minuten|einheit|strecke|dann|ganz|wieder|wird|ist|:)\s*)*)(?:locker|ruhig|gemutlich|gemuetlich|leicht|flach|easy|entspannt|aus(?:lauf|roll|fahr|schwimm|trab|ruder|walk|geh))/;

/** «Danach 15 Min Rumpf: Plank 3×30 s», «… 8 Min ausrollen. Kraft: 4 Übungen»: hinter der Ausdauer kommt noch Kraft. */
const KRAFT_DANACH = /(?<![a-z])(?:kraft|rumpf|core(?![a-z])|stabi|plank|kniebeug|liegestutz|liegestuetz|ausfallschritt|ubung|uebung|pallof|mobili|1rm|wdh|wiederholungen bei)/;

type Rahmen = { durationMin?: number | null; gesamtMin: number; sport?: string };

/** Was niemand prüfen kann, geht nicht auf die Uhr. */
const ungeprueft = (was: string): Gegenprobe => ({ fehlt: [was], offen: [], unklar: [], erfunden: [], verschoben: [], ausgeschrieben: false, nenntMehr: false });

/**
 * Jede Zahl aus dem Text gegen jeden Schritt.
 *
 * /plan und das Senden an die Uhr rufen sie für jede Einheit. Scheitert sie an einer davon, gilt nur diese als
 * ungeprüft: sonst bliebe die Seite leer, und auch die übrigen kämen nicht mehr auf die Uhr.
 */
export function gegenprobe(detail: string, steps: WatchStep[], opts: Rahmen): Gegenprobe {
  if (zuLang(detail)) return ungeprueft(`ein Text von ${detail.length} Zeichen`);
  try {
    // «16 km locker, die letzten 4 km zügig»: derselbe Vergleich, jeder Kilometer als zehn Minuten (kilometer.ts).
    const inKm = inKilometern(opts.sport) ? fuerDieKontrolle(detail, steps, opts.durationMin) : null;
    if (!inKm) return vergleiche(detail, steps, opts);
    if (typeof inKm === "string") return ungeprueft("eine klare Gesamtstrecke in Kilometern");
    const p = vergleiche(inKm.km.text, inKm.steps, { ...opts, durationMin: inKm.km.ganz, gesamtMin: inKm.gesamt });
    const zurueck = (l: string[]) => l.map((x) => wiederKilometer(x, inKm.km) ?? x);
    return { ...p, fehlt: zurueck(p.fehlt), offen: [...zurueck(p.offen), ...inKm.statt], unklar: zurueck(p.unklar), erfunden: zurueck(p.erfunden), verschoben: zurueck(p.verschoben) };
  } catch (err) {
    console.error("[uhr] Die Kontrolle scheitert an einem Text:", err);
    return ungeprueft("ein Text, den die Kontrolle nicht lesen kann");
  }
}

function vergleiche(detail: string, steps: WatchStep[], opts: Rahmen): Gegenprobe {
  const mengen = mengenImText(detail, opts.sport);
  // «Locker nach Gefühl»: ohne eine Zahl im Text gibt es nichts zu vergleichen.
  // Ausser einer Stelle im Ablauf: «Ab Minute 15 laufen, davor gehen».
  const f = flach(steps);
  if (!mengen.some((m) => !m.frei) && geebnet(detail).search(ZEITPUNKT) < 0) {
    const leer: Gegenprobe = { fehlt: [], offen: [], unklar: [], erfunden: [], verschoben: [], ausgeschrieben: false, nenntMehr: false };
    // «60 Min: erste Hälfte locker, zweite Hälfte zügig»: auch ohne eine zweite Zahl ist gesagt, wann es wechselt.
    anteilBefunde(detail, mengen, f, steps, opts.durationMin, leer.fehlt, leer.verschoben);
    return leer;
  }
  const bloecke = [...new Set(f.filter((x) => x.block != null).map((x) => x.block!))].map((i) => ({ i, mal: (steps[i] as Extract<WatchStep, { kind: "repeat" }>).iterations, kinder: f.filter((x) => x.block === i) }));
  const gedeckt = new Set<Menge>();
  const [erster, letzter] = [steps[0], steps[steps.length - 1]];
  // «30 Min Rad, am Ende 4×20 s Antritte. Danach 15 Min Rumpf»: das Ende der Fahrt liegt vor der Kraft. Auf der Uhr erkennt
  // man sie an der Satzpause, die es sonst nur im Wasser gibt.
  const kraftAb = opts.sport !== "swimming" && KRAFT_DANACH.test(geebnet(detail)) ? steps.findIndex((s, k) => k > 0 && s.kind === "repeat" && s.steps.some((x) => x.stepType === "rest")) : -1;
  const ausdauerBis = kraftAb < 0 ? steps.length : kraftAb;
  const geschlossen = erster?.kind === "single" && erster.stepType === "warmup" && letzter.kind === "single" && letzter.stepType === "cooldown";
  // «34 Min Rad. 15 Min einrollen, …», «… Das sind 34 Min.»: dieselbe Zahl wie die geplante Dauer, und daneben steht
  // nicht, was in dieser Zeit zu tun ist. Dann ist es die Dauer der ganzen Einheit, so falsch sie auch sein mag. Eine
  // Ueberschrift ueber einem Ablauf mit Anfang und Ende ist es mit jeder Zahl.
  const istDieDauer = (m: Menge) => m.gesamt || (m.art === "zeit" && !m.n && ((m.kopf && geschlossen) || ((!m.rolle || m.kopf) && !!opts.durationMin && passt(opts.durationMin, m.w))));

  const fehlt: string[] = [];
  const amStueck: string[] = [];
  const [offen, unklar]: [string[], string[]] = [[], []];

  // ── Was zusammengehoert ──
  // «Hauptteil 40 Min: 4×5 Min zügig, dazwischen 5 Min locker»: die Summe steht nicht neben ihren Teilen.
  const summenKoepfe = summenImText(mengen, geebnet(detail));
  for (const { ganz, teile } of summenKoepfe) {
    const ganze = f.filter((x) => x.block == null && trifft(x, ganz));
    // «15 Min einlaufen (10 Min locker, 5 Min steigernd)»: ein Schritt, und sein Name sagt, wie er geht.
    if (ganze.some((x) => teile.every((m) => geebnet(x.text).includes(m.roh.replace(/\.$/, ""))))) for (const m of teile) m.frei = true;
    else if (ganze.length > mengen.filter((x) => x !== ganz && !x.n && !x.frei && x.art === ganz.art && Math.abs(x.w[0] - ganz.w[0]) < 0.02).length && teile.some((m) => f.some((x) => trifft(x, m)))) amStueck.push(`${mengeText(ganz)} am Stück`);
  }
  const istSumme = (m: Menge) => summenKoepfe.some((x) => x.ganz === m && !x.teile.every((y) => y.frei));
  const formen = formenImText(mengen, geebnet(detail), summenKoepfe.map((x) => x.ganz));
  /** Alles zwischen Ein- und Auslaufen, jede Wiederholung ausgeschrieben. */
  const ablauf = steps.flatMap((s, i) => Array.from({ length: s.kind === "repeat" ? s.iterations : 1 }, () => f.filter((x) => x.nr === i)).flat()).filter((x) => x.typ !== "warmup" && x.typ !== "cooldown");
  /** «1 Min schnell» ist nie eine Pause, «1 Min locker» darf beides sein. In «8×30/30 s» ist das zweite die Pause. */
  const istTeil = (x: Flach | undefined, m: Menge, erster: boolean) => !!x && trifft(x, m) && (x.typ === "interval" || m.eigen === "leicht" || (!erster && m.eigen !== "hart"));
  /** Wie oft die Teile in dieser Reihenfolge hintereinander stehen. */
  const wieOft = (teile: Menge[], schritte = ablauf): number => {
    let zahl = 0;
    for (let p = 0; p < schritte.length; p++) {
      if (!teile.every((m, k) => istTeil(schritte[p + k], m, k === 0))) continue;
      zahl++;
      p += teile.length - 1;
    }
    return zahl;
  };
  const mal = (a: Spanne, b: Spanne | null): Spanne => [a[0] * (b?.[0] ?? 1), a[1] * (b?.[1] ?? 1)];
  const sollOft = (h: Huelle): Spanne => mal(mal(h.mal, h.ganz.n), h.ganz.serien);
  const gruppeText = (n: Spanne, teile: Menge[]) => `${von(n[0], n[1], String)}×(${teile.map((x) => massText(x.art, x.w)).join(" + ")})`;
  // «mehrmals 3 Min hochfrequent»: ohne Anzahl steht es als Text am Schritt.
  const mitAbstand = (t: string) => t.replace(/(\d)\s*(?=[a-z])/g, "$1 ");
  const amSchritt = mitAbstand(geebnet(steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).flatMap((s) => [s.description ?? "", s.hinweis ?? ""]).join(" ; ")));
  const stehtAmSchritt = (m: Menge) => amSchritt.includes(mitAbstand(m.roh.replace(/\.$/, "")));
  // «3×12 Min: je 4×(2 Min + 1 Min)»: die langen Bloecke bestehen aus den kurzen, sie stehen nicht nochmals daneben.
  for (const h of formen.huellen) {
    const imText = h.mal[1] === 1 && h.teile.every(stehtAmSchritt);
    const [ist, soll] = [wieOft(h.teile), sollOft(h)];
    const daneben = mengen.filter((x) => x !== h.ganz && !x.n && !x.frei && x.art === h.ganz.art && x.w[0] <= h.ganz.w[1] && x.w[1] >= h.ganz.w[0]).length;
    const ganze = f.filter((x) => x.typ === "interval" && x.art === h.ganz.art && passt(x.mass, h.ganz.w)).length;
    if (imText || inSpanne(ist, soll)) gedeckt.add(h.ganz);
    else if (!h.ganz.frei || h.ganz.gesamt) fehlt.push(`${mengeText(h.ganz)}${h.ganz.n ? ", jede" : ""} aus ${gruppeText(h.mal, h.teile)}`);
    if (!imText && ganze > daneben) amStueck.push(`${mengeText(h.ganz)} am Stück`);
    // «je 2 Min zügig und 1 Min hart im Wechsel, 1 Min Trab dazwischen»: ruhig ist die Minute nur zwischen den Blöcken.
    // «2 Min zügig / 2 Min bei 120 W»: ob das zweite ruhig ist, sagt nur der Wert. Den prüfen die Ziele.
    const nurWert = (m: Menge) => m.eigen == null && /^\s*(?:bei|mit|@)\s*\d/.test(geebnet(detail).slice(m.bis));
    // «2 Min zügig und 2 Min bei 290 W im Wechsel»: wo die 290 Watt stehen, ist nicht das Zügige.
    const traegt = (k: Flach, y: Menge) => {
      const [wert, ziel] = [/^\s*(?:bei|mit|@)\s*(\d{2,3})(?!\d|:)/.exec(geebnet(detail).slice(y.bis)), /(\d+)-(\d+)\s*$/.exec(k.text)];
      return !wert || (!!ziel && Number(wert[1]) >= Number(ziel[1]) && Number(wert[1]) <= Number(ziel[2]));
    };
    for (const x of h.teile.filter((y) => y.eigen === "hart" && !y.pause)) {
      const gleiche = h.teile.filter((y) => y !== x && ebenso(x, y));
      if (imText || gleiche.length !== 1 || !nurWert(gleiche[0])) continue;
      const wieViele = (seine: boolean, last: boolean) => ablauf.filter((k) => trifft(k, x) && (k.typ === "interval") === last && traegt(k, gleiche[0]) !== seine).length;
      if (wieViele(true, false) > 0 && wieViele(false, true) - wieViele(true, true) > 1) fehlt.push(`${mengeText(x)} als Belastung`);
    }
    for (const x of h.teile) {
      if (x.eigen === "leicht" || x.pause || nurWert(x) || !h.teile.some((y) => y.eigen === "hart" && ebenso(x, y)) || h.teile.some((y) => (y.eigen === "leicht" || y.pause || nurWert(y)) && ebenso(x, y))) continue;
      const erlaubt = mengen.some((y) => !y.frei && !h.teile.includes(y) && (y.pause || y.eigen !== "hart") && ebenso(x, y)) ? (h.ganz.n?.[1] ?? 1) * (h.ganz.serien?.[1] ?? 1) : 0;
      if (!imText && ablauf.filter((y) => y.typ !== "interval" && trifft(y, x)).length > erlaubt) fehlt.push(`${mengeText(x)} als Belastung`);
    }
  }
  // «45 Min locker, am Ende zügig» als ein Schritt «Zügig»: wer auf die Uhr schaut, läuft die ganze Zeit hart.
  for (const m of mengen) {
    // Ein gleich langer Block daneben kann geteilt sein: «3×5 Min» und einmal 5 Min.
    if (m.n || m.frei || m.eigen !== "leicht" || m.w[0] < (m.art === "zeit" ? 5 : 1000) || mengen.some((y) => y.n && ebenso(y, m))) continue;
    const harte = steps.filter((s) => s.kind === "single" && s.stepType === "interval" && trifft(massVon(s), m) && heisstHart(s.description)).length;
    if (harte > mengen.filter((y) => y !== m && !y.n && !y.frei && y.eigen !== "leicht" && ebenso(y, m)).length) fehlt.push(`${mengeText(m)} als lockerer Teil`);
  }
  // «1-2-3-2-1 Min»: jede, und in dieser Reihenfolge.
  const belastung = ablauf.filter((x) => !x.locker);
  // «3 Durchgänge 100-75-50-25 m, dazwischen 20 s Pause»: die Pausen liegen zwischen den Teilen.
  const ohnePausen = ablauf.filter((x) => x.typ === "interval");
  for (const r of formen.reihen) if (wieOft(r, belastung) === 0 && wieOft(r, ohnePausen) === 0) fehlt.push(`${r.map((m) => massText(m.art, m.w)).join(", ")} der Reihe nach`);
  // «Ein- und Auslaufen je 10 Min»: an beiden Enden.
  const amRand = (s: WatchStep | undefined, typ: string) => (s?.kind === "single" && s.stepType === typ ? massVon(s) : null);
  for (const { m, je } of formen.enden) {
    const [a, z] = [amRand(steps.find((s) => s.kind === "single" && s.stepType === "warmup"), "warmup"), amRand(steps.findLast((s) => s.kind === "single" && s.stepType === "cooldown"), "cooldown")];
    const beide = !!a && !!z && a.art === m.art && z.art === m.art;
    if (beide && ((passt(a.mass, m.w) && passt(z.mass, m.w)) || (!je && passt(a.mass + z.mass, m.w)))) gedeckt.add(m);
    else fehlt.push(`${massText(m.art, m.w)} vorne und hinten`);
  }

  /** Trennt der Text gleich dahinter die ungeraden von den geraden Wiederholungen? */
  const abwechselnd = (m: Menge): boolean => {
    const [satz, naechster = ""] = geebnet(detail).slice(m.bis, mengen.find((x) => x.n && x.ab > m.bis)?.ab).split(/[.!?;](?=\s|$)|\n/);
    return [satz, naechster].some((t) => /(?<![a-z])ungeraden?(?![a-z])/.test(t) && /(?<![a-z])geraden?(?![a-z])/.test(t));
  };
  // Jede Wiederholung.
  for (const m of mengen.filter((x) => x.n && !formen.huellen.some((h) => h.ganz === x))) {
    const treffer = bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, m)));
    // «3×5 Min zügig, dann 5 Min locker»: der eigene Teil gleicher Laenge ist keine der drei Wiederholungen. Bis zum
    // 30.12.2026 zaehlte er mit, und zwei Wiederholungen auf der Uhr fielen nicht auf.
    const daneben = mengen.filter((x) => x.ab > m.bis && !x.n && !x.frei && !x.pause && !x.gesamt && !x.kopf && !x.innen && !x.rand && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02);
    const einzelne = (belastung: boolean) => f.filter((x) => x.block == null && (x.typ === "interval") === belastung && trifft(x, m));
    // «5×5 Min zügig, 5 Min locker» als 4×(5 zügig, 5 locker) und einmal 5 zügig: das Zügige am Schluss ist die fünfte.
    const eigene = einzelne(true).filter((x) => daneben.some((y) => y.eigen !== "leicht") || !heisstHart(x.text)).length;
    const alleine = einzelne(true).length - Math.min(eigene, Math.max(0, daneben.length - einzelne(false).length));
    const serien = m.serien ?? ([1, 1] as Spanne);
    const gleiche = treffer.filter((b) => inSpanne(b.mal, m.n!));
    const drin = bloecke.some((b) => {
      const zahl = b.kinder.filter((k) => k.typ === "interval" && trifft(k, m)).length;
      return inSpanne(zahl, m.n!);
    });
    const summe = treffer.reduce((a, b) => a + b.mal, 0) + alleine;
    // «12×50 m: ungerade Wiederholungen schnell, gerade ganz locker» sind sechsmal zwei verschiedene.
    if (!m.frei && abwechselnd(m)) {
      const paare = bloecke.filter((b) => {
        const beide = b.kinder.filter((k) => k.typ === "interval" && trifft(k, m));
        return beide.length === 2 && beide[0].text !== beide[1].text && inSpanne(b.mal * 2, m.n!);
      });
      if (paare.length || inSpanne(alleine, m.n!)) gedeckt.add(m);
      else fehlt.push(`${mengeText(m)}, abwechselnd zwei verschiedene`);
      continue;
    }
    // «Pyramide: 5 Stufen à 3 Min hinauf und in denselben Stufen wieder hinunter» sind neun oder zehn.
    const ihresgleichen = mengen.filter((x) => x.n && !x.frei && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02 && Math.abs(x.w[1] - m.w[1]) < 0.02);
    const satz = geebnet(detail).slice(Math.max(0, m.ab - 60), m.satzBis);
    // «8×400 m, jede zweite schneller» sind viermal zwei. Lockeres zaehlt nur, wenn der Text es so nennt.
    const jeDurchgang = bloecke.reduce((a, b) => a + b.mal * b.kinder.filter((k) => k.typ === "interval" && (!k.locker || m.lage === "locker") && trifft(k, m)).length, 0) + alleine;
    if (!m.frei && !m.serien && ihresgleichen.length === 1 && STUFEN.test(satz) && WIEDER_ZURUECK.test(satz)) {
      if (inSpanne(jeDurchgang, [m.n![0] * 2 - 1, m.n![1] * 2])) gedeckt.add(m);
      else fehlt.push(`${mengeText(m)} hin und zurück`);
      continue;
    }
    // «5 Stufen à 3 Min hoch und 5 Stufen à 3 Min wieder runter»: zusammen zehn.
    const zusammen = ihresgleichen.reduce<Spanne>((a, x) => [a[0] + x.n![0] * (x.serien?.[0] ?? 1), a[1] + x.n![1] * (x.serien?.[1] ?? 1)], [0, 0]);
    // «5×100 m Kraul und 5×100 m Rücken»: fuer beide genuegte bis zum 30.12.2026 ein einziger Block. Nennt der Titelsatz
    // vor dem Einlaufen denselben Block schon einmal, zaehlt er nicht doppelt.
    const zwillinge = ihresgleichen.filter((x) => !x.serien && x.n![0] === m.n![0] && x.n![1] === m.n![1] && !mengen.some((y) => y.lage === "beginn" && !y.frei && y.ab > x.satzBis)).length;
    if (!m.frei && !m.serien && !drin && zwillinge > 1 && gleiche.length < zwillinge && !inSpanne(jeDurchgang, zusammen)) {
      if (ihresgleichen[0] === m) fehlt.push(`${mengeText(m)}, ${zwillinge}-mal`);
      continue;
    }
    if (!m.frei && (inSpanne(jeDurchgang, m.serien ? mal(m.n!, m.serien) : m.n!) || (ihresgleichen.length > 1 && inSpanne(jeDurchgang, zusammen)))) {
      gedeckt.add(m);
      continue;
    }
    const ok = m.serien ? inSpanne(gleiche.length, serien) || (summe >= m.n![0] * serien[0] && summe <= m.n![1] * serien[1]) : gleiche.length > 0 || drin || inSpanne(summe, m.n!);
    if (ok) gedeckt.add(m);
    else if (!m.frei) fehlt.push(mengeText(m));
  }
  // «8×100 m, Abgang 2:00»: Schwimmen und Pause zusammen dauern zwei Minuten.
  for (const { m, min, roh } of startzeiten(geebnet(detail), mengen)) {
    for (const b of bloecke.filter((x) => belastungen(x.kinder).some((k) => trifft(k, m)))) {
      const zeitVon = (typ: (k: Flach) => boolean) => b.kinder.filter((k) => k.art === "zeit" && typ(k)).reduce((a, k) => a + k.mass, 0);
      const [pause, last] = [zeitVon((k) => k.typ !== "interval"), zeitVon((k) => k.typ === "interval")];
      const meter = b.kinder.filter((k) => k.art === "strecke").reduce((a, k) => a + k.mass, 0);
      const ok = meter ? pause < min && meter / ((min - pause - last) * 60) <= (SCHNELLSTES[opts.sport ?? ""] ?? 20) && pause + last < min : Math.abs(pause + last - min) <= Math.max(0.1, min * 0.06);
      if (!ok) fehlt.push(roh);
    }
  }
  // «dazwischen traben», «Pause gleich lang wie die Belastung»: was der Text ohne Zahl ueber die Pausen sagt.
  fehlt.push(...pausenBefunde(geebnet(detail), mengen, steps, { ...opts, huellen: formen.huellen, reihen: formen.reihen, gruppen: formen.gruppen }));
  // «Nach jeder 3 Min locker», «nach der dritten 5 Min Pause»: an ihrer Stelle. «6×50 m locker mit 20 s Pause, dann 6×50 m
  // hart mit 30 s Pause»: ein ruhiger Block sind nicht die harten Wiederholungen des nächsten.
  fehlt.push(...wonachBefunde(mengen, (m, alsBelastung) => ablauf.map((x) => trifft(x, m) && (alsBelastung ? x.typ === "interval" && (m.eigen === "leicht" || !x.locker) : x.art === m.art && (x.locker || !(m.pause || m.eigen === "leicht")))), mengeText));
  /** So oft kommt dieser Teil vor. Was hart ist, ist weder eine Pause noch etwas Lockeres. */
  const vorkommen = (m: Menge) => ablauf.filter((x) => trifft(x, m) && (m.eigen !== "hart" || (x.typ === "interval" && !(m.hart && x.locker)))).length;
  // «5 Min hart, 5 Min locker, dreimal»: die Zahl der Wiederholungen haengt an keiner Zeit und fiel bis zum 29.12.2026 weg.
  for (const { oft, m } of formen.lose) if (vorkommen(m) < oft * (m.n?.[0] ?? 1) * (m.serien?.[0] ?? 1)) fehlt.push(`${oft}× ${mengeText(m)}`);
  // «3×5 Min zügig und 5 Min hart»: gleich lang wie der Block davor und doch ein eigener Teil. Bis zum 29.12.2026 stand
  // er als Pause auf der Uhr, und weil die 5 Minuten im Block vorkommen, fehlte scheinbar nichts.
  for (const [i, m] of mengen.entries()) {
    const p = mengen[i - 1];
    if (!p?.n || p.n[0] < 2 || p.frei || m.n || m.frei || m.pause || m.gesamt || m.kopf || m.innen || m.rand || m.lage === "beginn" || m.lage === "ende" || m.art !== p.art || Math.abs(m.w[0] - p.w[0]) > 0.02) continue;
    const zw = geebnet(detail).slice(p.bis, m.ab);
    if (/[.;!?](?:\s|$)|\([^)]*$/.test(zw) || !NEUER_TEIL.test(zw)) continue;
    const seine = ablauf.filter((x) => trifft(x, p) && x.typ === "interval").length;
    const wiederholt = bloecke.filter((b) => b.kinder.some((k) => k.typ === "interval" && trifft(k, p))).reduce((a, b) => a + b.mal, 0);
    if (vorkommen(m) <= (wiederholt || Math.min(seine, p.n[1] * (p.serien?.[1] ?? 1)))) offen.push(`${mengeText(m)} neben ${mengeText(p)}`);
  }
  // «8×2 Min … / 1 Min …», «3 Runden: 5 Min …, 3 Min …»: beides in jeder Wiederholung, nicht das eine danach.
  // «Serie 1: 8×40/20 s …. Serie 2: 8×40/20 s …»: zweimal dieselbe, zusammen sechzehnmal.
  const gleiche = (g: Gruppe) => formen.gruppen.filter((h) => h.teile.length === g.teile.length && h.teile.every((x, k) => x.art === g.teile[k].art && Math.abs(x.w[0] - g.teile[k].w[0]) < 0.02 && Math.abs(x.w[1] - g.teile[k].w[1]) < 0.02));
  const gruppeOk = (g: Gruppe) => {
    const alle = gleiche(g);
    const soll = (alle.length ? alle : [g]).map((h) => mal(h.n, h.teile[0].serien)).reduce<Spanne>((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]);
    // «4×30 s hart / 3 Min bei 120 W, danach 4×30 s schnell, dazwischen je 3 Min»: der zweite Block sieht gleich aus.
    for (const m of mengen) if (m.n && !m.frei && m.art === g.teile[0].art && Math.abs(m.w[0] - g.teile[0].w[0]) < 0.02 && !formen.gruppen.some((h) => h.teile.includes(m))) soll[1] += mal(m.n, m.serien)[1];
    return inSpanne(wieOft(g.teile), soll) || inSpanne(wieOft(g.teile, ohnePausen), soll);
  };
  const genauGeplant = !!opts.durationMin && Math.abs(opts.gesamtMin - opts.durationMin) <= Math.max(5, opts.durationMin * 0.08);
  for (const g of formen.gruppen) {
    if (g.teile[0].frei || (g.teile[0].n && !gedeckt.has(g.teile[0]))) continue;
    // «6 Runden: 2 Min laufen, 2 Min gehen, zum Schluss 5 Min gehen»: so lange ist es der Ausklang, auch ohne geplante Dauer.
    const ausklang = !opts.durationMin && g.teile.at(-1)!.eigen === "leicht" && g.teile.at(-1)!.w[0] >= 5;
    if (g.oder ? (genauGeplant || ausklang) && [g.teile, ...g.oder].some((teile) => gruppeOk({ n: g.n, teile })) : gruppeOk(g)) continue;
    fehlt.push(gruppeText(g.n, g.teile));
  }
  // «3 Blöcke: 10 Min …, 8 Min …, 6 Min …»: jeder ein eigener Schritt, in dieser Folge.
  const einzeln = (teile: Menge[], liste: Flach[]) => liste.some((_, p) => teile.every((m, k) => istTeil(liste[p + k], m, k === 0)) && new Set(teile.map((_, k) => liste[p + k].nr)).size === teile.length);
  for (const { teile, n, eher } of formen.folgen) {
    // Dreimal 10 Min und danach 8 und 6 Min ist auch eine Folge 10, 8, 6: jeder darf nur so oft vorkommen, wie er dasteht.
    const gleichLang = (m: Menge) => teile.some((x) => x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02);
    const genannt = mengen.filter((m) => !m.pause && !m.frei && gleichLang(m)).reduce((a, m) => a + (m.n?.[1] ?? 1) * (m.serien?.[1] ?? 1), 0);
    const ok = (einzeln(teile, ablauf) || einzeln(teile, ablauf.filter((x) => x.typ === "interval"))) && ablauf.filter((x) => x.typ === "interval" && teile.some((m) => trifft(x, m))).length <= genannt;
    // Koennten es auch Runden sein, sagt es die geplante Dauer.
    if ((ok && (eher || !n || genauGeplant)) || (n && genauGeplant && wieOft(teile) === n)) continue;
    fehlt.push(`${teile.map((m) => massText(m.art, m.w)).join(", ")} der Reihe nach`);
  }

  // Jede einzelne Menge: ein Schritt, ein Lauf zusammenhaengender Schritte, das Ganze oder die Arbeit.
  const summen: { von: number; bis: number; min: number }[] = [];
  // Eine Steigerung ueber 60 m dauert eine Viertelminute: darum bleibt «15 Min einlaufen mit 3 Steigerungen» messbar.
  const zeitVon = (s: WatchSingleStep) => (massVon(s).art === "zeit" ? massVon(s).mass : massVon(s).mass <= 120 ? massVon(s).mass / 250 : NaN);
  const jeSchritt = steps.map((s) => (s.kind === "repeat" ? s.iterations * s.steps.reduce((a, k) => a + zeitVon(k), 0) : zeitVon(s)));
  for (let a = 0; a < steps.length; a++) {
    let min = 0;
    for (let b = a; b < steps.length; b++) {
      min += jeSchritt[b];
      if (Number.isNaN(min)) break;
      if (b > a || steps[a].kind === "repeat") summen.push({ von: a, bis: b, min });
    }
  }
  // «12 km locker, ab km 9 schneller»: 9 und 3 Kilometer sind die zwölf.
  const meterJeSchritt = steps.map((s) => (s.kind === "repeat" ? s.steps : [s]).reduce((a, k) => a + (massVon(k).art === "strecke" ? massVon(k).mass : NaN), 0) * (s.kind === "repeat" ? s.iterations : 1));
  const summenMeter = steps.flatMap((_, a) => steps.slice(a + 1).map((_, x) => ({ von: a, bis: a + 1 + x, meter: meterJeSchritt.slice(a, a + 2 + x).reduce((s, y) => s + y, 0) }))).filter((s) => !Number.isNaN(s.meter));
  /** Mehrere Schritte zusammen sind das Einlaufen, das Auslaufen oder ein Teil dazwischen, nicht alles durcheinander. */
  const rahmen = (i: number, typ: string): boolean => steps[i].kind === "single" && (steps[i] as Extract<WatchStep, { kind: "single" }>).stepType === typ;
  const amPlatz = (s: { von: number; bis: number }, m: Menge): boolean =>
    m.lage === "beginn" ? s.von === 0 : m.lage === "ende" ? s.bis === ausdauerBis - 1 : !rahmen(s.von, "warmup") && !rahmen(s.bis, "cooldown");
  const arbeit = bloecke.reduce((a, b) => a + b.mal * b.kinder.filter((k) => k.typ === "interval" && k.art === "zeit").reduce((x, k) => x + k.mass, 0), 0);
  const einzelArbeit = (hart: boolean) => f.filter((x) => x.block == null && x.typ === "interval" && x.art === "zeit" && !(hart && x.locker)).reduce((a, x) => a + x.mass, 0);
  /** Aus Lockerem setzt sich nie etwas Hartes zusammen. */
  const ohneLockeres = (s: { von: number; bis: number }) => !f.some((x) => x.locker && x.block == null && x.nr >= s.von && x.nr <= s.bis);
  // Strecken sind geschaetzt: beim Schwimmen liegt die Summe leicht ein Viertel daneben.
  const spiel = f.some((x) => x.art === "strecke") ? 0.3 : 0.12;
  const etwa = (min: number, w: Spanne) => passt(min, w, spiel) || Math.abs(min - (w[0] + w[1]) / 2) <= 4;
  /** Laut Plan dauert die Einheit klar laenger als das. */
  const nurEinTeil = (w: Spanne) => !!opts.durationMin && opts.durationMin > w[1] * 1.25 && opts.durationMin > w[1] + 5;
  // «10 Min einlaufen, 25 Min locker, am Ende 8 Min …»: ohne die 25 Minuten dauert es zufaellig 23, und die 25 galten als
  // das Ganze (gefunden am 30.12.2026 mit absichtlich verfaelschten Einheiten).
  // «15 Min einfahren …. 25 Min am See. 10 Min ausfahren»: was zwischen Anfang und Schluss steht, ist nie die ganze Einheit.
  const anfang = mengen.find((x) => x.lage === "beginn" && !x.n && !x.frei);
  const schluss = mengen.findLast((x) => x.lage === "ende" && !x.n && !x.frei);
  const dazwischen = (m: Menge) => !!anfang && !!schluss && anfang.bis <= m.ab && m.bis <= schluss.ab;
  const ganzes = (m: Menge) => (m.gesamt || m.kopf ? etwa(opts.gesamtMin, m.w) : !nurEinTeil(m.w) && !dazwischen(m) && (etwa(opts.gesamtMin, m.w) || Math.abs(opts.gesamtMin - m.w[0]) <= 5));
  // «… auslaufen, bis 50 Min voll sind»: dann muessen es auch 50 sein.
  // Bei «die restlichen Meter bis 1500 m» sind es die Meter, wenn die ganze Einheit in Metern dasteht.
  const meter = f.some((x) => x.typ === "interval" && x.art === "zeit") ? null : f.filter((x) => x.art === "strecke").reduce((a, x) => a + x.mal * x.mass, 0);
  for (const m of mengen.filter((x) => x.voll)) {
    const da = m.art === "strecke" ? meter : opts.gesamtMin;
    // «Dann 20 Min Fahrtspiel: …, bis die 20 Min voll sind» meint diesen Teil.
    if (mengen.some((x) => x.ab < m.ab && !x.n && !x.frei && !x.gesamt && !x.kopf && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02)) continue;
    if (da != null && !passt(da, m.w, m.art === "zeit" && spiel > 0.2 ? spiel : 0.05) && (m.art === "strecke" || Math.abs(da - m.w[0]) > 3)) fehlt.push(`${massText(m.art, m.w)} insgesamt`);
  }
  /** «35 Min locker, danach 6×20 s mit 1 Min Trab»: die 35 Minuten sind vorbei, wenn der Block beginnt. */
  const kommtDanach = (m: Menge): Set<number> => {
    const [q, r] = mengen.slice(mengen.indexOf(m) + 1);
    // «Eine halbe Stunde locker, danach 15 Min zügig, zum Schluss 15 Min locker»: 15 und 15 sind nicht die halbe Stunde.
    if (q && !q.n && q.danach && !q.frei && !q.pause && q.lage !== "ende") {
      const seine = steps.flatMap((s, k) => (s.kind === "single" && trifft(massVon(s), q) ? [k] : []));
      if (seine.length) return new Set(seine);
    }
    if (!q?.n || !q.danach || q.frei || !r || r.n || r.frei || r.danach || r.lage === "ende" || !(r.pause || r.eigen === "leicht")) return new Set();
    return new Set(bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, q))).map((b) => b.i));
  };
  for (const m of mengen.filter((x) => !x.n && !formen.huellen.some((h) => h.ganz === x) && !formen.enden.some((e) => e.m === x))) {
    const spaeter = m.gesamt || m.kopf || m.pause ? new Set<number>() : kommtDanach(m);
    const ohneSpaeteres = (s: { von: number; bis: number }) => ![...spaeter].some((i) => i >= s.von && i <= s.bis);
    // «Trabpause 2 Min»: ein eigener Laufschritt ueber 2 Minuten ist keine Pause.
    // «5 Min Schwelle, 4 Min Pause, 4 Min Schwelle»: ohne Block darf es ein lockerer Schritt sein, die Belastung nie.
    // «8×50 m zügig, dazwischen je 50 m locker»: im Block darf es auch ein lockerer Teil sein.
    const erholt = (x: Flach) => x.typ === "recovery" || x.typ === "rest" || (x.typ === "interval" && x.locker && (x.block != null || !bloecke.length));
    const nurPause = m.pause && f.some((x) => x.block != null || x.typ === "recovery" || x.typ === "rest");
    const alsSchritt = f.some((x) => x.art === m.art && passt(x.mass, m.w) && (!nurPause || erholt(x)) && !(m.hart && x.locker) && !(m.eigen === "hart" && (x.typ === "recovery" || x.typ === "rest"))) || (!nurPause && bloecke.some((b) => belastungen(b.kinder).some((k) => k.art === m.art && passt(k.mass, m.w))));
    // «10 Min abwechselnd 1 Min hart und 1 Min locker. 10 Min auslaufen»: die zehn Minuten im Wechsel sind nicht das Auslaufen.
    const nebenHuelle = (m.lage === "ende" || m.lage === "beginn") && formen.huellen.some((h) => h.ganz !== m && h.ganz.art === m.art && Math.abs(h.ganz.w[0] - m.w[0]) < 0.02);
    const alsSumme = !nurPause && m.art === "zeit" && (summen.some((s) => amPlatz(s, m) && passt(s.min, m.w, 0.04) && ohneSpaeteres(s) && (!m.hart || ohneLockeres(s)) && !nebenHuelle) || (!spaeter.size && ganzes(m)) || (m.eigen !== "leicht" && m.lage === "fordernd" && [arbeit, arbeit + einzelArbeit(m.hart)].some((min) => passt(min, m.w, 0.06))));
    const alsStrecke = !nurPause && m.art === "strecke" && summenMeter.some((s) => amPlatz(s, m) && passt(s.meter, m.w, 0.01) && ohneSpaeteres(s) && (!m.hart || ohneLockeres(s)));
    if (alsSchritt || alsSumme || alsStrecke) gedeckt.add(m);
    else if (stehtAmSchritt(m) || istDieDauer(m) || istSumme(m)) continue;
    // «… 10 Min auslaufen. Danach 15 Min gehen», und die geplante Dauer geht ohne die 15 Minuten auf.
    else if (m.rand === "vielleicht" && genauGeplant) continue;
    else if (!m.frei && !streckeGeschaetzt(m, f, opts, geebnet(detail).slice(Math.max(0, m.ab - 60), m.ab), !!anfang && anfang.bis <= m.ab)) (m.rolle || (m.art === "strecke" && m.w[1] >= 1000) ? offen : unklar).push(mengeText(m));
  }

  // «10 Min einlaufen, …, 10 Min zügig, 10 Min auslaufen»: drei Teile mit derselben Zahl brauchen drei Schritte.
  // Auch ein Wort oder ein Zielwert dahinter macht aus der Zahl einen Teil: «10 Min mittel (4:26–4:38/km)», «3 Min bei 100 U/min».
  const inForm = (m: Menge) => formen.huellen.some((h) => h.teile.includes(m)) || [...formen.gruppen, ...formen.folgen].some((g) => g.teile.includes(m));
  // «In jedem 5-Min-Block», «in den 10 Min», «die 5, 4 und 3 Min bei 4:10/km»: davon war schon die Rede.
  const nurErwaehnt = (m: Menge) => /^-[a-z]/.test(geebnet(detail).slice(m.bis)) || /(?<![a-z])(?:jede[nmrs]?|diese[nmrs]?|der|die|den|des|dem|beide[nr]?|allen?|pro|deine[nr]?)\s+(?:\d+(?:[.,]\d+)?\s*(?:m|km|min|s|sek)?\s*(?:,|\/|und|oder|bis|-)\s*)*$/.test(geebnet(detail).slice(Math.max(0, m.ab - 40), m.ab));
  const teile = mengen.filter((m) => !m.n && !m.frei && !m.pause && (m.rolle || m.eigen || inForm(m)) && m.rand == null && !istDieDauer(m) && !nurErwaehnt(m) && !formen.huellen.some((h) => h.ganz === m));
  // Bis zum 30.12.2026 zaehlte nur, ob sie verschieden sind (Anfang, Mitte, Ende). «10 Min locker, 10 Min zügig, 10 Min hart»
  // ging auch mit zwei Schritten durch.
  for (const m of teile.filter((x) => gedeckt.has(x))) {
    const gleiche = teile.filter((x) => x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02 && Math.abs(x.w[1] - m.w[1]) < 0.02);
    const schritte = f.filter((x) => x.art === m.art && passt(x.mass, m.w)).length + summen.filter((s) => s.bis > s.von && passt(s.min, m.w, 0.04) && f.some((x) => x.typ === "interval" && x.nr >= s.von && x.nr <= s.bis)).length;
    if (gleiche.length > 1 && gleiche[0] === m && schritte < gleiche.length && !offen.includes(mengeText(m))) offen.push(gleiche.length > 2 ? `${gleiche.length}-mal ${mengeText(m)}` : `${mengeText(m)} zweimal`);
    // «4×(2 Min …, 5 Min …). Zum Schluss 5 Min locker»: die 5 Minuten im Block sind schon vergeben.
    const imBlock = mengen.some((x) => x.n && !x.frei && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02 && Math.abs(x.w[1] - m.w[1]) < 0.02);
    const da = f.filter((x) => x.art === m.art && passt(x.mass, m.w));
    const eigene = da.length > 1 || da.some((x) => x.block == null || x.typ !== "interval");
    if (gleiche.length === 1 && imBlock && !eigene && !summen.some((s) => amPlatz(s, m) && passt(s.min, m.w, 0.04))) offen.push(mengeText(m));
  }
  // «4×200 m mit 30 s Pause. Danach 8×25 m mit 30 s Pause»: zwei Pausen, auch wenn sie gleich lang sind.
  // Wird derselbe Block zweimal beschrieben, einmal als Ueberschrift und einmal genau, ist es dieselbe Pause.
  const blockVor = (m: Menge) => mengen.findLast((x) => x.n && !x.frei && x.ab < m.ab);
  const kennung = (m: Menge) => JSON.stringify([blockVor(m)?.n, blockVor(m)?.art, blockVor(m)?.w]);
  for (const m of mengen.filter((x) => x.pause && !x.frei && !x.n && gedeckt.has(x))) {
    const alle = mengen.filter((x) => x.pause && !x.frei && !x.n && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02 && Math.abs(x.w[1] - m.w[1]) < 0.02);
    const gleiche = alle.filter((x, k) => alle.findIndex((y) => kennung(y) === kennung(x)) === k);
    const schritte = f.filter((x) => x.art === m.art && passt(x.mass, m.w) && (x.typ === "recovery" || x.typ === "rest" || x.locker)).length;
    if (gleiche.length > 1 && gleiche[0] === m && schritte < gleiche.length) offen.push(gleiche.length > 2 ? `${gleiche.length}-mal ${mengeText(m)} Pause` : `${mengeText(m)} Pause zweimal`);
  }
  // «40 Min locker, darin 10 Min zügig»: liegen die 40 Minuten am Stueck auf der Uhr, stehen die 10 daneben statt darin.
  for (const [i, m] of mengen.entries()) {
    const jeMal = m.w[1] * (m.n?.[1] ?? 1) * (m.serien?.[1] ?? 1);
    // «24 Min Fahrtspiel: 2 Min hart, 1 Min locker»: ohne ein Wort wie «darin» sagt es die Stelle im Satz.
    const haengt = m.innen ? null : haengtAn(mengen, i, geebnet(detail));
    if (haengt) {
      const ganz = mengen[i - 1];
      const [typ, kurz] = [ganz.lage === "beginn" ? "warmup" : ganz.lage === "ende" ? "cooldown" : "interval", m.art === "zeit" && jeMal < 5 && jeMal < ganz.w[0] * 0.15];
      // Drei Steigerungen fallen nicht auf. Hinter «mit» sagt die geplante Dauer, ob der Teil dazukommt: reicht sie für alles?
      const genannt = mengen.reduce((a, x) => a + (x.art !== "zeit" || x.frei || x.pause || x.gesamt || x.kopf ? 0 : x.w[0] * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1)), 0);
      const dazu = !opts.durationMin || m.art !== "zeit" || opts.durationMin >= genannt - 1;
      if ((m.n && kurz) || (haengt === "mit" && (m.eigen === "leicht" || dazu))) continue;
      const ganze = steps.filter((s) => s.kind === "single" && s.stepType === typ && trifft(massVon(s), ganz) && !geebnet(s.description ?? "").includes(m.roh.replace(/\.$/, "")));
      if (ganze.length > mengen.filter((x) => x !== ganz && !x.n && !x.frei && ebenso(x, ganz)).length) amStueck.push(`${mengeText(ganz)} am Stück`);
      continue;
    }
    if (!m.innen || m.frei) continue;
    // Der Teil direkt davor. In «4×5 Min …, darin je 3×30 s» ist es ein Block, und den prueft die Huelle.
    const traeger = mengen.slice(0, i).findLast((x) => !x.frei && !x.pause && x.art === m.art);
    if (!traeger || traeger.n || !traeger.rolle || traeger.lage === "ende" || traeger.w[0] <= jeMal) continue;
    // «10 Min einlaufen. In der Mitte 3×3 Min hart» meint die Mitte der Einheit. «10 Min einlaufen, darin 3 Steigerungen
    // à 20 s»: eine Minute mehr oder weniger faellt nicht auf.
    const vorn = traeger.lage === "beginn";
    if (vorn && (m.innen !== "darin" || (m.art === "zeit" && jeMal < 5 && jeMal < traeger.w[0] * 0.15))) continue;
    if (steps.some((s) => s.kind === "single" && s.stepType === (vorn ? "warmup" : "interval") && massVon(s).art === traeger.art && passt(massVon(s).mass, traeger.w))) amStueck.push(`${mengeText(traeger)} am Stück`);
  }
  const lautDauer = opts.durationMin && !amStueck.length ? liegtLautDauerDarin(mengen, geebnet(detail), opts.gesamtMin - opts.durationMin) : null;
  if (lautDauer && steps.some((s) => s.kind === "single" && s.stepType === "interval" && trifft(massVon(s), lautDauer))) amStueck.push(`${mengeText(lautDauer)} am Stück`);

  // «3 Min bei 90 U/min, 3 Min bei 100 U/min, 3 Min bei 110 U/min»: am 29.12.2026 trug jeder der drei Schritte 90. Die
  // Trittfrequenz ist auf der Uhr ein Ziel wie die Watt, und hier fehlte die zweite Lesung.
  const falscherTakt: string[] = [];
  const takte = kadenzStellen(geebnet(detail), opts.sport === "running" ? "lauf" : opts.sport === "cycling" ? "rad" : null).filter((k) => !k.grenze);
  for (const [i, m] of takte.length ? mengen.entries() : []) {
    if (m.frei || m.pause) continue;
    const hinten = /^(?:(?![.;!?]\s)[^\n])*/.exec(geebnet(detail).slice(m.bis, mengen[i + 1]?.ab))![0].length;
    const seine = takte.filter((k) => k.von >= m.bis && k.bis <= m.bis + hinten + 1);
    if (seine.length !== 1) continue;
    const [u, o] = seine[0].band;
    const da = steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).filter((s) => trifft(massVon(s), m)).flatMap((s) => kadenzSpannen(s.description ?? ""));
    if (da.length && !da.some(([a, b]) => a <= o + 2 && b >= u - 2)) falscherTakt.push(`${mengeText(m)} mit ${da[0][0] === da[0][1] ? da[0][0] : da[0].join("–")} statt ${u === o ? u : `${u}–${o}`} ${seine[0].familie === "lauf" ? "Schritten" : "Umdrehungen"} pro Minute`);
  }

  // «Am Ende 10 Min zügig»: nicht nur die Zahl, auch der Platz.
  const verschoben: string[] = [];
  const nennt = (liste: Menge[], x: number) => liste.some((y) => y.art === "zeit" && !y.frei && (y.n ? steps[x].kind === "repeat" : passt(jeSchritt[x], y.w)));
  /**
   * Minuten bis zum Schritt `k`, gezaehlt ab dem letzten Teil, den der Text nennt. «Nach 5 Min locker 4×30 s» kann ab dem
   * Teil davor zaehlen. Steht davor aber etwas, das niemand genannt hat, liegt die Stelle spaeter: aus «50 Min locker. Nach
   * 20 Min Laufen 8×30 s» wurden 9 Minuten, dann 20, dann der Block (Gespraechsprobe vom 29.12.2026).
   */
  const seitGenanntem = (liste: Menge[], k: number): number => {
    let min = 0;
    for (let x = k - 1; x >= 0 && (x === k - 1 || !nennt(liste, x)); x--) min += jeSchritt[x];
    return min;
  };
  for (const [i, m] of mengen.entries()) {
    // Eine Strecke dazwischen ist nur geschaetzt: dann laesst sich der Platz nicht messen.
    if (!m.platz || jeSchritt.some(Number.isNaN)) continue;
    const alle = steps.flatMap((s, k) => (s.kind === "repeat" ? !m.frei && belastungen(f.filter((x) => x.block === k)).some((x) => trifft(x, m)) : s.stepType === "interval" && trifft(massVon(s), m)) ? [k] : []);
    // «30 Min locker | 15 Min Schwelle | 15 Min locker»: die zweiten 15 Minuten sind nicht der gesuchte Teil.
    // «5 Min hart …. Test: 20 Min, die letzten 5 Min alles geben»: die 5 Minuten auf der Uhr sind die anderen.
    if (m.frei && alle.length <= mengen.filter((x) => x !== m && !x.frei && !x.n && !x.pause && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02).length) continue;
    const harte = alle.filter((k) => steps[k].kind === "repeat" || !nurLocker(steps[k].description));
    const stellen = harte.length ? harte : alle;
    const lage = (k: number): Lage => {
      const min = (liste: number[]) => liste.reduce((a, x) => a + jeSchritt[x], 0);
      const [davor, danach] = [steps.map((_, x) => x).slice(0, k), steps.map((_, x) => x).slice(k + 1, Math.max(k + 1, ausdauerBis))];
      // «… am Ende 4×20 s, danach locker auslaufen»: genannt, auch ohne Zahl.
      const klingtAus = DANACH_LOCKER.test(geebnet(detail).slice(m.bis));
      return {
        davor: min(davor),
        einlaufen: min(davor.filter((x) => rahmen(x, "warmup"))),
        davorUngenannt: min(davor.filter((x) => !nennt(mengen.slice(0, i), x))),
        seitGenanntem: seitGenanntem(mengen.slice(0, i), k),
        danach: min(danach),
        // Was der Text davor nennt, klingt nicht aus: «40 Min ruhig. Die letzten 20 Min zügig. 5 Min auslaufen».
        danachUngenannt: min(danach.filter((x) => !nennt(mengen.slice(i + 1), x) && (klingtAus ? !rahmen(x, "cooldown") && nennt(mengen.slice(0, i), x) : !(rahmen(x, "cooldown") && mengen.some((y) => y.lage === "ende" && !y.frei))))),
      };
    };
    // «Am Ende 5×20 s Antritte, nach 55 Min Grundlage»: nennt derselbe Satz auch die Minute, ist sie genauer.
    const sagtMinute = [...`${geebnet(detail).slice(0, m.ab).split(/[.!?;]\s|\n/).at(-1)}${geebnet(detail).slice(m.ab, m.satzBis)}`.matchAll(ZEITPUNKT)].filter((x) => (x[1] || x[4]) && Number(x[2]) >= 5);
    const zurMinute = (k: number) => sagtMinute.some((x) => lage(k).davor >= Number(x[2]) - 2.5 && lage(k).davor <= Number(x[3] ?? x[2]) + 2.5);
    if (stellen.length && !stellen.some((k) => liegtDort(m.platz!, lage(k), jeSchritt[k]) || zurMinute(k))) verschoben.push(`${mengeText(m)} (${m.platz.wort})`);
  }

  // «60 Min locker mit 3×5 Min zügig»: niemand beginnt hart und läuft danach locker, ausser der Text sagt es in dieser
  // Reihenfolge. Nennt er vor dem harten Teil etwas anderes und den lockeren Teil nicht dahinter, fehlt das Einlaufen.
  const istRuhig = (s: WatchStep): s is WatchSingleStep => s.kind !== "repeat" && s.stepType !== "cooldown" && nurLocker(s.description) && zeitVon(s) >= 5;
  const zuerst = f.filter((x) => x.nr === 0 && x.typ === "interval" && !nurLocker(x.text));
  const ersterHarter = zuerst.length ? mengen.findIndex((m) => !m.pause && !m.gesamt && belastungen(zuerst).some((x) => trifft(x, m))) : -1;
  const ruhigDanach = steps.slice(1).filter(istRuhig).map((s) => ({ davor: mengen.slice(0, ersterHarter).some((m) => !m.gesamt && trifft(massVon(s), m)), dahinter: mengen.slice(ersterHarter + 1).some((m) => !m.pause && trifft(massVon(s), m)) }));
  if (ersterHarter > 0 && ruhigDanach.length && (ruhigDanach.some((s) => s.davor && !s.dahinter) || !ruhigDanach.some((s) => s.dahinter))) verschoben.push(`${mengeText(mengen[ersterHarter])} (ohne Einlaufen)`);

  // «40 Min ruhig. Die letzten 20 Min zügig»: ob die 20 in den 40 stecken, sagt nur die geplante Dauer. Passt sie klar
  // besser zum anderen, ist der Text falsch gelesen. «3×10 Min, die letzten 2 Min schneller» stecken immer darin.
  for (const [i, m] of mengen.entries()) {
    if (!m.frei || m.n || m.pause || m.gesamt || !STUECK_VOM_GANZEN.test(geebnet(detail).slice(Math.max(0, m.ab - 24), m.ab))) continue;
    const traeger = mengen.slice(0, i).findLast((x) => !x.frei && !x.pause && x.art === m.art && x.w[0] > m.w[1] && x.lage !== "beginn");
    const eigener = f.filter((x) => x.typ === "interval" && trifft(x, m));
    if (!traeger || !eigener.length || mengen.some((x) => x !== m && !x.frei && !x.pause && x.art === m.art && Math.abs(x.w[0] - m.w[0]) < 0.02)) continue;
    const ganz = f.filter((x) => x.typ === "interval" && x.art === traeger.art && passt(x.mass, traeger.w));
    if (traeger.n) {
      if (ganz.some((g) => g.block != null && eigener.some((x) => x.block === g.block || (x.block == null && x.nr === g.nr + 1)))) verschoben.push(`${mengeText(m)} (in ${mengeText(traeger)})`);
      continue;
    }
    if (!opts.durationMin || m.art !== "zeit") continue;
    const daneben = Math.abs(opts.gesamtMin - opts.durationMin);
    const anders = Math.abs(opts.gesamtMin + (ganz.length ? -m.w[0] : m.w[0]) - opts.durationMin);
    if (daneben > Math.max(5, opts.durationMin * 0.08) && anders < daneben - 2) verschoben.push(`${mengeText(m)} (${ganz.length ? "in" : "nach"} ${mengeText(traeger)})`);
  }

  // «40 Min ruhig. Die letzten 20 Min zügig»: ob sie in den 40 stecken, sagt die Dauer. Ganz fehlen duerfen sie nie.
  const satzVon = (ab: number, bis: number) => `${geebnet(detail).slice(0, ab).split(/[.!?;]\s|\n/).at(-1)}${geebnet(detail).slice(ab, bis)}`;
  for (const m of mengen) {
    // «6×100 m, die letzten 20 Meter am schnellsten» sagt, wie die Wiederholung läuft.
    if (!m.frei || m.n || m.pause || m.gesamt || m.voll || istKurz(m.art, m.w[1]) || !(m.hart || m.eigen === "hart") || !STUECK_VOM_GANZEN.test(geebnet(detail).slice(Math.max(0, m.ab - 24), m.ab))) continue;
    const satz = satzVon(m.ab, m.satzBis);
    // «Die letzten 500 m zügig auslaufen lassen» raet, wie es ausklingt.
    if (BEDINGT.test(satz) || ERLAUBT.test(satz) || /(?<![a-z])lassen(?![a-z])/.test(satz) || stehtAmSchritt(m) || f.some((x) => x.typ === "interval" && trifft(x, m))) continue;
    offen.push(`die ${/(?<![a-z])ersten?\s*\S*\s*$/.test(geebnet(detail).slice(Math.max(0, m.ab - 24), m.ab)) ? "ersten" : "letzten"} ${mengeText(m)}`);
  }
  // «15 Min einlaufen mit 3 Steigerungen»: wie lang sie sind, laesst der Text offen, wie viele es sind, nicht.
  for (const x of geebnet(detail).matchAll(OHNE_LAENGE)) {
    const n: Spanne = [zahl(x[1]), zahl(x[2] ?? x[1])];
    if (!KURZES.test(x[0]) || mengen.some((m) => x.index + x[0].length > m.ab && x.index < m.bis) || DAVON_WELCHE.test(geebnet(detail).slice(Math.max(0, x.index - 24), x.index))) continue;
    const satz = satzVon(x.index, x.index + x[0].length + 40);
    if (BEDINGT.test(satz) || ERLAUBT.test(satz) || FREI_SATZ.test(satz) || amSchritt.includes(x[0].trim())) continue;
    const kurz = (k: Flach) => k.typ === "interval" && (k.art === "zeit" ? k.mass <= 1.01 : k.mass <= 250);
    const da = [...bloecke.filter((b) => b.kinder.some(kurz)).flatMap((b) => [b.mal, b.kinder.filter(kurz).length]), f.filter((k) => k.block == null && kurz(k)).length];
    const wort = x[0].trim().replace(/[a-z]+$/, (w) => w[0].toUpperCase() + w.slice(1));
    if (!da.some((k) => inSpanne(k, n))) {
      fehlt.push(wort);
      continue;
    }
    const folgt = mengen.find((m) => m.n && !m.frei && m.ab > x.index);
    const [ihre, seine] = [bloecke.filter((b) => b.kinder.some(kurz) && inSpanne(b.mal, n)).map((b) => b.i), folgt ? bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, folgt))).map((b) => b.i) : []];
    if (folgt && ihre.length && seine.length && !NACH_HINTEN.test(satz) && ihre.every((k) => k > Math.max(...seine))) verschoben.push(`${wort} (vor ${mengeText(folgt)})`);
  }

  // D: «Danach 5×4 Min zügig. Die restliche Zeit ruhig laufen»: hinter dem Block kommt noch etwas.
  const letzterBlock = mengen.findLast((m) => m.n && !m.frei);
  // «Am Ende 3×3 Min hart. Rest locker»: dann liegt der Rest davor.
  const rest = letzterBlock && !/^(?:ende|gegenEnde|spaet)$/.test(letzterBlock.platz?.art ?? "") ? RESTLICHE_ZEIT.exec(geebnet(detail).slice(letzterBlock.bis)) : null;
  // Ist die geplante Dauer mit dem Block schon voll, bleibt keine: «20 Min: 5 Min locker, 10×30 s mit 1 Min Pause. Rest locker».
  // Steckt die restliche Zeit im Einlaufen («40 Min einlaufen»), ist sie nicht aufgebraucht, sondern am falschen Ort.
  const davorGenannt = steps.slice(0, -1).every((s) => s.kind === "repeat" || mengen.some((m) => !m.gesamt && !m.kopf && trifft(massVon(s), m)));
  const nochZeit = !opts.durationMin || opts.gesamtMin < opts.durationMin - 1 || !davorGenannt;
  // «60 Min Lauf. 6×20 s Steigerungen, Rest locker»: wo die Steigerungen liegen, sagt niemand. Der Rest darf davor sein.
  const nurAntritte = !!letzterBlock && istKurz(letzterBlock.art, letzterBlock.w[1]) && /steiger|antritt|sprint|strides/.test(geebnet(detail).slice(letzterBlock.ab, letzterBlock.bis + 30)) && !!opts.durationMin && opts.gesamtMin >= opts.durationMin - 1;
  if (rest && nochZeit && !nurAntritte && steps[steps.length - 1]?.kind === "repeat" && !BEDINGT.test(rest[0])) offen.push("die restliche Zeit danach");

  // «Nach 15 Min Einrollen 5 Sprints einbauen»: an dieser Stelle muss etwas beginnen, wie auch immer der Satz weitergeht.
  // Bis zum 29.12.2026 lagen die Sprints am Schluss, und keine Seite sah es: beide hatten die Zahl vor «Sprints» verpasst.
  const ganzerText = geebnet(detail);
  const beginnt = steps.map((_, k) => jeSchritt.slice(0, k).reduce((a, x) => a + x, 0)).slice(1);
  if (!jeSchritt.some(Number.isNaN) && new Set(f.map((x) => x.kraft)).size < 2)
    for (const x of ganzerText.matchAll(ZEITPUNKT)) {
      const [a, b] = [Number(x[2]), Number(x[3] ?? x[2])];
      const dahinter = /^(?:(?![.;!?]\s)[^\n])*/.exec(ganzerText.slice(x.index + x[0].length))![0];
      const satz = (ganzerText.slice(0, x.index).split(/[.;!?]\s|\n/).at(-1) ?? "") + x[0] + dahinter;
      if ((!x[1] && !x[4]) || a < 5 || (ZEITPUNKT_IM_BLOCK.test(dahinter) && mengen.some((m) => m.n && m.ab < x.index)) || BEDINGT.test(satz) || ERLAUBT.test(satz) || FREI_SATZ.test(satz.split(/[,:()]/).find((s) => s.includes(x[0])) ?? satz)) continue;
      const folgt = bejaht(dahinter);
      if (!mengen.some((m) => !m.frei && !m.pause && m.ab >= x.index && m.bis <= x.index + x[0].length + dahinter.length) && !STUECK_WORT.test(folgt) && !FORDERND.test(folgt)) continue;
      const teil = mengen.find((m) => !m.frei && !m.pause && m.ab >= x.index && m.bis <= x.index + x[0].length + dahinter.length);
      const fordert = !!teil && (!!teil.n || teil.hart || teil.eigen === "hart");
      const trifftZu = beginnt.some((von, k) => (!fordert || steps[k + 1].kind === "repeat" || !nurLocker((steps[k + 1] as WatchSingleStep).description)) && [von, von - steps.slice(0, k + 1).reduce((s, _, i) => s + (rahmen(i, "warmup") ? jeSchritt[i] : 0), 0), seitGenanntem(mengen, k + 1)].some((min) => min >= a - 2.5 && min <= b + 2.5));
      if (!trifftZu && !(teil && verschoben.some((v) => v.startsWith(`${mengeText(teil)} (`)))) verschoben.push(`${teil ? mengeText(teil) : "das Stück"} (nach ${a === b ? a : `${a}–${b}`} Min)`);
    }

  // «10 Min einlaufen» steht am Anfang, «10 Min auslaufen» am Ende, davor oder dahinter hoechstens noch etwas vom Gleichen.
  // Im Koppeltraining hat jeder Teil seinen eigenen Anfang.
  const einSport = new Set(steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).flatMap((s) => s.sport ?? [])).size < 2;
  for (const m of einSport ? mengen : []) {
    if ((m.lage !== "beginn" && m.lage !== "ende") || m.n || m.frei || m.rand || !gedeckt.has(m) || formen.enden.some((e) => e.m === m)) continue;
    const typ = m.lage === "beginn" ? "warmup" : "cooldown";
    const vomRand = m.lage === "beginn" ? steps.map((_, k) => k) : steps.slice(0, ausdauerBis).map((_, k) => ausdauerBis - 1 - k);
    // Der erste Schritt, oder einer hinter lauter Einlaufen: «Zuerst 5 Min gehen. 10 Min einlaufen».
    // «Einrollen: 15 Min, 1-2-3-2-1 Min hart»: bis zum 30.12.2026 standen auch die 15 Minuten hart auf der Uhr.
    const amRandDa = vomRand.some((k, i) => steps[k].kind === "single" && trifft(massVon(steps[k] as WatchSingleStep), m) && !plagtSich(steps[k] as WatchSingleStep) && (i === 0 || vomRand.slice(0, i + 1).every((x) => rahmen(x, typ))));
    // «Auslaufen 10 Min locker, zum Schluss 4 Sprints»: was dahinter steht, kommt auch dahinter.
    const danachGenannt = (k: number) =>
      steps.slice(k + 1).every((_, j) => mengen.some((x) => x.ab > m.ab && !x.frei && !/(?<![a-z])(?:davor|vorher|zuvor|vor)(?![a-z])/.test(geebnet(detail).slice(m.bis, x.ab)) && f.some((y) => y.nr === k + 1 + j && y.typ === "interval" && trifft(y, x))));
    if (m.lage === "ende" && steps.some((s, k) => s.kind === "single" && k < steps.length - 1 && trifft(massVon(s), m) && danachGenannt(k))) continue;
    // «Einlaufen: 18 Min locker, Pyramide: 2 Min, 4 Min, 6 Min, …»: fünf zügige Stufen, die zusammen 18 ergeben, sind kein Einlaufen.
    const faengtHartAn = (s: { von: number }) => m.lage === "beginn" && steps[s.von].kind === "single" && plagtSich(steps[s.von] as WatchSingleStep);
    if (!amRandDa && !summen.some((s) => amPlatz(s, m) && passt(s.min, m.w, 0.04) && !faengtHartAn(s)) && !passt(arbeit, m.w, 0.06)) verschoben.push(`${mengeText(m)} (am ${m.lage === "beginn" ? "Anfang" : "Schluss"})`);
  }

  // «…. Zum Schluss 5 Min locker.»: ohne «auslaufen» gesagt, und doch das Letzte.
  const zuletzt = mengen.findLast((m) => !m.frei);
  const letzteLast = steps.findLastIndex((s) => (s.kind === "repeat" ? s.steps : [s]).some((x) => x.stepType === "interval" && !nurLocker(x.description)));
  const istZuletzt = (s: WatchStep) => s.kind === "single" && !!zuletzt && trifft(massVon(s), zuletzt);
  if (einSport && zuletzt && !zuletzt.n && !zuletzt.pause && zuletzt.eigen === "leicht" && zuletzt.lage !== "ende" && AM_SCHLUSS.test(geebnet(detail).slice(mengen[mengen.indexOf(zuletzt) - 1]?.bis ?? 0, zuletzt.ab).split(/[.;]\s/).at(-1)!) && steps.slice(0, Math.max(0, letzteLast)).some(istZuletzt) && !steps.slice(letzteLast + 1).some(istZuletzt)) verschoben.push(`${mengeText(zuletzt)} (am Schluss)`);

  // Hinter einer Belastung kommt kein Einlaufen mehr, was auch immer der Text sagt.
  const ersteLast = steps.findIndex((s) => (s.kind === "repeat" ? s.steps : [s]).some((x) => x.stepType === "interval" && !nurLocker(x.description)));
  if (einSport && ersteLast >= 0 && steps.some((_, k) => k > ersteLast && rahmen(k, "warmup")) && !verschoben.some((x) => x.endsWith("(am Anfang)"))) verschoben.push("das Einlaufen (am Anfang)");
  anteilBefunde(detail, mengen, f, steps, opts.durationMin, fehlt, verschoben);
  // Zwei gleiche Bloecke direkt hintereinander, und die Serienpause liegt vor dem ersten oder hinter dem letzten.
  const massBild = (s: WatchStep) => (s.kind === "repeat" ? JSON.stringify([s.iterations, s.steps.map((x) => [x.stepType, massVon(x)])]) : "");
  const einzelnePause = f.find((x) => x.block == null && (x.typ === "recovery" || x.typ === "rest"));
  if (einzelnePause && steps.some((s, k) => k > 0 && k < ausdauerBis && s.kind === "repeat" && massBild(s) === massBild(steps[k - 1]))) verschoben.push(`${alsText(einzelnePause)} Pause (zwischen den Blöcken)`);
  // «40 Min locker, darin 5×1 Min zügig»: nie als Erstes.
  for (const m of mengen.filter((x) => x.n && x.innen && !x.frei)) {
    const wo = bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, m))).map((b) => b.i);
    if (wo.length && wo.every((k) => k === 0) && steps.length > 1) verschoben.push(`${mengeText(m)} (mittendrin)`);
  }

  // «10 Min Lauf-ABC. Danach 35 Min locker»: in dieser Reihenfolge, auch wenn jede Zahl dasteht. Im selben Satz gilt das
  // auch ohne ein «danach»: «5 Min bei 200 W, 10 Min bei 180 W, 5 Min bei 220 W».
  const vergeben = (x: Flach, m: Menge) => (x.typ === "warmup" || x.typ === "cooldown") && m.lage !== "beginn" && m.lage !== "ende" && mengen.some((y) => y !== m && !y.frei && y.lage === (x.typ === "warmup" ? "beginn" : "ende") && trifft(x, y));
  const stellenVon = (m: Menge, auchSummen: boolean): Spanne[] => [
    ...f.flatMap((x, k): Spanne[] => (trifft(x, m) && (x.typ === "interval" || m.pause || (!m.n && m.eigen !== "hart")) && !vergeben(x, m) ? [[k, k]] : [])),
    // «3×10 Min, die letzten 2 Min schneller»: der Block besteht aus 8 und 2 Minuten.
    ...(m.n ? bloecke.filter((b) => passt(b.kinder.filter((k) => k.typ === "interval" && k.art === m.art).reduce((a, k) => a + k.mass, 0), m.w, 0.04)).map((b): Spanne => [f.findIndex((x) => x.nr === b.i), f.findLastIndex((x) => x.nr === b.i)]) : []),
    ...(m.n || !auchSummen ? [] : summen.filter((s) => amPlatz(s, m) && passt(s.min, m.w, 0.04)).map((s): Spanne => [f.findIndex((x) => x.nr >= s.von), f.findLastIndex((x) => x.nr <= s.bis)])),
  ];
  for (const [i, m] of mengen.entries()) {
    const imSatz = m.danach ? undefined : mengen.slice(0, i).findLast((x) => !x.pause && !x.frei);
    // Mit einem Punkt dazwischen gilt dasselbe, wenn der nächste Satz mit der Zahl anfängt.
    const eigenerSatz = (a: Menge) => m.lage !== "beginn" && a.lage !== "ende" && NAECHSTER_SATZ.test(geebnet(detail).slice(a.bis, m.ab)) && !WOANDERS.test(geebnet(detail).slice(a.bis, m.satzBis));
    // «4×4 Min: die erste Minute locker, dann 3 Min hart»: im selben Satz meint das «dann» die Minute davor.
    const davor = m.danach ? (mengen[i - 1]?.frei && mengen[i - 1].satzBis === m.satzBis ? undefined : mengen.slice(0, i).findLast((x) => !x.pause && !x.frei)) : imSatz && (AUFGEZAEHLT.test(geebnet(detail).slice(imSatz.bis, m.ab)) || eigenerSatz(imSatz)) && !JE_BLOCK_DAVOR.test(geebnet(detail).slice(imSatz.bis, m.ab)) && !JE_DAVOR.test(geebnet(detail).slice(imSatz.bis, m.ab)) && !m.pause && !m.innen && !imSatz.innen && !istDieDauer(imSatz) && !istDieDauer(m) ? imSatz : undefined;
    // «5 Stufen à 3 Min hoch und 5 Stufen à 3 Min runter» stehen als ein Block da.
    if (davor && davor.n && m.n && davor.art === m.art && Math.abs(davor.w[0] - m.w[0]) < 0.02) continue;
    // «2 Sätze: 800 m, 600 m, 400 m zügig, je 90 s Trab, Satzpause 5 Min»: die 90 Sekunden liegen in der Runde, nicht dahinter.
    if (davor && m.eigen === "leicht" && formen.gruppen.some((g) => g.teile.length > 1 && g.teile.includes(davor)) && bloecke.some((b) => b.kinder.some((k) => trifft(k, davor)) && b.kinder.some((k) => trifft(k, m)))) continue;
    if (m.frei || !gedeckt.has(m) || !davor || davor.pause || davor.frei || !gedeckt.has(davor) || formen.huellen.some((h) => h.ganz === m || h.ganz === davor)) continue;
    const [vorher, nachher] = [stellenVon(davor, false), stellenVon(m, true)];
    if (vorher.length && nachher.length && !vorher.some((a) => nachher.some((b) => b[0] > a[1]))) verschoben.push(`${mengeText(m)} (nach ${mengeText(davor)})`);
  }

  // «10 Min locker, dann 10 Min zügig, dann 10 Min an der Schwelle»: gleich lang, also sagt nur das Wort, welcher Schritt
  // welcher ist. Bis zum 29.12.2026 durfte das Lockere auch am Schluss stehen.
  const vertauscht = (ms: Menge[], xs: Flach[]) => {
    if (ms.length < 2 || ms.length !== xs.length) return;
    const worte = ms.map((m) => artWorte(geebnet(detail).slice(m.bis, mengen[mengen.indexOf(m) + 1]?.ab ?? m.satzBis)));
    const amSchritt = xs.map((x) => artWorte(geebnet(x.text)));
    for (const [k, m] of ms.entries()) {
      const [soll, ist] = [worte[k], amSchritt[k]];
      if (!soll.length || !ist.length || ist.some((w) => soll.includes(w))) continue;
      if (!ms.some((_, j) => j !== k && ist.some((w) => worte[j].includes(w)))) continue;
      verschoben.push(`${mengeText(m)} ${soll[0] === "locker" ? "locker" : `(${ART_NAME[soll[0]] ?? soll[0]})`}`);
      return;
    }
  };
  const gleichLang = (a: { art: Art }, x: number, y: { art: Art }, z: number) => a.art === y.art && Math.abs(x - z) < 0.02;
  const einfache = mengen.filter((m) => !m.n && !m.frei && !m.pause && !m.gesamt && !m.kopf && m.lage !== "beginn" && m.lage !== "ende" && m.w[0] === m.w[1]);
  for (const [i, m] of einfache.entries()) {
    if (einfache.findIndex((x) => gleichLang(x, x.w[0], m, m.w[0])) < i) continue;
    const ms = einfache.filter((x) => gleichLang(x, x.w[0], m, m.w[0]));
    const passende = f.filter((x) => x.typ === "interval" && gleichLang(x, x.mass, m, m.w[0]));
    if (new Set(passende.map((x) => x.block)).size === 1) vertauscht(ms, passende);
  }

  // Jede Belastung: aus dem Text, oder was zwischen Text und geplanter Dauer uebrig bleibt.
  const zeiten = mengen.filter((x) => !x.frei || gedeckt.has(x));
  const imText = (x: { art: Art; mass: number }) => mengen.some((m) => m.art === x.art && passt(x.mass, m.w));
  /** Die Zahl steht im Text, aber nur als Pause: als eigener Laufschritt ist sie verlesen. */
  const nurAlsPause = (x: { art: Art; mass: number }) => mengen.filter((m) => m.art === x.art && passt(x.mass, m.w)).every((m) => m.pause);
  /** Die Zahl steht nur ausserhalb des Ablaufs: «Davon 20 Min hart» ist die Summe der Bloecke, kein Schritt danach. */
  const nurDaneben = (x: { art: Art; mass: number }) => mengen.filter((m) => m.art === x.art && passt(x.mass, m.w)).every((m) => m.rand === "nie");
  // «15 Min einfahren» steht als Einfahren da: dass 3 Minuten und 12 erfundene auch 15 sind, erklaert die 12 nicht.
  const stehtAmRand = (m: Menge) => (m.lage === "beginn" || m.lage === "ende") && steps.some((s) => s.kind === "single" && s.stepType === (m.lage === "beginn" ? "warmup" : "cooldown") && trifft(massVon(s), m));
  const alsSumme = zeiten.filter((m) => m.art === "zeit" && !m.n && !stehtAmRand(m));
  const genannteSummen = summen.filter((s) => s.bis > s.von && alsSumme.some((m) => passt(s.min, m.w, 0.04)));
  const inSumme = (i: number) => genannteSummen.some((s) => s.von <= i && s.bis >= i);
  const dauer = opts.durationMin ? passt(opts.gesamtMin, [opts.durationMin, opts.durationMin], 0.15) || Math.abs(opts.gesamtMin - opts.durationMin) <= 5 : false;
  // Fuellt ein ruhiger Teil nur auf, was bis zur geplanten Dauer fehlt, ist er nicht erfunden.
  const fuellt = opts.durationMin != null && opts.gesamtMin <= opts.durationMin + 5;
  // «10 Min einrollen, dann Kadenz-Blöcke», «+ 4 Steigerungen»: wie lang sie sind, laesst der Text offen.
  const nenntBloecke = mengen.some((m) => m.n) || [...formen.gruppen, ...formen.folgen].length > 0;
  const nenntHartes = nenntBloecke || mengen.some((m) => !m.frei && !m.pause && (m.hart || m.eigen === "hart"));
  // «Die letzten 2 Sprints so schnell wie der erste» meint zwei von denen, die schon dastehen.
  const ohneLaenge = [...geebnet(detail).matchAll(OHNE_LAENGE)].filter((x) => !mengen.some((m) => m.n && x.index >= m.ab - 1 && x.index < m.bis) && !DAVON_WELCHE.test(geebnet(detail).slice(Math.max(0, x.index - 24), x.index))).map((x): Spanne => [zahl(x[1]), zahl(x[2] ?? x[1])]);
  const erfunden: string[] = [...amStueck, ...falscherTakt];
  // «5 Stufen à 6 Min ohne Pause»: eine Pause, die im Text keine Zahl hat, hat niemand verlangt.
  for (const m of mengen.filter((x) => x.ohnePause && !x.frei)) {
    const eigene = bloecke.filter((b) => belastungen(b.kinder).some((k) => trifft(k, m)));
    const pausen = m.ohnePause === "alle" ? eigene.flatMap((b) => b.kinder) : f.filter((x) => x.block == null && eigene.some((b) => b.i === x.nr - 1) && eigene.some((b) => b.i === x.nr + 1));
    const ihre = mengen.filter((x) => x.ohnePause === "alle" && !x.frei);
    const lose = m === ihre[0] ? f.filter((x, k) => x.block == null && f[k - 1]?.block == null && f[k + 1]?.block == null && [f[k - 1], f[k + 1]].every((y) => y?.typ === "interval" && ihre.some((z) => trifft(y, z)))) : [];
    // «4×(3 Min hart, 2 Min Tempo) ohne Pause»: 2 Minuten Pause im selben Block sind auch dann eine zu viel, wenn die Zahl dasteht.
    const doppelt = (p: Flach) => p.block != null && f.filter((x) => x.block === p.block && x.art === p.art && Math.abs(x.mass - p.mass) < 0.02).length > mengen.filter((x) => x.art === p.art && passt(p.mass, x.w)).length;
    for (const p of [...pausen, ...lose]) if ((p.typ === "recovery" || p.typ === "rest") && (!imText(p) || doppelt(p))) erfunden.push(`${alsText(p)} Pause`);
  }
  // «3x: 1 Min 300 W, 2 Min 200 W, 3 Min 150 W»: die 3 Minuten standen als Pause im Block UND als eigener Teil dahinter.
  // Eine Zahl, die einmal dasteht, ist entweder das eine oder das andere.
  const lasten = steps.flatMap((s, i) => (steps.findIndex((x) => JSON.stringify(x) === JSON.stringify(s)) < i ? [] : f.filter((x) => x.nr === i && x.typ === "interval" && !(x.block == null && x.locker))));
  for (const b of bloecke) {
    // Die Pausen im Krafttraining setzt der Code selbst, der Text nennt sie selten.
    if (b.kinder.some((k) => k.kraft)) continue;
    for (const p of b.kinder.filter((k) => k.typ === "recovery" || k.typ === "rest")) {
      const nennt = mengen.filter((m) => m.art === p.art && passt(p.mass, m.w));
      // «…, dazwischen im Gehen zurück. Auslaufen 10 Min»: die 10 Minuten standen auch zwischen den Wiederholungen.
      if (p.art === "zeit" && p.mass > 5.1 && nennt.length && nennt.every((m) => !m.pause && (m.lage === "beginn" || m.lage === "ende"))) {
        erfunden.push(`${alsText(p)} Pause`);
        continue;
      }
      const andere = lasten.filter((x) => x.nr !== b.i && x.art === p.art && Math.abs(x.mass - p.mass) < 0.02).length;
      // Ist die Zahl ueberall eine Pause, ist die Belastung verlesen und nicht die Pause (nurAlsPause).
      if (nennt.length && nennt.every((m) => !m.pause) && andere >= nennt.length && !erfunden.includes(`${alsText(p)} Pause`)) erfunden.push(`${alsText(p)} Pause`);
    }
  }
  // Ein Rest «bis zum Ende»: dann steht nicht alles in Zahlen da.
  let ausgeschrieben = !OFFENER_REST.test(geebnet(detail));
  const nenntMehr = mengen.some((m) => istDieDauer(m) && m.w[0] > opts.gesamtMin * 1.15 && m.w[0] > opts.gesamtMin + 5);
  // Jeder einzelne Schritt braucht seine EIGENE Nennung: aus einer Zahl, die zweimal vorkommt, werden sonst zwei Schritte.
  const oft = (m: Menge): number => {
    const h = formen.huellen.find((x) => x.teile.includes(m));
    const g = formen.gruppen.find((x) => x.teile.includes(m));
    return h ? sollOft(h)[1] : g ? mal(g.n, g.teile[0].serien)[1] : formen.enden.some((x) => x.m === m) ? 2 : (m.n?.[1] ?? 1) * (m.serien?.[1] ?? 1);
  };
  /** «Hüfte und Rücken je 5 Min»: wie viele das sind, sagt die Zahl nicht. */
  const jeDavor = (m: Menge) => !m.n && /(?<![a-z])(?:je|jeweils|beide)\s*(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?$/.test(geebnet(detail).slice(Math.max(0, m.ab - 24), m.ab));
  // Eine Summe («Das sind 24 Min harte Arbeit») erklaert keinen zweiten Teil, das Einlaufen keinen harten.
  const nennungen = (x: { art: Art; mass: number }, auchFreie = false) => mengen.filter((m) => (auchFreie ? m.rand !== "nie" && !stehtAmRand(m) : !m.frei) && m.art === x.art && passt(x.mass, m.w)).reduce((a, m) => a + oft(m), 0);
  // «Lauf in drei Teilen: 10 Min locker, 10 Min zügig, 10 Min locker» als 3×(…): so oft hat es niemand verlangt. Sagt der
  // Satz irgendwie, dass sich etwas wiederholt, bleibt offen, wie oft.
  const satzUm = (m: Menge) => `${geebnet(detail).slice(0, m.ab).split(/[.!?;]\s|\n/).at(-1)}${geebnet(detail).slice(m.ab, m.satzBis)}`;
  // Ohne ihre eigene Anzahl («6 Blöcke à») und ohne «zwischen den Wiederholungen»: davon wiederholt sich nichts nochmals.
  const umSieHerum = (m: Menge) => `${geebnet(detail).slice(0, m.ab).split(/[.!?;]\s|\n/).at(-1)} § ${geebnet(detail).slice(m.bis, m.satzBis)}`.replace(ZWISCHEN_IHNEN, " ");
  // «8 Wiederholungen à 3 Min» und «zwischen den Wiederholungen» sagen nicht, dass das Ganze nochmals kommt.
  const allesNochmals = GANZES_NOCHMALS.test(mengen.reduceRight((a, m) => (m.n ? `${a.slice(0, m.ab)} ${a.slice(m.bis)}` : a), geebnet(detail)).replace(ZWISCHEN_IHNEN, " "));
  if (!allesNochmals && !formen.lose.length)
    for (const x of f.filter((y) => y.block != null && y.typ === "interval" && !y.kraft)) {
      // «5×8 Min, je Block vier Surges à 30 s, 90 s locker»: was von den acht Minuten bleibt, ist so lang wie die Pause.
      const gleichLange = mengen.filter((m) => m.art === x.art && passt(x.mass, m.w));
      const gleich = gleichLange.filter((m) => !m.pause || x.locker);
      // «3 Blöcke: A, B, C»: aufgezaehlt oder wiederholt, das ist oben mit der geplanten Dauer entschieden.
      if (formen.folgen.some(({ teile, n }) => n && gleich.some((m) => teile.includes(m)))) continue;
      // «5 Min einlaufen, 4×5 Min zügig, 5 Min auslaufen»: die beiden am Rand stehen schon am Rand, eine fuenfte Belastung ist zu viel.
      const eigene = gleich.filter((m) => !stehtAmRand(m));
      // «4–5 Steigerungsläufe à 15–20 s (60–80 m)»: die Zahl daneben sagt nicht, wie oft.
      if (eigene.every((m) => m.frei)) continue;
      // Lockeres neben den Bloecken fuellt auf und darf zufaellig gleich lang sein.
      // «8 Anstiege von je 60 bis 90 s»: 8×1.5 und dazu 4×1.25 Minuten sind zusammen zwölf.
      const dieselbe = (y: Flach) => Math.abs(y.mass - x.mass) < 0.02 || (eigene.some((m) => m.n && passt(y.mass, m.w)) && !mengen.some((m) => !gleich.includes(m) && m.art === y.art && passt(y.mass, m.w)));
      const [ist, soll] = [ablauf.filter((y) => y.typ === "interval" && y.art === x.art && dieselbe(y) && !(gleich.length < gleichLange.length && y.locker) && (y.block != null || !y.locker || eigene.some((m) => m.lage === "locker"))).length, eigene.reduce((a, m) => a + oft(m), 0)];
      // Steht die Anzahl da («4×5 Min»), macht ein «jeweils» im Satz daraus nicht mehr. «In jedem Block 3×30 s» schon.
      const vorIhr = (m: Menge) => geebnet(detail).slice(Math.max(0, mengen[mengen.indexOf(m) - 1]?.bis ?? 0), m.ab).split(/[.!?;]\s/).at(-1)!;
      const offenWieOft = !eigene.length || eigene.some((m) => (m.n ? RUNDEN_DARUM.test(umSieHerum(m)) || JE_BLOCK.test(vorIhr(m)) : WIEDERHOLT_SICH.test(satzUm(m))) || STUECK_VOM_GANZEN.test(geebnet(detail).slice(Math.max(0, m.ab - 24), m.ab)));
      const zuOft = `${ist}× ${alsText(x)} statt ${soll}×`;
      if (gleich.length && ist > soll && !erfunden.includes(zuOft) && !offenWieOft && !gleich.some((m) => fehlt.includes(mengeText(m)))) erfunden.push(zuOft);
    }
  // Derselbe Block zweimal, obwohl ihn der Text nur einmal nennt und nirgends etwas von Serien steht: 24× 1 Min statt 12×.
  // Bis zum 30.12.2026 galt das als «der Ablauf dauert laenger als geplant», und der doppelte Block ging auf die Uhr.
  if (!allesNochmals && !formen.lose.length) {
    const bilder = steps.map(massBild);
    // «6 Blöcke à 3 Min»: das sind die Wiederholungen, nicht sechs Serien davon.
    const istIhreAnzahl = (stelle: number) => mengen.some((m) => m.n && !m.serien && stelle >= m.ab && stelle < m.bis);
    const serien = Math.max(1, ...mengen.flatMap((m) => m.serien?.[1] ?? 1), ...[...ganzerText.matchAll(WIE_VIELE_SERIEN)].filter((x) => !istIhreAnzahl(x.index)).map((x) => zahl(x[1])));
    for (const [i, bild] of bilder.entries()) {
      const s = steps[i];
      if (!bild || bilder.indexOf(bild) < i || s.kind !== "repeat" || s.steps.some(istKraftSchritt)) continue;
      const mal = bilder.filter((x) => x === bild).length;
      const last = f.find((x) => x.nr === i && x.typ === "interval");
      if (mal < 2 || !last) continue;
      // «3×12 Min aus 3×(3 Min, 1 Min)»: der innere Block steht dreimal da. Ist er selbst schon das Ganze, nur einmal.
      const ganzer = (h: (typeof formen.huellen)[number]) => inSpanne(s.iterations, h.ganz.n ?? [1, 1]) && passt(f.filter((x) => x.nr === i && x.typ === "interval" && x.art === h.ganz.art).reduce((a, x) => a + x.mass, 0), h.ganz.w, 0.04);
      const durchgaenge = Math.max(serien, ...formen.huellen.filter((h) => !ganzer(h)).map((h) => h.ganz.n?.[1] ?? 1));
      // «4×6 Min hart, je Block vier Surges»: die vier Surges sind kein zweiter Block.
      const steckt = (m: Menge) => {
        const ganz = blockVor(m);
        return !!ganz && ganz.art === m.art && ganz.w[0] > m.w[1] && JE_BLOCK.test(geebnet(detail).slice(ganz.bis, m.ab));
      };
      const genannt = mengen.filter((m) => m.n && !m.frei && !steckt(m) && inSpanne(s.iterations, m.n) && belastungen(f.filter((x) => x.nr === i)).some((k) => trifft(k, m))).length;
      // «6×40 s …. Jeweils drei am Stück»: zweimal drei sind die sechs aus dem Text.
      const zusammen = mengen.some((m) => m.n && !m.frei && inSpanne(mal * s.iterations, m.n) && belastungen(f.filter((x) => x.nr === i)).some((k) => trifft(k, m)));
      if (!zusammen && mal > Math.max(durchgaenge, genannt)) erfunden.push(`${mal * s.iterations}× ${alsText(last)} statt ${Math.max(durchgaenge, genannt) * s.iterations}×`);
    }
  }
  // Pausen zaehlen nicht: «zwischen den Serien 3 Min» steht einmal da und kommt bei drei Serien zweimal.
  const einzelne = f.filter((x) => x.block == null && x.typ !== "recovery" && x.typ !== "rest");
  if (einzelne.some((x) => einzelne.filter((y) => y.art === x.art && Math.abs(y.mass - x.mass) < 0.02).length > nennungen(x))) ausgeschrieben = false;
  steps.forEach((s, i) => {
    if (s.kind === "single") {
      const x = massVon(s);
      if (!istKraftSchritt(s) && s.stepType === "interval" && imText(x) && nurDaneben(x) && !(dauer && LEICHT.test(geebnet(s.description ?? "")))) {
        erfunden.push(alsText(x));
        return;
      }
      // «5×3 Min hart» und danach nochmals 3 Minuten hart: die Zahl steht im Text, aber nicht so oft.
      const hart = f.find((y) => y.nr === i)!;
      const zuViel = `${alsText(x)} zu viel`;
      if (!hart.kraft && !hart.locker && imText(x) && !inSumme(i) && !mengen.some((m) => m.art === x.art && passt(x.mass, m.w) && jeDavor(m)) && ablauf.filter((y) => !y.locker && y.art === x.art && Math.abs(y.mass - x.mass) < 0.02).length > nennungen(x, true)) {
        if (!erfunden.includes(zuViel)) erfunden.push(zuViel);
        return;
      }
      // «5×3 Min zügig, 2 Min dazwischen»: in jeder Wiederholung, und danach nicht noch einmal als eigener Teil.
      // Am Anfang und am Schluss der Einheit fuellt ein ruhiger Teil nur auf.
      const schonPause = s.stepType === "interval" && i + 1 < steps.length && imText(x) && nurAlsPause(x) && f.some((y) => y.block === i - 1 && y.typ !== "interval" && y.art === x.art && Math.abs(y.mass - x.mass) < 0.02);
      if (schonPause && !inSumme(i)) {
        erfunden.push(alsText(x));
        return;
      }
      if (istKraftSchritt(s) || (imText(x) && !(s.stepType === "interval" && nurAlsPause(x)))) return;
      if (s.stepType === "recovery" || s.stepType === "rest") ausgeschrieben = false;
      const verlangt = (nenntHartes || !FORDERND.test(bejaht(ganzerText))) && !HART_OHNE_ZAHL.test(ganzerText) && SICHER_HART.test(bejaht(geebnet(s.description ?? ""))) && !ERHOLT.test(geebnet(s.description ?? ""));
      if (s.stepType === "interval" && !inSumme(i) && ((!dauer && !fuellt) || verlangt)) erfunden.push(alsText(x));
      return;
    }
    const kinder = f.filter((k) => k.block === i && !k.kraft);
    const summeOk = belastungen(kinder).some((k) => imText(k));
    /** «4×4 Min hart, die letzte Minute alles geben»: 3 + 1 Minuten sind die vier. */
    const teilDerSumme = summeOk && kinder.filter((k) => k.typ === "interval").length > 1;
    /** «3×20 s Steigerungen» und dazwischen eine Minute «Zügig»: die 20 Sekunden stehen im Text, die Minute nicht. */
    const seineSumme = (k: Flach): boolean => {
      const [ab, bis] = [kinder.findLastIndex((y, j) => j < kinder.indexOf(k) && y.typ !== "interval"), kinder.findIndex((y, j) => j > kinder.indexOf(k) && y.typ !== "interval")];
      const lauf = kinder.slice(ab + 1, bis < 0 ? undefined : bis);
      return lauf.some((_, von) => lauf.some((_, l) => l > von && l - von + 1 >= 2 && von <= lauf.indexOf(k) && l >= lauf.indexOf(k) && lauf.slice(von, l + 1).every((y) => y.art === k.art) && imText({ art: k.art, mass: lauf.slice(von, l + 1).reduce((a, y) => a + y.mass, 0) })));
    };
    // Eine Pause ohne Zahl im Text ist geraten. Bis zu einer Minute zwischen Steigerungen macht das nichts aus.
    if (kinder.some((k) => k.typ !== "interval" && !imText(k) && !(k.art === "zeit" && k.mass <= 1))) ausgeschrieben = false;
    for (const k of kinder.filter((k) => k.typ === "interval")) {
      // «…, dazwischen 75 s Traben» und daneben 4×75 s hart: die Zahl steht nur als Pause da.
      const heisst = geebnet(k.text);
      const heisstHart = SICHER_HART.test(bejaht(heisst)) && !ERHOLT.test(heisst);
      if (kinder.length > 1 && imText(k) && nurAlsPause(k) && heisstHart && !teilDerSumme) {
        erfunden.push(alsText(k));
        continue;
      }
      if (imText(k) || (teilDerSumme && (!heisstHart || seineSumme(k)))) continue;
      ausgeschrieben = false;
      // Steigerungen ohne Laenge im Text dauern 20 Sekunden oder 100 Meter: das ist kein eigener Einfall.
      // «3 Steigerungen» und dazwischen eine Minute «Zügig»: die Pause ohne Zahl steht als zweite Belastung da.
      const dieZweite = kinder.some((y) => y !== k && y.typ === "interval") && heisstHart;
      if (dieZweite || ((nenntBloecke || !OFFENE_BLOECKE.test(ganzerText)) && !istKurz(k.art, k.mass) && !ohneLaenge.some((n) => inSpanne(s.iterations, n)))) erfunden.push(alsText(k));
    }
  });
  return { fehlt, offen, unklar, erfunden, verschoben, ausgeschrieben: ausgeschrieben && [fehlt, offen, unklar, erfunden, verschoben].every((l) => l.length === 0) && !f.some((x) => x.kraft), nenntMehr };
}

/** «ca. 5 km», «(2,5 km)», «höchstens 13 km»: neben einer Zeit ist das eine Schätzung oder eine Grenze. */
const STRECKE_DANEBEN =
  /(?:(?<![a-z])(?:ca\.?|circa|rund|etwa|gut|knapp|ungef(?:a|ae)hr|ergibt|ergeben|sind|macht|entspr[a-z]*|insgesamt|gesamt[a-z]*|total|distanz|strecke|umfang|l(?:a|ae)nge|h(?:o|oe)chstens|maximal|max\.?|mindestens|mind\.?|bis(?:\s+zu)?|unter|(?:nicht|nie|kaum|keinesfalls)\s+(?:(?:u|ue)ber|(?:mehr|weiter|l(?:a|ae)nger)\s+als)|grenze(?:\s+von)?)\s*:?\s*|[~≈=/]\s*|(?<![x×]\s?)\([^()]*)$/;
/** Minuten je Kilometer, zwischen denen jemand in dieser Sportart unterwegs ist. */
const JE_KILOMETER: Record<string, Spanne> = { running: [3, 10], cycling: [1.1, 6], walking: [7, 25], hiking: [8, 45], rowing: [3, 9], elliptical: [2.5, 12] };
/**
 * «95 Min locker, 16 km» neben lauter Minuten: die Strecke der ganzen Einheit. Bis zum 30.12.2026 galt das für jede, und
 * «15 Min einlaufen, 5 km Tempodauerlauf» fiel nicht auf, wenn die fünf Kilometer auf der Uhr fehlten.
 */
function streckeGeschaetzt(m: Menge, f: Flach[], opts: Rahmen, davor: string, nachEinlaufen: boolean): boolean {
  if (m.art !== "strecke" || m.w[1] < 1000 || f.some((x) => x.art === "strecke" && x.mass >= 1000)) return false;
  if (STRECKE_DANEBEN.test(davor)) return true;
  const [unten, oben] = JE_KILOMETER[opts.sport ?? ""] ?? [1, 45];
  const tempo = (opts.gesamtMin * 1000) / ((m.w[0] + m.w[1]) / 2);
  return !nachEinlaufen && tempo >= unten && tempo <= oben;
}
