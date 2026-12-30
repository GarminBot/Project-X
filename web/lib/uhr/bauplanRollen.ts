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
import type { BauplanEingabe } from "./bauplan";
import { bejaht, gleichLang, rx, type Angabe, type Mass, type Satzteil, type Spanne } from "./bauplanLesen";
import { ohneWonach, wonach } from "./bauplanWonach";
import { hfZone, paceZone, wattZone } from "./zielUmrechnung";

// ── Muster ──────────────────────────────────────────────────────────────────

export const AUF = rx("(?<![a-z])(?:ein(?:zu)?(?:roll|lauf|läuf|fahr|schwimm|steig(?!er)|trab|geh|schwing|ruder|paddel|walk|jogg|marsch|radel|kurbel|locker)|(?:auf|ein)(?:zu)?wärm|auf(?:zu)?roll|an(?:roll|trab|laufen)|warm-?\\s?(?:up|laufen|fahren|machen)|eingewöhn)");
const AUS_WORT = rx("(?<![a-z])(?:aus(?:zu)?(?:roll|lauf|läuf|fahr(?!t)|schwimm|trab|gehen|kling|klang|schwing|ruder|paddel|walk|jogg|marsch|radel|kurbel|locker)|cool-?\\s?down|abwärm|abkühl)");
/** «Zum Abschluss 5 Min gehen» ist das Auslaufen, «zum Abschluss 10 Min zügig» ist es nicht. */
export const AUS = { test: (klar: string): boolean => AUS_WORT.test(klar) || (/(?<![a-z])zum abschluss/.test(klar) && !istHart(klar)) };
/** «Wiederholung» enthaelt «Erholung» und ist keine. */
const PAUSE = rx("(?:pause|(?<!wied)erholung|dazwischen|zwischen (?:den|allen|jedem|jeder))");
/** Mit einer Dauer davor ist auch «90 s Rest» eine Pause, allein ist es der Rest der Einheit. */
export const PAUSE_MIT_DAUER = rx("(?:pause|(?<!wied)erholung|dazwischen|zwischen (?:den|allen|jedem|jeder)|(?<![a-z])rest(?![a-z])|zurück(?:gehen|traben|rollen|laufen|joggen)|(?:gehen|traben|rollen|zu fuss) zurück)");
const GEHT_ODER_TRABT = rx("(?<![a-z])(?:[a-z]*trab|(?:geh|steh)pause|steh(?:en|t)(?![a-z])|spazier)");
const GEHT = rx("(?<![a-z])geh(?:en|t)(?![a-z])");
const SATZ_PAUSE = rx("^[^a-z0-9]*(?:die |alle )?(?:(?:trab|geh|steh|roll)?pausen?|erholung|dazwischen)(?![a-z])");
const SERIENPAUSE = rx("(?:serien|satz|block|runden)-?pause|zwischen (?:den|allen) (?:serien|sätzen|blöcken|sets|runden|durchgängen)");
// «60 Min auf der Rolle» sagt, worauf gefahren wird, nicht wie.
export const LOCKER = rx("(?<![a-z])(?:locker|leicht|trab|geh(?:en|pause)|easy|ruhig|(?<!auf (?:der|die|deiner|einer) )roll(?!entrainer|ski)|frei|gemütlich|entspannt|sanft|zart|jog|trott|spazier|schritt-?tempo|plauder|wohlfühl|regenerativ|erholsam|langsam(?:e[mnrs]?)?(?=\\s*(?:[.,;:)/+]|$|(?:lauf|geh|trab|jog|fahr|roll|schwimm)))|(?:ohne|mit wenig|kaum) druck|(?:bei )?(?:niedrig|tief)e[mnr]? puls)");
const STEIGERUNG = rx("steigerung|antritt|sprint|beschleunigung|strides|einsch(?:ü|u)be|locker-schnell|spitzen");
export const SPRINT = rx("sprint|maximal|all-?out");
/** «in jedem Kilometer drei Antritte», «mit je 3 Surges», «pro Block 4×20 s»: davor steht, worin es liegt. */
const IN_JEDEM = /(?<![a-z])(?:in\s+jede[mr]|innerhalb|je|jeweils|pro)(?![a-z])[^.;,:()\d]*$/;
const SURGE = rx("surge|rhythmuswechsel|tempowechsel|(?:in jedem|je|innerhalb jedes|innerhalb eines) (?:[a-z0-9§-]+ )?(?:intervall|block|blocks)");
const GANZES = rx("(?<![a-z])auf [^,.;:]{0,12}(?:min(?:uten)?|h) (?:gekürzt|verkürzt|reduziert|verlängert|begrenzt)|(?<![a-z])(?:gesamt|insgesamt|total|in summe|alles zusammen|gesamtdauer|gesamtzeit)(?![a-z])");
/** «Mit Ein- und Ausrollen ca. 60 Min», «60 Min inkl. Ein- und Auslaufen»: die ganze Einheit, kein Ausklang. */
const SAMT_RAHMEN = "(?:inkl(?:usive|\\.)?|mit|samt)\\s+(?:allem|(?:ein|auf)[a-z]*-?\\s*(?:und|/|\\+)\\s*(?:aus|ab)(?:lauf|roll|fahr|schwimm|wärm|trab|walk|jogg|radel)[a-z]*)";
const SAMT_RAHMEN_DAVOR = rx(`(?<![a-z])${SAMT_RAHMEN}\\s*:?\\s*(?:(?:sind|das|dauert|etwa|rund|ca\\.?|gut|knapp|~)\\s*)*$`);
const SAMT_RAHMEN_DANACH = rx(`^\\s*\\(?${SAMT_RAHMEN}`);
const NUR_SAMT_RAHMEN = rx(`^[^a-z0-9]*${SAMT_RAHMEN}[^a-z0-9]*$`);
const ARBEIT = rx("(?<![a-z])(?:arbeit(?![a-z])|arbeitszeit|arbeits-?minuten|arbeitmin|belastungszeit|netto|im zielband|im zielbereich)");
/** «Vorher kurz das dynamische Aufwärmen», «um die Beine einzuschwingen»: kein Teil der Einheit. */
const NICHT_AUF = rx("(?<![a-z])(?:vorher|davor|zuvor|vorab)(?![a-z])|(?:ein|auf|aus)zu[a-z]+");
const HAELFTE = rx("(?<![a-z])(?:(?:erste|ersten|e\\.|zweite|zweiten|z\\.|letzte|letzten)\\s+(?:hälfte|drittel|teil|§|\\d))");
const ERSTE_HAELFTE = rx("(?<![a-z])(?:ersten?|e\\.)\\s+hälfte");
const HAELFTE_RAT = rx("(?<![a-z])(?:nicht|nie|kein|keine|keinen|genauso|ebenso|gleich (?:schnell|stark|hart)|so (?:schnell|stark|hart) wie)(?![a-z])");
/** «Nach dem Einlaufen die erste Hälfte locker»: dort ist es ein eigener Teil. */
const NACH_DEM_RAHMEN = rx("(?<![a-z])(?:nach|mit|inkl\\.?|inklusive|plus|und)(?![a-z])");
const ZWEITE_HAELFTE = rx("(?<![a-z])(?:zweiten?|z\\.|letzten?)\\s+hälfte");
/** Nach «die erste Hälfte …»: «die zweite am oberen Ende». */
const DIE_ZWEITE = rx("^[\\s,;]*(?:und\\s+|dann\\s+)?(?:die|der|den)?\\s*(?:zweiten?|z\\.)(?![a-z])(?!\\s+(?:serie|satz|block|runde|einheit|woche))");
const SCHLUSS = rx("(?<![a-z])(?:am ende|gegen ende|zum (?:ende|schluss|abschluss)|am schluss|abschliessend|letzte|letzten|danach|anschliessend|nachher|hinterher)(?![a-z])");
export const SPAET = rx("(?<![a-z])(?:in der (?:zweiten|z\\.) hälfte|im letzten (?:drittel|viertel))");
const REST = rx("(?<![a-z])(?:rest(?:zeit|liche)?|weiter(?:fahren|laufen|rollen|traben|gehen)?|vorab|sonst|davor|übrige)(?![a-z])");
const GANZER_REST = rx("(?<![a-z])(?:rest(?:zeit|liche[nr]?)?|übrige[nr]?)(?![a-z])");
/** «Danach locker bis zum Schluss», nicht «so schnell, wie du es bis zum Schluss halten kannst». */
const BIS_SCHLUSS = rx("^[\\s,;:(]*(?:dann|danach|anschliessend)\\s+(?:[a-z-]+\\s+){0,3}bis (?:zum|ans) (?:schluss|ende)");
/** «dann zügiges Gehen im Talk-Test», «dann locker mit Kadenzfokus»: der Hauptteil, ohne Dauer. */
const WEITER = rx("^[\\s,;:(]*(?:dann|danach|anschliessend)\\s+(?:[a-z-]+\\s+){0,3}(?:gehen|laufen|fahren|rollen|traben|treten|dauerlauf|lauf|fahrt|steady|locker|gleichmässig|ruhig)");
/** Ein zusammengesetztes Wort mit Menge, das eine Bewegung meint: «2-Min-Trabpause», nicht «45-Minuten-Grenze». */
const BEWEGUNG = rx("pause|trab|geh|lauf|fahr|rid(?:e|es)|(?<![a-z])run|rolle|spinn|walk|jogg|schwimm|warm|cool");
/** Was nach dem Laufen oder Fahren kommt und dort keinen Schritt hat. «nach der Kraft von gestern» ist keine. */
const FREMD = rx("stretch|dehn(?:en|ung|prog)|mobili|rumpf|(?<![a-z])core(?![a-z])|(?<!(?:nach|vor|zur|für|der|dem|die) )(?<![a-z])(?:[a-z]+)?kraft(?!ausdauer|voll|ig|-re?test)|pallof|plank|liegest|black ?roll|faszien|yoga|pilates");
const BIS_ZUR_SUMME = rx("(?<![a-z])bis\\s+(?:(?:zu|insgesamt|gesamt|total|du|auf|ca\\.?|rund|etwa|knapp|~)\\s*)*$");
const NENNT_DAUER = rx("(?<![a-z])(?:dauer|zeit[a-z]*|unterwegs|gesamt|zusammen|insgesamt|total|ergibt|macht|plane|alles in allem)(?![a-z])");
const FREMD_KOPF = rx("^[\\s(;,:]*(?:zuerst |erst |danach |dann )?(?:kraft|rumpf|core|mobility|mobilisation|stretching|dehnen|yoga)(?:einheit|programm|training)?[\\s:.,;)]*$");
const RAD_ODER_LAUF = rx("(?<![a-z])(?:rad|rolle|peloton|lauf|gehen|ride)");
/** «mehrmals 2 Min mit schnellen Beinen», «ein paar Abschnitte von 40 s flotter»: eine Laenge, aber keine Anzahl. */
export const OHNE_ANZAHL = /(?<![a-z])(?:mehrmals|immer wieder|zwischendurch|ab und zu|hin und wieder|gelegentlich|mehrere[rn]?\s+[a-z-]+(?:\s+(?:von|a|zu|mit))?|(?:[a-z]+e[nr]?\s+)?(?:[a-z]+-?)?(?:abschnitte?n?|bl(?:o|oe)cken?|einlagen|intervallen?|phasen|stucken?|stuecken?|spitzen|tempowechseln?)\s+(?:von|a|zu|mit|uber|ueber))\s+(?:je\s+|jeweils\s+)?(?:ca\.?\s+|rund\s+|etwa\s+|~\s*)?$/;
/** «drei kurze, schnelle Abschnitte von 40 s»: da steht eine Anzahl, sie ist nur nicht zugeordnet. */
const ANZAHL_DAVOR = /(?<![a-z])(?:zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn|zwolf|zwoelf)(?![a-z])[^.;:(),]*$/;
/** «die letzten zwei Wiederholungen», «die 6 Intervalle gleichmässig»: welche davon, nicht wie viele es gibt. */
const DAVON = /(?<![a-z])(?:letzten?|ersten?|nachsten?|naechsten?|die|den|der|diese[nr]?|alle[nr]?|jede[nr]?)\s+$/;
/** «die 40 s über der Schwelle», «jede 3 Min gleich»: die Zahl von eben, nochmals genannt. */
export const NOCHMALS = /(?<![a-z])(?:die|der|den|dem|diese[nrms]?|jede[nrms]?|deine[nrms]?|alle)\s+(?:ca\.?\s+|rund\s+|etwa\s+|~\s*)?$/;
/** «Die schnellen 30 Sekunden bei 4:00/km»: dasselbe mit einem Wort dazwischen, das sagt, ob die Belastung oder die Pause gemeint ist. */
const NOCHMALS_ART = rx("(?<![a-z])(?:die|der|den|dem|diese[nrms]?|jede[nrms]?|alle)\\s+(?:(schnellen?|harten?|zügigen?|intensiven?|flotten?)|(?:lockeren?|langsamen?|ruhigen?|leichten?))\\s+$");
/** «Wähle ein Tempo, dass du die 4 Minuten schaffst»: ein Nebensatz beschreibt, er zaehlt nichts auf. */
const NEBENSATZ = /(?<![a-z])(?:dass|sodass|damit|weil|wenn|falls|ob|solange|sobald|obwohl)(?![a-z])[^,.;:!?()]*$/;
/** «Zwischen den Wiederholungen 2 Min locker»: die Pause des Blocks, auch wenn dazwischen etwas anderes stand. */
const ZWISCHEN_WDH = rx("zwischen (?:den|allen|jeder|jedem|zwei) (?:[a-z]+en )?(?:wiederholung|intervall|belastung|abschnitt|blöcke|wdh|reps|[§\\d]+ ?-?ern?(?![a-z]))");
/** «5×3 Min bergauf. … Zurück 2 Min locker traben»: der Weg nach unten ist die Pause. */
const ZURUECK = rx("(?<![a-z])(?:zurück|runter|hinunter|hinab|bergab)(?![a-z])[^.;]*(?:trab|geh|locker|ruhig|roll|zu fuss|spazier)|(?:trab|geh|locker|ruhig|roll|zu fuss|spazier)[^.;]*(?<![a-z])(?:zurück|runter|hinunter|hinab|bergab)(?![a-z])");
/** «8×100 m mit 15 s», «8×100 m (15 s)», «6×200 m + 1 Min»: eine Zeit ohne ein Wort dazu. */
const NACKTE_ZEIT = /^[\s(+/,-]*(?:(?:(?:mit|je|jeweils|und|circa|rund|etwa)\s+|ca\.?\s*|~\s*))*\d[\d.,:]*(?:\s*(?:-|bis)\s*\d[\d.,:]*)?\s*(?:min(?:uten?)?|s|sek(?:unden?)?)[\s.).,;:+/-]*$/;
/** «4×8 Min hart (2 Min locker beginnen)» sagt, wie die Wiederholung läuft. */
const WIE_ANGEHEN = rx("(?<![a-z])(?:begin|anfang|start|angeh|anfahr|anlauf|erst|letzt|davon)");
/** So schnell ist niemand, in Metern je Sekunde: eine kuerzere Zeit hinter der Strecke ist die Pause, nicht die Zielzeit. */
const SCHNELLER_IST_NIEMAND = (sport: WatchSport): number => (sport === "swimming" ? 2.3 : sport === "running" || sport === "walking" || sport === "hiking" ? 9.5 : 22);

/** Woran sich ein Zielwert misst. */
type Schwelle = Pick<BauplanEingabe, "sport" | "schwellen">;
/**
 * «5×3 Min bei 250 W, 1:30 Min bei 120 W»: der Wert liegt klar unter dem der Belastung, also ist es die Erholung. Nennt die
 * Belastung keinen, zaehlt die Schwelle des Athleten. «tiefer»: darunter, aber nicht klar. null: nicht zu vergleichen.
 */
export function ruhigerAls(eigene: ZielAngabe[], belastung: ZielAngabe[], e: Schwelle): "klar" | "tiefer" | "nicht" | null {
  const [x] = eigene;
  if (!x) return null;
  const y = belastung.find((b) => b.groesse === x.groesse);
  const s = e.schwellen;
  const rad = e.sport === "cycling";
  const schwelle = x.groesse === "watt" ? ((rad ? s?.ftpWatts : s?.strydCpWatts) ?? null) : x.groesse === "puls" ? ((rad ? s?.lthrRide : s?.lthrRun) ?? null) : s?.thresholdPaceMinPerKm ? s.thresholdPaceMinPerKm * 60 : null;
  // «95–100 % FTP» sind Watt, sobald die Schwelle bekannt ist.
  const wert = (z: ZielAngabe, v: number | null): number | null => (v == null || !/%/.test(z.roh) ? v : schwelle == null ? null : (v * schwelle) / 100);
  const [von, bis] = [wert(x, x.von ?? x.bis), wert(x, x.bis ?? x.von)];
  const grenze = y ? wert(y, y.von ?? y.bis) : schwelle;
  if (von == null || bis == null || grenze == null) return null;
  if (x.groesse === "watt") return bis <= grenze * (y ? 0.75 : 0.65) ? "klar" : bis < grenze ? "tiefer" : "nicht";
  if (x.groesse === "puls") return bis <= grenze * (y ? 0.88 : 0.8) ? "klar" : bis < grenze ? "tiefer" : "nicht";
  const langsamer = y ? wert(y, y.bis ?? y.von)! : grenze;
  return von >= langsamer * (y ? 1.2 : 1.3) ? "klar" : von > langsamer ? "tiefer" : "nicht";
}
/**
 * «30 Min bei 4:30/km»: ab Zone 3 heisst ein Teil nicht «Locker», nur weil kein Wort dabeisteht. Ohne bekannte Schwelle weiss
 * das niemand (`null`), ausser der Wert ist ein Deckel: «Puls unter 140» bremst.
 */
export function ueberGrundlage(ziele: ZielAngabe[], e: Schwelle): boolean | null {
  const [x] = ziele;
  const [von, bis] = [x?.von ?? x?.bis, x?.bis ?? x?.von];
  if (von == null || bis == null) return false;
  const s = e.schwellen;
  const rad = e.sport === "cycling";
  const schwelle = x.groesse === "watt" ? (rad ? s?.ftpWatts : s?.strydCpWatts) : x.groesse === "puls" ? (rad ? s?.lthrRide : s?.lthrRun) : s?.thresholdPaceMinPerKm && s.thresholdPaceMinPerKm * 60;
  const anteil = /%/.test(x.roh) ? (von + bis) / 200 : schwelle ? (von + bis) / 2 / schwelle : null;
  if (anteil == null) return x.von == null || x.bis == null ? false : null;
  if (x.groesse === "puls") return hfZone(anteil) >= 3;
  if (x.groesse === "tempo") return paceZone(anteil, 1) >= 3;
  // Lockeres Laufen liegt bei 65 bis 80 Prozent der Critical Power: die Radzonen gelten dafuer nicht.
  return x.groesse === "watt" && (rad ? wattZone(anteil) >= 3 : anteil > 0.85);
}
/** «Dazu Ein- und Auslaufen»: beides, ohne eine Zahl. */
export const EIN_UND_AUS = rx("(?<![a-z])(?:ein|auf)(?:-|lauf[a-z]*|roll[a-z]*|fahr[a-z]*|wärm[a-z]*)\\s*(?:und|/|\\+)\\s*(?:aus|ab)(?:lauf|roll|fahr|schwimm|wärm|trab)");
/** «… über 20 s auf 90 Prozent hochziehen», «in diesen 3 Min»: die Zahl gehört zu dem, was eben beschrieben wird. */
const DARUEBER = rx("(?<![a-z])(?:über|in|innert|innerhalb(?: von)?|während|binnen|auf|diese[nrs]?|ganzen?)\\s+(?:(?:den|die|der|diesen|etwa|ca\\.?|rund|ganzen)\\s+)*$");
/** «4×8 Min zügig (davon 1 Min bei 150 W)», «(die letzten 2 Min bei 150 W)»: ein Stueck der Belastung, keine Pause. */
const EIN_STUECK = /(?<![a-z])(?:davon|darin|dabei|drin|letzten?|ersten?|mittleren?)(?![a-z])/;
/** Weit unter der Schwelle und unter der Belastung davor. Ohne bekannte Schwelle zaehlt nur die Belastung. */
function erholsam(eigene: ZielAngabe[], block: Stueck, e: Schwelle): boolean {
  if (LOCKER.test(klarVon(block))) return false;
  const [anSchwelle, anLast] = [ruhigerAls(eigene, [], e), ruhigerAls(eigene, block.ziele, e)];
  return (anSchwelle ?? anLast) === "klar" && anLast !== "nicht";
}
/** «(je 5 Min)» ist die Länge jeder Wiederholung und keine Summe. */
const JE_ODER_PRO = rx("(?<![a-z])(?:je|jeweils|pro)(?![a-z])");
/** «200 m einschwimmen (ca. 7 Min)», «4×5 Min (20 Min)»: in der Klammer steht nur eine Menge. */
const NUR_MENGE = /^[\s(=]*(?:(?:je|jeweils|pro [a-z]+|total|gesamt|insgesamt|zusammen|alles in allem|dauer|ca\.?|rund|etwa|ungefahr|also|~|=)\s*:?\s*)*[\d.,:\s-]+(?:min(?:uten)?|s|sek(?:unden)?|h|km|m|meter)[\s.).,;:]*$/;
/** «ca. 44 Min mit Ein- und Ausrollen, 4×4 Min …»: die ganze Einheit, das Ein- und Ausrollen ist nur genannt. */
const MIT_RAHMEN = rx("(?<![a-z])(?:mit|inkl\\.?|inklusive|samt)\\s+(?:[a-z-]+\\s+){0,2}(?:ein-|(?:ein|auf|aus|warm|an)[a-z]*(?:roll|lauf|fahr|schwimm|wärm|trab|walk|jogg|radel|up))");
/** «10 Min einlaufen, darin 3 Steigerungen»: sie gehoeren in diese 10 Minuten. */
const DARIN = /^[\s,;(]*(?:und\s+)?(?:darin|dabei|davon|drin|inkl\.?|inklusive|samt)(?![a-z])/;
/** «durchgehend Puls 145–155»: gilt fuer jeden Teil. */
const DURCHGEHEND = rx("(?<![a-z])(?:durchgehend|durchweg|überall|die ganze (?:zeit|einheit)|in allen teilen|die gesamte)(?![a-z])");
/** Ein Satzteil, der nur aus einem Zielwert besteht: «Puls 115–135». */
const NUR_ZIEL = /^[\s,;:(-]*(?:(?:der\s+)?(?:puls|hf|herzfrequenz|tempo|pace|watt|leistung)(?:-?(?:bereich|deckel|obergrenze|band|ziel))?\s*(?:bei|um|von|zwischen|unter|bis|ca\.?|~|:)?\s*)?[§\s.,:-]*(?:bpm|w|watt|(?:min\s*)?\/\s*km|schl[a-z]*)?[\s.,;:)]*$/;
/** «zum Schluss ein paar lockere Antritte», «mit drei kurzen Laufabschnitten»: gesagt, aber ohne Laenge. */
const NOTIZ = rx("(?<![a-z])(?:(?:zum schluss|am ende|gegen ende|zwischendurch)\\s+)?(?:mit\\s+)?(?:ein paar|einige[nrm]?|wenige[nrm]?|mehrere[nrm]?|zwei|drei|vier|fünf|sechs)\\s+(?:[a-z-]+\\s+){0,3}[a-z-]*(?:antritt|steigerung|sprint|abschnitt|einsch(?:ü|u)b|beschleunigung|spitze|tempowechsel)[a-z]*(?:\\s+(?:am ende|im sitzen|nach gefühl))?|(?<![a-z])mit\\s+(?:[a-z]+\\s+)?(?:antritt|steigerung|sprint)[a-z]*\\s+am ende|(?<![a-z])alle\\s+(?:ca\\.?\\s*)?[§-]+\\s*min(?:uten)?\\s+(?:für\\s+)?[§-]+\\s*(?:min(?:uten)?|s|sek(?:unden)?)\\s+[a-z][^,.;()]*");
/** «mit kurzen Sprints am Ende», «mit Steigerungsläufen zum Schluss»: auch ohne «ein paar». */
const NOTIZ_OHNE_ZAHL = rx("(?<![a-z])mit\\s+(?:[a-z-]+\\s+){0,2}[a-z-]*(?:antritt|steigerung|sprint|beschleunigung)[a-z]*\\s*$");
const TAKT = rx("^[\\s,;:(]*alle\\s+(?:ca\\.?\\s*)?[§-]+\\s*min");
export const KURZER_REIZ = rx("antritt|steigerung|sprint|beschleunigung|spitze");
/** «danach Lauf-ABC»: ein eigener Teil, aber ohne Dauer. «Einlaufen inkl. Lauf-ABC» gehoert ins Einlaufen. */
const TECHNIK = rx("lauf-?(?:abc|schule|koordination)|(?<![a-z])(?:lauf|technik)?-?drills?(?![a-z])");
const GEHOERT_DAZU = /^(?:inkl\.?|inklusive|mit|samt|darin|dabei|davon|drin|\()$/;
/** «je 2 Min …»: eine Zahl, die zu etwas gehoert, das mehrmals kommt. */
const JE_DAVOR = /(?<![a-z])(?:je|jeweils)\s+(?:ca\.?\s*|rund\s+|etwa\s+|~\s*)?$/;
/** Eine Belastung, die ein Aufwaermen braucht. */
/** «…, Intervalle (», «…, dann Hauptteil (»: ein Hauptwort für sich, und die Klammer dahinter führt es aus. */
const EIGENER_TEIL = rx("(?:[,;:.+\\n]|\\s[–-]|(?<![a-z])(?:und|dann|danach))\\s*(?:(?:dann|danach|und)\\s+)*(?:die\\s+)?(?:[a-z-]*(?:intervalle?|hauptteil|hauptsatz|hauptblock|kernteil|kernblock)|serien?|blöcke?|wiederholungen|tempoteil)\\s*\\(\\s*(?:je\\s+)?$");
const HART = rx("schwelle|vo§max|hart|maximal|all-?out|vollgas|zeitfahren|zeitlauf|alles geben|feldtest|(?<!talk-)(?<!talk )test|renntempo|wettkampf|intervall|zügig(?!er)|flott(?!er)|sweet|tempo(?:lauf|dauer|block|blöck|inter|einheit|abschnitt|hart)|(?:min(?:uten)?|km) tempo|über der|anaerob");
/** Zügig gehen ist fuer sich nicht hart: man kann dabei reden. */
const GEHEN = rx("(?<![a-z])zügig[a-z]*\\s+(?:gehen|gehtempo|geh-|schritt)|im talk-?\\s?test", "g");
export const istHart = (klar: string): boolean => HART.test(klar.replace(GEHEN, " "));
/** Minuten: laenger ist «locker» hinter einem Block nur eine Pause, wenn es die Belastung auch ist. */
export const LAENGSTE_LOCKERE_PAUSE = 5;
/** «für die 4:00/km im Rennen», «deine Schwellenpace von 4:25/km»: eine Zahl zum Vergleich, kein Ziel. */
const NEBENBEI = rx("(?<![a-z])(?:für|statt|nahe|dein(?:e|em|er|en)?|schwellen?-?(?:pace|tempo|puls|leistung)?|bisher|zuletzt|aktuell|damals|früher)(?: (?:die|den|das|dein(?:e|em|er|en)?|[a-z-]+))? ?(?:von|bei|um|~|ca\\.?|rund)? ?$");
const ZIELWORT = rx("(?<![a-z])ziel|renntempo|schwelle|(?<![a-z])(?:hart|zügig|schnell)(?![a-z])");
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
  /** «Abgang 2:00»: daraus macht die Uhr im Becken die Zeit bis zum naechsten Start (lib/uhr/garminTraining.ts). */
  name?: string;
  /** «gleich lang wie der Abschnitt davor»: nach jedem Teil eine eigene (lib/uhr/bauplanPausen.ts). */
  je?: Mass[];
  /** «3 Runden: 1 Min hart, 2 Min zügig, dazwischen je 1 Min Trab»: nach jedem Teil, oder nur nach der Runde? */
  jeder?: true | "vielleicht";
  /** Nach dem letzten Teil einer Runde kommt eine andere: «zwischen den Serien 4 Min». */
  nachRunde?: Pause;
};
/**
 * auf, aus: Ein- und Auslaufen · block: Wiederholungen · kurz: Steigerungen, Antritte, Sprints ·
 * teil: ein Stueck mit Dauer · haelfte: erste oder zweite Haelfte · fuell: «danach locker weiter», ohne Dauer ·
 * technik: «danach Lauf-ABC», ohne Dauer.
 */
export type Art = "auf" | "aus" | "block" | "kurz" | "teil" | "fuell" | "haelfte" | "technik";
export type Stueck = {
  art: Art;
  angabe: Angabe | null;
  mass: Mass | null;
  n: Spanne | null;
  serien: Spanne | null;
  pause: Pause | null;
  serienpause: Pause | null;
  surge: { n: Spanne; mass: Mass; ziele: ZielAngabe[]; klar: string } | null;
  /** «6×(3 Min bei 4:45/km + 2 Min bei 5:30/km)»: was in derselben Klammer folgt. */
  wechsel: { mass: Mass; ziele: ZielAngabe[]; texte: Text[]; satz: number; kadenz: KadenzStelle | null; name?: string; erholt?: true }[];
  /** «Zwischen den Blöcken je 1 Min locker»: nach diesem Block, vor dem naechsten. */
  danach?: Pause;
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
  /** «40 Min locker, darin 5×1 Min zügig»: in dem Teil davor, nicht danach. */
  imTeil?: true;
  /** «locker auslaufen, bis 90 Min voll sind»: dieser Teil fuellt die Einheit auf. */
  bisVoll?: true;
  /** Wo es in der Grundlage steht. */
  lage: "schluss" | "spaet" | null;
  /** Lockeres vor dem Einlaufen oder nach dem Auslaufen: «Danach 5 Min gehen» (lib/uhr/bauplanNebenbei.ts). */
  rand?: "vor" | "nach";
  /** Der Satzteil davor, wenn er selbst keine Menge nennt: «Harte Zeit: …», «falls es nicht geht, …». */
  davor?: string;
};
export type Sammlung = {
  stuecke: Stueck[];
  /** «Gesamt ca. 50 Min». */
  ganzes: Spanne | null;
  /** «… bis 90 Min voll sind»: so lang wird die Einheit, das sagt der Ablauf selbst. */
  bisVoll?: Spanne;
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

/** So viel der Abgangszeit schwimmt man ungefaehr. Die Uhr zaehlt bis zum Abgang, die Pause daneben ist geschaetzt. */
const SCHWIMMANTEIL = 0.8;
/** «8×100 m, Abgang 2:00», «6×2 Min, Start alle 4 Min»: Pause ist, was von Start zu Start uebrig bleibt. Sonst der Grund. */
function pauseBisAbgang(m: Mass, abgang: number, sport: WatchSport): Mass | string {
  if (m.art === "zeit") return abgang - m.w[1] > 0.05 ? { art: "zeit", w: [abgang - m.w[1], abgang - m.w[1]] } : "Abgang kürzer als die Belastung";
  if (sport !== "swimming") return "Abgangszeit für eine Strecke";
  const tempo = m.w[1] / (abgang * 60 * SCHWIMMANTEIL);
  if (tempo < 0.4 || tempo > 2.2) return "Abgang passt nicht zur Strecke";
  const pause = Math.max(5, Math.round((abgang * 60 * (1 - SCHWIMMANTEIL)) / 5) * 5) / 60;
  return { art: "zeit", w: [pause, pause] };
}
const alsUhrzeit = (min: number): string => `${Math.floor(min + 0.001)}:${String(Math.round((min % 1) * 60) % 60).padStart(2, "0")}`;

/** Jeder Satzteil bekommt seine Rolle, oder die ganze Einheit bekommt einen Grund, warum nicht. */
export function sammle(teile: Satzteil[], original: string, e: Schwelle & Pick<BauplanEingabe, "durationMin">): Sammlung | string {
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

  const text = (t: Satzteil): Text => {
    const [klar, roh] = [bejaht(t.text), original.slice(t.ab, t.bis)];
    return t.wie ? { klar: `${klar} ${bejaht(t.wie.text)}`, roh: `${roh} ${original.slice(t.wie.ab, t.wie.bis)}` } : { klar, roh };
  };
  const neu = (art: Art, t: Satzteil, mehr: Partial<Stueck> = {}): Stueck => {
    const a = t.angabe;
    // «4×8 Min / 3 Min bei 120 W»: der Wert liegt weit unter der Schwelle, er gehoert zur Pause.
    const derPause = !!a?.pause && ruhigerAls(t.ziele, [], e) === "klar";
    const x: Stueck = {
      art,
      angabe: a,
      mass: a?.mass ?? null,
      n: a?.n ?? null,
      serien: a?.serien ?? null,
      pause: a?.pause ? { mass: a.pause, ziele: derPause ? [...t.ziele] : [], texte: [], satz: t.satz } : null,
      serienpause: null,
      surge: null,
      wechsel: [],
      ziele: derPause ? [] : [...t.ziele],
      kadenz: t.kadenz,
      texte: [text(t)],
      satz: t.satz,
      lage: stand.lage ?? (SPAET.test(t.text) ? "spaet" : SCHLUSS.test(t.text) ? "schluss" : null),
      ...(stand.fremd ? { fremd: true as const } : {}),
      ...(t.dazu ? { dazu: t.dazu } : {}),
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
    // «3×10 Min …. In jedem Block alle 2 Min für 10 s im Stehen antreten»: es steht am Block, nicht nur im Plan.
    else if (x?.art === "block" && !x.dazu && e.sport !== "swimming" && satz - x.satz <= 1 && /^alle\s/.test(worte)) x.dazu = worte;
    else s.notizen.push(worte);
  };
  /** «mit ein paar Steigerungsgängen am Ende»: wie viele, entscheidet er selbst. Ein Hinweis, kein Schritt. */
  const hinweisAus = (t: Satzteil) => {
    const m = NOTIZ.exec(t.text) ?? NOTIZ_OHNE_ZAHL.exec(t.text);
    if (!m) return;
    const bis = t.ab + m.index + m[0].length;
    // «am Ende» trennt Satzteile und steht deshalb schon im naechsten.
    const wann = /^\s*(?:am ende|gegen ende|zum schluss)(?![a-z])/.exec(gleichLang(original.slice(bis)))?.[0].length ?? 0;
    if (!wann && !NOTIZ.test(t.text)) return;
    notiere(wortlaut(original.slice(t.ab + m.index, bis + wann)), t.satz);
  };

  /** Stehen die Steigerungen im Einlaufen oder danach, der Block im Teil davor oder dahinter? */
  const worin = (t: Satzteil, kurz: boolean): Partial<Stueck> => {
    const davor = stand.letztes;
    if (!davor || t.satz - davor.satz > 1) return {};
    if (DARIN.test(t.text)) return davor.art === "auf" ? { imEinlaufen: "sicher" } : davor.art === "teil" && !davor.n && zeit(davor.mass) ? { imTeil: true } : {};
    // «15 Min einrollen, zum Schluss 3 Steigerungen à 30 s»: darin oder danach, das sagt die geplante Dauer.
    return kurz && davor.art === "auf" && davor.satz === t.satz && /^[\s,;(]*(?:und\s+)?(?:mit|(?:zum|gegen|am)\s+(?:schluss|abschluss|ende|schluss hin|ende hin))(?![a-z])/.test(t.text) ? { imEinlaufen: "vielleicht" } : {};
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
    const etikett = t.trenner === ":" && vorher && !vorher.angabe && vorher.satz === t.satz && !NUR_SAMT_RAHMEN.test(vorher.text) ? vorher : null;
    const klar = `${bejaht(etikett?.text ?? "")} ${bejaht(t.text)}`.trim();
    const folgt = naechster && !naechster.angabe && naechster.satz === t.satz ? bejaht(naechster.text) : "";
    const block = stuecke.findLast((x) => x.art === "block" || x.art === "kurz") ?? null;
    // «Nach jeder Wiederholung 3 Min locker», «nach der dritten 5 Min Pause»: das steht bis zum letzten Komma vor der Zahl.
    if (a?.mass && !a.glied && !t.rolle && block?.mass && block.n) {
      let ab = i;
      while (ab > 0 && !teile[ab - 1].angabe && teile[ab - 1].satz === t.satz && !/[,;.]\s*$/.test(teile[ab - 1].text)) ab--;
      const ganz = teile.slice(ab, i + 1).map((x) => x.text).join(" ");
      const danach = wonach(ganz, { n: block.n, serien: block.serien, bloecke: stuecke.filter((x) => x.art === "block").length, folgt: teile.slice(i + 1).some((x) => !!x.angabe?.n && !!x.angabe.mass), gezaehlt: !!a.n });
      if (danach === "mitten") return "Pause mitten im Block";
      if (danach) {
        const p: Pause = { mass: a.mass, ziele: [...t.ziele], texte: [{ klar: bejaht(ohneWonach(ganz)), roh: original.slice(t.ab, t.bis) }], satz: t.satz };
        const fordert = istHart(p.texte[0].klar);
        if (danach === "serie") {
          if (fordert) return "harter Teil nach jeder Serie";
          if (block.serien) block.serienpause = p;
          else for (const b of stuecke.filter((x) => x.art === "block").slice(0, -1)) b.danach = p;
        } else if (fordert) block.wechsel.push({ ...p, mass: a.mass, kadenz: t.kadenz });
        else if (block.pause?.mass) return "zwei Pausen nach jeder Wiederholung";
        else block.pause = block.pause ? { ...p, ziele: [...p.ziele, ...block.pause.ziele], texte: [...block.pause.texte, ...p.texte] } : p;
        stand.zuletzt = p;
        continue;
      }
    }
    /** Die Pause ohne Zahl, die gerade genannt wurde: «Trabpause» vor «je ca. 1,5 Min». */
    // «… dazwischen frei gehen. Danach 6 Min joggen …»: der naechste Satz beginnt etwas Neues.
    const neuerTeil = !!block?.pause && t.satz !== block.pause.satz && (!(LOCKER.test(klar) || PAUSE_MIT_DAUER.test(klar)) || rx("(?<![a-z])(?:danach|dann|anschliessend|abschliessend|hauptteil|zum schluss|am ende)(?![a-z])").test(klar));
    const offenePause = block?.pause && !block.pause.mass && !neuerTeil && stand.zuletzt === block.pause && (/^[\s(:]*(?:(?:je|jeweils|mit|von|a|ca|rund|etwa)(?![a-z])|~)/.test(t.text) || !AUS.test(klar));

    // Schon entschieden (lib/uhr/bauplanFormen.ts): die Ueberschrift, beide Enden, was in dieselbe Wiederholung gehoert.
    if (t.rolle === "kopf") {
      zumKopf(t);
      continue;
    }
    if (t.rolle) {
      const da = stuecke.find((x) => x.art === t.rolle);
      if (da?.mass) return t.rolle === "auf" ? "zwei Aufwärmteile" : "zwei Ausklänge";
      if (da) stuecke.splice(stuecke.indexOf(da), 1);
      neu(t.rolle, t);
      continue;
    }
    if (a?.glied && block) {
      const teil = { mass: a.mass, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      if (a.glied === "pause") stand.zuletzt = block.pause = teil;
      else {
        // «3 Runden: 5 Min zügig, 1 Min Trab, 2 Min hart»: der Trab ist die Pause, auch mitten in der Runde.
        // «8 Min an der Schwelle / 2 Min bei 120 W» ebenso: der Wert liegt weit unter der Schwelle.
        // Wer wandert oder spaziert, geht immer.
        const zuFuss = e.sport === "walking" || e.sport === "hiking";
        const ruhig = LOCKER.test(zuFuss ? klar.replace(GEHT, " ") : klar);
        const erholt = !a.seite && (PAUSE_MIT_DAUER.test(klar) || GEHT_ODER_TRABT.test(klar) || (GEHT.test(klar) && !zuFuss) || erholsam(t.ziele, block, e) || (ruhig && (!LOCKER.test(klarVon(block)) || istHart(klarVon(block))))) && !istHart(klar);
        const w = { ...teil, mass: a.mass!, kadenz: t.kadenz, ...(a.seite ? { name: a.seite } : {}), ...(erholt ? { erholt: true as const } : {}) };
        block.wechsel.push(w);
        stand.zuletzt = w;
      }
      continue;
    }
    if (a?.spanneOderPause && !istHart(bejaht(t.text.slice(a.bis - t.ab)))) return "Spanne oder Pause hinter dem Strich";
    // «3×10 Min zügig, 5 Min, 4×1 Min …»: was in den fünf Minuten zu tun ist, steht nicht da. Im Wasser ist es die Pause.
    const ohneWort = !!a?.mass && a.mass.art === "zeit" && NACKTE_ZEIT.test(t.text) && !(naechster && !naechster.angabe && naechster.satz === t.satz && !AUS.test(naechster.text) && (/^[(:-]$/.test(naechster.trenner) || !/[,;.)]\s*$/.test(t.text)));
    if (a?.mass && block && (a.jeRunde === "wechsel" || a.jeRunde === "komma") && ohneWort) {
      if (e.sport !== "swimming" || stand.letztes !== block || block.pause?.mass || a.mass.w[1] > LAENGSTE_LOCKERE_PAUSE) return "Zeit ohne Angabe, was zu tun ist";
      stand.zuletzt = block.pause = { ...block.pause, mass: a.mass, ziele: [...(block.pause?.ziele ?? [])], texte: [...(block.pause?.texte ?? [])], satz: t.satz };
      continue;
    }
    // «6×3 Min hart + 2 Min bei 120 W», «6×3 Min hart, 2 Min bei 120 W»: das ist die Erholung, kein zweiter Reiz.
    if (a?.mass && block && (a.jeRunde === "wechsel" || (a.jeRunde === "komma" && (zeit(a.mass)?.[1] ?? 99) <= LAENGSTE_LOCKERE_PAUSE)) && stand.letztes === block && !block.pause && !block.wechsel.length && !istHart(klar) && erholsam(t.ziele, block, e)) {
      stand.zuletzt = block.pause = { mass: a.mass, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      continue;
    }
    // «3×5 Min bei 5:20/km und 5 Min bei 4:50/km»: in jeder oder einmal danach, das entscheidet die geplante Dauer.
    if (a?.mass && block && (a.jeRunde === "wechsel" || a.jeRunde === "komma" || (a.jeRunde === "pause" && !SCHLUSS.test(klar)))) {
      neu("teil", t);
      hinweisAus(t);
      continue;
    }

    // «Danach 30 Min Stretching»: ab hier eine andere Sportart, bis wieder gefahren oder gelaufen wird.
    if (a ? FREMD.test(bejaht(t.text.slice(Math.max(0, a.ab - t.ab)))) : FREMD_KOPF.test(t.text)) stand.fremd = true;
    else if (stand.fremd && a && (AUF.test(klar) || RAD_ODER_LAUF.test(klar))) stand.fremd = false;

    if (!a) {
      // «locker auslaufen, bis 90 Min voll sind»: so lang wird die Einheit, und dieser Teil fuellt sie auf.
      if (t.ganzes) {
        if (t.ganzes.art !== "zeit") return "Strecke als Ziel der ganzen Einheit";
        if (s.bisVoll) return "zwei Gesamtzeiten";
        s.bisVoll = t.ganzes.w;
        const letztes = stand.letztes;
        const dran = `${vorher && !vorher.angabe && vorher.satz === t.satz ? bejaht(vorher.text) : ""} ${klar}`;
        if (letztes && (letztes.art === "aus" || letztes.art === "fuell") && !letztes.mass) letztes.bisVoll = true;
        else if (AUS.test(klar) && !stuecke.some((x) => x.art === "aus")) neu("aus", t, { bisVoll: true });
        else if (REST.test(dran) || LOCKER.test(dran)) neu("fuell", t, { bisVoll: true });
        else if (!letztes?.mass || letztes.n) return "Gesamtzeit ohne Teil, der sie füllt";
        continue;
      }
      // «66 Min inkl. Ein- und Auslaufen: 15 Min einlaufen, …»
      if (s.ganzes && vorher?.satz === t.satz && NUR_SAMT_RAHMEN.test(t.text)) continue;
      const zwischen = !!block && PAUSE.test(klar);
      // «4×20 s Steigerungen: ruhig antraben, dann …» beschreibt die Steigerung.
      const imBlock = !!block && block === stand.letztes && t.satz === block.satz && rx("(?<![a-z])an(?:roll|trab|laufen)").test(klar);
      if (AUF.test(klar) && NICHT_AUF.test(klar)) continue;
      // «Erste Hälfte (ca. 50 Min) im unteren Band, gleichmässig warmfahren; zweite Hälfte …»: so geht die Hälfte, davor kommt
      // nichts. Bis zum 30.12.2026 standen zehn Minuten Einrollen davor, und der Wechsel kam erst nach 60.
      if (AUF.test(klar) && ERSTE_HAELFTE.test(klar) && !NACH_DEM_RAHMEN.test(klar)) {
        neu("haelfte", t);
        continue;
      }
      if (AUF.test(klar) && stand.letztes?.art === "haelfte" && stand.letztes.satz === t.satz && ERSTE_HAELFTE.test(stand.letztes.texte[0].klar)) {
        hinweisAus(t);
        continue;
      }
      if (AUF.test(klar) && !zwischen && !imBlock && !stuecke.some((x) => x.art === "auf")) {
        if (t.inKlammer && stand.letztes?.art === "teil") stand.letztes.art = "auf";
        else neu("auf", t);
        continue;
      }
      if (AUS.test(klar) && !zwischen && !stuecke.some((x) => x.art === "aus")) {
        // «30 Min progressiv, dazu Ein- und Auslaufen»: das eine kommt vorne dazu, wo auch immer es genannt ist. Bis zum
        // 30.12.2026 stand das Einlaufen als zwölf Minuten «Locker» hinter dem Hauptteil.
        if (EIN_UND_AUS.test(klar) && !t.inKlammer && !stuecke.some((x) => x.art === "auf")) {
          neu("auf", { ...t, ziele: [], kadenz: null }, { texte: [] });
          stuecke.unshift(stuecke.pop()!);
          neu("aus", { ...t, ziele: [], kadenz: null }, { texte: [] });
          continue;
        }
        if (t.inKlammer && stand.letztes?.art === "teil") stand.letztes.art = "aus";
        // «die restliche Zeit locker auslaufen»: alles, was noch fehlt, ist das Auslaufen.
        else neu("aus", t, GANZER_REST.test(klar) ? { bisVoll: true } : {});
        continue;
      }
      if (zwischen && block.pause?.mass && rx("z§|grundlage|steady").test(klar)) {
        neu("fuell", t);
        continue;
      }
      // «5×2 Min bergauf, zurück locker bergab traben, etwa 2 Min»: die nackte Zeit dahinter sagt, wie lange.
      const mitZeit = !!block && block === stand.letztes && !block.pause && t.satz === block.satz && LOCKER.test(klar) && !istHart(klar) && !!naechster?.angabe?.mass && naechster.satz === t.satz && NACKTE_ZEIT.test(naechster.text);
      if ((zwischen || mitZeit) && t.satz - block.satz <= 1) {
        const p: Pause = { mass: null, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
        const trenntSerien = !!block.serien && (SERIENPAUSE.test(klar) || !!block.angabe?.voll);
        if (trenntSerien) block.serienpause ??= p;
        else if (!block.pause) block.pause = p;
        else {
          block.pause.ziele.push(...t.ziele);
          block.pause.texte.push(text(t));
        }
        stand.zuletzt = trenntSerien ? block.serienpause : block.pause;
        continue;
      }
      // «15 Min einlaufen, danach Lauf-ABC, 5×4 Min …»: dort, wo es steht. Wie lange, sagt die geplante Dauer.
      if (e.sport === "running" && TECHNIK.test(klar) && stuecke.length > 0 && !GEHOERT_DAZU.test(t.trenner) && !t.inKlammer && !(naechster?.trenner === ":" && naechster.angabe) && !stuecke.some((x) => x.art === "technik")) {
        neu("technik", t);
        continue;
      }
      // «20 Min Zeitfahren, die zweite Hälfte darf nicht einbrechen»: ein Rat, keine eigene Hälfte.
      if (HAELFTE.test(klar) && !t.ziele.length && !t.kadenz && HAELFTE_RAT.test(t.text)) {
        hinweisAus(t);
        continue;
      }
      // «In der ersten Hälfte locker, in der zweiten Hälfte zügig»: das Gegenstück zur ersten. Bis zum 30.12.2026 ging das
      // «zügig» verloren, und auf der Uhr stand zweimal «Locker».
      const gegenstueck = SPAET.test(klar) && stuecke.some((x) => x.art === "haelfte" && !!x.texte[0] && ERSTE_HAELFTE.test(x.texte[0].klar));
      if (HAELFTE.test(klar) && (!SPAET.test(klar) || gegenstueck) && (zweiHaelften || ZWEITE_HAELFTE.test(klar) || t.ziele.length > 0 || t.kadenz || naechster?.ziele.length || stuecke.some((x) => x.art === "haelfte"))) {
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
        // «5×3 Min mit 2 Min Trab, Zieltempo 4:20/km» ebenso.
        if (block && stand.zuletzt === block.pause && (ARBEIT_TEIL.test(klar) || (t.ziele.length > 0 && ZIELWORT.test(klar)))) stand.zuletzt = block;
        // «5×3 Min mit 2 Min Trab, 4:20/km»: wessen Tempo das ist, steht nicht da.
        const wessen = !!block && stand.zuletzt === block.pause && !t.inKlammer && !block.ziele.length && !block.angabe?.eigen && !LOCKER.test(klar) && t.ziele.some((z) => z.groesse !== "puls" && !z.kontrolle && !z.abbruch);
        if (wessen) return "Zielwert hinter der Pause nicht zuzuordnen";
        // «4×8 Min an der Schwelle, Pause je 1,5 Min (4:05–4:14/km)»: das Band gehoert der Belastung.
        const verrutscht = t.inKlammer && t.ziele.length > 0 && !!block && stand.zuletzt === block.pause && !block.ziele.length && !block.pause.texte.some((x) => LOCKER.test(x.klar));
        const z = verrutscht ? block : stand.zuletzt;
        z.ziele.push(...t.ziele);
        if (block && z === block.pause && t.ziele.length > 0 && !t.inKlammer && NUR_ZIEL.test(t.text)) block.pause.dahinter = [...(block.pause.dahinter ?? []), ...t.ziele];
        // Ein eigener Satz beschreibt meist die ganze Einheit, nicht das letzte Stueck.
        // «alle 10 Min 1 Min gehen» steht schon als Hinweis da: der Lauf selbst ist kein Gehen.
        if ((t.satz === z.satz || t.satz === stand.bezugSatz) && !TAKT.test(t.text)) z.texte.push(text(t));
        if ("kadenz" in z) z.kadenz ??= t.kadenz;
      }
      continue;
    }

    if (a.n && !a.mass) {
      // «6 Wiederholungen im Band …»: sagt nur nochmals, wie viele es sind.
      // «8 Mal eine Treppe zügig hoch (je ca. 45 s)»: ebenso. Bis zum 30.12.2026 war es nur ein Hinweis an einem Dauerlauf.
      // «6 Mal bergauf sprinten, 45 s lang» sagt schon, was es ist: das wird unten ein eigenes Stueck.
      if (/wiederholung|wdh|intervall|abschnitt|bl(?:o|oe)ck|belastung|durchg|serie|runde/.test(a.wort) || (a.wort === "mal" && !STEIGERUNG.test(klar))) {
        s.hauptZiele.push(...t.ziele);
        s.kopf.push(text(t));
        const links = gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab));
        if (DAVON.test(links) || NEBENSATZ.test(links)) continue;
        stand.anzahl = { n: a.n, teil: t };
        anzahlen.push({ n: a.n, wort: a.wort });
        continue;
      }
      // «mit 3–4 kurzen Einschüben nach Gefühl»: wann, entscheidet er selbst. Ein Hinweis, kein Schritt.
      // «Zwei Anstiege im Sitzen»: ebenso, es sind keine Antritte. «Höchstens 2 Tempowechsel» bleibt «höchstens 2».
      if (/einsch/.test(a.wort) || !STEIGERUNG.test(klar)) {
        notiere(wortlaut(original.slice(/^\s*(?:mit|hochstens|hoechstens|maximal|mindestens|bis zu)\s/.test(t.text) ? t.ab : a.ab, t.bis)), t.satz);
        continue;
      }
      // «Die letzten 2 Sprints so schnell wie der erste»: zwei von denen, die schon dastehen.
      if (DAVON.test(gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab))) && stuecke.some((x) => (x.art === "kurz" || x.art === "block") && (x.n?.[1] ?? 0) >= a.n![0])) {
        notiere(wortlaut(original.slice(t.ab, t.bis)), t.satz);
        continue;
      }
      // «Einwärmen 15 Min, mit 2–3 kurzen Beschleunigungen»: ein Teil des Einlaufens oder der Grundlage.
      neu("kurz", t, worin(t, true));
      continue;
    }

    // «15 Min Lauf-ABC: Anfersen, Skipping (je 2–3 Durchgänge über 20–30 m)»: wie die Übungen gehen, kein eigener Teil.
    if (t.inKlammer && a.mass && stand.letztes?.mass && stand.letztes.satz === t.satz && stand.letztes.texte.some((x) => TECHNIK.test(x.klar)) && (a.mass.art === "strecke" ? a.mass.w[1] <= 100 : a.mass.w[1] <= 1)) continue;

    if (a.n && a.mass) {
      // «5×1 km an der Schwelle, in jedem Kilometer drei Antritte à 15 s»: wo im Kilometer, kann die Uhr nicht sagen.
      if (block?.n && block.mass && block.mass.art !== a.mass.art && IN_JEDEM.test(gleichLang(original.slice(t.ab, a.ab)))) return "Spitzen in einem Block mit anderem Mass";
      if (block && !a.voll && (a.spitze || SURGE.test(klar)) && !block.surge && zeit(a.mass) && zeit(block.mass)) {
        block.surge = { n: a.n, mass: a.mass, ziele: [...t.ziele], klar };
        stand.zuletzt = block;
        continue;
      }
      // «6 Hügelsprints: 6×8–10 s steil bergauf»: der Name und sein Mass, ein Block.
      const name = stand.letztes;
      // «3 Steigerungen, dann 3×12 Min an der Schwelle» sind zwei: so lang ist keine Steigerung.
      const einReiz = t.trenner === ":" || t.trenner === "(" || (a.mass.art === "zeit" ? a.mass.w[1] <= 0.75 : a.mass.w[1] <= 150);
      const doppelt = einReiz && name?.art === "kurz" && !name.mass && name.satz === t.satz && name.n?.[0] === a.n[0];
      if (doppelt) stuecke.pop();
      const kurz = doppelt || (!a.voll && !a.reihe && (STEIGERUNG.test(klar) || ((zeit(a.mass)?.[1] ?? 9) <= 0.5 && !a.pause && !a.serien && !istHart(klar))));
      // «3×12 Min an der Schwelle (4×2 Min …)»: wie das zusammengehoert, haette lib/uhr/bauplanFormen.ts gesagt.
      // «15 Min einlaufen, Intervalle (3×5 Min …)»: das Hauptwort vor der Klammer ist ein eigener Teil, sie sagt, welcher.
      const eigenes = !!name?.angabe && name.art !== "block" && EIGENER_TEIL.test(gleichLang(original.slice(name.angabe.bis, a.ab)));
      if (!kurz && !a.voll && !a.serien && !eigenes && t.inKlammer && name?.mass && name.satz === t.satz) return "Block in Klammern ohne Bezug";
      const davor = doppelt ? name.texte : etikett ? [text(etikett)] : [];
      const x = neu(kurz ? "kurz" : "block", t, { ...(doppelt ? { ...(name.imEinlaufen ? { imEinlaufen: name.imEinlaufen } : {}), ...(name.imTeil ? { imTeil: true } : {}) } : worin(t, kurz)), texte: [...davor, text(t)] });
      stand.anzahl = null;
      // Im Wasser hat jede Uebung einen Namen: «Beinschlag mit Brett 4×25 m» oder «dann 6×50 m Technik».
      if (e.sport === "swimming") {
        const davorSteht = wortlaut(original.slice(Math.max(0, a.ab - 90), a.ab).replace(/\([^()]*\)/g, " ").split(/[,;:.→]\s|\s[+–-]\s|\n/).pop() ?? "").replace(/^(?:(?:dann|danach|anschliessend|und|je|jeweils|noch|zum (?:schluss|abschluss))(?:\s+|$))+/i, "");
        // «4×50 m mit Fokus auf die Wasserlage» nennt keine Übung, «6×100 m Kraul mit Fokus auf langem Zug» heisst «Kraul».
        const dahinter = wortlaut(/^\s*(?!mit\s+(?:fokus|schwerpunkt|konzentration|augenmerk|blick)\s)([a-zäöü-]+(?:\s+[a-zäöü-]+){0,2}?)(?=\s+(?:mit|bei|à|je|in|im|auf|alle)\s|\s*[,;:.(]|\s*$)/i.exec(original.slice(a.bis, t.bis))?.[1] ?? "");
        // «Hauptteil 12×50 m» nennt keine Übung, und in «5×100 m Kraul und 5×100 m Rücken» gehört «Kraul» zum Block davor.
        const uebung = [davorSteht, dahinter].find((w) => /[a-zäöü]{4}/i.test(w) && w.length <= 40 && !/\d\s*[x×*]\s*\d/i.test(w) && !/^(?:haupt|kern)(?:teil|satz|serie|block|programm)?$/i.test(w));
        if (uebung) x.dazu = uebung[0].toUpperCase() + uebung.slice(1);
      }
      continue;
    }

    // Eine Menge ohne Anzahl.
    const m = a.mass!;
    const sek = zeit(m)?.[1] ?? 9;
    const links = gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab));
    // «Die restlichen Meter bis 1500 m locker»: so weit ist es dann insgesamt, nicht dieser Teil.
    if (m.art === "strecke" && BIS_ZUR_SUMME.test(links)) return "Strecke bis zu einer Summe";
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
    // «8×12 s Hügelsprint mit Gehpause zurück (ca. 90 s)»: so lange dauert die Pause. «4×5 Min mit Trabpause (20 Min)»
    // ist dagegen die Arbeitszeit.
    const alles = block ? (block.n?.[1] ?? 1) * (block.serien?.[1] ?? 1) * (zeit(block.mass)?.[1] ?? 0) : 0;
    const nenntPause = !!block && stand.letztes === block && !block.pause?.mass && block.satz === t.satz && (stand.zuletzt === block.pause || rx("pause|(?<!wied)erholung").test(klarVon(block)));
    if (block && nenntPause && t.inKlammer && m.art === "zeit" && sek <= 10 && !nah(m.w[1], alles, 0.03, 0.05)) {
      block.pause = { mass: m, ziele: [...(block.pause?.ziele ?? []), ...t.ziele], texte: [...(block.pause?.texte ?? []), text(t)], satz: t.satz };
      stand.zuletzt = block.pause;
      continue;
    }
    // «8×100 m hart (15 s)» ist die Pause, «6×400 m (90 s)» koennte auch die Zeit dafuer sein, ausser die Pause folgt noch.
    const allein = t.trenner === "(" && !(naechster?.inKlammer && naechster.angabe && naechster.trenner !== "(");
    if (block && stand.letztes === block && block.satz === t.satz && block.mass?.art === "strecke" && !block.pause?.mass && allein && NACKTE_ZEIT.test(t.text)) {
      const folgtPause = teile.slice(i + 1).find((x) => !!x.angabe?.mass || PAUSE_MIT_DAUER.test(x.text));
      const pauseKommtNoch = !!folgtPause && !folgtPause.angabe?.n && (PAUSE_MIT_DAUER.test(folgtPause.text) || (LOCKER.test(bejaht(folgtPause.text)) && !AUS.test(bejaht(folgtPause.text))));
      if (!pauseKommtNoch) {
        if (block.mass.w[0] / (m.w[1] * 60) <= SCHNELLER_IST_NIEMAND(e.sport)) return "Zeit hinter der Strecke: Pause oder Zielzeit";
        stand.zuletzt = block.pause = { ...block.pause, mass: m, ziele: [...(block.pause?.ziele ?? [])], texte: [...(block.pause?.texte ?? [])], satz: t.satz };
        continue;
      }
    }
    if (t.inKlammer && davorDran?.mass && NUR_MENGE.test(t.text)) {
      const mal = (davorDran.n?.[1] ?? 1) * (davorDran.serien?.[1] ?? 1);
      if (davorDran.mass.art !== m.art || ((mal > 1 || davorDran.angabe?.reihe) && nah(m.w[1], davorDran.mass.w[1] * mal, 0.05, 0.5))) continue;
    }
    // «6 zügige Abschnitte, je 3 Min»: die Anzahl von eben und ihre Laenge.
    if (stand.anzahl && stand.anzahl.teil.satz === t.satz && !AUF.test(klar) && !AUS.test(klar) && !PAUSE_MIT_DAUER.test(klar) && (t.trenner === ":" || /^[\s(,:-]*(?:je|jeweils|a|von|zu|uber|ueber)(?![a-z])/.test(t.text))) {
      const { n, teil } = stand.anzahl;
      const mitAnzahl = { ...t, angabe: { ...a, n } };
      neu(STEIGERUNG.test(klar) ? "kurz" : "block", mitAnzahl, { ...worin(teil, false), ziele: [...teil.ziele, ...t.ziele], kadenz: teil.kadenz ?? t.kadenz, texte: [text(teil), text(t)] });
      stand.anzahl = null;
      continue;
    }
    // «1. Hälfte (~27 Min) locker», «Einlaufen (15 Min), 5×3 Min …, Auslaufen (10 Min)»: die Länge steht in der Klammer.
    const nurDarin = t.inKlammer && t.satz === stand.letztes?.satz && !(naechster?.inKlammer && naechster.angabe && naechster.trenner !== "(");
    if (stand.letztes && !stand.letztes.mass && ((stand.letztes.art === "haelfte" && t.inKlammer && m.art === "zeit") || (nurDarin && (stand.letztes.art === "auf" || stand.letztes.art === "aus" || stand.letztes.art === "technik")))) {
      Object.assign(stand.letztes, { angabe: a, mass: m, ziele: [...stand.letztes.ziele, ...t.ziele], ...(stand.letztes.art === "technik" ? { art: "teil" as const } : {}) });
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
    const mitArt = NOCHMALS_ART.exec(links);
    if (nebensatz || mitArt || NOCHMALS.test(links)) {
      const neuerRahmen = (AUF.test(klar) && !stuecke.some((x) => x.art === "auf")) || (AUS.test(klar) && !stuecke.some((x) => x.art === "aus"));
      const hatDasMass = (x: { mass: Mass | null } | null | undefined) => !!x?.mass && x.mass.art === m.art && m.w[0] >= x.mass.w[0] - 0.01 && m.w[1] <= x.mass.w[1] + 0.01;
      const inPause = LOCKER.test(klar) && !istHart(klar);
      const mitPause = stuecke.findLast((x) => hatDasMass(x.pause));
      const mitMass = stuecke.findLast((x) => hatDasMass(x)) ?? stuecke.flatMap((x) => x.wechsel).findLast(hatDasMass);
      const ziel = mitArt ? (mitArt[1] ? (mitMass ?? null) : (mitPause?.pause ?? null)) : inPause && mitPause ? mitPause.pause! : (mitMass ?? mitPause?.pause ?? null);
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
    // «4–6 Steigerungen à 20 s über 80–100 m»: dieselbe Wiederholung in Metern. «… über 20 Sek. Testlauf über 5 km» ist der
    // naechste Teil: bis zum 30.12.2026 fiel er weg.
    if (block && stand.letztes === block && block.satz === t.satz && m.art === "strecke" && zeit(block.mass) && m.w[1] <= zeit(block.mass)![1] * 60 * 12 && /(?:^|[\s(])(?:uber|ueber|ca\.?|rund|etwa|~)\s*$/.test(gleichLang(original.slice(Math.max(0, a.ab - 8), a.ab))) && !PAUSE_MIT_DAUER.test(klar)) continue;
    // «in den letzten 10 Minuten 4 Antritte»: der Ort, kein eigener Teil.
    if (rx("(?<![a-z])(?:den|der) letzten").test(klar) && naechster?.satz === t.satz && naechster.angabe?.n) {
      stand.lage = "schluss";
      continue;
    }
    stand.ganzerSatz = -1;
    // «15 Min Lauf-ABC: Anfersen, Skipping (je 2× 30 m)»: ein Teil und wie er geht. Ueberschrift ist er nur, wenn es
    // die geplante Dauer ist oder wenn dahinter die Teile stehen.
    const nurErklaert = TECHNIK.test(klar) && !!e.durationMin && !nah(m.w[1], e.durationMin, 0.08, 3) && !teile.some((x, k) => k > i && x.satz === t.satz && x.angabe && !x.inKlammer);
    const ersteMenge = !stuecke.length && m.art === "zeit" && !AUF.test(klar) && !nurErklaert;
    // «60 Min Rad. Mit Ein- und Ausrollen: 50 Min im Grundlagenbereich»: das Ganze ist nie kuerzer als ein Teil davon.
    const samtRahmen = m.art === "zeit" && !a.n && !s.ganzes && !stuecke.some((x) => (zeit(x.mass)?.[1] ?? 0) > m.w[1]) && ((SAMT_RAHMEN_DAVOR.test(gleichLang(original.slice(Math.max(0, a.ab - 60), a.ab))) && !istHart(klar)) || SAMT_RAHMEN_DANACH.test(gleichLang(original.slice(a.bis, a.bis + 60))));
    const insgesamt = GANZES.test(klar) || samtRahmen;
    // «… 10 Min ausrollen. Ca. 46 Min.»: ein ganzer Satz nur aus einer Zahl ist die Summe, auch wenn sie nicht zur geplanten Dauer passt.
    // «5×100 m, 1 Min. Dann …»: hier steht noch ein Block im Satz, und eine Minute ist seine Pause.
    const nebenBlock = m.w[1] < 20 && teile.some((x) => x.ab !== t.ab && x.satz === t.satz && x.angabe?.mass) && !(e.durationMin && nah(m.w[1], e.durationMin, 0.08, 3));
    const nurSumme = m.art === "zeit" && NUR_MENGE.test(t.text) && !JE_ODER_PRO.test(t.text) && !nebenBlock && !teile.some((x) => x.ab !== t.ab && x.satz === t.satz && /[a-z]{3}/.test(x.text)) && teile.some((x) => x.satz !== t.satz && x.angabe?.mass);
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
      // «13×30/15 s (30 s bei 220–235 W, 15 s locker bei 101–135 W)»: dieselben Zahlen nochmals, mit Ziel. «8×5 Min zügig
      // (Pause 5 Min)» ist trotzdem die Pause.
      const alsErholung = PAUSE_MIT_DAUER.test(klar) || (LOCKER.test(klar) && !istHart(klar) && allein) || (allein && (ruhigerAls(t.ziele, block.ziele, e) === "klar" || erholsam(t.ziele, block, e)));
      if (gleich(m, block.mass) && !(alsErholung && !block.pause?.mass)) {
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
    // «5×3 Min zügig mit je 2 Min austraben» ebenso, und «mit 1 Min austraben». «Mit 5 Min Auslaufen» kann beides sein.
    const amBlock = !!block && stand.letztes === block && !block.pause?.mass && (block.n?.[1] ?? 1) > 1 && AUS_WORT.test(klar) && /^(?:\/|mit|je|jeweils)$/.test(t.trenner);
    const wieLang = zeit(m)?.[1] ?? 0;
    if (amBlock && t.trenner === "mit" && !/(?<![a-z])(?:je|jeweils)(?![a-z])/.test(links) && wieLang > 3 && wieLang <= Math.max(LAENGSTE_LOCKERE_PAUSE, zeit(block!.mass)?.[1] ?? 0)) return "Pause oder Auslaufen";
    const zwischen = !!block && !block.pause?.mass && (rx("dazwischen|zwischen (?:den|allen)|pause").test(`${klar} ${/^\s*dazwischen/.test(folgt) ? "dazwischen" : ""}`) || (amBlock && wieLang > 0 && wieLang <= Math.max(LAENGSTE_LOCKERE_PAUSE, zeit(block!.mass)?.[1] ?? 0)));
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
    // «… 10 Min auslaufen, 2 Min Trabpause»: nach dem Ausklang kommt keine Pause mehr, sie gehoert zu den Wiederholungen.
    const nachAusklang = stand.letztes?.art === "aus" && PAUSE_MIT_DAUER.test(mitDavor) && !rx("(?<![a-z])(?:danach|anschliessend|dann|rest)(?![a-z])").test(mitDavor);
    if (nachAusklang && SERIENPAUSE.test(mitDavor) && pausenBlock?.serien && !pausenBlock.serienpause?.mass) {
      stand.zuletzt = pausenBlock.serienpause = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      continue;
    }
    if (pausenBlock && stand.letztes !== pausenBlock && !pausenBlock.pause?.mass && (ZWISCHEN_WDH.test(mitDavor) || wegZurueck || satzPause || nachAusklang)) {
      pausenBlock.pause = { mass: m, ziele: [...t.ziele, ...(pausenBlock.pause?.ziele ?? [])], texte: [...(pausenBlock.pause?.texte ?? []), text(t)], satz: t.satz };
      stand.zuletzt = pausenBlock.pause;
      continue;
    }
    if (block && stand.letztes === block) {
      const p: Pause = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz };
      // «3×(5 Min … + 1 Min hart), dazwischen je 2 Min Trab»: das «dazwischen» gehoert zur Zahl dahinter.
      // «2 Min dazwischen – 10 Min auslaufen»: hinter einem Komma, einem Plus oder einem Strich beginnt der naechste Teil.
      const mitNaechster = !!naechster && teile[i + 2]?.satz === naechster.satz && !!teile[i + 2].angabe && !/(?:[,;.+]|\s-)\s*$/.test(naechster.text);
      const inGruppe = a.ab < (block.angabe?.gruppeBis ?? -1);
      // «3×20 s Steigerungen, 20 Min locker»: so lange erholt sich niemand von zwanzig Sekunden, das ist der naechste Teil.
      const zuLang = (zeit(m)?.[0] ?? 0) > Math.max(LAENGSTE_LOCKERE_PAUSE, zeit(block.mass)?.[1] ?? 0);
      // «5×3 Min bei 250 W, 1:30 Min bei 120 W», «8×100 m mit 15 s», «4×8 Min hart (3 Min locker)».
      const verbunden = /^(?:\/|\+|mit|je|jeweils)$/.test(t.trenner);
      const nackt = ohneWort && !inGruppe;
      // «3×(5 Min bei 240 W, 3 Min bei 120 W)»: in der Runde muss der Wert weit unter der Schwelle liegen, und danach darf es
      // nicht noch ruhiger werden. Bei «1 Min 300 W, 2 Min 200 W, 3 Min 150 W» sind die 200 Watt keine Erholung.
      const naechsterTeil = inGruppe ? teile.slice(i + 1).find((x) => !!x.angabe?.mass && x.angabe.ab < (block.angabe?.gruppeBis ?? -1)) : undefined;
      const nochRuhiger = !!naechsterTeil && ["klar", "tiefer"].includes(ruhigerAls(naechsterTeil.ziele, t.ziele, e) ?? "");
      const amWert = inGruppe ? ruhigerAls(t.ziele, [], e) === "klar" && !nochRuhiger : ruhigerAls(t.ziele, block.ziele, e) === "klar";
      const ruhiger = !istHart(klar) && !SCHLUSS.test(klar) && !EIN_STUECK.test(klar) && (inGruppe ? amWert && erholsam(t.ziele, block, e) : amWert || erholsam(t.ziele, block, e));
      if (nackt && !offenePause && !zuLang && !verbunden && (t.trenner !== "," || e.sport !== "swimming")) return "Zeit ohne Angabe, was zu tun ist";
      // «6×400 m, jeweils 90 s»: die Pause oder die Zeit dafuer.
      if (nackt && !offenePause && /^(?:je|jeweils)$/.test(t.trenner) && block.mass?.art === "strecke" && block.mass.w[0] / (m.w[1] * 60) <= SCHNELLER_IST_NIEMAND(e.sport)) return "Zeit hinter der Strecke: Pause oder Zielzeit";
      const alsPause = amBlock || (nackt && !zuLang) || (ruhiger && !zuLang && (verbunden || allein || inGruppe || /^[,-]$/.test(t.trenner))) || (allein && LOCKER.test(klar) && !istHart(klar) && !zuLang && !WIE_ANGEHEN.test(klar)) || offenePause || PAUSE_MIT_DAUER.test(klar) || (PAUSE.test(folgt) && !mitNaechster && !inGruppe) || wegZurueck || (LOCKER.test(klar) && /^(?:\/|\+|mit|je|jeweils|und|,|-)$/.test(t.trenner) && !SCHLUSS.test(klar) && !zuLang);
      // «3 Min locker zwischen den Serien»; «je 30 s traben, zwischen den Serien ganz locker» sind zwei Pausen. Steht
      // jede Wiederholung schon vollstaendig da («je 4×(2 Min … + 1 Min …)»), trennt jede Pause danach die Serien.
      if (block.serien && (SERIENPAUSE.test(klar) || (SERIENPAUSE.test(folgt) && !/[,;]\s*$/.test(t.text)) || (block.pause?.mass && PAUSE_MIT_DAUER.test(klar + folgt)) || (block.angabe?.voll && alsPause))) {
        block.serienpause = p;
        stand.zuletzt = p;
        continue;
      }
      // «Serie 1: 8×40/20 s. 5 Min Serienpause. Serie 2: 8×40/20 s»: sie liegt zwischen den beiden.
      if (!block.serien && SERIENPAUSE.test(klar) && !rx("zwischen (?:den|allen)").test(mitDavor) && teile.slice(i + 1).some((x) => !!x.angabe?.n && !!x.angabe.mass && !x.angabe.glied)) {
        block.danach = p;
        stand.zuletzt = p;
        continue;
      }
      // «2×90 s / 90 s, 4×60 s / 60 s, zwischen den Blöcken je 60 s locker»: nach jedem Block, nicht in jeder Wiederholung.
      if (!block.serien && block.pause?.mass && SERIENPAUSE.test(mitDavor)) {
        const alleBloecke = stuecke.slice(stuecke.findLastIndex((x) => x.art !== "block" && x.art !== "kurz") + 1);
        // «3 Serien à 400-300-200 m, zwischen den Läufen je 200 m Trab, zwischen den Serien 4 Min»: beide in jeder Serie.
        if (alleBloecke.length < 2 && block.wechsel.length && !block.pause.nachRunde && ![block, ...block.wechsel].some((w) => LOCKER.test(klarVon(w)) && !istHart(klarVon(w)))) {
          stand.zuletzt = block.pause.nachRunde = p;
          continue;
        }
        if (alleBloecke.length < 2) return "Pause zwischen den Blöcken, aber nur ein Block";
        for (const b of alleBloecke.slice(0, -1)) b.danach = p;
        stand.zuletzt = p;
        continue;
      }
      // «4×(3 Min zügig, 2 Min locker, 1 Min hart)»: die Erholung liegt in der Mitte und bleibt dort.
      const kommtNoch = inGruppe && teile.slice(i + 1).some((x) => !!x.angabe?.mass && x.angabe.ab < (block.angabe?.gruppeBis ?? -1) && !LOCKER.test(bejaht(x.text)) && !PAUSE_MIT_DAUER.test(bejaht(x.text)));
      if (alsPause && kommtNoch && !block.pause) {
        const w = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz, kadenz: t.kadenz, erholt: true as const };
        block.wechsel.push(w);
        stand.zuletzt = w;
        continue;
      }
      if (alsPause && !block.pause?.mass) {
        block.pause = block.pause ? { ...p, ziele: [...p.ziele, ...block.pause.ziele], texte: [...block.pause.texte, ...p.texte] } : p;
        stand.zuletzt = block.pause;
        // «zuerst 4×5 Min, danach 2×4 Min, zwischen allen 3 Min»: gilt auch fuer den Block davor. Die Gehpause
        // der Hügelsprints gilt fuer die Kadenz-Bloecke davor nicht.
        if (block.art === "block" && !block.kadenz) for (const b of stuecke) if (b.art === "block" && b !== block && !b.kadenz && !b.pause?.mass && !b.wechsel.at(-1)?.erholt && !b.angabe?.abgang && b.satz === block.satz) b.pause = block.pause;
        continue;
      }
    }
    // Beides wird wiederholt, auch wenn das zweite keine Pause ist. «4×8 Min hart mit 3 Min bei 120 W» ebenso.
    const vonDavor = /(?<![a-z])(?:davon|darin|dabei|drin|start|begin|anfang|ersten?|letzten?)(?![a-z])/.test(`${vorher && !vorher.angabe && vorher.satz === t.satz ? vorher.text : ""} ${t.text}`);
    const mitZiel = block && stand.letztes === block && !block.wechsel.length && !vonDavor && !istHart(klar) && /^(?:mit|je|jeweils)$/.test(t.trenner) && t.ziele.length > 0 && ruhigerAls(t.ziele, block.ziele, e) !== "nicht" && (zeit(m)?.[0] ?? 99) <= Math.max(LAENGSTE_LOCKERE_PAUSE, zeit(block.mass)?.[1] ?? 0);
    if (block && (a.ab < (block.angabe?.gruppeBis ?? -1) || mitZiel)) {
      const w = { mass: m, ziele: [...t.ziele], texte: [text(t)], satz: t.satz, kadenz: t.kadenz };
      block.wechsel.push(w);
      stand.zuletzt = w;
      continue;
    }
    // «5×3 Min hart mit 2 Min Zuckeln», «3 Serien à 5 Min zügig, 3 Min hart, 1 Min Zuckeln»: das Wort kennt hier niemand. Es
    // ist wohl die Pause, und als eigener Teil stuende sie nur einmal da. Wer raet, baut die falsche Einheit.
    const seinBlock = stuecke.findLast((x) => x.art === "block" || x.art === "kurz");
    const kurz = zeit(m) ? zeit(m)![0] <= LAENGSTE_LOCKERE_PAUSE : m.art === "strecke" && m.w[0] <= Math.max(400, seinBlock?.mass?.art === "strecke" ? seinBlock.mass.w[1] : 0);
    const bekannt = LOCKER.test(klar) || istHart(klar) || SCHLUSS.test(klar) || TECHNIK.test(klar) || KURZER_REIZ.test(klar) || PAUSE_MIT_DAUER.test(klar) || EIN_STUECK.test(klar) || t.ziele.length > 0;
    // «4×20 s Steigerungen: antraben, über 20 s hochziehen» nennt die Belastung nochmals.
    const nochmals = !!block && t.satz === block.satz && gleich(m, block.mass) && DARUEBER.test(links);
    if (!nochmals && seinBlock && (stand.letztes === seinBlock || seinBlock.satz === t.satz) && !t.inKlammer && !seinBlock.pause?.mass && !seinBlock.wechsel.some((w) => w.erholt) && kurz && !ohneWort && !bekannt) return "Pause oder eigener Teil";
    // «ueber 20 s auf etwa 90 Prozent hochziehen»: die Belastung nochmals, in Worten.
    // «3×5 Min zügig, dann 5 Min locker» ist gleich lang und doch ein eigener Teil.
    const eigenerTeil = !!a.jeRunde || SCHLUSS.test(klar) || t.trenner === "dann" || (LOCKER.test(klar) && !istHart(klar) && !(block && LOCKER.test(klarVon(block))));
    if (block && t.satz === block.satz && gleich(m, block.mass) && !eigenerTeil) {
      block.texte.push(text(t));
      continue;
    }
    // «10 Min locker, 10 Min zügig, dazwischen 2 Min Pause»: wozwischen, steht nicht da.
    if (rx("(?<![a-z])(?:dazwischen|zwischen den|zwischen allen)(?![a-z])").test(klar)) return "Pause ohne Block";
    if ((zeit(m)?.[0] ?? 9) < 1) return "Sekunden ohne Anzahl";
    // «20 Min zügig (5 Min bergauf)», «danach je 2 Min hart»: eine Zahl, die zu einer anderen gehoert, ist nie ein eigener Teil.
    if (t.inKlammer && !a.voll && stand.letztes?.mass && stand.letztes.satz === t.satz) {
      // «50 Min locker (danach 10 Min dehnen)» gehoert nicht zum Lauf, «(Dauer 50 Min)» sagt dasselbe nochmals.
      if (stand.fremd) {
        stand.fremd = !!stand.letztes.fremd;
        continue;
      }
      if (gleich(m, stand.letztes.mass) && NENNT_DAUER.test(klar)) continue;
      // «10 Min auslaufen (Dauer 50 Min)»: länger als der Schritt selbst, also sagt es nicht, wie er geht.
      const [innen, aussen] = [zeit(m), zeit(stand.letztes.mass)];
      if (innen && aussen && innen[0] > aussen[1] && (stand.letztes.art === "auf" || stand.letztes.art === "aus")) continue;
      // «15 Min einlaufen (10 Min locker, 5 Min steigernd)»: ein Schritt, der Hinweis sagt wie.
      if (stand.letztes.art !== "auf" && stand.letztes.art !== "aus") return "Zahl in Klammern ohne Bezug";
      stand.letztes.dazu = [stand.letztes.dazu, wortlaut(original.slice(a.ab, t.bis).replace(/\)\s*,?\s*$/, ""))].filter(Boolean).join(", ");
      continue;
    }
    if (JE_DAVOR.test(links)) return "«je» ohne Bezug";
    neu(HAELFTE.test(klar) && !SPAET.test(klar) ? "haelfte" : "teil", t, vorher && !vorher.angabe && vorher.satz === t.satz ? { davor: bejaht(vorher.text) } : {});
    hinweisAus(t);
  }
  // «6×5 Min, 5 Min bei 120 W dazwischen»: eine Runde, die mit der Erholung endet, hat ihre Pause schon.
  for (const x of stuecke) {
    const letzter = x.wechsel.at(-1);
    if (!letzter?.erholt || !x.pause || x.pause.mass || x.pause.nachRunde) continue;
    x.wechsel.pop();
    x.pause = { ...x.pause, mass: letzter.mass, ziele: [...letzter.ziele, ...x.pause.ziele], texte: [...letzter.texte, ...x.pause.texte] };
  }
  for (const x of stuecke) {
    if (!x.angabe?.abgang || !x.mass) continue;
    const mass = x.pause?.mass ?? pauseBisAbgang(x.mass, x.angabe.abgang, e.sport);
    if (typeof mass === "string") return mass;
    x.pause = { ziele: [], texte: [], satz: x.satz, ...x.pause, mass, ...(e.sport === "swimming" ? { name: `Abgang ${alsUhrzeit(x.angabe.abgang)}` } : {}) };
  }
  // «6 Intervalle an der Schwelle», und nirgends, wie lange: das darf nicht als Dauerlauf auf die Uhr.
  const wdh = stuecke.filter((x) => x.art === "block" || x.art === "kurz");
  const inBloecken = stuecke.filter((x) => x.art === "block");
  const summe = inBloecken.reduce((x, b) => x + (b.n?.[1] ?? 0) * (b.serien?.[1] ?? 1), 0);
  const trifft = (n: Spanne, wert: Spanne | null | undefined): boolean => !!wert && wert[0] <= n[1] && wert[1] >= n[0];
  const ohneLaenge = anzahlen.find(({ n }) => !wdh.some((b) => trifft(n, b.n) || trifft(n, b.serien)) && !trifft(n, [summe, summe]) && !trifft(n, [inBloecken.length, inBloecken.length]));
  if (ohneLaenge) return `${ohneLaenge.n[0]} ${ohneLaenge.wort} ohne Länge`;
  // «rund 40 Min lockeres Ausfahren»: das ist die Einheit, nicht ihr Ausklang. Gemessen am Text, wenn er mehr nennt als
  // geplant ist: 20 Min Einlaufen sind neben einer falschen 29 trotzdem das Einlaufen.
  const imText = stuecke.filter((x) => !x.fremd).reduce((x, b) => x + (b.n?.[0] ?? 1) * (b.serien?.[0] ?? 1) * ((zeit(b.mass)?.[0] ?? 0) + (zeit(b.pause?.mass)?.[0] ?? 0)), 0);
  if (e.durationMin && !stuecke.some((x) => !x.fremd && (x.art === "teil" || x.art === "block"))) for (const x of stuecke) if ((x.art === "aus" || x.art === "auf") && (zeit(x.mass)?.[1] ?? 0) >= 0.6 * Math.max(e.durationMin, imText)) x.art = "teil";
  return s;
}
