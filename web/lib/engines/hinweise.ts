// Derselbe Hinweis hoechstens einmal pro Woche, die Lastpruefung nur, wenn sich etwas aendert
// (R-151, 24.12.2026).
//
// Gemessen an 3553 Nachrichten des Coachs aus drei Monaten: «früh ins Bett, Schlaf ist dein grösster
// Hebel» stand in rund 170 davon, 134-mal keine sieben Tage nach dem letzten Mal. «Ich verschärfe heute
// nichts» und «kein Grund zum Zurückschrauben» in rund 200, meist ohne dass jemand danach gefragt hatte.
// Beim dritten Mal liest es niemand mehr, und der Hinweis, der zaehlt, geht darin unter.
//
// Eine Liste von Themen, jedes mit den Mustern seiner Ratschlaege. Aehnlichkeit taugt dafuer nicht: die
// aehnlichsten Saetze sind Systemmeldungen und Planbeschreibungen. Kein Hinweis ist ein Messwert
// («7.2 h Schlaf») und eine Menge fuer genau diese Einheit («noch 300 ml»): die regelt seine Einstellung
// zum Essen (lib/essensvorschlag.ts).
//
// Gestrichen wird so wenig wie moeglich: «Morgen 45 Min locker, heute früh ins Bett.» behaelt den
// ersten Teil. Rein, ohne Datenbank: die Regeln stehen in tests/hinweise.test.mjs.

import { koerperStellen } from "../koerperRegion";
import { saetzeMitStelle } from "./aussagen";
import { STARTWERTE } from "../startwerte";
import { klar, ohneMarker } from "./fragen";

export type HinweisThema = "schlaf" | "extra" | "kleidung" | "trinken" | "last" | "pruefung";

/** «Morgen früh» ist eine Uhrzeit, kein Rat. */
const FRUEH = "(?<!(?:morgen|gestern) )(?:frueh(?:er|zeitig)?|zeitig|rechtzeitig)";
const INS_BETT = "(?:ins bett|zu bett|schlafen|hinlegen|runter|in die federn)";
const SCHLAF = "(?:schlaf\\w*|naechte|nacht)";
const HEBEL = String.raw`(?:\w*hebel|prioritaet|flaschenhals|knackpunkt|engpass|trainingspartner|medizin|wichtigste\w* (?:baustein|training|punkt|einheit))`;
const NICHTS = "(?:nicht|nichts|nie|kein\\w*)";
const DRAUFPACKEN = "drauf(?:zu)?(?:pack|setz|leg|sattel)\\w*";
const PACK = "(?:pack|setz|leg|sattel|haeng)\\w*";
const ICH = String.raw`\b(?:ich|wir)\b`;
/** Bei Krankheit und Schmerz ist «keine Belastung» eine Anweisung, keine Floskel. */
const GESUNDHEIT = /\b(?:atemnot|fieber|krank\w*|symptom\w*|\w*schmerz\w*|verletz(?!ungs(?:schutz|proph|praev|vorb))\w*|schwindel|arzt|aerzt\w*)/;

type Thema = {
  thema: HinweisThema;
  /** So steht es in der Zeile fuers Modell. */
  name: string;
  ist: readonly RegExp[];
  nicht?: RegExp;
  /** Im selben Satz gehoert auch das zum Hinweis: «Das ist dein grösster Hebel — heute früh ins Bett.» */
  auch?: RegExp;
  /** Geht es im Satz um Krankheit oder eine Koerperstelle, ist es eine Anweisung und kein Hinweis. */
  nurGesund?: true;
  /** `nicht` gilt fuer den ganzen Satz: «Trinken nicht vergessen: noch einen halben Liter.» */
  nichtImSatz?: true;
  /** Kein Wochen-Hinweis: steht nur da, wenn sich am Plan etwas aendert. */
  nurBeiAenderung?: true;
  /** Erst der ganze Satz ist der Hinweis, und er faellt ganz weg. */
  ganzerSatz?: (satz: string) => boolean;
  /** Schreibt er davon, darf der Hinweis im Chat noch einmal kommen. */
  beiIhm: RegExp;
};

/** Form, Ermuedung und Last als Lage. «Ist das Ermüdung und kein Grund, langsamer zu treten» ist eine Anweisung. */
const LAGE = /\b(?:die|der|deine[rn]?) (?:\w+ )?(?:form|ermuedung|last|belastung)\b|\bform (?:[-+−]?\d|(?:ist|liegt|steht|bei|mit)\b)|\b(?:last|belastung) (?:ist |bleibt |weiter )?unauffaellig\b/;
const ALLES_BLEIBT =
  /\bkein(?:en|erlei)? (?:grund|anlass)\b(?! (?:zur|zum|fuer)\b)|\bspricht (?:\w+ )?nichts\b|\bnichts (?:spricht|gekuerzt|gestrichen|zurueckzunehmen|zu (?:kuerzen|aendern|streichen|drehen))\b|\bbleib\w*\b[^.;:]{0,30}\b(?:wie (?:geplant|er|sie|es)|stehen|unveraendert|genau so)\b|\bwie geplant\b/;
/** Eine Uhrzeit, eine Dauer, ein Umfang: dann sagt der Satz auch, was zu tun ist. */
const VORGABE = /\d:\d\d|\d ?(?:°|(?:x|min\w*|km|h|std|stunden|w|watt|sek\w*|mal|bpm|grad)\b)/;
/** «Genau wie geplant gelaufen, 43 TSS Belastung» ist ein Lob. */
const GELAUFEN = /\b(?:war|waren|hast|habt|gelaufen|gefahren|absolviert|geschafft|erledigt|durchgezogen)\b/;
/** «Form -8 und steigend — heute wird nichts gekürzt»: jeder Teil ist Lage oder «es bleibt», und mehr steht nicht da. */
function begruendetBleibt(satz: string): boolean {
  const teile = teileVon(ohneMarker(satz)).map((s) => klar(s.text));
  return (
    !VORGABE.test(klar(satz)) &&
    !GELAUFEN.test(klar(satz)) &&
    teile.some((t) => LAGE.test(t)) &&
    teile.some((t) => ALLES_BLEIBT.test(t)) &&
    teile.every((t) => LAGE.test(t) || ALLES_BLEIBT.test(t) || (woerter(t) < 6 && !EINHEIT.test(t)))
  );
}

const THEMEN: readonly Thema[] = [
  {
    thema: "schlaf",
    name: "frueher ins Bett, Schlaf als wichtigster Hebel",
    ist: [
      new RegExp(String.raw`${FRUEH}\b[^.;:]{0,18}\b${INS_BETT}\b|\b${INS_BETT}\b[^.;:]{0,12}\b${FRUEH}\b|^\W*schlaf (?:heute|bitte|jetzt|mal)\b`),
      /\b(?:ab|direkt|zuegig|dann) ins bett\b/,
      new RegExp(String.raw`\b${SCHLAF}\b[^.;]{0,45}\b${HEBEL}\b|\b${HEBEL}\b[^.;]{0,45}\b(?:${SCHLAF}|bett)\b`),
      /(?<!\b(?:so|zu|mit) )\b(?:mehr|genug|genuegend|ausreichend|viel|ordentlich) schlaf(?:en)?\b(?! als)|\bschlaf nachhol\w*|\bnachschlafen\b/,
      /\b(?:goenn dir|gib dir|hol dir|sorg\w* fuer|brauchst)\b[^.;:]{0,30}\b(?:nacht|naechte|schlaf)\b|\bzaehlt\b[^.;:]{0,20}\bnur noch (?:der )?schlaf\b/,
    ],
    nicht: /\bgute nacht\b|\bschlaf gut\b|\bgewesen\b|\b(?:hast|hat) (?:du )?(?:ihn|es|sie)\b[^.;]{0,20}\b(?:gezogen|geholt)\b|\bhat funktioniert\b/,
    auch: new RegExp(String.raw`\b${HEBEL}\b`),
    beiIhm: /schlaf|schlief|\bbett\b|\bnacht\b|naechte|\bwach\b/,
  },
  {
    thema: "extra",
    name: "nichts zusaetzlich draufpacken",
    ist: [
      new RegExp(String.raw`\b${NICHTS}\b[^.;:]{0,30}\b${DRAUFPACKEN}|\b${DRAUFPACKEN}[^.;:]{0,12}\bnichts\b`),
      new RegExp(String.raw`\bnichts\b[^.;:]{0,22}\b(?:oben)?drauf\b|\b${PACK}\b[^.;:]{0,30}\b${NICHTS}\b[^.;:]{0,25}\b(?:oben)?drauf\b|\bnicht (?:noch|auch) [^.;:]{0,20}\bobendrauf\b`),
      /\bnichts (?:zusaetzliches|extra)\b/,
    ],
    nicht: new RegExp(ICH),
    nurGesund: true,
    beiIhm: /drauf|zusaetzlich|\bextra\b|\bmehr\b|\bnoch (?:was|etwas|ein\w*)\b/,
  },
  {
    thema: "kleidung",
    name: "waermer anziehen",
    ist: [
      /\bzieh\w*\b[^.;]{0,50}\b(?:warm|waermer|schicht|lage|lang)\b|\bwarm (?:an(?:ziehen|gezogen)?|einpacken)\b|\b(?:schicht|lage) (?:mehr|waermer)\b|\b(?:nimm|pack)\b[^.;]{0,40}\bjacke\b|\bwaermer an(?:ziehen|gezogen)?\b/,
    ],
    nicht: /\b(?:glatt\w*|glaette|eis|eisig\w*|gewitter|sturm\w*|unwetter)\b|\bnicht zu warm\b/,
    nichtImSatz: true,
    beiIhm: /anzieh|angezogen|kleid|jacke|\bkalt\b|kaelte|\bfrier|\bfror|handschuh|wetter/,
  },
  {
    thema: "trinken",
    name: "genug trinken",
    ist: [/\b(?:genug|viel|ausreichend|ordentlich|gut|mehr|regelmaessig)\b[^.;:,]{0,14}\b(?:trinken|trink)\b|\btrink\w*\b[^.;:,]{0,20}\b(?:genug|viel|ausreichend|ordentlich|regelmaessig|nicht vergessen)\b/],
    // Eine Menge gehoert zur Einheit, und bei Hitze ist es keine Floskel.
    nichtImSatz: true,
    nicht: /\d ?(?:ml|l|dl)\b|\bliter\b|\bwie ?viel\b|\bhitze\b|\bheiss\b|\b(?:2[5-9]|3\d) ?(?:°|grad)|\bflug\b|\beinpack\w*|\bmusst du\b[^.;]{0,40}\bnicht\b/,
    nurGesund: true,
    beiIhm: /trink|trank|durst|fluessig|wasser|elektrolyt|natrium|\bsalz/,
  },
  {
    // «Ich verschärfe heute nichts», «kein Grund zum Zurückschrauben»: sagt nur, dass alles bleibt.
    thema: "last",
    name: "nichts verschaerfen, kein Grund zum Zurueckschrauben",
    nurBeiAenderung: true,
    ist: [
      new RegExp(String.raw`\b${NICHTS}\b[^.;]{0,45}\bverschaerf\w*|\bverschaerf\w*[^.;]{0,30}\b${NICHTS}\b|\bohne verschaerfung\b|\bschaerfe\b[^.;]{0,30}\b${NICHTS}\b`),
      // «Das habe ich nicht drauf» ist etwas anderes.
      new RegExp(String.raw`${ICH}[^.;]{0,40}\b${NICHTS}\b[^.;]{0,20}\b${DRAUFPACKEN}\b|${ICH}[^.;]{0,40}\b(?:nichts|kein\w*)\b[^.;]{0,20}\b(?:oben)?drauf\b|\b${PACK} ich\b[^.;]{0,30}\b${NICHTS}\b[^.;]{0,16}\b(?:oben)?drauf\b`),
      new RegExp(String.raw`\bschraube ich\b[^.;]{0,40}\b${NICHTS}\b[^.;]{0,20}\b(?:zurueck|hoch|runter)\b`),
      /\bkein(?:en|erlei)? (?:grund|anlass)\b[^.;]{0,30}\b(?:zurueck\w*|zu ?kuerzen|kuerzen|einzugreifen|eingreifen|streichen|aendern|reduzieren)\b/,
    ],
    ganzerSatz: begruendetBleibt,
    nurGesund: true,
    beiIhm: /last|\bform\b|\bpensum|umfang|intensi|\bhart|\blocker|erhol|muede|kaputt|\bzu viel|\bzuviel|\bfit\b|steiger|verschaerf|streich|kuerz|trainier|\bplan\b|einheit/,
  },
  {
    // Was die Pruefung gerechnet hat. Im Chat ist es fast immer die Antwort auf seine Frage und bleibt.
    thema: "pruefung",
    name: "Ueberlastungs-Pruefung, Load Ratio, RPE bei gleichem Pensum",
    nurBeiAenderung: true,
    ist: [
      /\b(?:ueber|be)lastungs[- ]?(?:pruefung|check|urteil|signal\w*|lage)\b|\bueberlastung (?:ist |bleibt )?(?:unauffaellig|im rahmen|bei beobachten)\b/,
      /\bgerechnete[sn]? urteil\b|\burteil des gates?\b|\bgate (?:ist |bleibt )?gruen\b/,
      /\bgleiche[mn] pensum\b|\bload ratio\b|\bbelastungsverhaeltnis\b|\bakuter? (?:zu|und) chronischer?\b/,
    ],
    nurGesund: true,
    beiIhm: /./,
  },
];

/** Grob, fuer die Abfrage in der Datenbank: eine Nachricht ohne eines dieser Woerter gibt keinen Wochen-Hinweis. */
export const HINWEIS_WOERTER = "schlaf|bett|nacht|n(ä|ae)chte|hinleg|runter|federn|drauf|zus(ä|ae)tzlich|extra|w(ä|a|ae)rm|schicht|lage|lang|jacke|trink";

type Stueck = { davor: string; text: string };

/** Ein Komma in einer Klammer trennt nichts: «der Schlaf (6,9 h, viele Nächte drunter) bleibt …». */
const inKlammer = (text: string, bis: number): boolean => {
  const davor = text.slice(0, bis);
  return davor.lastIndexOf("(") > davor.lastIndexOf(")");
};

function zerlege(text: string, trenner: RegExp): Stueck[] {
  const out: Stueck[] = [];
  let von = 0;
  let davor = "";
  for (const m of text.matchAll(trenner)) {
    if (inKlammer(text, m.index)) continue;
    out.push({ davor, text: text.slice(von, m.index) });
    davor = m[0];
    von = m.index + m[0].length;
  }
  out.push({ davor, text: text.slice(von) });
  return out;
}
const fuege = (s: readonly Stueck[]): string => s.map((x, i) => (i === 0 ? x.text : x.davor + x.text)).join("");
/** Die Teile eines Satzes, am Gedankenstrich, Strichpunkt und Doppelpunkt. Ein Hinweis steht immer in einem davon. */
const teileVon = (satz: string): Stueck[] => zerlege(satz, /\s+[—–]\s+|;\s+|:(?:\*\*)?\s+/g);

const trifft = (t: Thema, teil: string): boolean => {
  const n = klar(teil);
  return !t.nicht?.test(n) && t.ist.some((r) => r.test(n));
};
const themenIm = (satz: string, themen: readonly Thema[] = THEMEN): Thema[] => {
  const teile = teileVon(satz);
  // Die Hand ist fast immer ein Mass fuers Essen: «eine Handfläche Protein».
  const n = klar(satz);
  const gesund = !GESUNDHEIT.test(n) && ![...koerperStellen(satz)].some((s) => s !== "hand");
  return themen.filter((t) => (gesund || !t.nurGesund) && !(t.nichtImSatz && t.nicht?.test(n)) && (teile.some((s) => trifft(t, s.text)) || t.ganzerSatz?.(satz)));
};
const istFrage = (satz: string): boolean => /\?["»”“*_)\]\s]*$/.test(satz);

/** Welche Hinweise dieser Text gibt, mit dem Satz dazu. Eine Frage ist kein Hinweis. */
export function hinweiseIm(text: string): { thema: HinweisThema; satz: string }[] {
  return saetzeMitStelle(ohneMarker(text)).flatMap(({ satz }) => (istFrage(satz) ? [] : themenIm(satz).map((t) => ({ thema: t.thema, satz: satz.trim() }))));
}

// ── HERAUSSCHNEIDEN ─────────────────────────────────────────────────────────

const woerter = (s: string): number => klar(s).split(" ").filter((w) => /[a-z]/.test(w)).length;
const ohneUnd = (s: string): string => s.replace(/^\W*(?:und|aber|denn|sondern)\s+/i, "");

/** Dieser Teil haengt am gestrichenen davor: «— das zählt morgen mehr als jede Zusatzminute», «— dann bist du frisch». */
const HAENGT =
  /^\W*(?:(?:und |also |aber )?(?:dann|damit|weil|denn|so|sonst|nicht|mehr|genau|deshalb|darum|da|dafuer|sondern|statt|gerade|vor allem|sie|es)\b|(?:das|die|der|dies\w*|was) (?:ist|sind|war\w*|waere\w*|holt|holst|zaehlt|bringt|hilft|macht|gibt|entscheidet|kostet|reicht|traegt|haengt|nimmt|braucht|passt|kommt|heisst|wird|kann\w*|wirkt|sagt|merkst|spuerst|einzige|letzte|wollen|will)\b)/;
const VERB =
  /\b(?:ist|sind|war|waren|steh(?:t|en)|bleib(?:t|en)?|komm(?:t|en)?|hat|hast|habe|haben|lieg(?:t|en)|geht|geh|laeuft|passt|zaehlt|reicht|gilt|mach\w*|halt\w*|nimm|iss|trink|lass|fahr|lauf|kannst|musst|darfst|sollst|hilft|wird|werden|gib|leg|nutz|sieht|sehe|schaue|melde|trage)\b/;
const EINHEIT = /\b\S*(?:lauf|laeufe|longrun|einheit\w*|training|intervalle?|schwelle|kraft|test|rad\w*|ausfahrt|grundlage|rennen|match|spiel|ruhetag)\b/;
const ESSEN = /\b(?:essen|\w*mahlzeit|snack|faust|handflaeche|handvoll|protein|kohlenhydrat\w*|kh)\b/;
const AUFFORDERUNG = /^\W*(?:nimm|leg|mach|halt\w*|lauf|fahr|iss|trink|test\w*|achte|lass|setz|start\w*|beginn\w*|meld\w*|sag|schreib|pack|bring|roll|geh|bleib|dehn\w*|schieb|streich)\b/;
/** Ein eigener Satz: «morgen bleibt es bei 45 Min locker», «der Longrun bleibt im Band», «nimm Licht mit», «das Abendessen mit Protein». */
const stehtAllein = (s: string): boolean => {
  const n = klar(ohneUnd(s));
  return (
    (AUFFORDERUNG.test(n) && woerter(n) > 2) ||
    /^\W*(?:ein\w*|das|die|dein\w*|etwas) (?:\S+ )?(?:essen|\w*mahlzeit|\w*essen|snack|faust|handflaeche|handvoll)\b/.test(n) ||
    (/^\W*(?:morgen|uebermorgen|heute|am|um|ab|(?:(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch)\w*|ich)\b/.test(n) && (VERB.test(n) || /\d/.test(n))) ||
    (new RegExp(String.raw`^\W*(?:der|die|das|den|dein\w*) (?:\S+ ){0,2}(?:\d|${EINHEIT.source})`).test(n) && VERB.test(n))
  );
};
/** Ohne den Hauptsatz dahinter ist das kein Satz: «wenn du die Gelegenheit hast», «bei HRV 30». */
const NEBENSATZ = /^\W*(?:weil|wenn|falls|nachdem|bevor|damit|obwohl|sobald|solange|dass|ob)\b/;
const VORSPANN = /^\W*(?:da|bei|nach|mit|ohne|trotz|vor|oder|zum?|zur|fuer)\b/;
/** «eigentlich nur eins», «entscheidend ist nur», «der eine Hinweis»: da fehlt der Hinweis selbst. */
const OFFEN = /\b(?:eins|eines|nur|bewusst|frueh|zeitig|heute|abend|jetzt|eher|lieber|bitte|also|noch|zu|nicht|und|oder|dem|der|die|das|hinweis|punkt|sache|tipp|rat|grund|gilt)\W*$/;
/** «Für jetzt:», «Der einzige Hebel, der zählt:», «Das passt genau in den Status:»: faellt weg, was so angekuendigt ist, faellt auch das. */
const kuendigtNurAn = (s: string): boolean => {
  const n = klar(ohneUnd(s));
  return NEBENSATZ.test(n) || /^\W*was\b/.test(n) || (woerter(n) < 10 && !/\d/.test(n) && !EINHEIT.test(n));
};
const stehtNichtAllein = (s: string): boolean => {
  const n = klar(ohneUnd(s));
  return VORSPANN.test(n) && !VERB.test(n) && !ESSEN.test(n);
};

const bestehtVorn = (s: string): boolean => {
  const n = klar(ohneUnd(s));
  if (woerter(n) < 3 || OFFEN.test(n)) return false;
  if (NEBENSATZ.test(n)) return zerlege(s, /,\s+/g).length > 1;
  return !VORSPANN.test(n) || VERB.test(n) || ESSEN.test(n) || n.includes(":");
};

/** Haengt an dem, was davor steht: das ist ein Satzgefuege und keine Aufzaehlung. */
const VERBUNDEN = /^\W*(?:aber|als|also|da|daher|darum|denn|deshalb|deswegen|die (?:du|ich)|doch|du|er|es|ich|sie|so|sondern|somit|sonst|statt|weil|weshalb|wie|wir|wo|womit)\b/;
/** «Fürs Spiel: warm anziehen, Salz dazu, danach eine Portion mit Protein»: in einer Aufzaehlung faellt nur der eine Punkt weg. */
function ohnePunkt(t: readonly Stueck[], istEs: (s: string) => boolean): string {
  if (t.some((s) => VERBUNDEN.test(klar(s.text)))) return "";
  const rest: Stueck[] = [];
  let weg = false;
  for (const s of t) {
    const n = klar(s.text);
    weg = istEs(s.text) || (weg && (HAENGT.test(n) || NEBENSATZ.test(n)));
    if (!weg) rest.push(s);
  }
  const aus = fuege(rest);
  return rest.length > 0 && rest.length < t.length && !istEs(aus) && woerter(aus) > 2 && !OFFEN.test(klar(aus)) && !NEBENSATZ.test(klar(aus)) ? aus : "";
}

/** Innerhalb eines Teils: nur das Komma-Stueck mit dem Hinweis faellt weg, wenn der Rest allein steht. */
function kuerzeTeil(text: string, istEs: Erkennung, aufzaehlung: boolean, bleibt: Erkennung): string {
  if (aufzaehlung) {
    const t = zerlege(text, /,\s+(?:und\s+)?|\s+und\s+/g);
    const aus = t.length > 2 ? ohnePunkt(t, istEs) : "";
    if (aus) return aus.trim();
  }
  let rest = text;
  for (let runde = 0; runde < 4 && rest && istEs(rest); runde++) {
    const t = zerlege(rest, /,\s+(?:und\s+)?|\s+und\s+/g);
    let i = t.length - 1;
    while (i > 0 && !istEs(fuege(t.slice(i)))) i--;
    let j = i;
    while (j < t.length - 1 && !istEs(fuege(t.slice(i, j + 1)))) j++;
    // «…, aber es ist langsam der Punkt, wo du früher ins Bett gehst»: der Satz davor braucht ihn.
    if (i > 0 && /^\W*(?:dass|wo|wie|ob|damit|was)\b/.test(klar(t[i].text))) i--;
    // «…, und weil zwei müde Morgen offen sind, wird Donnerstag nicht verschärft»: der Nebensatz gehoert dazu.
    if (i > 0 && !/und/.test(t[i].davor) && NEBENSATZ.test(klar(t[i - 1].text)) && (i === 1 || /und/.test(t[i - 1].davor))) i--;
    while (i > 0 && !bestehtVorn(fuege(t.slice(0, i))) && !bleibt(fuege(t.slice(0, i)))) i--;
    const vorn = fuege(t.slice(0, i));
    const k = t.findIndex((_, n) => n > j && (stehtAllein(fuege(t.slice(n))) || bleibt(fuege(t.slice(n)))));
    const hinten = k < 0 ? "" : fuege(t.slice(k));
    rest = vorn && hinten ? `${vorn}, ${hinten}` : vorn || hinten;
  }
  return rest.trim();
}

const gross = (s: string): string => s.replace(/^([\s*_«"„(]*)([a-zäöü])/, (_, v: string, b: string) => v + b.toUpperCase());

type Erkennung = (teil: string) => boolean;

/**
 * Der Satz ohne die Teile, die `istEs` nennt: "" heisst, es bleibt nichts Eigenes uebrig. `bleibt` nennt
 * Teile, die auch ohne das Gestrichene davor etwas sagen (lib/textVorlieben.ts).
 */
export function satzOhne(satz: string, istEs: Erkennung, bleibt: Erkennung = () => false): string {
  const punkt = /^\s*(?:[-•*]\s+|\d+\.\s+)?/.exec(satz)![0];
  const inhalt = satz.slice(punkt.length);
  const ende = /[.!…]+(?=["»”“*_)\]\s]*$)/.exec(inhalt)?.[0] ?? "";
  const teile = teileVon(inhalt);
  const rest: Stueck[] = [];
  let weg = false;
  for (const s of teile) {
    const doppelpunkt = s.davor.startsWith(":");
    const eigen: string = istEs(s.text)
      ? kuerzeTeil(s.text, istEs, doppelpunkt, bleibt)
      : weg && !bleibt(s.text) && (HAENGT.test(klar(s.text)) || ((rest.length === 0 || doppelpunkt) && !stehtAllein(s.text)))
        ? ""
        : s.text;
    weg = eigen === "";
    if (eigen) rest.push({ ...s, text: eigen });
    else if (rest.length > 0 && !bleibt(rest.at(-1)!.text) && (stehtNichtAllein(rest.at(-1)!.text) || (doppelpunkt && kuendigtNurAn(rest.at(-1)!.text)))) rest.pop();
  }
  let aus = fuege(rest).trim();
  if (woerter(aus) < 2 || (rest.length === 1 && !bleibt(aus) && ((OFFEN.test(klar(aus)) && !/\d/.test(aus)) || stehtNichtAllein(aus)))) return "";
  if (rest[0].davor !== teile[0].davor || !inhalt.startsWith(rest[0].text)) aus = gross(ohneUnd(aus));
  if ((aus.match(/\*\*/g) ?? []).length % 2 === 1) aus = aus.replace(/\*\*/g, "");
  aus = aus.replace(/[\s,;:–—-]+$/, "");
  return punkt + (ende && !/[.!?…]["»”“*_)\]]*$/.test(aus) ? aus + ende : aus);
}

/** So viele Buchstaben muessen ohne den Hinweis noch dastehen: ein Satz, nicht nur «Guten Morgen!». */
const REST_ZEICHEN = 20;

/** Dieselbe Nachricht ohne diese Hinweise. Traegt sie sonst nichts, bleibt sie, wie sie ist. */
export function ohneHinweise(text: string, gesperrt: ReadonlySet<HinweisThema>): { text: string; gestrichen: { thema: HinweisThema; satz: string }[] } {
  const themen = THEMEN.filter((t) => gesperrt.has(t.thema));
  const gestrichen: { thema: HinweisThema; satz: string }[] = [];
  let aus = text;
  for (const { satz, von, bis } of saetzeMitStelle(text).reverse()) {
    if (/^\s*\[\[/.test(satz) || istFrage(satz)) continue;
    const treffer = themenIm(satz, themen);
    if (treffer.length === 0) continue;
    const neu = treffer.some((t) => t.ganzerSatz?.(satz)) ? "" : satzOhne(satz, (s) => treffer.some((t) => trifft(t, s) || t.auch?.test(klar(s))));
    gestrichen.unshift(...treffer.map((t) => ({ thema: t.thema, satz: satz.trim() })));
    aus = aus.slice(0, von) + neu + (neu ? aus.slice(bis) : aus.slice(bis).replace(/^[ \t]+/, ""));
  }
  if (gestrichen.length === 0) return { text, gestrichen };
  aus = aus.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  return ohneMarker(aus).replace(/[^a-zäöüA-ZÄÖÜ]/g, "").length >= REST_ZEICHEN ? { text: aus, gestrichen } : { text, gestrichen: [] };
}

// ── WANN EIN HINWEIS GESPERRT IST ───────────────────────────────────────────

const GEAENDERT =
  /\b(?:gekuerzt|verkuerzt|reduziert|(?:he)?runtergestuft|gestrichen|(?:he)?rausgenommen|verschoben|vorgezogen|getauscht|ersetzt|umgestellt|umgebaut|angepasst|zurueckgenommen|gedrosselt|verlegt|geaendert|entschaerft|gesenkt|halbiert|ausgesetzt)\b|\bist jetzt (?:nur noch |nur )?(?:ein\w*|auf)\b/;
const AENDERE =
  /\b(?:kuerze|streiche|stufe|verschiebe|tausche|ersetze|senke|halbiere|drossle|entschaerfe)\b[^.;:]{0,60}\b(?:ich|wir)\b|\b(?:ich|wir) (?:kuerze|streiche|stufe|verschiebe|tausche|ersetze|senke|halbiere|drossle|entschaerfe)n?\b|\b(?:nehme?n?|setze?n?|lasse?n?)\b[^.;:]{0,60}\b(?:raus|heraus|zurueck|herunter|runter|weg|aus)\b/;
const VERNEINT = /\b(?:nicht|nichts|kein\w*|nie|ohne|statt)\b/;
const BEDINGT = /\b(?:wenn|falls|sobald|notfalls|sonst|koennte\w*|wuerde\w*|waere\w*)\b|\bkommt\b[^.;]{0,60}\bdazu\b/;
const SOLL_ICH = /\bsoll(?:en)? (?:ich|wir)\b[^?]*\b\w*(?:kuerz|streich|verschieb|tausch|leichter|locker|raus|runter|weniger|anpass|umstell|umbau|ersetz|weglass|auslass|absag)\w*/;

/** Berichtet die Nachricht eine Aenderung am Plan, oder bietet sie eine an? Dann gehoert der Grund dazu (R-151). */
export function aendertPlan(text: string): boolean {
  return saetzeMitStelle(ohneMarker(text)).some(({ satz }) => {
    const n = klar(satz);
    if (istFrage(satz)) return SOLL_ICH.test(n);
    if (BEDINGT.test(n)) return false;
    return n.split(/\s+[—–]\s+|[;:,]\s+|\s+und\s+/).some((t) => (GEAENDERT.test(t) || AENDERE.test(t)) && !VERNEINT.test(t));
  });
}

/** Bei Krankheit sind «viel trinken» und «früh schlafen» die Antwort, und auf «Warum?» gehoert die Begruendung. */
const KRANK = /\bkrank\w*|fieb(?:er|rig)|\bhals\b|halsschmerz|halsweh|\bhust|erkaelt|\bgrippe|\binfekt|schnupf|schlapp|angeschlagen|gliederschmerz|\bmagen|uebelkeit|\bkopf(?:weh|schmerz)|gute besserung/;
const GEHT_SCHLECHT = /\bschlecht\b|\belend\b|\bnicht gut\b/;
const WARUM = /\b(?:warum|wieso|weshalb|was stimmt|wie (?:rechnest|berechnest|kommst du)|woher)\b/;
const RAT = /\b(?:tipps?|rat|ratschl\w+|empfiehl\w*|empfehl\w*|worauf|hebel|verbesser\w*|optimier\w*)\b|\bwas (?:hilft|bringt|kann ich|soll ich|muss ich|mache ich|wuerdest du|raetst)\b|\bwie (?:kann|soll|schaffe|werde|bekomme|kriege) ich\b/;

/** Handelt seine Nachricht davon, oder fragt er nach Rat? «Ja» kann die Antwort auf ein Angebot sein und sperrt nichts. */
export function hinweisErwuenscht(thema: HinweisThema, seine: string): boolean {
  const n = klar(seine);
  const t = THEMEN.find((x) => x.thema === thema)!;
  return woerter(n) <= 3 || RAT.test(n) || WARUM.test(n) || KRANK.test(n) || GEHT_SCHLECHT.test(n) || t.beiIhm.test(n) || (t.nurBeiAenderung === true && seine.includes("?"));
}

const nurBeiAenderung = (thema: HinweisThema): boolean => THEMEN.some((t) => t.thema === thema && t.nurBeiAenderung);

export type HinweisLage = {
  /** Was der Coach in den letzten `hinweisTage` geschrieben hat. */
  letzte: readonly string[];
  /** Im Chat: die Nachricht, auf die er antwortet. */
  aktuell?: string;
  /** In dieser Antwort lief das Planwerkzeug, oder heute gehoert die Last in die Nachricht. */
  geaendert?: boolean;
};

/** Welche Hinweise aus dieser Nachricht wegfallen: die der letzten Woche, und die Lastpruefung, wenn sich nichts aendert. */
export function gesperrteHinweise(text: string, lage: HinweisLage): Set<HinweisThema> {
  const da = new Set(hinweiseIm(text).map((h) => h.thema));
  if (da.size === 0) return da;
  const schon = new Set(lage.letzte.flatMap((t) => hinweiseIm(t).map((h) => h.thema)));
  const ohneFolge = !lage.geaendert && !aendertPlan(text);
  const krank = KRANK.test(klar(text));
  return new Set(
    [...da].filter((t) => {
      const gesperrt = nurBeiAenderung(t) ? ohneFolge : !krank && schon.has(t);
      return gesperrt && (lage.aktuell === undefined || !hinweisErwuenscht(t, lage.aktuell));
    }),
  );
}

/** Gibt der Text einen Hinweis, der nur einmal pro Woche kommt? Nur dann braucht es den Verlauf. */
export const hatWochenhinweis = (text: string): boolean => hinweiseIm(text).some((h) => !nurBeiAenderung(h.thema));

/** Fuer die Zeile im Gespraechsfaden: welche Hinweise er in den letzten Tagen schon hatte. */
export function schonGegeben(zeilen: readonly { role: string; content: string; createdAt: Date | string }[], jetzt: Date): string[] {
  const ab = jetzt.getTime() - STARTWERTE.gespraech.hinweisTage * 86_400_000;
  const da = new Set(zeilen.filter((z) => z.role === "assistant" && new Date(z.createdAt).getTime() >= ab).flatMap((z) => hinweiseIm(z.content).map((h) => h.thema)));
  return THEMEN.filter((t) => !t.nurBeiAenderung && da.has(t.thema)).map((t) => t.name);
}
