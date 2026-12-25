// Die Beschreibung einer Planeinheit sagt, WIE die Einheit geht, nicht WARUM
// sie so ist und nicht, was an anderen Tagen steht (23.11.2026, Fynn:
// "Trainingsbeschreibung enthaelt sachen die nicht stimmen weil andere
// trainings sich veraendert haben … die beschreibung soll wirklich nur die
// beschreibung vom training enthalten, nicht irgendwelche andere fakten").
//
// Gemessen an seinem Plan vom 23.11.: "mind. 48 h nach dem Feldtest am
// Samstag" (am Samstag stand ein Schwellenlauf), "Abends 30 Min" an einer
// Einheit am Morgen, "Mindestens 6 h nach dem Longrun" an einer Einheit VOR
// dem Longrun, "Volle Erholung vor der Schwelleneinheit morgen". Jede
// Verschiebung eines anderen Tages macht solche Saetze falsch, und keiner
// fuehrt sie nach. Der Planungs-Prompt verlangte sie sogar ("schreib den Grund
// ins detail", "nach deinem Longrun am Samstag mit 152 bpm").
//
// Zwei Stufen, wie bei den internen Grundlagen (lib/internesWissen.ts):
//   1. Der Prompt verlangt nur noch die Ausfuehrung (lib/phasePlan.ts DETAIL_REGEL).
//   2. Dieser Filter, beim Schreiben (lib/repo.ts planTexteIntern) UND beim
//      Lesen des Plans (lib/plan.ts ladePlanzeilen): so ist auch die Woche,
//      die vor dem 23.11. geplant wurde, sofort ohne die alten Bezuege
//      (Entscheid Fynn: "Ja, sofort"). Die Datenbank behaelt ihren Text bis
//      zur naechsten Planung.
//
// GESTRICHEN WIRD SATZWEISE, NIE MITTEN IM SATZ UMFORMULIERT:
//   - ein Satz mit einem Begruendungswort (weil, denn, deshalb, darum, daher,
//     deswegen, ", also", "Warum", "Grund:") faellt ganz weg;
//   - ein Satz mit einem Bezug auf einen anderen Tag oder eine andere Einheit
//     (Wochentag, Datum, morgen, gestern, Vortag, "naechste Woche", "letztes
//     Mal", "nach dem Longrun", "48 h vor", "zwischen den Einheiten",
//     "deinem Longrun von 73 Min") faellt weg — AUSSER die Teile davor (an
//     " — ", " – " oder ";" getrennt) nennen schon eine Messgroesse
//     ("Arbeitszeit 32 Min — letztes Mal liefest du 3x8" wird "Arbeitszeit 32
//     Min."). Was nach einem gestrichenen Teil kommt, setzt dessen Gedanken
//     fort und faellt mit;
//   - ein Bezug in einer Klammer nimmt nur die Klammer mit;
//   - ", damit …" am Satzende ist ein Zweck: der Nebensatz faellt, die
//     Anweisung davor bleibt;
//   - ein Tagesabschnitt am Satzanfang ("Abends 30 Min leicht: …") faellt,
//     der Rest bleibt: den Tagesabschnitt zeigt die Planzeile selbst, und im
//     Text widersprach er ihr nach jeder Verschiebung;
//   - "Ankereinheit." am Anfang ist eine Markierung fuer die Planung, keine
//     Ausfuehrung (sie gehoert in den Titel, lib/planSanity.ts liest beides).
//
// BEWUSST NICHT: ein Zweck ohne Begruendungswort ("Kurze Pausen halten das
// Laktat oben") bleibt. Ihn zu erkennen hiesse raten, und ein falsch
// gestrichener Satz kostet die Ausfuehrung. Den Rest erledigt der Prompt.
//
// Ohne Imports: der Filter laeuft auf dem Server und ist ohne Datenbank testbar.

/** Abkuerzungen, nach deren Punkt kein Satz endet ("440–460 W bzw. RPE 8", "Nr. 1"). */
const ABKUERZUNG_VOR_PUNKT = /(?:^|[\s(])(?:z\.\s?B|d\.\s?h|u\.\s?a|s\.\s?o|[zdus]|bzw|ca|evtl|inkl|ggf|Nr|vs|usw|etc|Mind|mind|max|Max)$/;

/** Ein Wort, das eine Begruendung einleitet — der ganze Satz faellt. */
const BEGRUENDUNG =
  /(?<![\p{L}])(?:weil|denn|deshalb|darum|daher|deswegen|weshalb|wodurch|bewusst nicht)(?![\p{L}])|^(?:Warum|Wieso|Grund|Begründung|Begruendung)(?![\p{L}])|,\s*also\s/iu;

/** Ein Zweck am Satzende: ", damit …", ", sodass …". */
const ZWECK = /,\s*(?:damit|sodass|so dass)\s[^]*$/iu;

const WOCHENTAG_LANG = /(?<![\p{L}])(?:Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)s?(?![\p{L}])|Wochenende/iu;
/** "am Sa", "vom Mo", "Sa 14.11." und die Kuerzel, die kein deutsches Wort sind (Di, Mi, Do, Fr, Sa). */
const WOCHENTAG_KURZ =
  /(?<![\p{L}])(?:[Aa]m|[Vv]om|[Bb]is|[Aa]b|[Ss]eit|[Nn]ach|[Vv]or|[Zz]um|[Ff]ür|[Ff]uer|[Bb]is zum)\s+(?:Mo|Di|Mi|Do|Fr|Sa|So)\.?(?![\p{L}])|(?<![\p{L}])(?:Mo|Di|Mi|Do|Fr|Sa|So)\.?\s+\d{1,2}\.(?!\d)|(?<![\p{L}])(?:Di|Mi|Do|Fr|Sa)(?![\p{L}])/u;
/** "12.07.", "14.11.2026", "2026-11-14". */
const DATUM = /(?<![\d.])\d{1,2}\.\s?\d{1,2}\.(?:\d{2,4})?(?!\d)|\d{4}-\d{2}-\d{2}/u;
/** morgen klein (gross ist "der Morgen", der Tagesabschnitt) — der Rest in jeder Schreibweise. */
const MORGEN = /(?<![\p{L}])morgen(?![\p{L}])/u;
const RELATIV =
  /(?<![\p{L}])(?:gestern|vorgestern|(?:ü|ue)bermorgen|Vortag|Vortages|Folgetag|Folgetages|Vorwoche|Folgewoche|Vorabend|Doppeltag|Doppeltages|Doppeleinheit|tags darauf)(?![\p{L}])|(?<![\p{L}])Tag(?:es)?\s+(?:davor|danach|darauf|vorher|nachher|vor|nach)(?![\p{L}])/iu;
/** "naechste Woche", "letzten Zyklus", "dieser Woche", "letztes Mal", "zuletzt", "bisher". */
const ZEITRAUM =
  /(?<![\p{L}])(?:n(?:ä|ae)chste|(?:ü|ue)bern(?:ä|ae)chste|letzte|kommende|vorige|vergangene)[nrsm]?\s+(?:Woche|Zyklus|Mal|Einheit|Session)(?![\p{L}])|(?<![\p{L}])diese[nrsm]?\s+Woche(?![\p{L}])|(?<![\p{L}])der Woche(?![\p{L}])|(?<![\p{L}])(?:zuletzt|bisher|bisherige[nmrs]?|beim letzten Mal)(?![\p{L}])/iu;
/**
 * Eine ANDERE Einheit mit Praeposition: "nach dem Longrun", "vor der
 * Schwelleneinheit", "zur Krafteinheit", "nach der Bossi-Einheit". "nach der
 * Einheit" allein bleibt: das ist diese ("0.4 g/kg Protein nach der Einheit").
 */
const ANDERE_EINHEIT =
  /(?<![\p{L}])(?:[Vv]or|[Nn]ach|[Zz]ur|[Zz]um|[Ss]eit|[Bb]is zur|[Bb]is zum)\s+(?:der|dem|den|deinem|deiner|deinen|einer|einem)?\s*(?:[\p{L}]+-Einheit(?:en)?|[\p{L}]+einheit(?:en)?|Long ?[Rr]un|Match(?:li)?|Spiel|Wettkampf|Rennen|Feldtest|Morgenlauf|Abendlauf|Intervalltag|Krafttag|Ruhetag|Bossi[\p{L}-]*)(?![\p{L}])|(?<![\p{L}])[Zz]wischen\s+(?:den|beiden)\s+Einheiten(?![\p{L}])/u;
/** "deinem Longrun von 73 Min", "deinem Test vom 12.07." — ein Wert von frueher. */
const FRUEHERER_WERT =
  /(?<![\p{L}])dein(?:e|em|en|er|es)?\s+(?:letzte[nmrs]?\s+|bisherige[nmrs]?\s+|l(?:ä|ae)ngste[nmrs]?\s+)?(?:Long ?[Rr]un|Feldtest|Test|Lauf|Ride|Ausfahrt|Einheit|Woche|Wert|Bestwert|Bestzeit)\s+(?:vom|von|am|mit)(?![\p{L}])/iu;
/** "48 h nach", "24 h vor", "~50 h", "6 h Pause zur" — der Abstand zu einer anderen Einheit. */
const STUNDENABSTAND = /\d\s*(?:h|Std\.?|Stunden)\s+(?:vor|nach|zum|zur|bis|sp(?:ä|ae)ter|Abstand|auseinander|Pause\s+zu[rm]?)(?![\p{L}])/iu;
/** Die Markierung fuer die Planung am Anfang ("Ankereinheit. 10 Min einlaufen …"). */
const ANKER_ANFANG = /^Ankereinheit(?![\p{L}])[.:,]?\s*(?:[—–-]\s*)?/iu;

const BEZUEGE = [WOCHENTAG_LANG, WOCHENTAG_KURZ, DATUM, MORGEN, RELATIV, ZEITRAUM, ANDERE_EINHEIT, FRUEHERER_WERT, STUNDENABSTAND];

/** Eine Messgroesse: Zahl mit Einheit (Min, km, m, W, bpm, %, /km, U/min, RPE, Wdh., Saetze, x). */
const MESSGROESSE =
  /\d\s*(?:Min|min|Sek|s\b|km|m\b|Hm|W\b|bpm|%|\/km|U\/min|Wdh|Wiederholung|S(?:ä|ae)tze|x|×)|RPE\s*\d|\d\s*[x×]\s*\d/u;

/** Tagesabschnitt am Satzanfang ("Abends 30 Min …", "Am Morgen: …"). */
const TAGESABSCHNITT_ANFANG = /^(?:Abends|Morgens|Vormittags|Nachmittags|Mittags|Am\s+(?:Abend|Morgen|Vormittag|Nachmittag|Mittag))(?![\p{L}])[,:]?\s*/u;

type Satz = { text: string; ende: string; trenner: string };

/**
 * Den Text in Saetze teilen: an . ! ? vor Leerraum und einem Grossbuchstaben,
 * einer Ziffer oder einem Anfuehrungszeichen, und an Zeilenumbruechen. Nach
 * einer Abkuerzung ("bzw.", "Nr.", "ca.", "Mind.") endet kein Satz ("ca. 40
 * Min", "Mind. 6 h"), vor einer Klammer auch nicht: in "vom 21.10. (4:30/km)"
 * ist der Punkt der des Datums, und als eigener Satz blieb von der Klammer nach
 * dem Test-Netz nur ein Punkt stehen ("Testblock..", volle Suite 23.11.2026).
 */
function saetze(text: string): Satz[] {
  const raus: Satz[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") {
      // Eine Zeile ohne Satzzeichen am Ende (Aufzaehlung) ist ein eigener Satz.
      let j = i;
      while (j < text.length && /\s/.test(text[j])) j++;
      raus.push(teile(text.slice(start, i), text.slice(i, j)));
      start = j;
      i = j - 1;
      continue;
    }
    if (c !== "." && c !== "!" && c !== "?") continue;
    // Mehrere Satzzeichen zusammen ("?!", "...") gehoeren zum selben Ende.
    let k = i;
    while (k + 1 < text.length && /[.!?]/.test(text[k + 1])) k++;
    let j = k + 1;
    if (j < text.length && !/\s/.test(text[j])) continue;
    while (j < text.length && /\s/.test(text[j])) j++;
    const trenner = text.slice(k + 1, j);
    if (j < text.length && !trenner.includes("\n") && !/[\p{Lu}\d«„"]/u.test(text[j])) continue;
    if (c === "." && ABKUERZUNG_VOR_PUNKT.test(text.slice(start, i))) continue;
    raus.push(teile(text.slice(start, k + 1), trenner));
    start = j;
    i = j - 1;
  }
  if (start < text.length) raus.push(teile(text.slice(start), ""));
  return raus.filter((s) => s.text.trim().length > 0);
}

function teile(roh: string, trenner: string): Satz {
  const m = /([.!?]+)\s*$/.exec(roh);
  return m ? { text: roh.slice(0, m.index), ende: m[1], trenner } : { text: roh.replace(/\s+$/, ""), ende: "", trenner };
}

/** Die Teile eines Satzes an " — ", " – " und ";". */
function satzteile(satz: string): string[] {
  const raus: string[] = [];
  let start = 0;
  for (let i = 0; i < satz.length; i++) {
    const c = satz[i];
    if (c === ";") {
      raus.push(satz.slice(start, i + 1));
      start = i + 1;
    } else if ((c === "—" || c === "–") && satz[i - 1] === " " && satz[i + 1] === " ") {
      raus.push(satz.slice(start, i - 1));
      start = i - 1;
    }
  }
  raus.push(satz.slice(start));
  return raus.filter((t) => t.length > 0);
}

function hatBezug(text: string): boolean {
  return BEZUEGE.some((re) => re.test(text));
}

/** Ein Satz ohne Begruendung und ohne Bezug, oder null, wenn er ganz wegfaellt. */
function bereinigeSatz(satz: string): string | null {
  let s = satz.trim();
  if (s.length === 0) return null;
  s = s.replace(ANKER_ANFANG, "");
  if (s.length === 0) return null;
  const abschnitt = TAGESABSCHNITT_ANFANG.exec(s);
  if (abschnitt && abschnitt[0].length < s.length) {
    s = s.slice(abschnitt[0].length);
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  if (BEGRUENDUNG.test(s)) return null;
  // Ein Bezug in einer Klammer nimmt nur die Klammer mit, nicht den Aufbau davor
  // ("4x8 Min an der Schwelle (wie am Samstag), 2 Min Trab").
  s = s.replace(/\s*\(([^()]*)\)/g, (klammer, innen: string) => (hatBezug(innen) ? "" : klammer));

  const teile = satzteile(s);
  const behalten: string[] = [];
  for (const t of teile) {
    if (hatBezug(t)) {
      // Was davor steht, bleibt nur, wenn es schon eine Messgroesse nennt —
      // sonst ist es der Anfang desselben Gedankens ("Keine schwere Beinkraft —
      // die liegt nie in den 24 h vor …", "kannst du trotzdem hin; dann leg …").
      if (behalten.length === 0 || !MESSGROESSE.test(behalten.join(""))) return null;
      return behalten.join("").replace(/[\s;,:—–]+$/u, "");
    }
    behalten.push(t);
  }
  return s.replace(ZWECK, "").replace(/\s+$/u, "");
}

/**
 * Die Beschreibung einer Planeinheit ohne Begruendung und ohne Bezug auf
 * andere Tage. Was bleibt, steht Zeichen fuer Zeichen wie vorher; ein
 * gekuerzter Satz endet mit einem Punkt. Leer bleibt leer.
 */
export function nurAusfuehrung(detail: string): string;
export function nurAusfuehrung(detail: string | null): string | null;
export function nurAusfuehrung(detail: string | null | undefined): string | null | undefined;
export function nurAusfuehrung(detail: string | null | undefined): string | null | undefined {
  if (detail == null || detail.trim().length === 0) return detail;
  const raus: string[] = [];
  for (const s of saetze(detail)) {
    const neu = bereinigeSatz(s.text);
    if (neu == null || neu.trim().length === 0) continue;
    const gekuerzt = neu !== s.text.trim();
    const ende = gekuerzt ? (/[.!?]$/.test(neu) ? "" : ".") : s.ende;
    raus.push(neu + ende, s.trenner.includes("\n") ? s.trenner : " ");
  }
  return raus.join("").trim();
}

/** Hat der Filter etwas gestrichen? Fuer Tests und das Protokoll. */
export function hatBegruendung(detail: string | null | undefined): boolean {
  return detail != null && nurAusfuehrung(detail) !== detail.trim();
}

/**
 * Die Regel fuer jeden Prompt, der eine Planzeile schreibt (Neuaufbau in
 * lib/phasePlan.ts, Chat-Werkzeug in lib/planEditTool.ts). Der Filter oben ist
 * das Netz, diese Regel der Auftrag.
 */
export const DETAIL_REGEL =
  "DETAIL = NUR DIE AUSFUEHRUNG DIESER EINHEIT: Aufbau (Einlaufen, Hauptteil mit Wiederholungen und Pausen, Auslaufen), Dauer oder Strecke, Zielbereich, Technik- und Ausfuehrungshinweise, Verpflegung waehrend der Einheit, bei Kraft je Uebung Saetze und Wiederholungen oder Haltezeit (\"Kniebeuge 3x8, Side Plank 2x30 s je Seite\", nie nur \"3-4 Uebungen mit je 2-3 Saetzen\"). " +
  // R-149: zwei gleichrangige Zahlen kann er nicht beide halten.
  "ZIELBEREICH: genau EINE Groesse fuehrt (Tempo, Puls, Watt oder RPE). Nennst du eine zweite, steht \"zur Kontrolle\" direkt dahinter (\"5:20-5:50/km, Puls unter 150 zur Kontrolle\"), und sie passt zur ersten: sein Puls liegt bei diesem Tempo sonst auch darunter. " +
  "NICHT ins detail: keine Begruendung (kein \"weil\", \"deshalb\", \"damit\", kein \"warum diese Form heute dran ist\"); kein Bezug auf andere Tage oder Einheiten (keine Wochentage, kein Datum, kein \"morgen\", \"gestern\", \"am Tag vor der Schwelle\", \"nach dem Longrun\", \"48 h vor …\", \"zwischen den Einheiten\"); kein Vergleich mit frueheren Einheiten (\"letztes Mal\", \"dein Longrun von 73 Min\"); kein Tagesabschnitt (\"abends\" — der steht in slot). " +
  "Grund: jede Verschiebung eines anderen Tages macht solche Saetze falsch, und niemand fuehrt sie nach. Ein Ruhetag braucht kein detail. Warum etwas so geplant ist, erklaert der Coach im Chat, wenn der Athlet fragt.";
