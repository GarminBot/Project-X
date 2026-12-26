// Was er in den Texten des Coachs nicht lesen will (R-136, Pruefpunkt 32; 25.12.2026).
//
// «Keine Trinkmengen in Millilitern» stand als Notiz im Gedaechtnis, und trotzdem nannte jede zehnte
// Nachricht des Coachs eine: 354 von 3399 in drei Monaten. Eine Bitte im Prompt ist keine Einstellung.
// Deshalb ist die Vorliebe ein Profilfeld, und der Code nimmt heraus, was er nicht lesen will.
//
// Zwei Arten, und beide lassen sich nachpruefen: Trinkmengen (ml, dl, Liter) und Emojis. Laenge und Essen
// haben laengst ihren eigenen Schalter auf /coach. Einzelne Woerter zu sperren wurde an
// echten Saetzen probiert und verworfen: es nahm Inhalt mit. Das bleibt eine Abmachung im Gedaechtnis.
//
// Ersetzt wird, wo der Rat auch ohne Zahl steht («noch 200–600 ml trinken» → «noch etwas trinken»),
// sonst faellt der Satzteil weg, und nur wenn nichts Eigenes bleibt, der Satz. Milch im Rezept und
// VO2max sind keine Trinkmengen, und ein Warnhinweis bleibt, wie er ist. Rein, ohne Datenbank; das Tor
// am Schluss jedes Schreibers steht in lib/gespraechsStand.ts.

import type { TextVorliebe } from "@/db/schema";
import { saetzeMitStelle } from "./engines/aussagen";
import { klar } from "./engines/fragen";
import { satzOhne } from "./engines/hinweise";
import { falte } from "./falte";

/** Ein Muster, dessen Woerter in beiden Schreibweisen gelten: das Modell schreibt manchmal «gefaehrlich». Buchstabenklassen bleiben. */
const re = (muster: string, flags = "iu"): RegExp => new RegExp(muster.replace(/(?<!\[[^\]]*)[äöü]/g, (u) => `(?:${u}|${falte(u)})`), flags);

// ── TRINKMENGEN ─────────────────────────────────────────────────────────────

const ZAHL = String.raw`\d[\d'’.,]*`;
const WORTZAHL = String.raw`(?:null|anderthalb|(?:ein|zwei|drei)einhalb|(?:ein(?:en?|em|er)?|zwei|drei|vier|fünf)(?:\s+(?:gute[nr]?|halbe[nr]?|ganze[nr]?))?)`;
/** Nicht «ml/kg/min» (VO2max) und nicht «l/100 km». */
const MASS = String.raw`(?:ml|cl|dl|l|(?:milli|zenti|dezi)?litern?)(?![a-zäöüß])(?!\s?(?:\/|pro)\s?(?:kg|kilo|min|100))`;
const NAEHE = String.raw`(?:(?:zu|gut|rund|etwa|knapp|ca\.?)\s+)?`;
/** «350–1050 ml», «1 bis gut 3 Liter», «einen halben Liter», «500 ml/h», «0 von rund 3000 ml». */
const MENGE =
  String.raw`(?<![\wäöüß.,:/])(?:(?:0|null)\s+von\s+${NAEHE}|\d{1,2}\s?[x×]\s?)?` +
  String.raw`(?:${ZAHL}(?:\s?${MASS})?(?:\s?(?:[-–—]|bis|oder)\s?${NAEHE}${ZAHL})?|${WORTZAHL}(?:(?:,|\s+(?:bis|oder))\s+${WORTZAHL})?)` +
  String.raw`[\s-]?${MASS}(?:\s?(?:\/|pro)\s?(?:h|std\.?|stunde)(?![a-zäöüß]))?`;
/** Was zur Menge gehoert und ohne sie nichts heisst: «die restlichen», «rund», «Richtung», «~». */
const DAVOR = String.raw`(?<![a-zäöüß])(?:(?:die|den|deine[nr]?|gute[nr]?|gut|rund|etwa|circa|ca\.?|ungefähr|grob|knapp|um\s+die|bis\s+zu|bis|richtung|auf|mindestens|(?:nicht|nie(?:mals)?)\s+(?:weniger\s+als|unter)|(?:(?:etwas|deutlich)\s+)?mehr\s+als|über|höchstens|maximal|restlichen|letzten|ersten|weiteren?|jeweils|je|so|à)\s+|[~≈]\s?)+`;
/** Zutaten im Rezept, vor oder nach der Menge: «Milch (300 ml)», «200 ml Halbrahm», «1 l Suppe». «Gleichmaessig» ist kein Essig. */
const ZUTAT = String.raw`[a-zäöü-]*(?:milch|rahm|sahne|passata|tomaten|suppe|bouillon|brühe|fond|sauce|joghurt|kefir|(?<!a)essig|(?:rot|weiss)wein|(?<![a-zäöü])öl|(?:oliven|raps)öl|saft|(?:hafer|soja|mandel|reis|skyr)-?drink)(?:n|s)?(?![a-zäöü])`;

const RE_MENGE = re(MENGE, "giu");
const RE_ZUTAT_DANACH = re(String.raw`^\s+(?:[a-zäöü]+e[rns]?\s+)?${ZUTAT}`);
const RE_ZUTAT_DAVOR = re(String.raw`(?<![a-zäöü])${ZUTAT}\s*\(?\s*(?:ca\.?\s*)?$`);
const TRINKEN = /(?<![a-zäöü])(?:nach)?tr(?:i|u|a)nk(?:e|en|st|t)?(?![a-zäöü])|getrunken/iu;
/** Die Menge ist hier ein Stand oder ein Bedarf und kein Rat: «dein Bedarf liegt bei», «reichen», «zeigt». «Nach dem Ziel» ist die Ziellinie. */
const STAND = re(
  String.raw`(?<![a-zäöü])(?:zeigt|zählt|steh(?:st|t|en)|lieg(?:st|t|en)|sind|ist|war(?:en)?|hast|hat|brauch(?:st|t)|reich(?:t|en)|genügt|genügen|komm(?:e|st|t|en)?|gehör(?:t|en)|verlier(?:st|t|en)|\S*bedarf|\S*verlust|verloren|ging(?:en)?|kost(?:en|et(?:e|en)?)|schweiss|geschwitzt|(?<!(?:nach|vor|hinter|im|am|ins|zum)\s+(?:dem\s+)?)ziel|fehlen|offen|im\s+log)(?![a-zäöü])`,
);
const FLUESSIG = String.raw`(?:wasser|flüssigkeit|tee|elektrolyt\S*|sport(?:getränk|drink)|davon)(?![a-zäöü])`;
/** Ein Eigenschaftswort vor der Sache: «400 ml verdünnte Reste», «500 ml kaltes Wasser». */
const EIGENSCHAFT = String.raw`(?:(?:kalt|kühl|lauwarm|warm|heiss|still|klar|frisch|gesalzen|(?:un)?gesüsst|verdünnt|püriert|passiert|gekocht)e[nrsm]?\s+)?`;
const RE_FLUESSIG_DANACH = re(String.raw`^\s+${EIGENSCHAFT}${FLUESSIG}`);
const RE_SACHE_DANACH = re(String.raw`^\s+${EIGENSCHAFT}\p{Lu}`, "u");
/** Was er getrunken hat, und die Menge ist die Groesse davon: «ein Espresso, 30 ml», «1 Dose 330 ml …». */
const PORTION = re(
  String.raw`(?<![a-zäöü])(?:gl(?:as|äser)|flaschen?|dosen?|büchsen?|becher|tassen?|bidons?|espresso|kaffee|cappuccino|latte|shake|bier|cola|smoothie|mate)(?![a-zäöü])[^;:.()]{0,40}$`,
);
/** «gern Richtung obere Grenze»: ohne die Spanne davor sagt das nichts. «Im Puls an der unteren Grenze» ist Training und bleibt. */
const RAND = /(?<![a-zäöü])(?:(?:ober|unter)e[nrs]?\s+(?:ende|grenze|rand)|(?:ober|unter)grenze|spanne)(?![a-zäöü])/iu;
const TRAINING = re(String.raw`puls|herzfrequenz|(?<![a-zäöü])(?:hf\w*|bpm|watt|w|pace|zone\w*|rpe|kadenz)(?![a-zäöü])|tempo|schritt|leistung|schwelle`);
/** Hier zaehlt die Zahl: zu viel Wasser auf einmal ist gefaehrlich, und bei Schwindel ist es keine Floskel. */
const WARNUNG = re(String.raw`hyponatri|gefährlich|(?<![a-zäöü])(?:arzt|ärzt\w*|notfall|notruf|hitzschlag|schwindel\w*|erbrech\w*|ohnm\w*|durchfall)`);
/** «Vergiss nicht», «vergiss heute bitte nicht»: ein Rat und keine Verneinung. */
const NICHT = String.raw`(?<!vergiss\s(?:[a-zäöü]+\s){0,2})nicht`;
/**
 * Auch eine Obergrenze ist eine Warnung: ohne die Zahl wuerde aus «höchstens 1 Liter pro Stunde» ein «genug» und
 * aus «nie 5 Liter auf einmal» ein «nie genug». «Vergiss nicht 500 ml» und «nicht die 3 Liter von vorhin» sind keine.
 */
const GRENZE_DAVOR = re(
  String.raw`(?:(?<![a-zäöü])(?:(?:nie(?:mals)?|${NICHT}|keinesfalls|auf\s+keinen\s+fall|vermeide?(?:\s+es)?,?)(?:\s+(?:mehr\s+als|über|gleich))?|keine[nrsm]?|(?:an)?statt|höchstens|maximal|max\.?|(?<!(?:nicht|nie|niemals)\s)(?:weniger\s+als|unter)|(?:begrenz|beschränk)[a-zäöü]*(?:\s+[a-zäöü]+){0,3}\s+auf)\s+|[<≤]\s?)${NAEHE}$`,
);
/** «Mehr als 1 Liter pro Stunde solltest du nicht trinken»: die Verneinung steht erst hinter der Zahl. */
const MEHR_ALS_DAVOR = re(String.raw`(?<![a-zäöü])(?:mehr\s+als|über)\s+${NAEHE}$`);
const VERNEINT_DANACH = re(String.raw`(?<![a-zäöü])(?:nicht|nichts|nie(?:mals)?|kaum|keine[nrsm]?|kein)(?![a-zäöü])`);
/** «Die Obergrenze liegt bei 1 Liter pro Stunde»: im selben Satzteil. «1–2 Liter, gern an die obere Grenze» ist keine. */
const GRENZWORT = re(String.raw`(?<![a-zäöü])(?:obergrenze|höchstmenge|maximum|limit|(?:die|deine)\s+grenze)(?![a-zäöü])`);
const RE_ZU_VIEL = re(String.raw`${MENGE}(?:\s+[a-zäöü]+){0,5}\s+(?:ist|sind|wären?|wird|werden)\s+(?:(?!nicht|nie)[a-zäöü]+\s+){0,2}(?:zu\s+viel|keine\s+gute\s+idee)(?![a-zäöü])`);

type Stelle = { von: number; bis: number; text: string };
const mengenIn = (text: string): Stelle[] =>
  [...text.matchAll(RE_MENGE)]
    .map((m) => ({ von: m.index, bis: m.index + m[0].length, text: m[0] }))
    .filter((s) => !RE_ZUTAT_DANACH.test(text.slice(s.bis)) && !RE_ZUTAT_DAVOR.test(text.slice(0, s.von)));

/** Nennt dieser Text eine Trinkmenge in ml, dl oder Litern? */
export const nenntTrinkmenge = (text: string): boolean => mengenIn(text).length > 0;

const WORT_ML: readonly [RegExp, number][] = [[/halb/i, 500], [/anderthalb|eineinhalb/i, 1500], [re("drei|vier|fünf"), 3000], [/zwei/i, 2000], [/ein/i, 1000]];
/** Die obere Grenze in ml: ein Liter und mehr ist «genug», alles darunter «etwas». */
function viel(menge: string): boolean {
  const fach = Number(/^(\d{1,2})\s?[x×]/i.exec(menge)?.[1] ?? 1);
  const zahlen = [...menge.replace(/^\d{1,2}\s?[x×]/i, "").matchAll(/\d[\d'’.,]*/g)].map((m) => Number(m[0].replace(/['’]/g, "").replace(/,/g, ".").replace(/\.$/, "")));
  const mal = /\d[\s-]?ml|milliliter/i.test(menge) ? 1 : /\d[\s-]?cl|zentiliter/i.test(menge) ? 10 : /\d[\s-]?dl|deziliter/i.test(menge) ? 100 : 1000;
  const ml = zahlen.length > 0 ? Math.max(...zahlen) * mal * fach : (WORT_ML.find(([r]) => r.test(menge))?.[1] ?? 0);
  return ml >= 1000;
}

/** Der Teil des Satzes, in dem die Stelle steht: bis zum naechsten Komma, Doppelpunkt, Strich oder «und». */
const TEIL_ENDE = /[,;:()]|\s[–—-]\s|\s(?:und|plus|\+)\s/g;
function teilUm(satz: string, s: Stelle): { vor: string; nach: string; trenner: string } {
  let ab = 0;
  let trenner = "";
  for (const m of satz.slice(0, s.von).matchAll(TEIL_ENDE)) [ab, trenner] = [m.index + m[0].length, m[0]];
  const rest = satz.slice(s.bis);
  const ende = rest.search(TEIL_ENDE);
  return { vor: satz.slice(ab, s.von), nach: ende < 0 ? rest : rest.slice(0, ende), trenner };
}

const RE_DAVOR = re(String.raw`(?:pro\s+|${DAVOR})$`);
const istGrenze = (satz: string): boolean =>
  RE_ZU_VIEL.test(satz) ||
  mengenIn(satz).some((s) => {
    const { vor, nach } = teilUm(satz, s);
    if (GRENZWORT.test(`${vor} ${nach}`)) return true;
    // «Trink höchstens **1 Liter**»: die Sterne trennen das Wort nicht von seiner Zahl.
    const davor = satz.slice(0, s.von).replace(/\*+/g, "");
    return (GRENZE_DAVOR.test(davor) || (MEHR_ALS_DAVOR.test(davor) && VERNEINT_DANACH.test(nach))) && !STAND.test(`${vor} ${nach}`);
  });

const VERNEINT = re(String.raw`(?<![a-zäöü])(?:nie(?:mals)?|${NICHT}|keine[nrsm]?|(?:an)?statt)\s+$`);
/** «Die Spanne von 100–350 ml», «zu den nächsten 1–2 Litern»: ohne die Zahl kein Satz. */
const RE_HAENGT_AN_DER_ZAHL = re(String.raw`(?<![a-zäöü])(?:von|vom|zu|zum|bei|aus)\s+(?:den\s+|dem\s+)?(?:(?:nächsten|ersten|letzten|rund|gut|etwa)\s+)*$`);
const RE_NACHTRAG = re(String.raw`^\s+(?:zusätzlich|extra|mehr|dazu|nach|weiter|nachlegen|nachfüllen|nachtrinken)(?![a-zäöü])`);
const RE_TRINKEN_STEHT_DA = re(String.raw`(?:trinken|flüssigkeit)\W*$`);
const RE_GIB_DIR = re(String.raw`(?<![a-zäöü])(?:gönn|nimm|gib|hol|schieb|pack|gieß|giess)(?:e|st)?(?![a-zäöü])`);
/** «Rechne mit 500 ml», «als 1 Liter»: ein Verhaeltniswort braucht die Zahl oder eine Sache dahinter. */
const RE_VERHAELTNISWORT = re(String.raw`(?<![a-zäöü])(?:mit|ab|an|um|für|gegen|nach|in|durch|als|wie)\s+$`);
/** «Zwei Bidons mit je 750 ml», «ein Rucksack mit 1.5 Litern»: die Groesse des Gefaesses geht samt dem «mit je». */
const RE_GEFAESS = re(
  String.raw`((?<![a-zäöü])(?:gl(?:as|äser)|(?:trink)?flaschen?|softflasks?|dosen?|büchsen?|becher|tassen?|bidons?|(?:trink|lauf)?rucks(?:ack|äcke)|(?:trink)?blasen?|trinksysteme?))\s+(?:mit|zu|à|von)\s+(?:${DAVOR})?${MENGE}`,
  "giu",
);
/** «Zwischen 500 und 800 ml» → «500 bis 800 ml»: sonst trennt das «und» die Spanne. */
const RE_ZWISCHEN = re(String.raw`(?<![a-zäöü])zwischen\s+((?:\*\*)?${ZAHL}(?:\s?${MASS})?)\s+und\s+(?=${NAEHE}${ZAHL}[\s-]?${MASS})`, "giu");
/** «Trink die 2 Liter nicht auf einmal» → «Trink nicht alles auf einmal». */
const RE_NICHT_ALLES = re(String.raw`(?:${DAVOR})?${MENGE}\s+nicht\s+(?=(?:alle[sn]?\s+)?(?:auf\s+einmal|am\s+stück|in\s+einem|erst|gleich|direkt|sofort|zu\s+schnell)(?![a-zäöü]))`, "giu");
/** «Trink vor dem Start 500 ml, dann 200 ml alle 20 Minuten»: das Verb steht schon im Satzteil davor. */
const TRINK_VERB = /(?<![a-zäöü])trink(?:e|st|t)?(?![a-zäöü])/iu;
const RE_VERTEILT = re(String.raw`^\s+(?:gleichmässig\s+)?verteilt(?!\s+(?:über|auf)\s)`);
/** «Eine 500-ml-Flasche»: die Groesse der Flasche geht mit ihrem Bindestrich. */
const RE_VOR_BINDESTRICH = re(String.raw`${MENGE}-(?=\p{L})`, "giu");
/** «**250–650 ml**»: die Sterne gelten der Zahl und gehen mit ihr. */
const RE_IN_STERNEN = re(String.raw`\*\*((?:${DAVOR})?${MENGE})\*\*`, "giu");

/** Was statt der Menge dasteht. `null`: ohne die Zahl sagt der Satzteil nichts mehr. */
function ersatz(satz: string, s: Stelle): string | null {
  if (!/\p{L}{2}/u.test(satz.slice(0, s.von) + satz.slice(s.bis))) return null;
  const { vor, nach, trenner } = teilUm(satz, s);
  // «Lieber alle 15 Minuten 150 ml als 1 Liter auf einmal»: hinter dem «als» ist die Menge zu gross und nicht genug.
  const wort = /(?<![a-zäöü])(?:lieber|besser)(?![a-zäöü]).*\sals\s/iu.test(vor) ? "viel" : viel(s.text) ? "genug" : "etwas";
  const teil = `${vor} ${nach}`;
  if (/^(?:0|null)(?![\d.,])/i.test(s.text) || (STAND.test(teil) && !RAT_AM_ANFANG.test(vor)) || RE_VERLUST_DAVOR.test(satz.slice(0, s.von).replace(RE_DAVOR, ""))) return null;
  // «Nicht die 3 Liter von vorhin»: verneint wird nie «genug» daraus.
  if (VERNEINT.test(vor.replace(RE_DAVOR, ""))) return null;
  // «Auf die 3 Liter zu» sagt ohne die Zahl auch nichts, «500 ml zu trinken» schon.
  if (/^\s+zu(?![a-zäöü]|\s+(?:dir|trinken))/iu.test(nach) || RE_HAENGT_AN_DER_ZAHL.test(vor.replace(RE_DAVOR, ""))) return null;
  // «1 Prise Salz auf 500 ml Wasser», «pro 500 ml ein Viertel Teelöffel Salz»: ein Verhaeltnis.
  if (/(?<![a-zäöü])(?:pro|je)\s+$/iu.test(vor)) return "";
  if (RE_FLUESSIG_DANACH.test(nach)) return /(?<![a-zäöü])auf\s+$/iu.test(vor) ? `auf ${wort}` : wort;
  if (wort === "viel") return wort;
  if (/(?<![a-zäöü])ohne\s+$/iu.test(vor)) return "Trinken";
  if (RE_VERHAELTNISWORT.test(vor.replace(RE_DAVOR, ""))) return null;
  if (RE_NACHTRAG.test(nach)) return "etwas";
  if (/(?<![a-zäöü])verteil(?:e|en|st)?(?![a-zäöü])/iu.test(teil)) return "das Trinken";
  // «Denk ans Trinken, die 3–4 l über den Tag»: das Hauptwort steht schon da.
  if (/\S.*\sTrinken\s*$/u.test(vor.replace(RE_DAVOR, ""))) return "";
  if (TRINKEN.test(teil)) return wort;
  // «250 ml Shake», «zwei Flaschen à 500 ml»: die Groesse einer Portion, kein Rat.
  if (RE_SACHE_DANACH.test(nach) || PORTION.test(satz.slice(0, s.von).replace(RE_DAVOR, ""))) return "";
  // «Viel trinken, bis zu 3 Liter über den Tag», «Trinken: heute und morgen je 2–3 l».
  if (RE_TRINKEN_STEHT_DA.test(satz.slice(0, s.von - vor.length))) return trenner === "," ? "" : wort;
  if (/^\W*trinken[^:]{0,20}:/iu.test(satz)) return wort;
  if (RE_GIB_DIR.test(vor)) return `${wort} zu trinken`;
  return TRINK_VERB.test(satz.slice(0, s.von)) ? wort : `${wort} trinken`;
}

/** «Trink 500 ml gegen den Schweissverlust»: ein Rat, auch wenn dahinter ein Wort aus `STAND` steht. */
const RAT_AM_ANFANG = /^\W*trinke?(?![a-zäöü])/iu;
/** «Dein Schweissverlust: rund 1.2 Liter.» */
const RE_VERLUST_DAVOR = /verlust[^:.]{0,20}:[\s*]*$/iu;

/** «mit Trinken die 3–4 l im Blick behalten» → «das Trinken im Blick behalten». */
const RE_BEIM_TRINKEN = re(String.raw`(?<![a-zäöü])(?:mit|beim|bei)(?:\s+dem)?\s+Trinken\s+(?:${DAVOR})?${MENGE}`, "giu");

/**
 * «Das sind 2 Liter, die du über den Tag trinken solltest»: der Nebensatz spricht von der Menge und faellt mit ihr weg.
 * Nur vor «du», «dir», «dein Körper»: «die im Plan stehende Einheit bleibt» ist keiner.
 */
const RE_RELATIV = re(
  String.raw`(${MENGE}(?:\s+${EIGENSCHAFT}${FLUESSIG})?(?:\s+(?:mit|nach))?),\s+(?:die|den)\s+(?:du|er|es|man|dir|dich|dein[a-zäöü]*|der)(?![a-zäöü])[^,;:–—.!?]*` +
    String.raw`(?:,(?=\s+(?:sind|in|im|am|bis|über|vor|während|solltest|kannst|hast|brauchst|schaffst|holst|trinkst)(?![a-zäöü])))?`,
  "giu",
);

/** «Weil es kühler wird, reicht normales Wasser»: ein Nebensatz samt seinem Hauptsatz. */
const NEBENSATZ_MIT_HAUPTSATZ = re(
  String.raw`^\W*(?:und\s+)?(?:da|weil|wenn|falls|sobald|solange|nachdem|bevor|obwohl)\s[^;:–—]*,\s+(?:dann\s+|so\s+)?` +
    String.raw`(?:reicht|genügt|ist|sind|bist|hast|hat|brauchst|braucht|kannst|musst|solltest|sollst|darfst|geht|gehst|nimm|iss|lauf|fahr|mach|bleib|bleibt|wird|leg|pack|gilt|zählt|hilft|trink)(?![a-zäöü])`,
);
/** Dieser Teil sagt auch ohne die Menge davor etwas: «730 kcal sind zu wenig», «vor der Einheit etwas trinken», «trink genug». */
const HAENGT_DARAN = /^\W*(?:(?:und|aber|also) )?(?:das|dies\w*|es|sie|er|dann|damit|davon|dafuer|mehr|weniger|sonst|nicht|weil|denn|so|da|die heute)\b|\b(?:aehnlich|genauso|davon)\b|\b(?:punkt|hinweis|tipp|thema|sache)\W*$/;
const SAGT_ETWAS = /\b(?:\w*trink\w*|iss|isst|essen|nimm|verlier\w*|brauch\w*|sind|ist|hast|hat|war|waren|bleib\w*|geht|kommt|mach\w*|zaehl\w*|steh\w*|lieg\w*|gehoer\w*|reicht|wird|\w*portion|\w*mahlzeit|prise)\b/;
const RAT_ZU_TRINKEN = /\btrinke? (?:etwas|genug|regelmaessig)\b|\b(?:etwas|genug) (?:nach)?trinken\b|\betwas nachlegen\b/;
/** «… weil es heiss, schwül und windig war»: was so endet, ist der Rest eines Nebensatzes. */
const ENDE_EINES_NEBENSATZES = /^[^,]*\b(?:war|waren|ist|sind|wird)\W*$/;
const stehtFuerSich = (teil: string): boolean => {
  const n = klar(teil);
  if (NEBENSATZ_MIT_HAUPTSATZ.test(teil)) return true;
  return !HAENGT_DARAN.test(n) && !ENDE_EINES_NEBENSATZES.test(n) && (RAT_ZU_TRINKEN.test(n) || (n.split(" ").length >= 4 && SAGT_ETWAS.test(n)));
};
/** «Da heute kühl und bedeckt ist.»: ein Nebensatz ohne den Hauptsatz dahinter. */
const NUR_NEBENSATZ = /(?:^|([:;–—])\s+)\W*(?:da|weil|wenn|falls|sobald|solange|nachdem|bevor|damit|dass|ob|obwohl)\s[^,:;–—]*$/iu;

const gross = (s: string): string => s.replace(/^([\s\-•*_«"„(]*)([a-zäöü])/, (_, v: string, b: string) => v + b.toUpperCase());

function satzOhneTrinkmenge(roh: string): string {
  let satz = roh.replace(RE_ZWISCHEN, "$1 bis ").replace(RE_VOR_BINDESTRICH, "").replace(RE_IN_STERNEN, "$1").replace(RE_RELATIV, "$1").replace(RE_BEIM_TRINKEN, "das Trinken").replace(RE_GEFAESS, "$1").replace(RE_NICHT_ALLES, "nicht alles ");
  // In der Klammer faellt nur das Stueck mit der Menge weg, ausser es ist selbst ein Rat («ca. 500 ml trinken»).
  satz = satz.replace(/\s?\(([^()]*)\)/g, (ganz, innen: string) => {
    if (!nenntTrinkmenge(innen)) return ganz;
    const rest = innen.split(/,\s+|;\s+|\s[–—]\s/).filter((t) => !nenntTrinkmenge(t) || (TRINKEN.test(t) && !STAND.test(t)));
    return rest.length > 0 ? ` (${rest.join(", ")})` : "";
  });
  for (let runde = 0; runde < 6; runde++) {
    const s = mengenIn(satz).find((x) => ersatz(satz, x) !== null);
    if (!s) break;
    const neu = ersatz(satz, s)!;
    const stern = satz.slice(0, s.von).endsWith("**") ? "**" : "";
    const vor = satz.slice(0, s.von - stern.length).replace(RE_DAVOR, "");
    const nach = satz.slice(s.bis).replace(RE_VERTEILT, "");
    const allein = /^(\W*)trinken\s+((?:heute|jetzt)\s+)?$/iu.exec(vor);
    if (neu === "") satz = vor.trim() ? vor.replace(/,\s*$/, "") + stern + nach : vor + stern + nach.trimStart();
    else satz = (allein ? `${allein[1]}${allein[2] ?? ""}${neu} trinken` : vor + stern + neu) + nach.replace(/^\s+(?=mit\s)/iu, ", ");
  }
  const rest = (t: string): boolean => nenntTrinkmenge(t) || (RAND.test(t) && !TRAINING.test(t));
  if (rest(satz)) {
    satz = satzOhne(satz, rest, stehtFuerSich);
    const neben = NUR_NEBENSATZ.exec(satz);
    if (neben) satz = neben[1] && neben[1] !== ":" ? satz.slice(0, neben.index).trimEnd() + "." : "";
  }
  if (nenntTrinkmenge(satz)) return "";
  satz = satz.replace(/[ \t]{2,}/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/[,;:](?=[.!?]|$)/g, "").replace(/,\s*,/g, ",");
  return /[a-zäöü]{2}/i.test(satz) ? gross(satz) : "";
}

/** Der Text ohne Trinkmengen: Satz fuer Satz, alles andere byte-gleich. Warnhinweis und Obergrenze behalten ihre Zahl. */
export function ohneTrinkmengen(text: string): string {
  return jeSatz(text, (satz) => (nenntTrinkmenge(satz) && !WARNUNG.test(satz) && !istGrenze(satz) ? satzOhneTrinkmenge(satz) : satz));
}

const RE_PORTION = re(String.raw`(?:${DAVOR})?(${MENGE})(?=\s+${EIGENSCHAFT}${FLUESSIG})`, "giu");
const RE_PORTION_ANFANG = re(String.raw`^\s*(?:${DAVOR})?${MENGE}(?=\s*(?:[,.;(]|$))`);
const RE_GETRAENK = re(String.raw`(?<![a-zäöü])(?:trinken|${FLUESSIG})`);
/** Eine Portion im Essplan: da ist die Menge meist Essen («250 ml Milch»), nur Wasser und Sportgetraenk verlieren sie. */
export function portionOhneTrinkmenge(portion: string, gericht: string): string {
  const aus = portion.replace(RE_PORTION, (_, menge: string) => (viel(menge) ? "genug" : "etwas"));
  return RE_GETRAENK.test(gericht) ? aus.replace(RE_PORTION_ANFANG, "nach Durst") : aus;
}

/** Jeden Satz umschreiben. Faellt eine ganze Zeile weg, geht auch ihr Umbruch. */
function jeSatz(text: string, arbeit: (satz: string) => string): string {
  let aus = text;
  for (const { satz, von, bis } of saetzeMitStelle(text).reverse()) {
    if (/^\s*\[\[/.test(satz)) continue;
    const neu = arbeit(satz);
    if (neu === satz) continue;
    const zeile = neu === "" && (von === 0 || aus[von - 1] === "\n") && (bis >= aus.length || aus[bis] === "\n");
    aus = aus.slice(0, von) + neu + (neu ? aus.slice(bis) : aus.slice(bis).replace(zeile ? /^\n/ : /^[ \t]+/, ""));
  }
  return aus === text ? text : aus.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

// ── EMOJIS ──────────────────────────────────────────────────────────────────

const BILD = String.raw`(?:\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|(?=\p{Extended_Pictographic})[\u2600-\u27BF])(?:\p{Emoji_Modifier}|\uFE0F)*)`;
/** Auch zusammengesetzte (Laeuferin, Familie) und mehrere hintereinander. Pfeile und «✓» sind Zeichen, keine Emojis. */
const RE_EMOJIS = new RegExp(String.raw`([ \t]*)${BILD}(?:\u200D?[ \t]*${BILD})*([ \t]*)`, "gu");
const RE_ZIFFER = /([0-9#*])\uFE0F?\u20E3/gu;
/** Ein Marker fuer Knoepfe («[[antworten: … | …]]») bleibt, wie er ist: ein leerer Knopf waere kaputt. */
const RE_MARKER = /(\[\[[^\]]*\]\])/;

/** Der Text ohne Emojis, samt dem Leerzeichen daneben. */
export function ohneEmojis(text: string): string {
  return text
    .split(RE_MARKER)
    .map((teil) =>
      teil.startsWith("[[")
        ? teil
        : teil.replace(RE_ZIFFER, "$1").replace(RE_EMOJIS, (ganz: string, vor: string, nach: string, ort: number) => {
            const davor = ort > 0 ? teil[ort - 1] : "\n";
            const danach = teil[ort + ganz.length] ?? "\n";
            return davor !== "\n" && danach !== "\n" && !/[.,;:!?)]/.test(danach) && (vor || nach) ? " " : "";
          }),
    )
    .join("");
}

// ── DAS FELD ────────────────────────────────────────────────────────────────

export const TEXT_VORLIEBEN = ["trinkmengen", "emojis"] as const satisfies readonly TextVorliebe[];
export const istTextVorliebe = (x: unknown): x is TextVorliebe => TEXT_VORLIEBEN.includes(x as TextVorliebe);
/** Unbekanntes faellt weg, jede Art steht einmal da, immer in derselben Reihenfolge. */
export const normalisiereVorlieben = (roh: unknown): TextVorliebe[] => (Array.isArray(roh) ? TEXT_VORLIEBEN.filter((v) => roh.includes(v)) : []);

/** Was er nicht lesen will, so wie es auf /coach und in der Antwort des Werkzeugs steht. */
export const TEXT_VORLIEBE_NAME: Record<TextVorliebe, string> = {
  trinkmengen: "Trinkmengen in ml oder Litern",
  emojis: "Emojis",
};

/** Fuer den Kontext des Coachs: er soll gleich so schreiben, statt dass der Code streicht. Leer ohne Vorliebe. */
export function vorliebenZeile(vorlieben: readonly TextVorliebe[] | null | undefined): string {
  const teile = normalisiereVorlieben(vorlieben).map((v) =>
    v === "trinkmengen"
      ? "keine Trinkmengen in ml, dl oder Litern (schreib «etwas», «genug» oder «ein Glas»; eine Zahl nur, wenn er selbst nach der Menge fragt)"
      : "keine Emojis",
  );
  return teile.length > 0 ? `Was er in deinen Texten nicht lesen will (seine Einstellung auf /coach): ${teile.join("; ")}.` : "";
}


/** Fragt er selbst nach einer Menge, bekommt er eine Zahl: «wie viel soll ich trinken?», «reichen 2 Liter?». */
export function fragtNachMenge(nachricht: string | undefined): boolean {
  if (!nachricht || erkenneVorlieben(nachricht).includes("trinkmengen")) return false;
  const f = falte(nachricht);
  if (nenntTrinkmenge(nachricht) && f.includes("?")) return true;
  return /\b(?:wie ?viele?|welche menge|trinkmenge\w*|fluessigkeitsbedarf)\b/.test(f) && /\b(?:ge|nach)?tr[iu]nk\w*|\b(?:wasser|fluessigkeit\w*|liter|ml|milliliter|elektrolyt\w*|iso\w*)\b/.test(f);
}

/** Im Strom nur bis zum letzten fertigen Satz: ob einer mit seiner Menge faellt («Trinken: …»), zeigt erst sein Ende. */
function ganzeSaetze(text: string): string {
  const bisher = text.trimEnd();
  const letzter = saetzeMitStelle(`${bisher} X`).at(-1);
  return !letzter || letzter.satz === "X" ? text : bisher.slice(0, letzter.von).trimEnd();
}

export type VorliebenOptionen = { aktuell?: string; bestellt?: boolean };

/** Steht darin ueberhaupt etwas, das eine Vorliebe betreffen kann? Spart den meisten Nachrichten die Abfrage. */
export const betrifftVorlieben = (text: string): boolean => new RegExp(BILD, "u").test(text) || nenntTrinkmenge(text);

/**
 * Der Text ohne das, was er nicht lesen will. `aktuell`: im Chat die Nachricht, auf die der Coach antwortet.
 * `bestellt`: eine Erinnerung, die er selbst so haben wollte, behaelt ihre Menge. Nie leer: aus dem blossen
 * «👍» wird «Okay.». Ausser `laufend`: im Strom heisst leer, noch nichts zeigen.
 */
export function ohneVorlieben(text: string, vorlieben: readonly TextVorliebe[] | null | undefined, opt: VorliebenOptionen & { laufend?: boolean } = {}): string {
  let neu = opt.laufend ? ganzeSaetze(text) : text;
  for (const v of normalisiereVorlieben(vorlieben)) {
    if (v === "emojis") neu = ohneEmojis(neu);
    else if (!opt.bestellt && !fragtNachMenge(opt.aktuell)) neu = ohneTrinkmengen(neu);
  }
  if (neu === text || opt.laufend || /[\p{L}\d]/u.test(neu)) return neu;
  return /[\p{L}\d]/u.test(text) ? text : "Okay.";
}

// ── DER WUNSCH IM GESPRAECH ─────────────────────────────────────────────────
//
// Wie «fass dich kürzer» (lib/laengenWunsch.ts): eine reine Einstellung liest der Code, dann haengt sie
// nicht daran, ob das Modell das Werkzeug ruft. Bewusst eng; was durchfaellt, bleibt beim Modell.

const WAS: Record<TextVorliebe, string> = {
  trinkmengen:
    "(?:(?:trink|wasser|fluessigkeits)-?(?:mengen?|angaben?)(?:-?angaben?)?|mengen(?:angaben)? (?:beim|zum|fuers) trinken|milliliter-?(?:angaben?|zahlen?|werte?)?|ml-?(?:angaben?|zahlen?|werte?)?|liter-?(?:angaben?|zahlen?))",
  emojis: "(?:emojis?|emoticons?|smil(?:e?ys?|ies?))",
};
/** Was zwischen «keine» und der Sache stehen darf. «Keine Ahnung, welche Trinkmenge» ist kein Wunsch. */
const DAZWISCHEN = "(?: (?:mehr|bitte|so|solchen?|vielen?|hohen?|genauen?|exakten?|konkreten?|forcierten?|diesen?|dauernden?|staendigen?|weiteren?|grossen?|unnoetigen?|nervigen?|mit|in|und|oder|zahlen|angaben|mengen))*";
const WUNSCH = Object.fromEntries(
  TEXT_VORLIEBEN.map((v) => [
    v,
    [
      `\\b(?:kein\\w*|ohne|nie(?:mals)?)${DAZWISCHEN} ${WAS[v]}\\b`,
      `\\b(?:hoer\\w*|verzichte\\w*)(?: [a-z]+){0,3} (?:auf|mit)(?: [a-z]+){0,3} ${WAS[v]}\\b`,
      `\\b${WAS[v]}(?: [a-z]+){0,4} (?:weg|weglassen|streichen|sein lassen)\\b`,
      `\\b${WAS[v]} (?:bitte )?(?:nicht|nie) (?:mehr|in)\\b`,
      `\\b${WAS[v]} (?:brauch|will|moecht|mag)\\w*(?: [a-z]+){0,3} (?:nicht|nie)\\b`,
    ].map((m) => new RegExp(m)),
  ]),
) as Record<TextVorliebe, RegExp[]>;
/** Nur fuer heute, oder er erzaehlt von sich: dann ist es keine Einstellung. */
const KEIN_WUNSCH = /^welche|(?<!\bab )\b(?:heute|diesmal|ausnahmsweise|dieses mal)\b|\b(?:erfass|eingetrag|eintrag|notier|gemess|gezaehl|getrunk|protokoll|track|angezeigt|anzeig|stimm|funktionier|klapp)\w*/;

/** Welche Vorliebe verlangt dieser Satz dauerhaft? «Bitte keine Milliliter mehr», «lass die Emojis weg». Rein. */
export function erkenneVorlieben(text: string): TextVorliebe[] {
  const saetze = falte(text).split(/[.!?;\n]+/).map((satz) => satz.replace(/[^a-z0-9-]+/g, " ").trim());
  return TEXT_VORLIEBEN.filter((v) => saetze.some((satz) => !KEIN_WUNSCH.test(satz) && WUNSCH[v].some((m) => m.test(satz))));
}
