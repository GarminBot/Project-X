// Welche Rolle hat jeder Satzteil einer Planbeschreibung? (R-135, 25.12.2026)
//
// Der zweite Teil des Wegs vom Plantext zu den Uhr-Schritten. lib/uhr/bauplanLesen.ts findet die Mengen,
// hier werden daraus Stuecke der Einheit (Einlaufen, Block mit Pause, Steigerungen, Haelfte, Grundlage …),
// und lib/uhr/bauplanAusdauer.ts setzt die Stuecke zur Schrittfolge zusammen.
//
// Rein, ohne Datenbank.

import type { WatchSport } from "@/db/schema";
import type { ZielAngabe } from "../fuehrendeVorgabe";
import type { KadenzStelle } from "../kadenz";
import { bejaht, gleichLang, rx, type Angabe, type Mass, type Satzteil, type Spanne } from "./bauplanLesen";

// ── Muster ──────────────────────────────────────────────────────────────────

export const AUF = rx("(?<![a-z])(?:ein(?:zu)?(?:roll|lauf|läuf|fahr|schwimm|steig(?!er)|trab|geh|schwing)|(?:auf|ein)(?:zu)?wärm|auf(?:zu)?roll|an(?:roll|trab|laufen)|warm-?\\s?(?:up|laufen|fahren|machen)|eingewöhn)");
export const AUS = rx("(?<![a-z])(?:aus(?:zu)?(?:roll|lauf|läuf|fahr(?!t)|schwimm|trab|gehen|kling|klang|schwing)|cool-?\\s?down|abwärm|abkühl|zum abschluss)");
/** «Wiederholung» enthaelt «Erholung» und ist keine. */
const PAUSE = rx("(?:pause|(?<!wied)erholung|dazwischen|zwischen (?:den|allen|jedem|jeder))");
/** Mit einer Dauer davor ist auch «90 s Rest» eine Pause, allein ist es der Rest der Einheit. */
const PAUSE_MIT_DAUER = rx("(?:pause|(?<!wied)erholung|dazwischen|zwischen (?:den|allen|jedem|jeder)|(?<![a-z])rest(?![a-z])|zurück(?:gehen|traben|rollen|laufen|joggen)|(?:gehen|traben|rollen|zu fuss) zurück)");
const SATZ_PAUSE = rx("^[^a-z0-9]*(?:die |alle )?(?:(?:trab|geh|steh|roll)?pausen?|erholung|dazwischen)(?![a-z])");
const SERIENPAUSE = rx("(?:serien|satz|block)pause|zwischen (?:den|allen) (?:serien|sätzen|blöcken|sets)");
export const LOCKER = rx("(?<![a-z])(?:locker|leicht|trab|geh(?:en|pause)|easy|ruhig|roll|frei|gemütlich|entspannt|sanft)");
const STEIGERUNG = rx("steigerung|antritt|sprint|beschleunigung|strides|einsch(?:ü|u)be|locker-schnell|spitzen");
export const SPRINT = rx("sprint|maximal|all-?out");
const SURGE = rx("surge|rhythmuswechsel|tempowechsel|(?:in jedem|je|innerhalb jedes|innerhalb eines) (?:[a-z0-9§-]+ )?(?:intervall|block|blocks)");
const GANZES = rx("(?<![a-z])auf [^,.;:]{0,12}(?:min(?:uten)?|h) (?:gekürzt|verkürzt|reduziert|verlängert|begrenzt)|(?<![a-z])(?:gesamt|insgesamt|total|in summe|alles zusammen|gesamtdauer|gesamtzeit)(?![a-z])");
const ARBEIT = rx("(?<![a-z])(?:arbeit(?![a-z])|arbeitszeit|arbeits-?minuten|arbeitmin|belastungszeit|netto|im zielband|im zielbereich)");
/** «Vorher kurz das dynamische Aufwärmen», «um die Beine einzuschwingen»: kein Teil der Einheit. */
const NICHT_AUF = rx("(?<![a-z])(?:vorher|davor|zuvor|vorab)(?![a-z])|(?:ein|auf|aus)zu[a-z]+");
const HAELFTE = rx("(?<![a-z])(?:(?:erste|ersten|e\\.|zweite|zweiten|z\\.|letzte|letzten)\\s+(?:hälfte|drittel|teil|§|\\d))");
const ERSTE_HAELFTE = rx("(?<![a-z])(?:ersten?|e\\.)\\s+hälfte");
const ZWEITE_HAELFTE = rx("(?<![a-z])(?:zweiten?|z\\.|letzten?)\\s+hälfte");
/** Nach «die erste Hälfte …»: «die zweite am oberen Ende». */
const DIE_ZWEITE = rx("^[\\s,;]*(?:und\\s+|dann\\s+)?(?:die|der|den)?\\s*(?:zweiten?|z\\.)(?![a-z])(?!\\s+(?:serie|satz|block|runde|einheit|woche))");
const SCHLUSS = rx("(?<![a-z])(?:am ende|gegen ende|zum (?:ende|schluss|abschluss)|am schluss|abschliessend|letzte|letzten|danach|anschliessend|nachher|hinterher)(?![a-z])");
export const SPAET = rx("(?<![a-z])(?:in der (?:zweiten|z\\.) hälfte|im letzten (?:drittel|viertel))");
const REST = rx("(?<![a-z])(?:rest(?:zeit|liche)?|weiter(?:fahren|laufen|rollen|traben|gehen)?|vorab|sonst|davor|übrige)(?![a-z])");
/** «Danach locker bis zum Schluss», nicht «so schnell, wie du es bis zum Schluss halten kannst». */
const BIS_SCHLUSS = rx("^[\\s,;:(]*(?:dann|danach|anschliessend)\\s+(?:[a-z-]+\\s+){0,3}bis (?:zum|ans) (?:schluss|ende)");
/** «dann zügiges Gehen im Talk-Test», «dann locker mit Kadenzfokus»: der Hauptteil, ohne Dauer. */
const WEITER = rx("^[\\s,;:(]*(?:dann|danach|anschliessend)\\s+(?:[a-z-]+\\s+){0,3}(?:gehen|laufen|fahren|rollen|traben|treten|dauerlauf|lauf|fahrt|steady|locker|gleichmässig|ruhig)");
/** Ein zusammengesetztes Wort mit Menge, das eine Bewegung meint: «2-Min-Trabpause», nicht «45-Minuten-Grenze». */
const BEWEGUNG = rx("pause|trab|geh|lauf|fahr|rid(?:e|es)|(?<![a-z])run|rolle|spinn|walk|jogg|schwimm|warm|cool");
/** Was nach dem Laufen oder Fahren kommt und dort keinen Schritt hat. «nach der Kraft von gestern» ist keine. */
const FREMD = rx("stretch|dehn(?:en|ung|prog)|mobili|rumpf|(?<![a-z])core(?![a-z])|(?<!(?:nach|vor|zur|für|der|dem|die) )(?<![a-z])(?:[a-z]+)?kraft(?!ausdauer|voll|ig|-re?test)|pallof|plank|liegest|black ?roll|faszien|yoga|pilates");
const FREMD_KOPF = rx("^[\\s(;,:]*(?:zuerst |erst |danach |dann )?(?:kraft|rumpf|core|mobility|mobilisation|stretching|dehnen|yoga)(?:einheit|programm|training)?[\\s:.,;)]*$");
const RAD_ODER_LAUF = rx("(?<![a-z])(?:rad|rolle|peloton|lauf|gehen|ride)");
/** «mehrmals 2 Min mit schnellen Beinen», «ein paar Abschnitte von 40 s flotter»: eine Laenge, aber keine Anzahl. */
const OHNE_ANZAHL = /(?<![a-z])(?:mehrmals|immer wieder|zwischendurch|ab und zu|hin und wieder|gelegentlich|mehrere[rn]?\s+[a-z-]+(?:\s+(?:von|a|zu|mit))?|(?:[a-z]+e[nr]?\s+)?(?:[a-z]+-?)?(?:abschnitte?n?|bl(?:o|oe)cken?|einlagen|intervallen?|phasen|stucken?|stuecken?|spitzen|tempowechseln?)\s+(?:von|a|zu|mit|uber|ueber))\s+(?:je\s+|jeweils\s+)?(?:ca\.?\s+|rund\s+|etwa\s+|~\s*)?$/;
/** «drei kurze, schnelle Abschnitte von 40 s»: da steht eine Anzahl, sie ist nur nicht zugeordnet. */
const ANZAHL_DAVOR = /(?<![a-z])(?:zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn|zwolf|zwoelf)(?![a-z])[^.;:(),]*$/;
/** «die letzten zwei Wiederholungen», «die 6 Intervalle gleichmässig»: welche davon, nicht wie viele es gibt. */
const DAVON = /(?<![a-z])(?:letzten?|ersten?|nachsten?|naechsten?|die|den|der|diese[nr]?|alle[nr]?|jede[nr]?)\s+$/;
/** «die 40 s über der Schwelle», «jede 3 Min gleich»: die Zahl von eben, nochmals genannt. */
const NOCHMALS = /(?<![a-z])(?:die|der|den|dem|diese[nrms]?|jede[nrms]?|deine[nrms]?|alle)\s+(?:ca\.?\s+|rund\s+|etwa\s+|~\s*)?$/;
/** «Wähle ein Tempo, dass du die 4 Minuten schaffst»: ein Nebensatz beschreibt, er zaehlt nichts auf. */
const NEBENSATZ = /(?<![a-z])(?:dass|sodass|damit|weil|wenn|falls|ob|solange|sobald|obwohl)(?![a-z])[^,.;:!?()]*$/;
/** «Zwischen den Wiederholungen 2 Min locker»: die Pause des Blocks, auch wenn dazwischen etwas anderes stand. */
const ZWISCHEN_WDH = rx("zwischen (?:den|allen|jeder|jedem|zwei) (?:[a-z]+en )?(?:wiederholung|intervall|belastung|abschnitt|blöcke|wdh|reps)");
/** «5×3 Min bergauf. … Zurück 2 Min locker traben»: der Weg nach unten ist die Pause. */
const ZURUECK = rx("(?<![a-z])(?:zurück|runter|hinunter|hinab|bergab)(?![a-z])[^.;]*(?:trab|geh|locker|ruhig|roll|zu fuss|spazier)|(?:trab|geh|locker|ruhig|roll|zu fuss|spazier)[^.;]*(?<![a-z])(?:zurück|runter|hinunter|hinab|bergab)(?![a-z])");
/** «200 m einschwimmen (ca. 7 Min)», «4×5 Min (20 Min)»: in der Klammer steht nur eine Menge. */
const NUR_MENGE = /^[\s(=]*(?:(?:je|jeweils|pro [a-z]+|total|gesamt|insgesamt|ca\.?|rund|etwa|ungefahr|also|~|=)\s*)*[\d.,:\s-]+(?:min(?:uten)?|s|sek(?:unden)?|h|km|m|meter)[\s.).,;:]*$/;
/** «ca. 44 Min mit Ein- und Ausrollen, 4×4 Min …»: die ganze Einheit, das Ein- und Ausrollen ist nur genannt. */
const MIT_RAHMEN = rx("(?<![a-z])(?:mit|inkl\\.?|inklusive|samt)\\s+(?:[a-z-]+\\s+){0,2}(?:ein-|(?:ein|auf|aus|warm|an)[a-z]*(?:roll|lauf|fahr|schwimm|wärm|trab|up))");
/** «10 Min einlaufen, darin 3 Steigerungen»: sie gehoeren in diese 10 Minuten. */
const DARIN = /^[\s,;(]*(?:und\s+)?(?:darin|dabei|davon|drin|inkl\.?|inklusive|samt)(?![a-z])/;
/** «durchgehend Puls 145–155»: gilt fuer jeden Teil. */
const DURCHGEHEND = rx("(?<![a-z])(?:durchgehend|durchweg|überall|die ganze (?:zeit|einheit)|in allen teilen|die gesamte)(?![a-z])");
/** Ein Satzteil, der nur aus einem Zielwert besteht: «Puls 115–135». */
const NUR_ZIEL = /^[\s,;:(-]*(?:(?:der\s+)?(?:puls|hf|herzfrequenz|tempo|pace|watt|leistung)(?:-?(?:bereich|deckel|obergrenze|band|ziel))?\s*(?:bei|um|von|zwischen|unter|bis|ca\.?|~|:)?\s*)?[§\s.,:-]*(?:bpm|w|watt|(?:min\s*)?\/\s*km|schl[a-z]*)?[\s.,;:)]*$/;
/** «zum Schluss ein paar lockere Antritte», «mit drei kurzen Laufabschnitten»: gesagt, aber ohne Laenge. */
const NOTIZ = rx("(?<![a-z])(?:(?:zum schluss|am ende|gegen ende|zwischendurch)\\s+)?(?:mit\\s+)?(?:ein paar|einige[nrm]?|wenige[nrm]?|mehrere[nrm]?|zwei|drei|vier|fünf|sechs)\\s+(?:[a-z-]+\\s+){0,3}[a-z-]*(?:antritt|steigerung|sprint|abschnitt|einsch(?:ü|u)b|beschleunigung|spitze|tempowechsel)[a-z]*(?:\\s+(?:am ende|im sitzen|nach gefühl))?|(?<![a-z])mit\\s+(?:[a-z]+\\s+)?(?:antritt|steigerung|sprint)[a-z]*\\s+am ende|(?<![a-z])alle\\s+(?:ca\\.?\\s*)?[§-]+\\s*min(?:uten)?\\s+(?:für\\s+)?[§-]+\\s*(?:min(?:uten)?|s|sek(?:unden)?)\\s+[a-z][^,.;()]*");
export const KURZER_REIZ = rx("antritt|steigerung|sprint|beschleunigung|spitze");
/** Eine Belastung, die ein Aufwaermen braucht. */
const HART = rx("schwelle|vo§max|hart|maximal|all-?out|zeitfahren|feldtest|(?<!talk-)(?<!talk )test|renntempo|wettkampf|intervall|zügig(?!er)|flott(?!er)|sweet|tempo(?:lauf|dauer|block|blöck|inter|einheit|abschnitt|hart)|min(?:uten)? tempo|über der|anaerob|z(?:one)?\\s*[345]");
/** Zügig gehen ist fuer sich nicht hart: man kann dabei reden. */
const GEHEN = rx("(?<![a-z])zügig[a-z]*\\s+(?:gehen|gehtempo|geh-|schritt)|im talk-?\\s?test", "g");
export const istHart = (klar: string): boolean => HART.test(klar.replace(GEHEN, " "));
/** «für die 4:00/km im Rennen», «deine Schwellenpace von 4:25/km»: eine Zahl zum Vergleich, kein Ziel. */
const NEBENBEI = rx("(?<![a-z])(?:für|statt|nahe|dein(?:e|em|er|en)?|schwellen?-?(?:pace|tempo|puls|leistung)?|bisher|zuletzt|aktuell|damals|früher)(?: (?:die|den|das|dein(?:e|em|er|en)?|[a-z-]+))? ?(?:von|bei|um|~|ca\\.?|rund)? ?$");
/** «Arbeitsintervalle im Band 4:44–4:56/km», «Zielband 297–329 W»: gehoert zum Hauptblock. */
const ARBEIT_TEIL = rx("arbeit|intervall|belastung|zielband|zielbereich|hauptteil|wiederholung|(?:im|ins) band|abschnitte|blöcke");

// ── Stuecke ─────────────────────────────────────────────────────────────────

/** Ein Stueck Text, verneintes schon weg (`klar`) und im Wortlaut (`roh`). */
export type Text = { klar: string; roh: string };
export type Pause = {
  mass: Mass | null;
  ziele: ZielAngabe[];
  texte: Text[];
  satz: number;
  /** «…, dazwischen frei, Puls 115–135»: nur ein Zielwert hinter der Pause. In einer leichten Einheit gilt er fuer alles. */
  dahinter?: ZielAngabe[];
};
/**
 * auf, aus: Ein- und Auslaufen · block: Wiederholungen · kurz: Steigerungen, Antritte, Sprints ·
 * teil: ein Stueck mit Dauer · haelfte: erste oder zweite Haelfte · fuell: «danach locker weiter», ohne Dauer.
 */
export type Art = "auf" | "aus" | "block" | "kurz" | "teil" | "fuell" | "haelfte";
export type Stueck = {
  art: Art;
  angabe: Angabe | null;
  mass: Mass | null;
  n: Spanne | null;
  serien: Spanne | null;
  pause: Pause | null;
  serienpause: Pause | null;
  surge: { n: Spanne; mass: Mass; ziele: ZielAngabe[] } | null;
  /** «6×(3 Min bei 4:45/km + 2 Min bei 5:30/km)»: was in derselben Klammer folgt. */
  wechsel: { mass: Mass; ziele: ZielAngabe[]; texte: Text[] }[];
  ziele: ZielAngabe[];
  kadenz: KadenzStelle | null;
  texte: Text[];
  /** Was dazu gesagt ist, aber keinen eigenen Schritt ergibt, woertlich. */
  dazu?: string;
  satz: number;
  /** Zu einer anderen Sportart: «Danach 30 Min Stretching». */
  fremd?: true;
  /** Steigerungen IM Einlaufen: «darin 3 Steigerungen» sicher, «mit 3 Steigerungen», wenn die geplante Dauer es sagt. */
  imEinlaufen?: "sicher" | "vielleicht";
  /** Wo es in der Grundlage steht. */
  lage: "schluss" | "spaet" | null;
};
export type Sammlung = {
  stuecke: Stueck[];
  /** «Gesamt ca. 50 Min». */
  ganzes: Spanne | null;
  /** Was fuer die ganze Einheit gesagt ist, und seine Zielwerte. */
  kopf: Text[];
  kopfZiele: ZielAngabe[];
  /** Zielwerte aus einem eigenen Satz: fuer den Hauptteil. */
  hauptZiele: ZielAngabe[];
  kadenz: KadenzStelle | null;
  /** «zum Schluss ein paar lockere Antritte»: gesagt, aber ohne Zahl. */
  notizen: string[];
};

export const zeit = (m: Mass | null | undefined): Spanne | null => (m?.art === "zeit" ? m.w : null);
export const gleich = (a: Mass | null, b: Mass | null): boolean => !!a && !!b && a.art === b.art && Math.abs(a.w[0] - b.w[0]) < 0.01 && Math.abs(a.w[1] - b.w[1]) < 0.01;
export const nah = (a: number, b: number, anteil = 0.08, min = 3): boolean => Math.abs(a - b) <= Math.max(min, anteil * b);
export const klarVon = (x: { texte: Text[] }): string => x.texte.map((t) => t.klar).join(" ");
/** Ein Stueck Text fuer die Uhr: ohne Satzzeichen am Rand. */
export const wortlaut = (s: string): string => s.replace(/\s+/g, " ").replace(/^[\s,;:.(–-]+|[\s,;:.(–-]+$/g, "").replace(/ß/g, "ss");

/** Jeder Satzteil bekommt seine Rolle, oder die ganze Einheit bekommt einen Grund, warum nicht. */
export function sammle(teile: Satzteil[], original: string, e: { sport: WatchSport; durationMin?: number | null }): Sammlung | string {
  const stuecke: Stueck[] = [];
  const s: Sammlung = { stuecke, ganzes: null, kopf: [], kopfZiele: [], hauptZiele: [], kadenz: null, notizen: [] };
  const stand = {
    /** Wohin ein Satzteil ohne Menge gehoert: zum letzten Stueck oder zu dessen Pause. */
    zuletzt: null as Pause | Stueck | null,
    letztes: null as Stueck | null,
    /** «am Ende 200-m-Wiederholungen: …»: gilt fuer das naechste Stueck. */
    lage: null as Stueck["lage"],
    fremd: false,
    /** Der Satz mit «Insgesamt …»: was darin noch folgt, gilt fuer die ganze Einheit. */
    ganzerSatz: -1,
    /** Der Satz, der ein Stueck von eben nochmals nennt: «die 40 s über der Schwelle, RPE 9». */
    bezugSatz: -1,
    /** «6 zügige Abschnitte, je 3 Min»: die Anzahl steht vor der Laenge. */
    anzahl: null as { n: Spanne; teil: Satzteil } | null,
  };
  const anzahlen: { n: Spanne; wort: string }[] = [];
  const alles = teile.map((t) => bejaht(t.text)).join(" ");
  const zweiHaelften = ERSTE_HAELFTE.test(alles) && ZWEITE_HAELFTE.test(alles);

  const text = (t: Satzteil): Text => ({ klar: bejaht(t.text), roh: original.slice(t.ab, t.bis) });
  const neu = (art: Art, t: Satzteil, mehr: Partial<Stueck> = {}): Stueck => {
    const a = t.angabe;
    const x: Stueck = {
      art,
      angabe: a,
      mass: a?.mass ?? null,
      n: a?.n ?? null,
      serien: a?.serien ?? null,
      pause: a?.pause ? { mass: a.pause, ziele: [], texte: [], satz: t.satz } : null,
      serienpause: null,
      surge: null,
      wechsel: [],
      ziele: [...t.ziele],
      kadenz: t.kadenz,
      texte: [text(t)],
      satz: t.satz,
      lage: stand.lage ?? (SPAET.test(t.text) ? "spaet" : SCHLUSS.test(t.text) ? "schluss" : null),
      ...(stand.fremd ? { fremd: true as const } : {}),
      ...mehr,
    };
    stand.lage = null;
    stuecke.push(x);
    stand.letztes = stand.zuletzt = x;
    return x;
  };
  const zumKopf = (t: Satzteil) => {
    s.kopf.push(text(t));
    s.kopfZiele.push(...t.ziele);
    s.kadenz ??= t.kadenz;
  };
  /** Zum Stueck desselben Satzes, sonst zur ganzen Einheit. */
  const notiere = (wort: string, satz: number) => {
    // «Alle 10 Min …», «Zwei Anstiege …»: der Hinweis steht hinter «Locker, ».
    const worte = wort.slice(0, 1).toLowerCase() + wort.slice(1);
    const x = stand.letztes;
    if (x && x.satz === satz && (x.art === "teil" || x.art === "fuell" || x.art === "auf")) x.dazu = [x.dazu, worte].filter(Boolean).join(", ");
    else s.notizen.push(worte);
  };
  /** «mit ein paar Steigerungsgängen am Ende»: wie viele, entscheidet er selbst. Ein Hinweis, kein Schritt. */
  const hinweisAus = (t: Satzteil) => {
    const m = NOTIZ.exec(t.text);
    if (!m) return;
    const bis = t.ab + m.index + m[0].length;
    // «am Ende» trennt Satzteile und steht deshalb schon im naechsten.
    const wann = /^\s*(?:am ende|gegen ende|zum schluss)(?![a-z])/.exec(gleichLang(original.slice(bis)))?.[0].length ?? 0;
    notiere(wortlaut(original.slice(t.ab + m.index, bis + wann)), t.satz);
  };

  /** Stehen die Steigerungen im Einlaufen oder danach? */
  const imEinlaufen = (t: Satzteil): Partial<Stueck> => {
    const auf = stand.letztes?.art === "auf" ? stand.letztes : null;
    if (!auf) return {};
    if (DARIN.test(t.text)) return { imEinlaufen: "sicher" };
    return auf.satz === t.satz && /^[\s,;(]*mit(?![a-z])/.test(t.text) ? { imEinlaufen: "vielleicht" } : {};
  };

  const andere = e.sport === "cycling" ? /^[\s(;,]*(?:beim )?lauf(?:en)?\s*:?\s*$/ : /^[\s(;,]*(?:auf dem |beim )?(?:rad|radfahren|velo)\s*:?\s*$/;
  const familie = e.sport === "cycling" ? "rad" : "lauf";
  for (const [i, roh] of teile.entries()) {
    // «Rad oder Lauf (Laufen: Puls unter 145; Rad: Z1/Z2)»: fuer das Rad gilt die Zahl zum Laufen nicht.
    // «alle 10 Min 1 Min mit 95–105 U/min»: die Zahl gehoert zu dieser einen Minute, nicht zur Einheit.
    const notiz = NOTIZ.exec(roh.text);
    const imHinweis = (ab: number) => !!notiz && ab >= roh.ab + notiz.index && ab < roh.ab + notiz.index + notiz[0].length;
    const t: Satzteil = {
      ...roh,
      ziele: roh.trenner === ":" && i > 0 && andere.test(teile[i - 1].text) ? [] : roh.ziele.filter((z) => !imHinweis(z.ab)),
      kadenz: roh.kadenz?.familie === familie && !imHinweis(roh.kadenz.von) ? roh.kadenz : null,
    };
    const a = t.angabe;
    const [vorher, naechster] = [teile[i - 1], teile[i + 1]];
    // «Arbeitszeit im Zielband: 30 Min», «Auslaufen: 10 Min locker»: das Wort steht vor dem Doppelpunkt.
    const etikett = t.trenner === ":" && vorher && !vorher.angabe && vorher.satz === t.satz ? vorher : null;
    const klar = `${bejaht(etikett?.text ?? "")} ${bejaht(t.text)}`.trim();
    const folgt = naechster && !naechster.angabe && naechster.satz === t.satz ? bejaht(naechster.text) : "";
    const block = stuecke.findLast((x) => x.art === "block" || x.art === "kurz") ?? null;
    /** Die Pause ohne Zahl, die gerade genannt wurde: «Trabpause» vor «je ca. 1,5 Min». */
    // «… dazwischen frei gehen. Danach 6 Min joggen …»: der naechste Satz beginnt etwas Neues.
    const neuerTeil = !!block?.pause && t.satz !== block.pause.satz && (!(LOCKER.test(klar) || PAUSE_MIT_DAUER.test(klar)) || rx("(?<![a-z])(?:danach|dann|anschliessend|abschliessend|hauptteil|zum schluss|am ende)(?![a-z])").test(klar));
    const offenePause = block?.pause && !block.pause.mass && !neuerTeil && stand.zuletzt === block.pause && (/^[\s(:]*(?:je|jeweils|mit|von|a|ca|rund|etwa|~)/.test(t.text) || !AUS.test(klar));

    // «Danach 30 Min Stretching»: ab hier eine andere Sportart, bis wieder gefahren oder gelaufen wird.
    if (a ? FREMD.test(bejaht(t.text.slice(Math.max(0, a.ab - t.ab)))) : FREMD_KOPF.test(t.text)) stand.fremd = true;
    else if (stand.fremd && a && (AUF.test(klar) || RAD_ODER_LAUF.test(klar))) stand.fremd = false;

    if (!a) {
      const zwischen = !!block && PAUSE.test(klar);
      // «4×20 s Steigerungen: ruhig antraben, dann …» beschreibt die Steigerung.
      const imBlock = !!block && block === stand.letztes && t.satz === block.satz && rx("(?<![a-z])an(?:roll|trab|laufen)").test(klar);
      if (AUF.test(klar) && NICHT_AUF.test(klar)) continue;
      if (AUF.test(klar) && !zwischen && !imBlock && !stuecke.some((x) => x.art === "auf")) {
        if (t.inKlammer && stand.letztes?.art === "teil") stand.letztes.art = "auf";
        else neu("auf", t);
        continue;
      }
      if (AUS.test(klar) && !zwischen && !stuecke.some((x) => x.art === "aus")) {
        if (t.inKlammer && stand.letztes?.art === "teil") stand.letztes.art = "aus";
        else neu("aus", t);
        continue;
      }
      if (zwischen && block.pause?.mass && rx("z§|grundlage|steady").test(klar)) {
        neu("fuell", t);
        continue;
      }
      if (zwischen && t.satz - block.satz <= 1) {
        const p: Pause = { mass: null, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
        if (SERIENPAUSE.test(klar) && block.serien) block.serienpause ??= p;
        else if (!block.pause) block.pause = p;
        else {
          block.pause.ziele.push(...t.ziele);
          block.pause.texte.push(text(t));
        }
        stand.zuletzt = SERIENPAUSE.test(klar) && block.serien ? block.serienpause : block.pause;
        continue;
      }
      if (HAELFTE.test(klar) && !SPAET.test(klar) && (zweiHaelften || ZWEITE_HAELFTE.test(klar) || t.ziele.length > 0 || t.kadenz || naechster?.ziele.length || stuecke.some((x) => x.art === "haelfte"))) {
        neu("haelfte", t);
        continue;
      }
      if (DIE_ZWEITE.test(klar) && stand.letztes?.art === "haelfte" && stand.letztes.satz === t.satz) {
        neu("haelfte", t);
        continue;
      }
      hinweisAus(t);
      if ((REST.test(klar) || BIS_SCHLUSS.test(`${klar} ${folgt}`.replace(/\s+/g, " ")) || (WEITER.test(klar) && stand.letztes?.art === "auf")) && !t.inKlammer) {
        neu("fuell", t);
        continue;
      }
      const inNaechstes = t.trenner !== "(" && naechster?.trenner === ":" && !!naechster.angabe;
      if (!stuecke.length || inNaechstes || t.satz === stand.ganzerSatz) {
        zumKopf(t);
        continue;
      }
      const eigenerSatz = t.satz !== stand.letztes?.satz;
      // Ein Zielwert in einem eigenen Satz gehoert dem Hauptteil: «Als Orientierung am Leistungsmesser: 241–260 W».
      if (t.ziele.length > 0 && DURCHGEHEND.test(t.text)) s.kopfZiele.push(...t.ziele);
      else if (t.ziele.length > 0 && t.satz !== stand.bezugSatz && (ARBEIT_TEIL.test(klar) || eigenerSatz)) s.hauptZiele.push(...t.ziele.filter((z) => !NEBENBEI.test(gleichLang(original.slice(Math.max(0, z.ab - 40), z.ab)))));
      // «4–6 Steigerungen à 20 s, Kadenz 170–180» meint die Einheit, «… à 20 s (Kadenz 180–190)» die Steigerungen.
      else if (t.kadenz && !t.ziele.length && (eigenerSatz || (stand.letztes?.art === "kurz" && !(t.inKlammer && stand.zuletzt === stand.letztes)))) s.kadenz ??= t.kadenz;
      else if (stand.zuletzt) {
        // «…, 1 Min locker dazwischen — die zügigen Abschnitte im Grundlagenband (4:37–5:13/km)»: wieder die Belastung.
        if (block && stand.zuletzt === block.pause && ARBEIT_TEIL.test(klar)) stand.zuletzt = block;
        // «4×8 Min an der Schwelle, Pause je 1,5 Min (4:05–4:14/km)»: das Band gehoert der Belastung.
        const verrutscht = t.inKlammer && t.ziele.length > 0 && !!block && stand.zuletzt === block.pause && !block.ziele.length && !block.pause.texte.some((x) => LOCKER.test(x.klar));
        const z = verrutscht ? block : stand.zuletzt;
        z.ziele.push(...t.ziele);
        if (block && z === block.pause && t.ziele.length > 0 && !t.inKlammer && NUR_ZIEL.test(t.text)) block.pause.dahinter = [...(block.pause.dahinter ?? []), ...t.ziele];
        // Ein eigener Satz beschreibt meist die ganze Einheit, nicht das letzte Stueck.
        if (t.satz === z.satz || t.satz === stand.bezugSatz) z.texte.push(text(t));
        if ("kadenz" in z) z.kadenz ??= t.kadenz;
      }
      continue;
    }

    if (a.n && !a.mass) {
      // «6 Wiederholungen im Band …»: sagt nur nochmals, wie viele es sind.
      if (/wiederholung|wdh|intervall|abschnitt|bl(?:o|oe)ck|belastung|durchg|serie|runde/.test(a.wort)) {
        s.hauptZiele.push(...t.ziele);
        s.kopf.push(text(t));
        const links = gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab));
        if (DAVON.test(links) || NEBENSATZ.test(links)) continue;
        stand.anzahl = { n: a.n, teil: t };
        anzahlen.push({ n: a.n, wort: a.wort });
        continue;
      }
      // «mit 3–4 kurzen Einschüben nach Gefühl»: wann, entscheidet er selbst. Ein Hinweis, kein Schritt.
      // «Zwei Anstiege im Sitzen»: ebenso, es sind keine Antritte.
      if (/einsch/.test(a.wort) || !STEIGERUNG.test(klar)) {
        notiere(wortlaut(original.slice(/^\s*mit\s/.test(t.text) ? t.ab : a.ab, t.bis)), t.satz);
        continue;
      }
      // «Einwärmen 15 Min, mit 2–3 kurzen Beschleunigungen»: ein Teil des Einlaufens oder der Grundlage.
      neu("kurz", t, imEinlaufen(t));
      continue;
    }

    if (a.n && a.mass) {
      if (block && SURGE.test(klar) && !block.surge && zeit(a.mass) && zeit(block.mass)) {
        block.surge = { n: a.n, mass: a.mass, ziele: [...t.ziele] };
        stand.zuletzt = block;
        continue;
      }
      // «6 Hügelsprints: 6×8–10 s steil bergauf»: der Name und sein Mass, ein Block.
      const name = stand.letztes;
      // «3 Steigerungen, dann 3×12 Min an der Schwelle» sind zwei: so lang ist keine Steigerung.
      const einReiz = t.trenner === ":" || t.trenner === "(" || (a.mass.art === "zeit" ? a.mass.w[1] <= 0.75 : a.mass.w[1] <= 150);
      const doppelt = einReiz && name?.art === "kurz" && !name.mass && name.satz === t.satz && name.n?.[0] === a.n[0];
      if (doppelt) stuecke.pop();
      const kurz = doppelt || STEIGERUNG.test(klar) || ((zeit(a.mass)?.[1] ?? 9) <= 0.5 && !a.pause && !a.serien && !istHart(klar));
      const davor = doppelt ? name.texte : etikett ? [text(etikett)] : [];
      const x = neu(kurz ? "kurz" : "block", t, { ...(doppelt ? (name.imEinlaufen ? { imEinlaufen: name.imEinlaufen } : {}) : kurz ? imEinlaufen(t) : {}), texte: [...davor, text(t)] });
      stand.anzahl = null;
      // Im Wasser hat jede Uebung einen Namen: «Beinschlag mit Brett 4×25 m» oder «dann 6×50 m Technik».
      if (e.sport === "swimming") {
        const davorSteht = wortlaut(original.slice(Math.max(0, a.ab - 90), a.ab).replace(/\([^()]*\)/g, " ").split(/[,;:.]\s/).pop() ?? "").replace(/^(?:(?:dann|danach|anschliessend|und|je|jeweils|noch|zum (?:schluss|abschluss))(?:\s+|$))+/i, "");
        const dahinter = wortlaut(/^\s*((?:[a-zäöü-]+\s*){1,3}?)(?=\s(?:mit|bei|à|je|in|im)\s|[,;:.(]|$)/i.exec(original.slice(a.bis, t.bis))?.[1] ?? "");
        const uebung = [davorSteht, dahinter].find((w) => /[a-zäöü]{4}/i.test(w) && w.length <= 40);
        if (uebung) x.dazu = uebung[0].toUpperCase() + uebung.slice(1);
      }
      continue;
    }

    // Eine Menge ohne Anzahl.
    const m = a.mass!;
    const sek = zeit(m)?.[1] ?? 9;
    const links = gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab));
    // «STRUKTUR (55 Min): 10 Min einrollen, …»: die ganze Einheit, in Klammern.
    if (t.inKlammer && m.art === "zeit" && e.durationMin && nah(m.w[1], e.durationMin, 0.06, 2) && /^[\s\d.,:§-]*(?:min(?:uten)?|h)[\s).,;:]*$/.test(t.text)) {
      s.ganzes ??= m.w;
      continue;
    }
    // «ca. 44 Min mit Ein- und Ausrollen, 4×4 Min …»: die Dauer gehoert der Einheit, nicht dem Ausrollen.
    const dahinter = t.text.slice(a.bis - t.ab);
    if (!stuecke.length && m.art === "zeit" && (!e.durationMin || nah(m.w[1], e.durationMin, 0.08, 3)) && MIT_RAHMEN.test(dahinter)) {
      s.ganzes = m.w;
      zumKopf(t);
      const nur = { ...t, angabe: null, ziele: [], kadenz: null };
      if (AUS.test(dahinter)) neu("aus", nur);
      if (AUF.test(dahinter) || /(?<![a-z])ein-/.test(dahinter)) neu("auf", nur);
      continue;
    }
    // «200 m einschwimmen (ca. 7 Min)», «6×200 m (ca. 48–52 Sek)», «4×5 Min (20 Min)»: dieselbe Menge, anders gesagt.
    const davorDran = stand.letztes;
    if (t.inKlammer && davorDran?.mass && NUR_MENGE.test(t.text)) {
      const mal = (davorDran.n?.[1] ?? 1) * (davorDran.serien?.[1] ?? 1);
      if (davorDran.mass.art !== m.art || (mal > 1 && nah(m.w[1], davorDran.mass.w[1] * mal, 0.05, 0.5))) continue;
    }
    // «6 zügige Abschnitte, je 3 Min»: die Anzahl von eben und ihre Laenge.
    if (stand.anzahl && stand.anzahl.teil.satz === t.satz && !AUF.test(klar) && !AUS.test(klar) && !PAUSE_MIT_DAUER.test(klar) && (t.trenner === ":" || /^[\s(,:-]*(?:je|jeweils|a|von|zu|uber|ueber)(?![a-z])/.test(t.text))) {
      const { n, teil } = stand.anzahl;
      const mitAnzahl = { ...t, angabe: { ...a, n } };
      neu(STEIGERUNG.test(klar) ? "kurz" : "block", mitAnzahl, { ziele: [...teil.ziele, ...t.ziele], kadenz: teil.kadenz ?? t.kadenz, texte: [text(teil), text(t)] });
      stand.anzahl = null;
      continue;
    }
    // «1. Hälfte (~27 Min) locker».
    if (stand.letztes?.art === "haelfte" && !stand.letztes.mass && t.inKlammer && m.art === "zeit") {
      Object.assign(stand.letztes, { angabe: a, mass: m, ziele: [...stand.letztes.ziele, ...t.ziele] });
      stand.letztes.texte.push(text(t));
      continue;
    }
    // «6–8 Hügelsprints: 8–10 s steil bergauf».
    if (block?.art === "kurz" && !block.mass && stand.letztes === block && t.satz === block.satz && (sek <= 1 || (m.art === "strecke" && m.w[1] <= 400)) && !PAUSE_MIT_DAUER.test(klar)) {
      Object.assign(block, { angabe: a, mass: m, ziele: [...block.ziele, ...t.ziele] });
      block.texte.push(text(t));
      continue;
    }
    // «200-m-Wiederholungen am Ende: …», «in jedem 5-Min-Block», «30-Min-Test: …»: ein Name, keine Menge.
    if (a.wort && (!BEWEGUNG.test(a.wort) || (!stuecke.length && /:\s*$/.test(t.text)))) {
      if (!stuecke.length) zumKopf(t);
      stand.lage ??= SCHLUSS.test(klar) ? "schluss" : null;
      continue;
    }
    // «mehrmals 3 Min bewusst hochfrequent laufen»: wie oft, entscheidet er selbst.
    const ohneAnzahl = OHNE_ANZAHL.exec(links);
    if (ohneAnzahl) {
      if (ANZAHL_DAVOR.test(links.slice(0, ohneAnzahl.index)) && !/^(?:mehr|immer|zwisch|ab |hin |geleg)/.test(ohneAnzahl[0])) return "Anzahl nicht zuzuordnen";
      notiere(wortlaut(original.slice(a.ab - links.length + ohneAnzahl.index, t.bis)), t.satz);
      continue;
    }
    // «die 40 s über der Schwelle, die 20 s locker»: dasselbe Stueck nochmals. In einem Nebensatz («so, dass sich
    // die 3 Minuten durchhalten lassen») wird nichts Neues aufgezaehlt.
    const nebensatz = NEBENSATZ.test(links);
    if (nebensatz || NOCHMALS.test(links)) {
      const neuerRahmen = (AUF.test(klar) && !stuecke.some((x) => x.art === "auf")) || (AUS.test(klar) && !stuecke.some((x) => x.art === "aus"));
      const hatDasMass = (x: { mass: Mass | null } | null | undefined) => !!x?.mass && x.mass.art === m.art && m.w[0] >= x.mass.w[0] - 0.01 && m.w[1] <= x.mass.w[1] + 0.01;
      const inPause = LOCKER.test(klar) && !istHart(klar);
      const mitPause = stuecke.findLast((x) => hatDasMass(x.pause));
      const mitMass = stuecke.findLast((x) => hatDasMass(x));
      const ziel = inPause && mitPause ? mitPause.pause! : (mitMass ?? mitPause?.pause ?? null);
      if (!neuerRahmen && (ziel || nebensatz)) {
        if (ziel && !nebensatz) {
          ziel.ziele.push(...t.ziele);
          ziel.texte.push(text(t));
          stand.zuletzt = ziel;
          stand.bezugSatz = t.satz;
        }
        continue;
      }
    }
    // «4–6 Steigerungen à 20 s über 80–100 m»: dieselbe Wiederholung in Metern.
    if (block && stand.letztes === block && m.art === "strecke" && zeit(block.mass) && /(?:^|[\s(])(?:uber|ueber|ca\.?|rund|etwa|~)\s*$/.test(gleichLang(original.slice(Math.max(0, a.ab - 8), a.ab))) && !PAUSE_MIT_DAUER.test(klar)) continue;
    // «in den letzten 10 Minuten 4 Antritte»: der Ort, kein eigener Teil.
    if (rx("(?<![a-z])(?:den|der) letzten").test(klar) && naechster?.satz === t.satz && naechster.angabe?.n) {
      stand.lage = "schluss";
      continue;
    }
    stand.ganzerSatz = -1;
    const ersteMenge = !stuecke.length && m.art === "zeit" && !AUF.test(klar);
    const insgesamt = GANZES.test(klar);
    // «… 10 Min ausrollen. Ca. 46 Min.»: ein ganzer Satz nur aus einer Zahl ist die Summe, auch wenn sie nicht zur geplanten Dauer passt.
    const nurSumme = m.art === "zeit" && NUR_MENGE.test(t.text) && !teile.some((x) => x.ab !== t.ab && x.satz === t.satz && /[a-z]{3}/.test(x.text)) && teile.some((x) => x.satz !== t.satz && x.angabe?.mass);
    if (insgesamt || nurSumme || (ersteMenge && (/:\s*$/.test(t.text) || (/^[\s§.,:;-]*(?:ca\.?|rund|etwa|~)?[\s\d.,:-]*(?:min(?:uten)?|h|std)[\s.,;:]*$/.test(t.text) && !!e.durationMin && nah(m.w[1], e.durationMin, 0.08, 3))))) {
      if (m.art === "zeit") s.ganzes = m.w;
      if (insgesamt) stand.ganzerSatz = t.satz;
      zumKopf(t);
      continue;
    }
    if (ARBEIT.test(klar) && !AUF.test(klar) && !AUS.test(klar)) {
      s.hauptZiele.push(...t.ziele);
      if (!stuecke.some((x) => x.art === "block" || x.art === "teil")) s.kopf.push(text(t));
      continue;
    }
    // «nach der letzten Wiederholung 3 Min», «20 s locker zwischen den Surges». «12 Min ausrollen. Die Surges nicht
    // überziehen» ist dagegen das Ausrollen.
    const zwischenSurges = !!block?.surge && sek <= 1.5 && rx("surge").test(klar + folgt);
    if (block && !AUS.test(klar) && !AUF.test(klar) && (rx("nach (?:der|dem) letzten").test(t.text) || zwischenSurges)) continue;
    // «im letzten Drittel 30–60 s bei 174–188 W»: ein kurzer Reiz im Einrollen, kein eigener Schritt.
    if (stand.letztes?.art === "auf" && (zeit(m)?.[1] ?? 9) <= 1 && !stuecke.some((x) => x.art === "block")) {
      stand.letztes.dazu = wortlaut(original.slice(t.ab, t.bis));
      continue;
    }
    if (block && t.inKlammer) {
      // «13×30/15 s (30 s bei 220–235 W, 15 s locker bei 101–135 W)»: dieselben Zahlen nochmals, mit Ziel.
      if (gleich(m, block.mass)) {
        block.ziele.push(...t.ziele);
        block.texte.push(text(t));
        stand.zuletzt = block;
        continue;
      }
      if (block.pause && gleich(m, block.pause.mass)) {
        block.pause.ziele.push(...t.ziele);
        stand.zuletzt = block.pause;
        continue;
      }
    }
    // «mit je 2–3 Min lockerem Ausrollen dazwischen»: eine Pause, kein Ausklang.
    const zwischen = !!block && !block.pause?.mass && rx("dazwischen|zwischen (?:den|allen)|pause").test(`${klar} ${/^\s*dazwischen/.test(folgt) ? "dazwischen" : ""}`);
    if (AUF.test(klar) && !zwischen) {
      const da = stuecke.find((x) => x.art === "auf");
      if (da?.mass) return "zwei Aufwärmteile";
      if (da) Object.assign(da, { angabe: a, mass: m, ziele: [...da.ziele, ...t.ziele] });
      else {
        neu("auf", t);
        hinweisAus(t);
      }
      continue;
    }
    if (AUS.test(klar) && !zwischen && !offenePause) {
      const da = stuecke.find((x) => x.art === "aus");
      if (da?.mass) return "zwei Ausklänge";
      if (da) Object.assign(da, { angabe: a, mass: m, ziele: [...da.ziele, ...t.ziele] });
      else neu("aus", t);
      continue;
    }
    const pausenBlock = stuecke.findLast((x) => x.art === "block") ?? stuecke.findLast((x) => x.art === "kurz");
    // «danach 20 Min locker bergab» ist ein eigener Teil.
    // «Zurück jeweils 2 Min locker traben»: wohin die Zahl gehoert, steht vor dem «jeweils».
    const mitDavor = vorher && !vorher.angabe && vorher.satz === t.satz && /^(?:je|jeweils)$/.test(t.trenner) ? `${bejaht(vorher.text)} ${klar}` : klar;
    const wegZurueck = ZURUECK.test(mitDavor) && (zeit(m)?.[1] ?? 0) <= 8 && !rx("(?<![a-z])(?:danach|anschliessend|abschliessend|zum schluss|am ende)(?![a-z])").test(mitDavor);
    // «… 10 Min auslaufen. Trabpause 2 Min.»: ein Satz, der mit der Pause beginnt, meint die zwischen den Wiederholungen.
    const satzPause = t.satz !== stand.letztes?.satz && SATZ_PAUSE.test(mitDavor) && !SERIENPAUSE.test(mitDavor);
    if (pausenBlock && stand.letztes !== pausenBlock && !pausenBlock.pause?.mass && (ZWISCHEN_WDH.test(mitDavor) || wegZurueck || satzPause)) {
      pausenBlock.pause = { mass: m, ziele: [...t.ziele, ...(pausenBlock.pause?.ziele ?? [])], texte: [...(pausenBlock.pause?.texte ?? []), text(t)], satz: t.satz };
      stand.zuletzt = pausenBlock.pause;
      continue;
    }
    if (block && stand.letztes === block) {
      const p: Pause = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      // «3 Min locker zwischen den Serien»; «je 30 s traben, zwischen den Serien ganz locker» sind zwei Pausen.
      if (block.serien && (SERIENPAUSE.test(klar) || (SERIENPAUSE.test(folgt) && !/[,;]\s*$/.test(t.text)) || (block.pause?.mass && PAUSE_MIT_DAUER.test(klar + folgt)))) {
        block.serienpause = p;
        stand.zuletzt = p;
        continue;
      }
      const alsPause = offenePause || PAUSE_MIT_DAUER.test(klar) || PAUSE.test(folgt) || wegZurueck || (LOCKER.test(klar) && /^(?:\/|\+|mit|je|jeweils|und|,)$/.test(t.trenner) && !SCHLUSS.test(klar));
      if (alsPause && !block.pause?.mass) {
        block.pause = block.pause ? { ...p, ziele: [...p.ziele, ...block.pause.ziele], texte: [...block.pause.texte, ...p.texte] } : p;
        stand.zuletzt = block.pause;
        // «zuerst 4×5 Min, danach 2×4 Min, zwischen allen 3 Min»: gilt auch fuer den Block davor. Die Gehpause
        // der Hügelsprints gilt fuer die Kadenz-Bloecke davor nicht.
        if (block.art === "block" && !block.kadenz) for (const b of stuecke) if (b.art === "block" && b !== block && !b.kadenz && !b.pause?.mass && b.satz === block.satz) b.pause = block.pause;
        continue;
      }
    }
    // Beides wird wiederholt, auch wenn das zweite keine Pause ist.
    if (block && a.ab < (block.angabe?.gruppeBis ?? -1)) {
      const w = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      block.wechsel.push(w);
      stand.zuletzt = w;
      continue;
    }
    // «ueber 20 s auf etwa 90 Prozent hochziehen»: die Belastung nochmals, in Worten.
    if (block && t.satz === block.satz && gleich(m, block.mass)) {
      block.texte.push(text(t));
      continue;
    }
    // «10 Min locker, 10 Min zügig, dazwischen 2 Min Pause»: wozwischen, steht nicht da.
    if (rx("(?<![a-z])(?:dazwischen|zwischen den|zwischen allen)(?![a-z])").test(klar)) return "Pause ohne Block";
    if ((zeit(m)?.[0] ?? 9) < 1) return "Sekunden ohne Anzahl";
    neu(HAELFTE.test(klar) && !SPAET.test(klar) ? "haelfte" : "teil", t);
    hinweisAus(t);
  }
  // «6 Intervalle an der Schwelle», und nirgends, wie lange: das darf nicht als Dauerlauf auf die Uhr.
  const wdh = stuecke.filter((x) => x.art === "block" || x.art === "kurz");
  const inBloecken = stuecke.filter((x) => x.art === "block");
  const summe = inBloecken.reduce((x, b) => x + (b.n?.[1] ?? 0) * (b.serien?.[1] ?? 1), 0);
  const trifft = (n: Spanne, wert: Spanne | null | undefined): boolean => !!wert && wert[0] <= n[1] && wert[1] >= n[0];
  const ohneLaenge = anzahlen.find(({ n }) => !wdh.some((b) => trifft(n, b.n) || trifft(n, b.serien)) && !trifft(n, [summe, summe]) && !trifft(n, [inBloecken.length, inBloecken.length]));
  if (ohneLaenge) return `${ohneLaenge.n[0]} ${ohneLaenge.wort} ohne Länge`;
  // «rund 40 Min lockeres Ausfahren»: das ist die Einheit, nicht ihr Ausklang.
  if (e.durationMin && !stuecke.some((x) => !x.fremd && (x.art === "teil" || x.art === "block"))) for (const x of stuecke) if ((x.art === "aus" || x.art === "auf") && (zeit(x.mass)?.[1] ?? 0) >= 0.6 * e.durationMin) x.art = "teil";
  return s;
}
